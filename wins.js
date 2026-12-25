'use strict';
// The "Full snakes" tab: recordings of whole games, from an empty board to the full snake.
// A recording is fetched when its game is opened. win-tape.js reads it.
const Wins=(()=>{
  const $=id=>document.getElementById(id);
  const num=n=>n.toLocaleString('en-US');
  // The first three wins of the present player, by game number, and the first win of the one before it.
  const games={'door-0':['Win 1 · game 1 of 300'],'door-2':['Win 2 · game 3 of 300'],'door-3':['Win 3 · game 4 of 300'],
    '0':['Game 1 of 500']};
  const first='door-0',earlier='0';
  const players={ // button, line below it
    tables:['first','The tables are playing: little room, and every position worked out in advance.'],
    values:['third','Tidier is playing: some room, and it steers towards a board the tables can take over.'],
    anneal:['second','Anneal is playing: it plays when there is most room, or when the others see no good move.']
  };
  const still=matchMedia('(prefers-reduced-motion: reduce)');
  const kept=new Map();
  let tape,record,shown,frame,running=false,visit=0,exact=0,last=0,painted=0,tick=0;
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
    const peak=num(2**Math.max(...frame.board)),who=players[frame.player];
    $('score').textContent=num(frame.score);
    $('attempts').textContent=num(frame.at);
    $('undos').textContent=num(frame.undos);
    $('peak').textContent='Peak '+peak;
    $('event').textContent=caption(frame).replace('  ',' ');
    for(const [id] of Object.values(players)) $(id).classList.toggle('active',id===who[0]);
    $('handoff').textContent=who[1];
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
    const made=record.made ?? {tables:record.tables,
      anneal:{moves:record.moves-record.tables.moves,undos:record.undos-record.tables.undos}};
    const part=(name,p)=>name+' '+num(p.moves)+' with '+num(p.undos);
    $('winFacts').textContent='Game '+(record.game+1)+' of '+record.games+' · '+num(record.moves)+' moves · '+num(record.undos)+' undos. The tables made '+
      num(made.tables.moves)+' of the moves with '+num(made.tables.undos)+' undos, '+(made.values?part('Tidier',made.values)+', ':'')+part('anneal',made.anneal)+'.';
    const at=m=>'Move '+num(m.move),name=m=>num(2**m.goal.at(-1));
    $('winFirst').replaceChildren(jump('Opening',0,'Empty but for two tiles'),...tape.marks.slice(0,3).map(m=>jump('First '+name(m),m.step,at(m))));
    $('winAgain').replaceChildren(...tape.marks.slice(3).map(m=>jump(name(m)+' again',m.step,at(m))),
      jump('Last 60 steps',tape.length-60,'The final merges'),jump('Finish',tape.length,at({move:record.moves})));
    $('winAgain').lastChild.classList.add('highlight');
  }
  async function open(game){
    if(/^\d+$/.test(game)) game=earlier; // links to the other two early recordings lead to the one that stayed
    if(!games[game]) game=$('win').value||first;
    const id=++visit;
    if(shown===game && tape) return;
    shown=game;
    stop();
    tape=null;
    $('win').value=game;
    $('first').hidden=false;
    $('roles').querySelector('b').hidden=true;
    $('first').textContent='Tables';
    $('second').textContent='Anneal';
    $('third').hidden=game===earlier;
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
    $('third').hidden=true;
    $('seek').removeAttribute('aria-valuetext');
  }
  for(const [label,keys] of [['Present player, wins 91%',Object.keys(games).filter(k=>k!==earlier)],['Earlier player, wins 59%',[earlier]]]){
    const group=document.createElement('optgroup');
    group.label=label;
    group.append(...keys.map(k=>new Option(games[k][0]+(k===earlier?' · earlier player':''),k)));
    $('win').append(group);
  }
  $('win').value=first;
  $('win').onchange=()=>{
    history.replaceState(null,'','#wins-'+$('win').value);
    open($('win').value);
  };
  $('nextUndo').onclick=()=>{
    const step=tape.undone(frame.step);
    if(step===null) $('notice').textContent='There are no more undos in this game.';
    else go(step);
  };
  if(still.matches) $('pace').value='1';
  return {open,close,play,seek:go,step:by=>frame && go(frame.step+by),edge:end=>tape && go(end?tape.length:0)};
})();
