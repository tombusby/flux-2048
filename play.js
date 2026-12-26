'use strict';
// The game for people. Kept in this browser between visits.
(()=>{
  const $=id=>document.getElementById(id),num=n=>n.toLocaleString('en-US');
  const goal='17,16,15,14,13,12,11,10,9,8,7,6,5,4,3,2';
  let state,previous=null,undos=0,best=0,over=false;
  const sound=s=>Array.isArray(s?.board) && s.board.length===16 && s.board.every(v=>Number.isInteger(v) && v>=0 && v<=17) && s.board.some(Boolean) && s.score>=0 && s.moves>=0;
  function save(){try{localStorage.fluxPlay=JSON.stringify({state,undos,best});}catch{}}
  function restore(){
    try{
      const old=JSON.parse(localStorage.fluxPlay);
      best=+old.best||0;
      if(sound(old.state)){state={...old.state,bonus:false,charge:0,added:undefined};undos=+old.undos||0;return true;}
    }catch{}
    return false;
  }
  function render(){
    paintBoard($('board'),state);
    const full=[...state.board].sort((a,b)=>b-a).join()===goal;
    over=full || [0,1,2,3].every(d=>!Flux.slide(state,d));
    best=Math.max(best,state.score);
    $('score').textContent=num(state.score);
    $('best').textContent=num(best);
    $('undos').textContent=num(undos);
    $('event').textContent=over?'Game over after '+num(state.moves)+' moves':'Move '+num(state.moves);
    $('peak').textContent='Highest tile '+num(2**Math.max(...state.board));
    $('undo').disabled=!previous;
    $('end').hidden=!over;
    $('message').textContent=full?'You filled the board!':'No moves left';
    $('handover').hidden=over;
    $('handover').href='index.html#board-'+state.board.map(v=>v.toString(18)).join('');
    save();
  }
  function start(){state=Flux.start(Math.random,false);previous=null;undos=0;render();}
  function move(d){
    if(over) return;
    const next=Flux.advance(state,d);
    if(!next) return;
    previous=state;
    state=next;
    render();
  }
  function undo(){
    if(!previous) return;
    state={...previous,added:undefined};
    previous=null;
    undos++;
    render();
  }
  $('undo').onclick=undo;
  $('new').onclick=$('again').onclick=start;
  addEventListener('keydown',e=>{
    if(e.ctrlKey || e.metaKey || e.altKey) return;
    if(e.key.toLowerCase()==='z'){e.preventDefault();return undo();}
    const d=Flux.directions.findIndex((name,i)=>e.key==='Arrow'+name || e.key.toLowerCase()==='wdsa'[i]);
    if(d>=0){e.preventDefault();move(d);}
  });
  let from=null;
  $('board').onpointerdown=e=>{from=[e.clientX,e.clientY];$('board').setPointerCapture(e.pointerId);};
  $('board').onpointercancel=()=>{from=null;};
  $('board').onpointerup=e=>{
    if(!from) return;
    const x=e.clientX-from[0],y=e.clientY-from[1];
    from=null;
    if(Math.max(Math.abs(x),Math.abs(y))>=18) move(Math.abs(x)>Math.abs(y)?(x>0?1:3):(y>0?2:0));
  };
  if(restore()) render(); else start();
})();
