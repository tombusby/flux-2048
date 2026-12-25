'use strict';
// The "Full game" tab: from an empty board, changing player at each stage of the relay.
// The players, their order and their goals come from relay.json.
const FullGame=(()=>{
  const $=id=>document.getElementById(id);
  const num=n=>n.toLocaleString('en-US');
  const mb=n=>Math.round(n/1e6)+' MB';
  const wideBytes=24523832;
  let page,worker,players,boards,rates,frame,live=false,skipping=false,waiting=false,loading=false,next=null,revision=0,game=0;
  const fresh=()=>$('origin').value==='empty';
  function goal(g){
    if(!g) return 'Until the full snake: 131,072 down to 8 and 4';
    if(g.mass) return 'Until the tiles add up to '+num(g.mass);
    if(g.tile) return 'Until there is a '+num(g.tile);
    return 'Until 131,072 to '+num(2**(18-g.cells))+' are in place';
  }
  function stages(){
    if(!players) return;
    const now=frame?.stage??-1,taken=frame?.taken??[];
    $('stages').replaceChildren(...players.map((p,i)=>{
      const li=document.createElement('li'),name=document.createElement('b');
      const played=taken[i]!=null,current=live && i===now;
      name.textContent=p.title;
      li.className=current?(frame.over?(frame.end==='won'?'done':'ended'):'now'):played?'done':'ahead';
      let text=goal(p.goal);
      if(current) text=frame.over?(frame.end==='won'?'Finished the full snake at move ':'Game ended here at move ')+num(frame.moves):'Playing since move '+num(taken[i])+'. '+text;
      else if(played) text='Handed over at move '+num(taken[now>i?taken.findIndex((t,j)=>j>i && t!=null):i]);
      else if(live && i<now) text='Not needed on this board';
      else if(live) text='Not reached yet. '+text;
      if(live && frame.over && i>now) text='Not reached';
      li.append(name,text);
      if(current) li.setAttribute('aria-current','step');
      return li;
    }));
  }
  function describe(){
    if(!boards) return;
    const b=boards[$('origin').value];
    $('odds').textContent=fresh()?
      'From an empty board the game usually ends well short of the snake. In '+num(rates.games)+' test games, '+
        rates.reached.map(r=>(r.count||'none')+' '+r.text).join(', ')+'. None of these players has filled the snake from an empty board. A larger one has: see Full snakes.':
      'A late board from a planned game, where a program chose the tiles, about '+num(b.distance)+' planned moves from the finish. From boards this far out the players finished '+
        Math.round(1000*b.wins/b.games)/10+'% of '+num(b.games)+' test games. From here on tiles are random.';
    const all=players.slice(fresh()?0:late(b.board));
    $('fullSize').textContent='Downloads '+mb(all[0].bytes)+' to start, then up to '+mb(all.slice(1).reduce((a,p)=>a+p.bytes,0))+
      ' more, each part only when that player is due. '+(fresh()?'Uses about 650 MB of memory.':'Uses about 450 MB of memory.');
  }
  // The first player whose goal this board does not meet yet. The worker decides for itself.
  const paths=Array.from({length:8},(_,k)=>[0,1,2,3,7,6,5,4,8,9,10,11,15,14,13,12].map(p=>{
    let x=p%4,y=p>>2;
    if(k&1) [x,y]=[y,x];
    return (k&2?3-x:x)+4*(k&4?3-y:y);
  }));
  function late(board){
    const mass=board.reduce((a,v)=>a+(v?2**v:0),0);
    const met=g=>g && (g.mass?mass>=g.mass:g.tile?2**Math.max(...board)>=g.tile:
      paths.some(p=>p.slice(0,g.cells).every((c,i)=>board[c]===17-i) && 2**board[p[g.cells]]>=g.next));
    return players.findIndex(p=>!met(p.goal));
  }
  function stop(){
    revision++;
    worker?.terminate();
    worker=null;
    live=skipping=waiting=loading=false;
    frame=next=null;
  }
  function fail(message){
    stop();
    page.pause();
    page.busy(false);
    page.notice(message+' The rest of the site still works.');
    stages();
  }
  function begin(){
    if(!$('fullSeed').reportValidity()) return;
    page.pause();
    if(typeof WebAssembly!=='object' || typeof DecompressionStream==='undefined') return fail('This browser is too old for the full game.');
    // The worker cannot stop halfway through a load, so begin again with a new one.
    if(loading || !worker){
      stop();
      const id=revision;
      worker=new Worker('relay-worker.js');
      worker.onerror=e=>{e.preventDefault();if(id===revision) fail('Could not load the players. '+(e.message||'')+'.');};
      worker.onmessage=({data})=>{if(id===revision) receive(data);};
    }
    live=skipping=false;
    next=null;
    waiting=loading=true;
    page.busy(true);
    const b=boards[$('origin').value];
    worker.postMessage({start:true,game:++game,seed:+$('fullSeed').value,board:fresh()?null:b.board});
  }
  function receive(data){
    if(data.game!==game) return; // left over from the game before
    if(data.error) return fail('Could not load the players. '+data.error);
    if(data.message) return page.notice(data.message);
    if(data.loading){ // the next player's weights are on their way
      loading=live=true;
      page.frame(data.frame);
      return page.busy(true);
    }
    const first=!live || data.frame.moves===0;
    live=true;
    loading=false;
    page.notice('');
    if(data.skipping){
      page.frame(data.frame);
      page.busy(true);
      if(skipping) return worker.postMessage({skip:data.skipping});
      waiting=false;
      return page.busy(false);
    }
    waiting=skipping=false;
    page.frame(data.frame);
    if(next){
      const to=next;
      next=null;
      skip(to);
    }else if(first && !frame.over) page.play();
  }
  function skip(to){
    if(skipping){skipping=false;return;} // stops after the present stretch
    if(!live || loading || frame.over) return;
    page.pause();
    if(waiting){next=to;return;} // after the present step
    skipping=waiting=true;
    page.busy(true);
    worker.postMessage({skip:to});
  }
  function step(steps){
    waiting=true;
    worker.postMessage({steps});
  }
  function draw(s){
    frame=s;
    for(const key of ['score','attempts','undos']) $(key).textContent=num(s[key]);
    const mass=s.board.reduce((a,v)=>a+(v?2**v:0),0),peak=num(2**Math.max(...s.board));
    $('scoreLabel').textContent=live && !fresh()?'Points gained':'Score';
    $('peak').textContent='Peak '+peak;
    $('event').textContent=!live?'Opening board':s.over?
      (s.end==='won'?'Full snake complete':'Game over at move '+num(s.moves)):
      s.moves?'Move '+num(s.moves)+' · '+Flux.directions[s.direction]+(s.retries?' · '+s.retries+(s.retries===1?' retry':' retries')+' → '+2**s.board[s.added]:''):
      fresh()?'Opening board':'Late board, before the first move';
    $('total').value=mass;
    $('totalText').textContent=num(mass)+' of 262,140';
    if(live && s.over) page.notice(s.end==='won'?'The full snake: all 16 cells, 131,072 down to 8 and 4.':
      (s.end==='stuck'?'Too much on the board to finish the snake':'No legal slide left')+', while the '+players[s.stage].title+' was playing. Largest tile '+peak+', tile total '+num(mass)+'.');
    stages();
  }
  function controls(running,pending){
    const active=live && !frame.over && !loading && !skipping;
    $('play').disabled=!active;
    $('play').textContent=running?'Pause':'Play';
    $('step').disabled=!active;
    $('skipPlayer').disabled=$('skipEnd').disabled=!live || frame.over || (loading && !skipping);
    $('skipPlayer').hidden=!!players && live && frame.stage===players.length-1;
    $('skipEnd').textContent=skipping?'Stop skipping':'Skip to the end';
    $('fullStart').disabled=!players;
    $('fullStart').textContent=live?'Restart & play':'Load & play';
    $('status').textContent=live && frame.over?'Finished':loading?'Loading':skipping?'Skipping':running?'Playing':live?'Paused':'Ready';
    $('status').classList.toggle('on',running || skipping);
  }
  async function open(api){
    page=api;
    $('heading').textContent='Full game';
    $('help').textContent='One player opens, and others take over for good as the board reaches the stages they were trained for. Undo takes back only the latest move, to redraw its tile. All of it runs on your device.';
    $('speed').value=500;
    if($('speed').querySelector('[value=auto]')) $('speed').querySelector('[value=auto]').hidden=true;
    if(!$('fullSeed').value) shuffle();
    try{
      if(!players){
        const json=async name=>{const r=await fetch(name);if(!r.ok) throw Error(name+' returned '+r.status);return r.json();};
        const [relay,starts]=await Promise.all([json('relay.json'),json('relay-boards.json')]);
        for(const p of relay.players) if(p.weights) p.bytes=(await json(p.weights)).bytes+wideBytes;
        ({boards,rates}=starts);
        $('origin').replaceChildren(new Option('Empty board','empty'),
          ...boards.map((b,i)=>new Option('Late board · about '+num(Math.round(b.distance/50)*50)+' moves to go',i)));
        players=relay.players;
      }
      describe();
      stages();
      page.busy(false);
    }catch(error){page.notice('Could not load the list of players. '+error.message);}
  }
  function shuffle(){$('fullSeed').value=crypto.getRandomValues(new Uint32Array(1))[0];}
  $('fullShuffle').onclick=shuffle;
  $('fullStart').onclick=begin;
  $('origin').onchange=describe;
  $('skipPlayer').onclick=()=>skip('player');
  $('skipEnd').onclick=()=>skip('end');
  return {open,draw,controls,step,stop,ready:()=>live && !waiting};
})();
