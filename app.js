'use strict';
const $=id=>document.getElementById(id);
const arrows=['↑','→','↓','←'];
let state, choice, timer, overlay, continued, longest=0, best=0;
try { best=Number(localStorage.fluxLinearBest)||0; } catch {}
let random=Math.random, replaying=false, replayEnd=0, previous=null, undos=0;
const dense={sym:Deep.create(symWeights),deep70:Deep.create(deep70Weights),deep95:Deep.create(deep95Weights)};
if(typeof longWeights!=='undefined') dense.long=Deep.create(longWeights);
const wideValue=typeof wideWeights==='undefined'?null:Wide.create(wideWeights);
let sixValue=null;
let ranked=[],lastRetry=-100,bursts=0,sixBest=0;
try { sixBest=Number(localStorage.fluxSixBest)||0; } catch {}
function sixMode(){return $('player').value==='six';}
function recordRetry(attempt){
  if(attempt-lastRetry<=8) bursts++;
  lastRetry=attempt;
  undos++;
}
let activePlayer=$('player').value;
function denseMode(){return Object.hasOwn(dense,$('player').value);}
function quadMode(){return ['six','wide','quad','extended'].includes($('player').value);}
function pairMode(){return ['score','pairs'].includes($('player').value);}
function scoreMode(){return pairMode() || quadMode() || denseMode();}
function useTransfer(s){
  return ['wide','six'].includes($('player').value) && s.board.includes(14) && !s.board.some(r=>r>14);
}
function learnedValue(board,parts){
  if(denseMode()) return dense[$('player').value](board,parts);
  if($('player').value==='six') return sixValue(board,parts);
  if($('player').value==='wide') return wideValue(board,parts);
  if(quadMode()) return Snake.rawValue(board,$('player').value==='quad'?quadWeights:extendedWeights,parts);
  return ScoreOnly.value(board,parts,$('player').value==='pairs'?pairWeights:undefined);
}
function scoreRanks(s){
  const steer=quadMode() && $('steer').checked;
  const transfer=useTransfer(s);
  const leaf=b=>learnedValue(transfer?ScoreOnly.transfer(b):b)+(steer?12*Snake.order(b,0):0);
  return !pairMode() && $('search').checked?Snake.rank(s,2,0,leaf):ScoreOnly.rank(s,leaf);
}
function snakeMode(){return $('player').value!=='classic';}
function drawNetwork(r) {
  const ctx=$('net').getContext('2d');
  ctx.clearRect(0,0,600,284);
  const labels=denseMode()?['128 neurons','64 neurons','1 value']:pairMode()?['16 cells','120 pairs','1 value']:snakeMode()?['8 patterns','8 symmetries','1 value']:['10 inputs','16 hidden','1 value'];
  $('legend').innerHTML=labels.map(v=>'<small>'+v+'</small>').join('');
  if(!r) return;
  if(snakeMode()){
    const parts=[];
    if(scoreMode()) learnedValue(useTransfer(state)?ScoreOnly.transfer(r.board):r.board,parts);
    else Snake.value(r.board,parts);
    const max=Math.max(...parts.map(Math.abs),.001);
    const isDense=denseMode(),isPair=pairMode();
    parts.forEach((v,i)=>{
      const x=isDense?12+24*(i>>3)+(i>=128?24:0):isPair?20+40*(i>>3):38+75*(i>>3);
      const y=22+34*(i%8);
      ctx.beginPath();
      ctx.arc(x,y,isDense?3+8*Math.abs(v)/max:4+10*Math.abs(v)/max,0,Math.PI*2);
      ctx.fillStyle=v<0?'#b39aff':'#83f5da';
      ctx.fill();
    });
    return;
  }
  const layers=[r.x,r.hidden,[Flux.forward(r.x,model).value]];
  const y=(j,n)=>142+(j-(n-1)/2)*(n===10?26:16);
  layers.forEach((layer,l)=>{
    layer.forEach((v,j)=>{
      const x=45+l*255, h=y(j,layer.length);
      if(l<2) layers[l+1].forEach((_,k)=>{
        const weight=l?model.out[j]:model.weights[k][j];
        ctx.strokeStyle=weight*v>0?'#84efdb':'#ae9aff';
        ctx.globalAlpha=Math.min(.85,.055+Math.abs(v*weight)*1.6);
        ctx.lineWidth=l?2.5:1.6;
        ctx.beginPath();ctx.moveTo(x,h);ctx.lineTo(x+255,y(k,layers[l+1].length));ctx.stroke();
      });
      ctx.globalAlpha=1;
      ctx.fillStyle=v<0?'#b39aff':'#83f5da';
      ctx.beginPath();ctx.arc(x,h,l===2?14:4+Math.min(3,Math.abs(v)*5),0,Math.PI*2);ctx.fill();
    });
  });
}
function evaluate() {
  if(scoreMode()){
    const assisted=quadMode() && $('steer').checked;
    $('experiment').textContent=assisted?'Snake order affects move ratings. The trained weights stay fixed.':
      'Trained on game points alone. The snake tracker only observes.';
    if(useTransfer(state)) $('experiment').textContent+=' Using 8,192 patterns for 16,384 when a lower rank is absent.';
  }
  const ranks=scoreMode()?scoreRanks(state):snakeMode()?Snake.rank(state,$('search').checked?3:1):Flux.rank(state,model,$('search').checked?2:1);
  ranked=ranks;
  choice=Flux.choose(ranks);
  $('suggest').textContent=choice?'Try '+Flux.directions[choice.d].toLowerCase():'No moves';
  $('ratings').innerHTML=ranks.map((r,d)=>{
    const pct=r?100*Math.exp((r.value-choice.value)*(snakeMode()?1/1800:12)):0;
    return '<div aria-label="'+Flux.directions[d]+'" class="rating '+(!r?'off':r===choice?'chosen':'')+'">'+arrows[d]+'<div><i style="width:'+pct+'%"></i></div></div>';
  }).join('');
  drawNetwork(choice);
}
function controls() {
  $('undo').disabled=!previous;
  $('retry').disabled=replaying;
  $('search').disabled=replaying || pairMode();
  $('steer').disabled=replaying;
  $('retryInfo').textContent=sixMode()?
    'AI undo can redraw before a likely loss and try remaining moves after game over. Every attempt counts.':
    $('retry').checked?
    'Redraws at most once per move when the predicted gain covers the cost.':
    'Off by default. Manual undo pauses play. Press Z to undo.';
  $('status').textContent=timer?'Playing':overlay?'Paused':'Idle';
  $('status').classList.toggle('on',!!timer);
  $('play').textContent=timer?'Ⅱ Pause':'▶ Auto-play';
  $('play').disabled=$('step').disabled=!!overlay;
}
function stop() {
  clearInterval(timer);
  timer=null;
  controls();
}
function render() {
  paintBoard($('board'),state);
  if($('handover')) $('handover').href='experts.html#full-'+state.board.map(v=>v.toString(18)).join('');
  const attempts=state.moves+undos;
  const score=sixMode()?Math.max(0,state.score-attempts-100*bursts):ScoreOnly.adjusted(state.score,undos);
  $('scoreInfo').textContent=state.score.toLocaleString()+' raw points · '+undos+' undo'+(undos===1?'':'s')+' · First free, then −'+ScoreOnly.undoCost.toLocaleString()+' each';
  $('score').textContent=score.toLocaleString();
  if(sixMode()) $('scoreInfo').textContent=state.score.toLocaleString()+' raw points · '+undos+' undos · −1 per attempt and −100 per repeat within 8 attempts ('+bursts+')';
  $('moves').textContent=(sixMode()?attempts:state.moves).toLocaleString();
  $('meter').innerHTML=Array.from({length:8},(_,i)=>'<span class="'+(i<state.charge?'full':'')+'"></span>').join('');
  $('hint').textContent=!state.bonus?'A new tile appears after every move.':state.skip?'Bonus! No tile spawned.':'Every 8th merge skips a tile spawn.';
  evaluate();
  const length=Snake.progress(state.board);
  longest=Math.max(longest,length);
  $('chain').textContent=length+' / 16';
  $('record').textContent='Longest this game '+longest+'  ·  Peak tile '+(2**Math.max(...state.board)).toLocaleString();
  overlay=length===16 && Math.max(...state.board)===17?'Full snake!':!choice?'Game over':!snakeMode() && !continued && state.board.some(v=>v>=11)?'2048 reached!':null;
  if(!choice || overlay==='Full snake!'){
    if(sixMode()){
      sixBest=Math.max(sixBest,score);
      try {localStorage.fluxSixBest=sixBest;} catch {}
    }else{
      best=Math.max(best,score);
      try {localStorage.fluxLinearBest=best;} catch {}
    }
  }
  $('best').textContent=(sixMode()?sixBest:best).toLocaleString();
  $('end').hidden=!overlay;
  if(overlay) {
    stop();
    $('message').textContent=overlay;
    $('resume').textContent=choice?'Keep playing':'Play again';
  }
  controls();
}
function reset() {
  stop();
  lastRetry=-100;
  bursts=0;
  previous=null;
  undos=0;
  longest=0;
  continued=false;
  random=Math.random;
  replaying=false;
  state=Flux.start(random,$('bonus').checked);
  render();
}
function undo(){
  if(!previous) return;
  stop();
  ({state,continued,longest}=previous);
  recordRetry(state.moves+undos+1);
  previous=null;
  replaying=false;
  render();
}
function move(d,ai=false) {
  if(overlay) return;
  if(replaying && d!==choice.d) replaying=false;
  const retry=ai && scoreMode() && !replaying && $('retry').checked;
  const next=retry && sixMode()?ScoreOnly.recover(state,d,random,ranked,state.moves+undos,lastRetry):
    retry?ScoreOnly.retry(state,d,random,undos):Flux.advance(state,d,random);
  if(next) {
    previous={state,continued,longest};
    const retries=next.retries || Number(!!next.retried);
    for(let i=0;i<retries;i++) recordRetry(next.moves+undos);
    state=next;
    if(replaying && state.moves===replayEnd){stop();replaying=false;}
    render();
  }
}
function run() {
  stop();
  timer=setInterval(()=>move(choice.d,true),1000/Number($('speed').value));
  controls();
}
$('undo').onclick=undo;
$('new').onclick=reset;
$('resume').onclick=()=>{if(!choice) reset();else {continued=true;render();}};
$('play').onclick=()=>timer?stop():run();
$('step').onclick=()=>{stop();move(choice.d,true);};
$('speed').oninput=()=>{
  $('rate').textContent=$('speed').value+' / s';
  if(timer) run();
};
$('speed').oninput();
$('search').onchange=evaluate;
$('steer').onchange=evaluate;
function trainingChart(curve){
  $('training').hidden=!curve;
  if(!curve) return;
  const max=Math.max(...curve.map(p=>p[1]));
  const span=curve.at(-1)[0]-curve[0][0];
  const coords=curve.map(([games,score])=>[(games-curve[0][0])*800/span,100-score/max*94,games,score]);
  const points=coords.map(([x,y])=>x+','+y).join(' ');
  const describe=p=>Math.round(p[2]/100)/10+'k games · '+p[3].toLocaleString()+' pts';
  $('batch').textContent='Mean per '+(curve[1][0]-curve[0][0]).toLocaleString()+' games';
  $('first').textContent=describe(coords[0]);
  $('last').textContent=describe(coords.at(-1));
  $('curve').innerHTML='<svg role="img" aria-label="Average score during training, starting at zero on the vertical axis" viewBox="-5 0 810 102">'+
    '<polygon points="0,100 '+points+' 800,100" fill="#eeeafe"/>'+
    '<polyline points="'+points+'" stroke="#6043e7" fill="none" stroke-width="3"/>'+
    coords.map(p=>'<circle cx="'+p[0]+'" cy="'+p[1]+'" r="4" fill="#6043e7"><title>'+describe(p)+'</title></circle>').join('')+'</svg>';
}
function showStudy(){
  const key=$('player').value;
  const row=results[key];
  $('study').hidden=!row;
  if(!row) return;
  trainingChart(row.curve);
  if(key==='six' && row.gamesTrained>352000) $('batch').textContent='Full-game means by training phase';
  const loc=row.positions[Number($('focus').value)] || row.positions[0];
  const high=Math.max(...loc,1);
  $('heat').innerHTML=loc.map(v=>{
    const tint=Math.sqrt(v/high);
    return '<span style="background:rgba(96,67,231,'+(.055+.945*tint)+');color:'+(tint>.57?'white':'inherit')+'">'+v.toFixed(1)+'%</span>';
  }).join('');
  const reached=Object.entries(row.tiles).reduce((s,[tile,n])=>s+(Number(tile)>=4096?n:0),0);
  $('avg').textContent=Math.round(row.mean).toLocaleString();
  $('reached').textContent=reached+' / '+row.games;
  $('runs').textContent=row.eight+' / '+row.games;
  $('longest').textContent=row.longest+' / 16';
  $('description').textContent=key==='six'?
    'This player learned corrections to the five-cell model over '+(row.gamesTrained-350000).toLocaleString()+' more full games. It can score an extra tile in each pattern.':
    key==='wide'?
    'This player learned patterns of '+row.width+' cells across eight orientations. It trained for '+row.gamesTrained.toLocaleString()+' games, including the original four-cell training.':
    key==='long'?'This whole-board network continued training to '+row.gamesTrained.toLocaleString()+' games. It receives only tile ranks and game points.':
    key==='sym'?
    'This network trained on 10,000 games with random rotations and reflections. Each board keeps its original score target.':
    denseMode()?
    'This network learned from 20,000 games. Its two hidden layers see the whole board. A higher λ gives more weight to later results.':
    pairMode()?'Each pair of cells contributes a learned value. All 120 pairs are included.':
    'This player evaluates eight four-cell patterns in eight orientations. It learned their values from game points.';
}
$('focus').onchange=showStudy;
function configurePlayer(){
  showStudy();
  $('retryPanel').hidden=!scoreMode();
  $('guidance').hidden=!quadMode();
  $('steer').checked=false;
  $('retry').checked=sixMode();
  $('search').disabled=pairMode();
  $('bonus').disabled=scoreMode();
  $('experiment').hidden=!scoreMode();
  const clip=replayClip();
  $('replay').hidden=!clip;
  if(clip) $('replay').textContent='Replay game '+clip.game+' · moves '+Math.max(0,clip.move-20)+'–'+clip.move;
  if(scoreMode()){
    $('search').checked=$('bonus').checked=false;
    if(state){state.bonus=false;state.charge=0;state.skip=false;}
  } else $('search').checked=true;
}
$('retry').onchange=controls;
$('player').onchange=async ()=>{
  stop();
  const select=$('player'),note=$('loading');
  if(note) note.hidden=true;
  if(select.value==='six' && !sixValue){
    select.value=activePlayer;
    select.disabled=true;
    note.hidden=false;
    note.textContent='Loading six-cell weights…';
    try{
      sixValue=await Six.load(wideWeights,sixBundle);
      select.value='six';
      note.hidden=true;
    }catch(error){
      note.textContent='Could not load six-cell weights. '+error.message;
      return;
    }finally{
      select.disabled=false;
    }
  }
  stop();
  activePlayer=select.value;
  previous=null;
  replaying=false;
  configurePlayer();
  render();
};
function replayClip(){
  const key=$('player').value;
  if(key==='score') return {game:47,seed:47*89371,move:930};
  if(key==='wide' || key==='long' || key==='six') return results[key].highlight;
}
$('replay').onclick=()=>{
  stop();
  const clip=replayClip();
  if(!clip) return;
  $('retry').checked=$('steer').checked=$('search').checked=false;
  continued=false;
  random=Flux.rng(clip.seed);
  lastRetry=-100;
  bursts=0;
  state=Flux.start(random,false);
  previous=null;
  undos=0;
  longest=0;
  replayEnd=clip.move;
  while(state.moves<replayEnd-20){
    const pick=Flux.choose(scoreRanks(state));
    if(!pick) break;
    state=Flux.advance(state,pick.d,random);
    longest=Math.max(longest,Snake.progress(state.board));
  }
  replaying=state.moves<replayEnd;
  render();
  if(choice && replaying) run();
};
$('bonus').onchange=()=>{
  previous=null;
  state.bonus=$('bonus').checked;
  state.charge=0;
  state.skip=false;
  render();
};
window.addEventListener('keydown',e=>{
  if(e.key.toLowerCase()==='z' && !e.shiftKey && !e.altKey){
    e.preventDefault();
    undo();
    return;
  }
  if(e.target.tagName==='SELECT'||e.target.type==='range'||e.metaKey||e.altKey||e.ctrlKey) return;
  const d=Flux.directions.findIndex((name,i)=>e.key==='Arrow'+name||e.key.toLowerCase()==='wdsa'[i]);
  if(d<0) return;
  e.preventDefault();
  stop();move(d);
});
let touch;
$('board').onpointerdown=e=>{
  touch=[e.clientX,e.clientY];
  $('board').setPointerCapture(e.pointerId);
};
$('board').onpointerup=e=>{
  if(!touch) return;
  const dx=e.clientX-touch[0],dy=e.clientY-touch[1];
  touch=null;
  if(Math.max(Math.abs(dx),Math.abs(dy))<18) return;
  stop();move(Math.abs(dx)>Math.abs(dy)?dx>0?1:3:dy>0?2:0);
};
configurePlayer();
reset();
