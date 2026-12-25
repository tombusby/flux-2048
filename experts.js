'use strict';
(()=>{
  const $=id=>document.getElementById(id);
  const num=n=>n.toLocaleString('en-US');
  const recordings={relay:'relay-4010000979',expert:'full-4000000082',random:'full-4000000127',
    far:'snake-far',drift:'snake-drift',loss:'snake-loss'};
  // Two players finishing the full snake from a late board. Links go to #snake and so on.
  const links={snake:'far','snake-drift':'drift','snake-loss':'loss'};
  // Cells in the zigzag order of the finished board, under all eight symmetries.
  const zigzag=[0,1,2,3,7,6,5,4,8,9,10,11,15,14,13,12];
  const paths=Array.from({length:8},(_,k)=>zigzag.map(p=>{
    let x=p%4,y=p>>2;
    if(k&1) [x,y]=[y,x];
    return (k&2?3-x:x)+4*(k&4?3-y:y);
  }));
  // How many tiles from 131,072 down are in their final place.
  const placed=b=>Math.max(...paths.map(p=>{
    const n=p.findIndex((c,i)=>b[c]!==17-i);
    return n<0?16:n;
  }));
  const models={
    relay:['Switch at 8,192','Both six-cell players · up to 394 MB on first load.'],
    expert:['Specialist from opening','Trained on GPU with a survival bonus, then settled in small steps · up to 229 MB on first load.'],
    compact:['Compact · 4.94 MB','Five-cell table with selected six-cell patterns, taught by the specialist and improved by its own games.'],
    gpu:['Neural + table · 3.84 MB','128 units · half-strength five-cell table · epoch 8.'],
    neural:['Neural only · 149 kB','128 units · epoch 4.']
  };
  // Empty cells after a slide that trigger lookahead, and the weight on its
  // estimate. The specialist and compact player were tested at five and half.
  const tuned=()=>['expert','compact'].includes($('model').value);
  const holes=()=>tuned()?5:3,mix=()=>tuned()?.5:1;
  const featured={expert:1500000037,compact:4294900463};
  const watchHelp='Each replay opens one move before 65,536. Press Step to merge, or jump to a milestone. Moves and spawns are recorded.';
  const whole=()=>mode==='full',won=()=>mode==='wins';
  let mode,worker,loaded,tape,late=null,frame,pending=false,running=false,revision=0,timer,deadline;
  const replay=()=>mode==='watch';
  const relay=()=>replay()?$('record').value==='relay':$('model').value==='relay';
  function controls(){
    if(whole()) return FullGame.controls(running,pending);
    const active=!!frame && (replay()?!!tape:!!loaded);
    $('play').disabled=!active || frame.over;
    $('play').textContent=running?'Pause':'Play';
    $('back').disabled=!active || (replay()?!frame.moves:!frame.canUndo);
    $('step').disabled=!active || frame.over;
    $('status').textContent=!active?(pending?'Loading':'Ready'):frame.over?'Finished':running?'Playing':'Paused';
    $('status').classList.toggle('on',running);
  }
  function draw(s){
    frame=s;
    paintBoard($('board'),s);
    if(whole()){
      if(s.over) running=false;
      FullGame.draw(s);
      return controls();
    }
    const peak=Math.max(...s.board),switched=late?s.moves>=late.handover:peak>=13;
    for(const key of ['score','attempts','undos']) $(key).textContent=num(s[key]);
    $('peak').textContent='Peak '+num(2**peak);
    $('event').textContent=s.over?'Game over':s.moves?'Move '+num(s.moves)+' · '+Flux.directions[s.direction]+
      (s.retries?' · '+s.retries+(s.retries===1?' retry':' retries')+' → '+(2**s.board[s.added]):''):'Opening board';
    if(late){
      const cells=placed(s.board);
      $('peak').textContent=cells+' of 16 in place';
      if(!s.moves) $('event').textContent='Late board, before the first move';
      if(s.over) $('event').textContent=late.result==='win'?'Full snake complete':'Game over · no legal slide left';
    }
    $('scoreLabel').textContent=late?'Points gained':'Score';
    $('first').hidden=$('roles').querySelector('b').hidden=!relay() && !late;
    $('first').classList.toggle('active',!switched);
    $('first').textContent=late?'Approach player':'Generalist';
    $('second').textContent=late?'Finisher':mode==='gpu'?'GPU student':'Specialist';
    $('second').classList.toggle('active',late?switched:!relay() || switched);
    $('handoff').textContent=late?(switched?'The finisher took over at move '+num(late.handover)+'.':
      'The approach player hands over at move '+num(late.handover)+', once the seven largest tiles are in place with 128 or more next.'):relay()?(switched?'The specialist took over at 8,192.':'The generalist plays until 8,192.'):
      mode==='gpu'?'Distilled from the specialist. Plays on your device.':'The specialist plays from the opening.';
    if(replay()) $('seek').value=s.moves;
    if(s.over) running=false;
    controls();
  }
  function pause(){
    running=false;
    clearTimeout(timer);
    controls();
  }
  function step(steps=1,direction){
    if(pending || !frame) return;
    if(replay()) draw(tape.seek(frame.moves+steps));
    else if(whole()){
      if(!FullGame.ready() || steps<0) return;
      pending=true;
      FullGame.step(steps);
    }else if(loaded){
      pending=true;
      worker.postMessage(steps<0?{undo:true}:{steps,direction});
    }
  }
  // Slow finish: brisk to begin with, then slow enough to follow the last merges.
  const pace=()=>$('speed').value==='auto'?(tape.length-frame.moves>60?25:5):+$('speed').value;
  function tick(){
    if(!running) return;
    const rate=pace(),now=performance.now();
    if(!pending && now>=deadline){
      const count=Math.max(1,Math.round(rate/40));
      step(count);
      deadline=now+1000*count/rate;
    }
    if(running) timer=setTimeout(tick,Math.min(25,Math.max(4,deadline-performance.now())));
  }
  function play(){
    if(running) return pause();
    if($('play').disabled) return;
    running=true;
    controls();
    deadline=performance.now();
    tick();
  }
  function reset(){
    revision++;
    pause();
    FullGame.stop();
    Wins.close();
    worker?.terminate();
    worker=loaded=tape=late=null;
    pending=false;
    $('notice').textContent='';
    draw({...Flux.start(Summit.random(+$('seed').value),false),attempts:0,undos:0});
  }
  function fail(message){
    pending=false;
    pause();
    worker?.terminate();
    worker=loaded=null;
    $('notice').textContent='Could not load this player. '+message+' Try again or choose a smaller player.';
    $('start').disabled=false;
    controls();
  }
  function jump(name,n,note='Move '+num(n)){
    const b=document.createElement('button'),small=document.createElement('span');
    b.textContent=name;
    small.textContent=note;
    b.appendChild(small);
    b.onclick=()=>{pause();draw(tape.seek(n));};
    $('jumps').append(b);
    return b;
  }
  function snakeGame(record){
    late=record;
    const won=record.result==='win',left=262140-tape.seek(0).board.reduce((a,v)=>a+(v?2**v:0),0);
    // Random tiles add 2.2 a move on average.
    const togo=num(Math.round(left/22)*10);
    $('provenance').textContent='Seed '+record.source+' · '+num(record.keptMoves)+' moves · '+num(record.undos)+' undos · '+(won?'won':'lost');
    $('about').textContent='A recording, not a player you can run. It starts from a late board, not an empty one. The board comes from '+
      (record.group==='drift'?'a planned game (a program chose its tiles), then 40 turns with random tiles':'a planned game, where a program chose the tiles')+
      '. About '+togo+' moves remained. From there tiles are random, and only the latest move can be undone, to redraw its tile, sometimes several times in a row. '+
      'Over all the late boards tested, these two players finish about half their games: 49.6% from planned boards and 44.8% after 40 random turns. '+
      'From this board they won '+record.boardWins+' of '+record.boardGames+'. '+
      'They can’t be played on the site. For wins from an empty board, by a larger player, see Full snakes.';
    $('about').hidden=false;
    jump('Start',0,'Late board');
    jump('Handover',record.handover);
    jump('Last 60 moves',tape.length-60);
    jump(won?'Finish':'Game over',tape.length).classList.add('highlight');
    draw(tape.seek(0));
  }
  async function recording(){
    reset();
    const key=$('record').value,id=revision,snake=Object.values(links).includes(key);
    const auto=$('speed').querySelector('[value=auto]');
    auto.hidden=auto.disabled=!snake;
    if(snake) $('speed').value='auto';
    else if(!+$('speed').value) $('speed').value=5;
    $('about').hidden=true;
    $('help').textContent=snake?'Press Play. The last 60 moves run slowly unless you choose a speed. Moves, spawns and undos are recorded.':watchHelp;
    $('jumps').replaceChildren();
    $('provenance').textContent='Loading game…';
    pending=true;
    controls();
    try{
      const record=await (await fetch(recordings[key]+'.json')).json();
      if(id!==revision) return;
      tape=Summit.tape(record);
      pending=false;
      $('seek').max=tape.length;
      if(record.late) return snakeGame(record);
      $('provenance').textContent='Seed '+record.source+' · '+(record.policy===7?'Random 90/10 redraws':'Assisted recovery')+' · '+num(record.undos)+' undos';
      for(const rank of [0,13,14,15,16,17]){
        const n=rank===0?0:rank===17?tape.length:tape.first[rank];
        jump(rank===0?'Opening':rank===17?'Finish':num(2**rank),n,rank===13 && relay()?'Handoff':undefined)
          .classList.toggle('highlight',rank===16);
      }
      draw(tape.seek(tape.first[16]-1));
    }catch(error){if(id===revision) fail(error.message);}
  }
  function setup(){
    reset();
    const name=$('model').value;
    $('searchBox').hidden=name==='gpu' || name==='neural';
    $('search').checked=tuned();
    settings();
    $('start').disabled=false;
    $('start').textContent=mode==='gpu'?'Run student':'Load & play';
  }
  function settings(){
    const name=$('model').value;
    $('search').disabled=$('policy').value==='0';
    const search=$('search').checked && !$('search').disabled;
    $('size').textContent=models[name][1]+(search?' With '+(holes()===5?'five':'three')+' or fewer holes after a possible slide, the AI checks each spawn and the best reply'+(mix()<1?', then averages that with its direct estimate.':'.'):'');
    const seed=+$('seed').value;
    const showcase=featured[name]===seed && search;
    $('featured').textContent=showcase && $('policy').value==='3'?
      'Selected 65,536 run. Try Turbo to see the finish, or choose Random for a fresh game.':
      name==='compact' && $('policy').value==='0'?
      'This player was trained with recovery on and usually loses early without it.':'';
  }
  function start(){
    if(!$('seed').reportValidity()) return;
    pause();
    const key=$('model').value;
    if(!worker){
      worker=new Worker('pilot-worker.js');
      const id=revision;
      worker.onerror=e=>{if(id===revision) fail(e.message);};
      worker.onmessage=({data})=>{
        if(id!==revision) return;
        if(data.error) return fail(data.error);
        if(data.message){$('notice').textContent=data.message;return;}
        pending=false;
        const first=!data.frame.attempts;
        loaded=key;
        $('start').disabled=false;
        $('start').textContent='Restart & play';
        $('notice').textContent='';
        draw(data.frame);
        if(first) play();
      };
    }
    loaded=null;
    pending=true;
    $('start').disabled=true;
    controls();
    const limit=$('search').checked && !$('search').disabled?holes():0;
    worker.postMessage({start:true,player:key,seed:+$('seed').value,policy:+$('policy').value,limit,mix:mix()});
  }
  function tab(key,game){
    if(mode===key) return;
    mode=key;
    for(const id of ['full','wins','watch','live','gpu']) $(id).setAttribute('aria-pressed',String(id===key));
    $('interactive').hidden=replay() || whole() || won();
    $('winning').hidden=$('winNotes').hidden=$('pace').hidden=!won();
    $('speed').hidden=won();
    document.body.classList.toggle('winsTab',won());
    $('relay').hidden=!whole();
    $('roles').hidden=$('handoff').hidden=$('back').hidden=whole();
    $('recorded').hidden=!replay();
    $('seek').hidden=!replay() && !won();
    $('heading').textContent=replay()?'Expert replay':key==='gpu'?'GPU student':'Live experts';
    $('back').textContent=replay() || won()?'Back':'Undo';
    $('speed').value=replay()?5:key==='gpu'?500:100;
    $('help').textContent=replay()?watchHelp:
      'Use arrow keys or swipe to take over. Undo also works after game over. Changes to settings apply on restart.';
    if(replay()) return recording();
    if(won()){
      reset();
      $('heading').textContent='Full snakes';
      $('help').textContent='Space plays and pauses, the left and right arrows step, Home and End go to the start and the finish.';
      return Wins.open(game);
    }
    if(whole()){
      reset();
      return FullGame.open({
        frame:s=>{pending=false;draw(s);},
        play:()=>{if(!running) play();},
        pause,
        busy:value=>{pending=value;controls();},
        notice:text=>{$('notice').textContent=text;}
      });
    }
    $('seed').value=featured[key==='gpu'?'compact':'expert'];
    $('model').replaceChildren(...(key==='gpu'?['compact','gpu','neural']:['expert','relay']).map(id=>new Option(models[id][0],id)));
    setup();
    if(key==='gpu') start();
  }
  $('seed').required=true;
  $('seed').oninput=settings;
  $('shuffle').onclick=()=>{$('seed').value=crypto.getRandomValues(new Uint32Array(1))[0];settings();};
  $('play').onclick=()=>won()?Wins.play():play();
  $('back').onclick=()=>{if(won()) return Wins.step(-1);pause();step(-1);};
  $('step').onclick=()=>{if(won()) return Wins.step(1);pause();step();};
  $('seek').oninput=()=>{if(won()) Wins.seek(+$('seek').value);else if(tape){pause();draw(tape.seek(+$('seek').value));}};
  $('speed').onchange=()=>{deadline=performance.now();};
  $('start').onclick=start;
  $('model').onchange=setup;
  $('search').onchange=$('policy').onchange=settings;
  $('record').onchange=recording;
  function route(){
    const key=location.hash.slice(1),win=/^wins(?:-([\w-]+))?$/.exec(key);
    if(win || !key || !links[key] && !['full','watch','live','gpu'].includes(key)){ // #wins-door-2 opens win-door-2.json
      const game=win?.[1];
      if(!won()) tab('wins',game);
      else if(game!==undefined) Wins.open(game);
      return;
    }
    if(!links[key]) return tab(key);
    $('record').value=links[key];
    if(mode==='watch') recording();
    else tab('watch');
  }
  for(const key of ['full','wins','watch','live','gpu']) $(key).onclick=()=>{tab(key);location.hash=key==='wins'?'wins-'+$('win').value:key;};
  window.addEventListener('hashchange',route);
  function manual(d){
    if(!loaded || replay()) return;
    pause();
    step(1,d);
  }
  window.addEventListener('keydown',e=>{
    if(won()){
      if(e.ctrlKey || e.metaKey || e.altKey || e.target.matches('select')) return;
      const bar=e.target===$('seek'); // the slider handles its own arrows, Home and End
      if(e.code==='Space' && (!e.target.matches('button,a') || e.target===$('wins'))){e.preventDefault();Wins.play();}
      else if(!bar && (e.key==='ArrowRight' || e.key==='ArrowLeft')){e.preventDefault();Wins.step(e.key==='ArrowRight'?1:-1);}
      else if(!bar && (e.key==='Home' || e.key==='End')){e.preventDefault();Wins.edge(e.key==='End');}
      return;
    }
    if(e.target.matches('input,select') || e.ctrlKey || e.metaKey || e.altKey) return;
    if(e.code==='Space' && !e.target.matches('button')){e.preventDefault();play();}
    const d=['ArrowUp','ArrowRight','ArrowDown','ArrowLeft'].indexOf(e.key);
    if(d<0) return;
    if(replay() && (d===1 || d===3)){e.preventDefault();pause();step(d===1?1:-1);}
    else if(loaded){e.preventDefault();manual(d);}
  });
  let pointer;
  $('board').onpointerdown=e=>{pointer=[e.clientX,e.clientY];$('board').setPointerCapture(e.pointerId);};
  $('board').onpointerup=e=>{
    if(!pointer) return;
    const x=e.clientX-pointer[0],y=e.clientY-pointer[1];
    pointer=null;
    if(Math.max(Math.abs(x),Math.abs(y))>22) manual(Math.abs(x)>Math.abs(y)?(x>0?1:3):(y>0?2:0));
  };
  route();
})();
