'use strict';
// Recompute legal game states from the original random stream. The retry
// flag discards exactly one draw, including its position and tile value.
function reconstruct(F,record){
  const random=F.rng(record.seed);
  const frames=[{...F.start(random,false),retries:0}];
  for(const char of record.actions){
    const code=Number(char), direction=code%4, retry=code>=4;
    const prev=frames.at(-1);
    if(retry) F.advance(prev,direction,random);
    const next=F.advance(prev,direction,random);
    if(!next) throw Error('Illegal recorded move '+frames.length);
    frames.push({...next,retries:prev.retries+Number(retry),direction,retry});
  }
  return frames;
}
if(typeof module!=='undefined') module.exports=reconstruct;
else {
  const frames=reconstruct(Flux,recording),last=frames.length-1;
  const el=id=>document.getElementById(id);
  const slider=el('timeline');
  let current=0,timer=null,stopAt=recording.milestones[16384];
  slider.max=last;
  el('total').textContent=last.toLocaleString();
  function show(n){
    current=Math.min(last,Math.max(0,n));
    const s=frames[current];
    slider.value=current;
    paintBoard(el('board'),s);
    el('score').textContent=s.score.toLocaleString();
    el('move').textContent=current.toLocaleString();
    el('retries').textContent=s.retries.toLocaleString();
    el('prev').disabled=!current;
    el('next').disabled=current===last;
    el('event').textContent=current===0?'Opening board':current===last?'Game over':
      Flux.directions[s.direction]+(s.retry?' · Spawn redrawn':' · First spawn kept');
  }
  function pause(){
    clearInterval(timer);timer=null;
    el('play').textContent=current===last?'↻ Restart':'▶ Play';
  }
  function play(){
    pause();
    if(current===last) show(0);
    if(current>=stopAt) stopAt=last;
    el('play').textContent='Ⅱ Pause';
    timer=setInterval(()=>{
      show(current+1);
      if(current===stopAt || current===last) pause();
    },1000/Number(el('speed').value));
  }
  function seek(n){show(n);pause();stopAt=last;}
  for(const [label,move] of [
    ['Start',0],['2,048',recording.milestones[2048]],['10-tile snake',recording.milestones.snake],
    ['8,192',recording.milestones[8192]],['16,384',recording.milestones[16384]],['Game over',last]
  ]){
    const btn=document.createElement('button');
    btn.className='row';
    btn.innerHTML='<b>'+label+'</b><span>Move '+move.toLocaleString()+'</span>';
    btn.onclick=()=>{
      if(!move){seek(0);return;}
      show(move-20);stopAt=move;play();
    };
    el('jumps').append(btn);
  }
  el('prev').onclick=()=>seek(current-1);
  el('next').onclick=()=>seek(current+1);
  el('play').onclick=()=>timer?pause():play();
  el('speed').onchange=()=>{if(timer) play();};
  slider.oninput=()=>seek(Number(slider.value));
  window.addEventListener('keydown',e=>{
    if(e.target.tagName==='SELECT'||e.metaKey||e.ctrlKey||e.altKey) return;
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
      e.preventDefault();seek(current+(e.key==='ArrowLeft'?-1:1));
    }
  });
  show(stopAt-20);
}
