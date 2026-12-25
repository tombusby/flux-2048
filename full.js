'use strict';
// The "Full game" tab: the small full-snake player (six/small) on the visitor's own device.
// It is downloaded only on request. small-worker.js plays, some seconds ahead of what is shown, and reports every draw. This file
// shows them at the chosen speed and plays along with the site's own rules: that gives the score, the milestones and the undone tiles.
// The player holds a route to the full snake: it keeps a new tile only if a route remains (six/safe). Looking for one can take
// seconds; mostly the moves in hand cover that, otherwise the page says what it is waiting for.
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
    anneal:['second','Anneal is playing: it plays when there is most room, or when the others see no good move.'],
    route:['','The route itself: six new tiles in a row left no way on, so it plays the next slide of its route.']
  };
  const names=['sets','joins','doors','back','anneal','route']; // as numbered by the worker
  let info,worker,ready=false,loading=false,share=0,open=false,given=null;
  // GOAL: the move the worker was asked to play to, MADE: the one it has reached. QUEUE: draws the worker has reported, oldest first. BASE: the game as shown so far. UNDO: the other half of a tile shown before it is undone.
  let game=0,base=null,view=null,running=false,over=false,queue=[],undo=null,goal=0,made=0;
  let timer=0,shown=0,owed=0,since=0,from=0,hungry=false,late=false,lateTimer=0,dry=0; // SINCE and FROM: when and at which move it was set going. hungry: something is to be shown and nothing is there; late: and has been for a while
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
    route();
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
        ' '+num(s.moves)+' moves and '+num(s.undos)+' undos'+(base.check?', '+num(s.waits)+' of them to keep a route.':'.');
      $('fullBy').textContent='Moves: '+[part('stored','sets','joins'),part('Tidier','doors'),part('way back','back'),part('anneal','anneal'),'the route itself '+num(s.forced)].join(', ')+
        '. This visit: '+tally.won+' won, '+tally.lost+' lost.';
    }
  }
  const stageKey=()=>game+'/'+(base?.met.length ?? 0)+'/'+over+'/'+ready;

  // What the player holds, or what it is doing while nothing moves.
  function route(){
    if(!open) return;
    const on=ready && base,own=$('origin').value==='own' && given;
    const text=late?(!base?own?'Looking for a route from your board…':'One moment…':base.check?'Looking for a way on…':'Looking for a route from here…'):
      !on?'Holds a route to the finish':view?.over && view.event==='won'?'Route to the finish: done':base.check?'Route to the finish: held':
      view?.over?'Lost without a route':'No route to the finish yet';
    $('route').className=late?'busy':on && base.check?'held':'';
    if($('routeText').textContent!==text) $('routeText').textContent=text; // read aloud, so only when it changes
    $('routeCost').textContent=late?'This can take a few seconds':!on?'':!base.check?view?.over?'':'It may lose from here':
      num(base.waits)+(base.waits===1?' undo':' undos')+' to keep it';
  }

  // Plays the next reported draw with the site's rules. Returns what there is to show of it, or null if nothing is there.
  // EVERY: also a tile that will be undone, and then its undo. Otherwise one whole move.
  function take(every){
    const back=undo;
    undo=null;
    if(every && back) return back;
    const now=()=>({...base.last,given:base.given,board:base.board,score:base.score,moves:base.moves,undos:base.undos,attempts:base.attempts,waits:base.waits});
    for(let c;c=queue[0];){
      let moved=false;
      base.check=c.check;
      while(c.at<c.log.length && !moved){
        const d=c.log[c.at++],cell=d&15,n=Flux.slide({board:base.board,score:base.score,moves:base.moves,bonus:false,charge:0},d>>5&3);
        if(!n || n.board[cell]) throw Error('The player made a slide the rules do not allow.');
        n.board[cell]=(d>>4&1)+1;
        base.attempts++;
        const seen={who:names[c.chose[c.move]],direction:d>>5&3,rank:n.board[cell],added:cell};
        if(d>127){
          const tried={...now(),...seen,kind:'try',board:n.board,score:n.score,moves:n.moves};
          base.undos++;
          base.retries++;
          if(!every) continue;
          undo={...now(),...seen,kind:'undo',added:undefined,retries:base.retries};
          return tried;
        }
        Object.assign(base,{board:n.board,score:n.score,moves:n.moves,waits:base.waits+c.wait[c.move++]});
        while(base.met.length<goals.length && goals[base.met.length].every(r=>n.board.includes(r))) base.met.push(n.moves);
        base.last={...seen,kind:'move',retries:base.retries};
        base.retries=0;
        moved=true;
      }
      if(c.at===c.log.length){
        if(base.board.some((v,i)=>v!==c.board[i])) throw Error('The player and the page show different boards.');
        queue.shift();
        if(c.event==='won') base.met[goals.length]=base.moves;
        if(c.over) return {...now(),over:true,event:c.event,by:c.by,forced:c.forced};
      }
      if(moved) return now();
    }
    return null;
  }
  function finish(){ // the last board of a game is on screen
    fed();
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
    if(data.type==='frame'){ // the answer to start: the opening board
      base={board:data.board,score:0,moves:0,undos:0,attempts:0,retries:0,waits:0,met:[],check:data.check,given:$('origin').value==='own'};
      while(base.met.length<goals.length && goals[base.met.length].every(r=>data.board.includes(r))) base.met.push(0);
      show({...base});
      return controls();
    }
    queue.push({...data,at:0,move:0});
    made=data.over?Infinity:data.moves; // nothing more to wait for
    if(!hungry) return;
    fed(true);
    if(!running) return next();
    clearTimeout(timer);
    timer=setTimeout(beat,Math.max(0,shown+gap()-performance.now()));
  }
  // Nothing there to show: say so if it lasts. The worker's next moves go on from here.
  function starve(){
    if(hungry) return;
    hungry=true;
    dry=performance.now();
    if(!late) lateTimer=setTimeout(note,400);
  }
  // STAY: the note stays for another half second, so that it does not flicker when one search follows another.
  function fed(stay){
    hungry=false;
    if(stay && late) return void (lateTimer ||= setTimeout(note,500));
    clearTimeout(lateTimer);
    lateTimer=0;
    if(late) note();
  }
  function note(){
    const wait=hungry?performance.now()-dry:0;
    late=wait>390;
    lateTimer=hungry && !late?setTimeout(note,400-wait):0;
    route();
  }
  // Has the worker play on until it is about 20 seconds ahead.
  function fill(){
    const lead=slow()?500:Math.max(500,20*Math.min(speed(),2000)),want=(base?.moves ?? 0)+lead;
    if(!over && want-goal>=lead/4){goal=want;post({type:'ahead',moves:goal});}
  }
  function next(){ // the Step button: the next tile or undo
    const s=base && take(true);
    if(!s) return starve();
    show(s);
    if(s.over) return finish();
    fill();
  }
  // Up to 25 a second each move is shown (at 5 or slower each undone tile too), above that 20 boards a second.
  // With reduced motion, three boards a second for anything above 5.
  const calm=()=>still.matches && !slow(),single=()=>speed()<=25 && !calm(),gap=()=>single()?1000/speed():calm()?333:50;
  function beat(){
    timer=0;
    try{advance();}catch(error){fail(error.message);}
  }
  function advance(){
    if(!running) return;
    const now=performance.now();
    let rate=Math.min(speed(),1e5);
    let s=null;
    if(single()) s=base && take(slow());
    else{
      const at=base?.moves ?? 0;
      if(rate===2000 && (now-since)*2>at-from) rate=3000; // a whole game in a minute: catches up after a slow stretch, mostly the opening
      // With less than three seconds in hand it slows down bit by bit, so that a long search is seldom seen as a stop.
      if(rate<1e5) rate=Math.max(25,Math.min(rate,(made-at)/3));
      owed=Math.min(owed+(now-shown)*rate/1000,1.5*rate);
      for(let t;owed>=1 && base && (t=take(false));owed--){
        s=t;
        if(t.over || performance.now()-now>25) break;
      }
    }
    shown=now;
    if(s) show(s,!single());
    if(s?.over) return finish();
    fill();
    if(!s && !queue.length){owed=0;return starve();}
    timer=setTimeout(beat,Math.max(0,shown+gap()-performance.now()));
  }
  function pause(){
    clearTimeout(timer);
    timer=0;
    running=false;
    fed();
    controls();
  }
  function go(){ // plays on at the chosen speed
    clearTimeout(timer);
    fed();
    running=true;
    owed=0;
    since=shown=performance.now();
    from=base?.moves ?? 0;
    controls();
    beat();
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
    try{next();}catch(error){fail(error.message);}
    controls();
  }
  function begin(){
    if(!ready || !$('fullSeed').reportValidity()) return;
    clearTimeout(timer);
    fed();
    queue=[];
    base=undo=null;
    timer=goal=made=0;
    over=running=false;
    $('notice').textContent=$('fullBy').textContent='';
    const own=$('origin').value==='own' && given;
    post({type:'start',game:++game,seed:+$('fullSeed').value,check:true,...(own?{board:given}:{})});
    fill();
    if(own) show({board:given,score:0,moves:0,undos:0,attempts:0,given:true});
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
    fed();
    timer=0;
    queue=[];
    undo=null;
    ready=loading=running=false;
    route();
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
    $('route').hidden=false;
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
    $('watchInstead').hidden=$('route').hidden=true;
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
