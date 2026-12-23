'use strict';
// Loads players into relay.wasm and plays them. Shared by relay-worker.js and the tests.
const Relay=(()=>{
  const GOALS={mass:1,tile:2,cells:3};
  const EVENTS=['moved','won','lost','stuck','goal'];
  function goalOf(goal){
    if(!goal) return [0,0,0];
    const kind=Object.keys(GOALS).find(k=>k in goal);
    if(!kind) throw Error('Unknown goal');
    return [GOALS[kind],kind==='tile'?Math.log2(goal.tile):goal[kind],goal.next?Math.log2(goal.next):0];
  }
  // Unzip straight into place: byte k of the file is byte plane k/count of weight k%count.
  async function unpack(input,to,count){
    const zip=new DecompressionStream('gzip'),writer=zip.writable.getWriter(),reader=zip.readable.getReader();
    const sent=writer.write(new Uint8Array(input)).then(()=>writer.close());
    sent.catch(()=>{}); // a damaged file is reported by the reader
    let plane=0,i=0;
    for(;;){
      const {done,value}=await reader.read();
      if(done) break;
      for(let k=0;k<value.length;k++){
        if(plane===4) throw Error('Incorrect data length');
        to[4*i+plane]=value[k];
        if(++i===count){i=0;plane++;}
      }
    }
    if(plane!==4) throw Error('Incorrect data length');
  }
  async function create(wasm){
    const x=(await WebAssembly.instantiate(wasm)).instance.exports;
    const memory=()=>x.memory.buffer;
    // files: {entries,bytes,parts}. get(name) returns an ArrayBuffer. base: five-cell weights or null.
    async function load(player,files,base,get,progress=()=>{}){
      if(!x.reserve(files.entries,base?1:0))
        throw Error('This device does not have enough free memory for '+player.title+'.');
      const target={masks:x.masks(),values:x.values()},queue=files.parts.slice();
      let done=0;
      async function stream(){
        while(queue.length){
          const {key,offset,count,name,sha,bytes}=queue.shift(),input=await get(name);
          if(input.byteLength!==bytes) throw Error('Incomplete download');
          const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',input));
          if(Array.from(digest,v=>v.toString(16).padStart(2,'0')).join('')!==sha) throw Error('Damaged download');
          await unpack(input,new Uint8Array(memory(),target[key]+4*offset,4*count),count);
          done+=bytes;
          progress(done,files.bytes);
        }
      }
      await stream(); // one at a time keeps the peak memory low
      if(base) new Float32Array(memory(),x.base(),base.length).set(base);
      if(!x.index()) throw Error('Damaged player');
      use(player);
    }
    function use(player){
      x.player(player.scoring==='points'?1:0,player.retries,player.filter?1:0,player.worth?1:0,...goalOf(player.goal));
    }
    function view(){return new Uint32Array(memory(),x.state(),24);}
    function start(seed,board){
      view().fill(0);
      if(board) view().set(board);
      x.start(seed>>>0,0);
    }
    function play(n){
      x.clear();
      return EVENTS[x.play(n)];
    }
    function frame(){
      const v=view(),[moves,undos,score,direction,added,retries,mass]=v.slice(16,23);
      return {board:Array.from(v.slice(0,16)),moves,undos,attempts:moves+undos,score,direction,
        added:added<16?added:undefined,retries,mass};
    }
    const log=()=>new Uint8Array(memory(),x.log(),x.logged()).slice();
    return {load,use,due:()=>!!x.due(),start,play,frame,log};
  }
  return {create};
})();
if(typeof module!=='undefined') module.exports=Relay;
