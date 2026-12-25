'use strict';
// The small player off the page's thread. Messages in and out are described in README.md here.
importScripts('small-core.js');
let player=null,loading=null,game=0,speed=0,owed=0,last=0,timer=0,wanted=false;
let goal=0,made=0,seed=0,check=false,tries=0,again=0,queued=false; // for 'ahead'
// The whole file first, then the unpacking: that blocks this thread for seconds at a time, and a download left waiting so long breaks off.
async function read(url,progress){
  for(let tries=0;;tries++){
    try{
      const res=await fetch(url,{cache:tries?'reload':'default'});
      if(!res.ok) throw Error(url+' returned '+res.status);
      const chunks=[];let received=0;
      for(const reader=res.body.getReader();;){
        const {done,value}=await reader.read();
        if(done) return chunks;
        chunks.push(value);received+=value.length;progress(received);
      }
    }catch(error){
      if(tries===2) throw error;
      await new Promise(resolve=>setTimeout(resolve,500*(tries+1)));
    }
  }
}
async function load({wasm,weights,bytes}){
  const res=await fetch(wasm);
  if(!res.ok) throw Error(wasm+' returned '+res.status);
  const p=await SmallPlayer.Player.create(await res.arrayBuffer());
  let shown=-1;
  const say=(received,unpacked)=>{
    const part=bytes?Math.floor(100*(received+unpacked)/(2*bytes)):0;
    if(part!==shown){shown=part;postMessage({type:'progress',received,unpacked,bytes});}
  };
  const chunks=await read(weights,n=>say(n,0)),received=chunks.reduce((n,c)=>n+c.length,0);
  await p.load((async function*(){while(chunks.length) yield chunks.shift();})(),bytes,s=>say(received,s.unpacked));
  player=p;
  postMessage({type:'ready',memory:p.memory});
}
function show(){
  const message={type:'frame',game,...player.frame(),speed};
  if(wanted) message.draws=player.draws(); else player.forget();
  postMessage(message);
}
function stop(){clearTimeout(timer);timer=0;}
// Plays for at most 30 ms, shows the board, and lets messages in. A speed of 0 is a pause, Infinity as fast as it goes.
function run(){
  timer=0;
  const begun=performance.now();
  owed=speed===Infinity?Infinity:Math.min(owed+(begun-last)*speed/1e3,Math.max(1,speed*.25));last=begun;
  let any=false;
  while(owed>=1&&!player.frame().over){
    const n=Math.min(Math.floor(owed),speed>2e3?64:1);player.step(n);owed-=n;any=true;
    if(performance.now()-begun>30) break;
  }
  if(any) show();
  if(speed>0&&!player.frame().over) timer=setTimeout(run,speed===Infinity?0:Math.max(0,Math.min(100,(1-owed)*1e3/speed)));
}
// Plays on by itself to move GOAL and hands over every draw, a few milliseconds of play at a time. The page shows them at its own pace, so a move
// that takes two seconds is not seen while there is something left to show. A channel, not a timer: timers wait 4 ms each.
const channel=new MessageChannel();
channel.port1.onmessage=()=>{queued=false;guard(ahead);};
function more(){if(!queued && goal>made){queued=true;channel.port2.postMessage(0);}}
function ahead(){
  if(goal<=made) return;
  let f=player.frame();
  if(check && !f.check && f.moves>=again){ // no route from a given board: look again after 100 moves, then 200 more, 300 more ...
    if(tries) f=player.retry(seed+tries*2**32);
    again=f.moves+100*++tries;
  }
  const part=player.record((f.check || !check?goal:Math.min(goal,again))-f.moves,12);
  made=part.over?Infinity:part.moves;
  postMessage({type:'moves',game,...part},[part.log.buffer,part.chose.buffer,part.wait.buffer]);
  more();
}
function guard(act){try{act();}catch(error){fault(error);}}
function fault(error){
  postMessage({type:'error',game,message:error instanceof RangeError||/memory/i.test(error.message)?'This device does not have enough free memory.':error.message});
}
self.onmessage=async({data})=>{
  try{
    if(data.type==='load') return void await (loading??=load(data));
    if(!player) throw Error('Not loaded yet.');
    if(data.type==='start'){stop();speed=0;owed=0;game=data.game??0;wanted=!!data.draws;goal=made=tries=again=0;seed=data.seed??0;check=!!data.check;player.start(seed,data.board,check);show();}
    else if(data.type==='ahead'){stop();speed=0;goal=data.moves;more();}
    else if(data.type==='step'){stop();speed=0;player.step(data.moves??1);show();}
    else if(data.type==='run'){stop();speed=Math.max(0,data.speed);owed=0;last=performance.now();if(speed) timer=setTimeout(run,0); else show();}
    else throw Error('Unknown message '+data.type);
  }catch(error){
    if(!player) loading=null;
    fault(error);
  }
};
