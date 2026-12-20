'use strict';
(()=>{
  const $=id=>document.getElementById(id);
  const num=n=>n.toLocaleString('en-US');
  const recordings={relay:'relay-4010000979',expert:'full-4000000082',random:'full-4000000127'};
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
  let mode,worker,loaded,tape,frame,pending=false,running=false,revision=0,timer,deadline;
  const replay=()=>mode==='watch';
  const relay=()=>replay()?$('record').value==='relay':$('model').value==='relay';
  function controls(){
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
    const peak=Math.max(...s.board),late=peak>=13;
    for(const key of ['score','attempts','undos']) $(key).textContent=num(s[key]);
    $('peak').textContent='Peak '+num(2**peak);
    $('event').textContent=s.over?'Game over':s.moves?'Move '+num(s.moves)+' · '+Flux.directions[s.direction]+
      (s.retries?' · '+s.retries+(s.retries===1?' retry':' retries')+' → '+(2**s.board[s.added]):''):'Opening board';
    $('first').hidden=$('roles').querySelector('b').hidden=!relay();
    $('first').classList.toggle('active',!late);
    $('second').textContent=mode==='gpu'?'GPU student':'Specialist';
    $('second').classList.toggle('active',!relay() || late);
    $('handoff').textContent=relay()?(late?'The specialist took over at 8,192.':'The generalist plays until 8,192.'):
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
    else if(loaded){
      pending=true;
      worker.postMessage(steps<0?{undo:true}:{steps,direction});
    }
  }
  function tick(){
    if(!running) return;
    const rate=+$('speed').value,now=performance.now();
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
    worker?.terminate();
    worker=loaded=tape=null;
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
  async function recording(){
    reset();
    const key=$('record').value,id=revision;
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
      $('provenance').textContent='Seed '+record.source+' · '+(record.policy===7?'Random 90/10 redraws':'Assisted recovery')+' · '+num(record.undos)+' undos';
      for(const rank of [0,13,14,15,16,17]){
        const n=rank===0?0:rank===17?tape.length:tape.first[rank];
        const b=document.createElement('button'),small=document.createElement('span');
        b.textContent=rank===0?'Opening':rank===17?'Finish':num(2**rank);
        small.textContent=rank===13 && relay()?'Handoff':'Move '+num(n);
        b.appendChild(small);
        b.classList.toggle('highlight',rank===16);
        b.onclick=()=>{pause();draw(tape.seek(n));};
        $('jumps').append(b);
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
  function tab(key){
    if(mode===key) return;
    mode=key;
    for(const id of ['watch','live','gpu']) $(id).setAttribute('aria-pressed',String(id===key));
    $('interactive').hidden=replay();
    $('recorded').hidden=$('seek').hidden=!replay();
    $('heading').textContent=replay()?'Expert replay':key==='gpu'?'GPU student':'Live experts';
    $('back').textContent=replay()?'Back':'Undo';
    $('speed').value=replay()?5:key==='gpu'?500:100;
    $('help').textContent=replay()?'Each replay opens one move before 65,536. Press Step to merge, or jump to a milestone. Moves and spawns are recorded.':
      'Use arrow keys or swipe to take over. Undo also works after game over. Changes to settings apply on restart.';
    if(replay()) return recording();
    $('seed').value=featured[key==='gpu'?'compact':'expert'];
    $('model').replaceChildren(...(key==='gpu'?['compact','gpu','neural']:['expert','relay']).map(id=>new Option(models[id][0],id)));
    setup();
    if(key==='gpu') start();
  }
  $('seed').required=true;
  $('seed').oninput=settings;
  $('shuffle').onclick=()=>{$('seed').value=crypto.getRandomValues(new Uint32Array(1))[0];settings();};
  $('play').onclick=play;
  $('back').onclick=()=>{pause();step(-1);};
  $('step').onclick=()=>{pause();step();};
  $('seek').oninput=()=>{if(tape){pause();draw(tape.seek(+$('seek').value));}};
  $('speed').onchange=()=>{deadline=performance.now();};
  $('start').onclick=start;
  $('model').onchange=setup;
  $('search').onchange=$('policy').onchange=settings;
  $('record').onchange=recording;
  const route=()=>tab(['live','gpu'].includes(location.hash.slice(1))?location.hash.slice(1):'watch');
  for(const key of ['watch','live','gpu']) $(key).onclick=()=>{tab(key);location.hash=key;};
  window.addEventListener('hashchange',route);
  function manual(d){
    if(!loaded || replay()) return;
    pause();
    step(1,d);
  }
  window.addEventListener('keydown',e=>{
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
