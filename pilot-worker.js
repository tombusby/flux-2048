'use strict';
// Inference stays off the UI thread, including the first model download.
importScripts('engine.js','scoreWeights.js','undoWeights.js','score.js','pilot.js');
let game,expert,general,player;
const progress=message=>postMessage({message});
async function get(name,format='arrayBuffer'){
  for(let tries=0;;tries++){
    try{
      const res=await fetch(name,{cache:tries?'reload':'default'});
      if(!res.ok) throw Error(name+' returned '+res.status);
      return await res[format]();
    }catch(error){
      if(tries===2) throw error;
      await new Promise(resolve=>setTimeout(resolve,500*(tries+1)));
    }
  }
}
async function specialist(){
  const manifest=await get('summit.json','json');
  const arrays={masks:new Uint32Array(8*18**6/32),values:new Float32Array(manifest.entries)};
  const queue=manifest.parts.slice();
  let done=0;
  async function stream(){
    while(queue.length){
      const {key,offset,count,name,sha,bytes}=queue.shift();
      const input=await get(name);
      if(input.byteLength!==bytes) throw Error('Incomplete download');
      const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',input));
      if(Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('')!==sha) throw Error('Damaged download');
      const reader=new Blob([input]).stream().pipeThrough(new DecompressionStream('gzip'));
      const src=new Uint8Array(await new Response(reader).arrayBuffer());
      if(src.length!==4*count) throw Error('Incorrect data length');
      const target=new Uint8Array(arrays[key].buffer,offset*4,4*count);
      for(let j=0;j<4;j++) for(let i=0;i<count;i++) target[i*4+j]=src[j*count+i];
      done+=bytes;
      progress('Specialist · '+Math.round(done/1e6)+' of '+Math.round(manifest.bytes/1e6)+' MB');
    }
  }
  await Promise.all([stream(),stream(),stream()]);
  return Six.fromSparse(wideWeights,arrays.masks,arrays.values,manifest.games).value;
}
async function load(key){
  if(key==='compact'){
    progress('Loading compact student…');
    importScripts('portable.js');
    const bytes=await get('student-compact.bin');
    const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    expert=FluxStudent.compact(new Uint8Array(await new Response(stream).arrayBuffer()));
  }else if(key==='gpu' || key==='neural'){
    progress('Loading GPU student…');
    importScripts('portable.js');
    const bytes=async name=>new Uint8Array(await get(name));
    const net=FluxStudent.network(await bytes(key==='gpu'?'assisted128.bin':'neural128.bin'));
    if(key==='neural') expert=net;
    else {
      const table=FluxStudent.table(await bytes('original5.bin'));
      expert=b=>net(b)+.5*table(b);
    }
  }else{
    progress('Loading shared weights…');
    importScripts('wide.js','extendedWeights.js','wideWeights.js','six.js','sixBundle.js');
    if(key==='relay'){
      progress('Loading generalist…');
      general=await Six.load(wideWeights,sixBundle,(n,total)=>progress('Generalist · '+n+' of '+total+' parts'));
    }
    progress('Loading specialist…');
    expert=await specialist();
  }
  player=key;
}
self.onmessage=async({data})=>{
  try{
    if(data.start){
      if(!player) await load(data.player);
      game=Summit.game(data.seed,player==='relay'?13:0,data.policy,expert,general,data.limit,data.mix);
    }else if(data.undo) game.undo();
    else {
      const end=performance.now()+30;
      for(let i=0;i<data.steps;i++){
        if(!game.step(data.direction) || performance.now()>=end) break;
      }
    }
    postMessage({frame:game.frame()});
  }catch(error){postMessage({error:error.message});}
};
