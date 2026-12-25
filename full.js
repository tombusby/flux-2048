'use strict';
// The "Full game" tab: the small full-snake player (six/small) on the visitor's own device.
// It is downloaded only on request. small-worker.js plays; this file shows it. The worker reports every draw,
// so the page plays along with the site's own rules: that gives the score, the milestones and the undone tiles.
const FullGame=(()=>{
  const $=id=>document.getElementById(id);
  const num=n=>n.toLocaleString('en-US'),mb=n=>Math.round(n/1e6)+' MB';
  const still=matchMedia('(prefers-reduced-motion: reduce)');
  const goals=[[15],[16],[17],[17,16],[17,16,15],[17,16,15,14],[17,16,15,14,13]];
  const players={ // the worker's names: button here, line below it
    sets:['first','Stored moves: a board it knows, with the best slide worked out in advance.'],
    joins:['first','The large tiles are joining up the row.'],
    doors:['third','Tidier is playing: some room, and it steers towards a board with a stored move.'],
    back:['fourth','Way back: the board is not a stored one, so it looks for a route back to one.'],
    anneal:['second','Anneal is playing: it plays when there is most room, or when the others see no good move.']
  };
  let info,worker,ready=false,loading=false,share=0,open=false,given=null;
  let game=0,base=null,view=null,running=false,over=false;
  // Slow speeds: one move is asked for at a time and shown draw by draw. Fast ones: the worker runs by itself.
  let queue=[],asked=false,hungry=false,free=false,pausing=false,timer=0,latest=null,paint=0,painted=0;
  let tally={won:0,lost:0};
  const speed=()=>$('rate').value==='max'?Infinity:+$('rate').value,slow=()=>speed()<=5;
  const post=m=>worker.postMessage(m);

  function controls(){
    if(!open) return;
    const p=$('play');
    p.disabled=!info || loading;
    p.textContent=loading?'Loading '+Math.floor(100*share)+'%':!ready?(info?'Load player · '+mb(info.bytes):'Load player'):over?'Another game':running?'Pause':'Play';
    $('step').disabled=!ready || over;
    $('fullStart').disabled=!ready;
    $('fullStop').hidden=$('fullBar').hidden=!loading;
    $('fullBar').value=share;
    $('status').textContent=loading?'Loading':!ready?'Not loaded':over?'Finished':running?'Playing':'Paused';
    $('status').classList.toggle('on',running);
  }
  function describe(){
    $('fullSize').textContent=!info?'':ready?'Loaded. It stays in memory until you close this page.':
      'The player is one file of '+mb(info.bytes)+'. Nothing is downloaded until you press Load. Unpacking then takes '+
      (info.seconds>=30?'about a minute':'about '+info.seconds+' seconds')+' on a PC, longer on a phone. It needs about '+info.peak+' MB of free memory for that and '+info.memory+' MB while playing.';
  }
  function stages(){
    const names=goals.map((g,i)=>(i<3?'First ':'')+num(2**g.at(-1))+(i<3?'':' again')).concat('Full snake');
    const met=base?.met ?? [];
    $('stages').replaceChildren(...names.map((name,i)=>{
      const li=document.createElement('li'),b=document.createElement('b');
      const done=met[i]!=null,ended=over && !done && i===met.length;
      li.className=done?'done':ended?'ended':ready && base && i===met.length?'now':'ahead';
      b.textContent=name;
      li.append(b,done?(met[i]?'Move '+num(met[i]):'There from the start'):ended?'Lost before this':'');
      if(li.className==='now') li.setAttribute('aria-current','step');
      return li;
    }));
  }
  const drew=s=>Flux.directions[s.direction]+', new '+2**s.rank;
  function caption(s){
    if(s.over) return s.event==='won'?'Full snake at move '+num(s.moves):'Lost at move '+num(s.moves)+(s.event==='stuck'?' · board too full to finish':' · no slide left');
    if(!s.kind) return s.given?'Your board':'Opening board';
    if(s.kind==='try') return 'Move '+num(s.moves)+' · '+drew(s)+' · will be undone';
    if(s.kind==='undo') return 'Undo'+(s.retries>1?' '+s.retries+' in a row':'')+' · back to move '+num(s.moves);
    return 'Move '+num(s.moves)+' · '+drew(s)+(s.retries?' after '+s.retries+(s.retries===1?' undo':' undos'):'');
  }
  function show(s,quick=false){
    view=s;
    if(!open) return;
    paintBoard($('board'),quick?{board:s.board}:s);
    $('board').classList.toggle('undoing',!quick && s.kind==='undo');
    if(!quick && s.kind==='try') $('board').children[s.added].classList.add('doomed');
    const mass=s.board.reduce((a,v)=>a+(v?2**v:0),0),peak=num(2**Math.max(...s.board));
    $('scoreLabel').textContent=s.given?'Points gained':'Score';
    $('score').textContent=num(s.score);
    $('attempts').textContent=num(s.attempts);
    $('undos').textContent=num(s.undos);
    $('peak').textContent='Peak '+peak;
    $('event').textContent=caption(s);
    $('total').value=mass;
    $('totalText').textContent=num(mass)+' of 262,140';
    const who=players[s.who];
    for(const id of ['first','second','third','fourth']) $(id).classList.toggle('active',!!who && id===who[0]);
    $('handoff').textContent=who?who[1]:ready?'Ready to play.':'Load the player to start.';
    if($('stages').childElementCount!==goals.length+1 || $('stages').dataset.key!==stageKey()){
      $('stages').dataset.key=stageKey();
      stages();
    }
    if(s.over){
      const by=s.by,part=(name,...ids)=>name+' '+num(ids.reduce((a,i)=>a+by[i].moves,0));
      $('notice').textContent=(s.event==='won'?'The full snake: all 16 cells, 131,072 down to 8 and 4.':
        (s.event==='stuck'?'Lost: too much on the board to finish the snake.':'Lost: no slide left.')+' Largest tile '+peak+', tile total '+num(mass)+'.')+
        ' '+num(s.undos)+' undos in '+num(s.moves)+' moves.';
      $('fullBy').textContent='Moves: '+[part('stored','sets','joins'),part('Tidier','doors'),part('way back','back'),part('anneal','anneal')].join(', ')+
        '. This visit: '+tally.won+' won, '+tally.lost+' lost.';
    }
  }
  const stageKey=()=>game+'/'+(base?.met.length ?? 0)+'/'+over+'/'+ready;

  // Plays the reported draws with the site's rules. Returns what there is to show of them, one entry a draw or undo.
  function follow(data,all){
    const out=[];
    for(const d of data.draws){
      const n=Flux.slide({board:base.board,score:base.score,moves:base.moves,bonus:false,charge:0},d.direction);
      if(!n || n.board[d.cell]) throw Error('The player made a slide the rules do not allow.');
      n.board[d.cell]=d.rank;
      base.attempts++;
      const seen={who:data.who,given:base.given,direction:d.direction,rank:d.rank,added:d.cell};
      if(d.undone){
        base.retries++;
        if(all) out.push({...seen,kind:'try',board:n.board,score:n.score,moves:n.moves,undos:base.undos,attempts:base.attempts,retries:base.retries});
        base.undos++;
        if(all) out.push({...seen,kind:'undo',added:undefined,board:base.board,score:base.score,moves:base.moves,undos:base.undos,attempts:base.attempts,retries:base.retries});
        continue;
      }
      Object.assign(base,{board:n.board,score:n.score,moves:n.moves});
      while(base.met.length<goals.length && goals[base.met.length].every(r=>n.board.includes(r))) base.met.push(n.moves);
      base.last={...seen,kind:'move',retries:base.retries};
      base.retries=0;
    }
    if(base.board.some((v,i)=>v!==data.board[i])) throw Error('The player and the page show different boards.');
    if(data.event==='won') base.met[goals.length]=base.moves;
    out.push({...base.last,who:base.last?data.who:undefined,given:base.given,board:base.board,score:base.score,moves:base.moves,undos:base.undos,
      attempts:base.attempts,over:data.over,event:data.event,by:data.by});
    return out;
  }
  function finish(){ // the last board of a game is on screen
    over=true;
    running=false;
    tally[view.event==='won'?'won':'lost']++;
    show(view);
    controls();
  }
  function receive(data){
    if(data.type==='progress'){
      share=.2*data.received/data.bytes+.8*data.unpacked/data.bytes;
      if(open) $('fullText').textContent=data.received<data.bytes?'Downloading: '+(data.received/1e6).toFixed(1)+' of '+mb(data.bytes):
        'Unpacking: '+Math.floor(100*data.unpacked/data.bytes)+'%. You can look at another tab of this page meanwhile.';
      return controls();
    }
    if(data.type==='error') return fail(data.message);
    if(data.type==='ready'){
      loading=false;
      ready=true;
      $('fullText').textContent='';
      describe();
      return begin();
    }
    if(data.game!==game) return;
    if(!base){ // the answer to start: the opening board
      base={board:data.board,score:0,moves:0,undos:0,attempts:0,retries:0,met:[],given:$('origin').value==='own'};
      while(base.met.length<goals.length && goals[base.met.length].every(r=>data.board.includes(r))) base.met.push(0);
      show({...base,over:data.over,event:data.event,by:data.by});
      if(data.over) finish();
      return controls();
    }
    const steps=asked && data.speed===0 && !pausing,states=follow(data,steps),end=states.at(-1);
    if(steps){
      asked=false;
      queue.push(...states);
      if(hungry){hungry=false;next();}
      return;
    }
    if(data.speed===0 && pausing) pausing=false;
    latest=end;
    if(end.over || !running || !free) return flush();
    if(!paint) paint=requestAnimationFrame(draw);
  }
  function draw(now){
    paint=0;
    if(!latest) return;
    const most=still.matches && speed()>5?3:speed()>25?20:60; // boards drawn a second
    if(now-painted<1000/most-4) return void (paint=requestAnimationFrame(draw));
    painted=now;
    const s=latest;
    latest=null;
    show(s,speed()>25);
  }
  function flush(){ // shows the newest board at once
    cancelAnimationFrame(paint);
    paint=0;
    const s=latest;
    latest=null;
    if(s){
      show(s);
      if(s.over && !over) return finish();
    }
    if(running && !free && !pausing && !timer) beat();
    controls();
  }
  function ask(){
    if(asked || over || pausing) return;
    asked=true;
    post({type:'step',moves:1});
  }
  function next(){ // slow speeds and the Step button: the next draw or undo
    if(!queue.length){hungry=true;return ask();}
    const s=queue.shift();
    show(s);
    if(s.over) return finish();
    if(!queue.length) ask(); // have the next move ready
  }
  function beat(){
    timer=0;
    if(!running || free) return;
    next();
    if(running) timer=setTimeout(beat,1000/speed());
  }
  function halt(){
    clearTimeout(timer);
    timer=0;
    hungry=false;
    if(free){
      free=false;
      if(!over){pausing=true;post({type:'run',speed:0});}
    }
  }
  function go(){ // plays on at the chosen speed
    halt();
    running=true;
    if(slow()) {if(!pausing) beat();}
    else{
      const last=queue.at(-1);
      queue=[];
      if(last){show(last);if(last.over) return finish();}
      asked=false; // a move still on its way is shown like any other
      free=true;
      post({type:'run',speed:speed()});
    }
    controls();
  }
  function pause(){
    running=false;
    halt();
    controls();
  }
  function play(){
    if(loading || !info) return;
    if(!ready) return load();
    if(over){shuffle();return begin();}
    if(running) pause(); else go();
  }
  function step(by){
    if(!ready || over || by<0) return;
    if(running) return pause();
    if(pausing) return;
    next();
    controls();
  }
  function begin(){
    if(!ready || !$('fullSeed').reportValidity()) return;
    clearTimeout(timer);
    cancelAnimationFrame(paint);
    timer=paint=0;
    queue=[];
    base=latest=null;
    over=running=asked=hungry=free=pausing=false;
    $('notice').textContent=$('fullBy').textContent='';
    const own=$('origin').value==='own' && given;
    post({type:'start',game:++game,seed:+$('fullSeed').value,draws:true,...(own?{board:given}:{})});
    if(open) go(); else controls();
  }
  function load(){
    worker?.terminate();
    loading=true;
    share=0;
    $('notice').textContent='';
    $('watchInstead').hidden=true;
    $('fullText').textContent='Starting the download…';
    const v='?v='+info.version,w=worker=new Worker('small-worker.js'+v);
    w.onmessage=({data})=>{
      if(w!==worker) return;
      try{receive(data);}catch(error){fail(error.message);}
    };
    w.onerror=e=>{e.preventDefault();if(w===worker) fail(e.message||'');};
    post({type:'load',wasm:'small.wasm'+v,weights:'small.bin'+v,bytes:info.bytes});
    controls();
  }
  function drop(){
    worker?.terminate();
    worker=null;
    clearTimeout(timer);
    cancelAnimationFrame(paint);
    timer=paint=0;
    queue=[];
    latest=null;
    ready=loading=running=asked=hungry=free=pausing=false;
    $('fullText').textContent='';
    describe();
  }
  function fail(message){
    const was=loading;
    drop();
    // A module that runs out of memory only says "unreachable" or the like.
    const memory=/memory|unreachable|allocation|grow/i.test(message);
    $('notice').textContent=(was?'The player could not be loaded. ':'The player stopped. ')+
      (memory?'This device probably has too little free memory: it needs about '+info.peak+' MB. Closing other tabs may help.':
        /fetch|network|returned|complete/i.test(message)?'The download did not finish. Check your connection and try again.':message)+
      ' You can also watch recorded games instead.';
    $('watchInstead').hidden=false;
    controls();
  }
  function shuffle(){$('fullSeed').value=crypto.getRandomValues(new Uint32Array(1))[0];}
  // BOARD: 16 letters or digits, the ranks of a board from the classic game.
  function read(board){
    if(!/^[0-9a-h]{16}$/i.test(board ?? '')) return null;
    const b=Array.from(board,c=>parseInt(c,18));
    return b.some(Boolean)?b:null;
  }
  async function enter(board){
    open=true;
    const own=read(board);
    if(own) given=own;
    $('originBox').hidden=!given;
    if(own) $('origin').value='own';
    $('heading').textContent='Full game';
    $('help').textContent='Space plays and pauses, the right arrow shows the next step. At 5 steps a second or slower you see every undo.';
    $('first').hidden=$('third').hidden=$('fourth').hidden=false;
    $('roles').querySelector('b').hidden=true;
    $('first').textContent='Stored';
    $('second').textContent='Anneal';
    if(!$('fullSeed').value) shuffle();
    if(own && ready) return begin();
    const fresh=!view || own;
    show(fresh?{board:own ?? Flux.start(Math.random,false).board,score:0,moves:0,undos:0,attempts:0,given:!!own}:view);
    controls();
    describe();
    if(info) return;
    try{
      const r=await fetch('small.json');
      if(!r.ok) throw Error();
      info=await r.json();
    }catch{
      if(!open) return;
      $('notice').textContent='Could not find the player. Reload the page to try again, or watch recorded games instead.';
      $('watchInstead').hidden=false;
    }
    if(!open) return;
    describe();
    controls();
  }
  function leave(){
    if(!open) return;
    if(running) pause();
    open=false;
    $('watchInstead').hidden=true;
    $('board').classList.remove('undoing');
    $('fourth').hidden=$('third').hidden=true;
  }
  $('fullShuffle').onclick=shuffle;
  $('fullStart').onclick=begin;
  $('fullStop').onclick=()=>{drop();controls();};
  $('rate').onchange=()=>{if(running) go();};
  if(still.matches) $('rate').value='5';
  return {open:enter,close:leave,play,step,edge(){},ready:()=>ready};
})();
