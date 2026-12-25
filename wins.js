'use strict';
// The "Full snakes" tab: recordings of whole games, from an empty board to the full snake.
// A recording is fetched when its game is opened. win-tape.js reads it.
const Wins=(()=>{
  const $=id=>document.getElementById(id);
  const num=n=>n.toLocaleString('en-US');
  const games=[0,1,3]; // the first three wins of the 500 games
  const still=matchMedia('(prefers-reduced-motion: reduce)');
  const kept=new Map();
  let tape,record,frame,running=false,visit=0,exact=0,last=0,painted=0,tick=0;
  const rate=()=>$('pace').value!=='minute'?+$('pace').value:
    tape.length-exact>40?tape.length/57:12; // the last few merges slowly enough to follow
  function controls(){
    const ready=!!tape;
    $('play').disabled=!ready || frame.over;
    $('play').textContent=running?'Pause':'Play';
    $('back').disabled=!ready || !frame.step;
    $('step').disabled=!ready || frame.over;
    $('nextUndo').disabled=!ready;
    $('status').textContent=!ready?'Loading':frame.over?'Finished':running?'Playing':'Paused';
    $('status').classList.toggle('on',running);
  }
  const drew=s=>Flux.directions[s.direction]+', new '+s.tile;
  function caption(s){
    if(s.over) return 'Full snake at move '+num(s.moves);
    if(s.kind==='start') return 'Opening board';
    if(s.kind==='try') return 'Move '+num(s.moves)+' · '+drew(s)+' · will be undone';
    if(s.kind==='undo') return 'Undo '+(s.retries>1?s.retries+' in a row':'')+' · back to move '+num(s.moves);
    return 'Move '+num(s.moves)+' · '+drew(s)+(s.retries?' after '+s.retries+(s.retries===1?' undo':' undos'):'');
  }
  function show(step,quick=false){
    frame=tape.seek(step);
    // When boards fly past, leave out the pop of the new tile and the undo marks: they would only flicker.
    paintBoard($('board'),quick?{...frame,added:undefined}:frame);
    const mark=quick?'':frame.kind;
    $('board').classList.toggle('undoing',mark==='undo');
    if(mark==='try') $('board').children[frame.added].classList.add('doomed');
    const peak=num(2**Math.max(...frame.board)),tables=frame.player==='tables';
    $('score').textContent=num(frame.score);
    $('attempts').textContent=num(frame.at);
    $('undos').textContent=num(frame.undos);
    $('peak').textContent='Peak '+peak;
    $('event').textContent=caption(frame).replace('  ',' ');
    $('first').classList.toggle('active',tables);
    $('second').classList.toggle('active',!tables);
    $('handoff').textContent=tables?'The tables are playing: little room, and every position worked out in advance.':
      'Anneal is playing: more room, and a player that learned from practice.';
    $('seek').value=frame.step;
    $('back').disabled=!frame.step;
    $('seek').setAttribute('aria-valuetext','Move '+num(frame.moves)+' of '+num(record.moves)+', largest tile '+peak);
    if(frame.over){
      stop();
      $('notice').textContent='The full snake: all 16 cells, 131,072 down to 8 and 4.';
    }else if($('notice').textContent) $('notice').textContent='';
  }
  function stop(){
    running=false;
    cancelAnimationFrame(tick);
  }
  function pause(){stop();show(frame.step);controls();}
  function go(step){
    if(!tape) return;
    stop();
    show(step);
    controls();
  }
  function loop(now){
    if(!running) return;
    const speed=rate();
    exact=Math.min(tape.length,exact+speed*Math.min(.25,(now-last)/1000));
    last=now;
    const step=Math.floor(exact),most=still.matches?3:15; // boards drawn a second at the fast speeds
    if(step!==frame.step && (speed<=25 || step===tape.length || now-painted>=1000/most-4)){
      painted=now;
      show(step,speed>5);
      if(frame.over){show(step);return controls();}
    }
    tick=requestAnimationFrame(loop);
  }
  function play(){
    if(running) return pause();
    if(!tape || frame.over) return;
    running=true;
    exact=frame.step;
    last=performance.now();
    painted=0;
    controls();
    tick=requestAnimationFrame(loop);
  }
  function jump(name,step,note){
    const b=document.createElement('button'),small=document.createElement('span');
    b.textContent=name;
    small.textContent=note;
    b.append(small);
    b.onclick=()=>go(step);
    return b;
  }
  function facts(){
    const anneal={moves:record.moves-record.tables.moves,undos:record.undos-record.tables.undos};
    $('winFacts').textContent='Game '+(record.game+1)+' of '+record.games+' · '+num(record.moves)+' moves · '+num(record.undos)+' undos. The tables made '+
      num(record.tables.moves)+' of the moves with '+num(record.tables.undos)+' undos, anneal '+num(anneal.moves)+' with '+num(anneal.undos)+'.';
    const at=m=>'Move '+num(m.move),name=m=>num(2**m.goal.at(-1));
    $('winFirst').replaceChildren(jump('Opening',0,'Empty but for two tiles'),...tape.marks.slice(0,3).map(m=>jump('First '+name(m),m.step,at(m))));
    $('winAgain').replaceChildren(...tape.marks.slice(3).map(m=>jump(name(m)+' again',m.step,at(m))),
      jump('Last 60 steps',tape.length-60,'The final merges'),jump('Finish',tape.length,at({move:record.moves})));
    $('winAgain').lastChild.classList.add('highlight');
  }
  async function open(game){
    if(!games.includes(game)) game=games.includes(+$('win').value)?+$('win').value:games[0];
    const id=++visit;
    if(record?.game===game && tape) return;
    stop();
    tape=null;
    $('win').value=game;
    $('first').hidden=false;
    $('roles').querySelector('b').hidden=true;
    $('first').textContent='Tables';
    $('second').textContent='Anneal';
    $('scoreLabel').textContent='Score';
    $('winFirst').replaceChildren();
    $('winAgain').replaceChildren();
    $('winFacts').textContent='Loading game…';
    $('notice').textContent='';
    controls();
    try{
      if(!kept.has(game)){
        const r=await fetch('win-'+game+'.json');
        if(!r.ok) throw Error('The server answered '+r.status+'.');
        const data=await r.json();
        kept.set(game,{data,tape:WinTape.open(data)});
      }
      if(id!==visit) return;
      ({data:record,tape}=kept.get(game));
      $('seek').max=tape.length;
      facts();
      go(0);
    }catch(error){
      if(id!==visit) return;
      $('winFacts').textContent='';
      $('notice').textContent='Could not load this game. '+error.message+' Choose it again to retry.';
      $('status').textContent='Not loaded';
    }
  }
  function close(){
    visit++;
    stop();
    tape=null;
    $('board').classList.remove('undoing');
    $('seek').removeAttribute('aria-valuetext');
  }
  $('win').replaceChildren(...games.map((g,i)=>new Option('Win '+(i+1)+' · game '+(g+1)+' of 500',g)));
  $('win').onchange=()=>{
    history.replaceState(null,'','#wins-'+$('win').value);
    open(+$('win').value);
  };
  $('nextUndo').onclick=()=>{
    const step=tape.undone(frame.step);
    if(step===null) $('notice').textContent='There are no more undos in this game.';
    else go(step);
  };
  if(still.matches) $('pace').value='1';
  return {open,close,play,seek:go,step:by=>frame && go(frame.step+by),edge:end=>tape && go(end?tape.length:0)};
})();
