'use strict';
// An exact sparse table of corrections to a frozen five-cell network.
// Each 32-key block has an occupancy mask and a start offset into the values.
const Six=(()=>{
  const stride=18**5;
  const shapes=[[0,1,2,3,4,5],[4,5,6,7,1,2],[0,1,4,5,2,8],[1,2,5,6,0,3],
    [5,6,9,10,1,2],[0,1,2,4,5,6],[0,1,2,6,3,10],[0,1,5,9,13,4]];
  const offsets=Int8Array.from(shapes.flatMap(s=>Array.from({length:8},(_,k)=>s.map(p=>{
    let x=p&3,y=p>>2;
    if(k&1) [x,y]=[y,x];
    if(k&2) x=3-x;
    if(k&4) y=3-y;
    return x+4*y;
  })).flat()));
  function count(x){
    x=x-((x>>>1)&0x55555555);
    x=(x&0x33333333)+((x>>>2)&0x33333333);
    return Math.imul((x+(x>>>4))&0x0f0f0f0f,0x01010101)>>>24;
  }
  function create(base,bytes,packed=false){
    if(base.length!==stride*8) throw Error('Expected five-cell starting weights');
    const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    const width=data.getUint32(0,true);
    if(width!==5 && width!==6) throw Error('Unexpected width');
    const size=8*18**width;
    const blocks=Math.ceil(size/32);
    const masks=new Uint32Array(blocks);
    const n=packed?data.getUint32(8,true):(bytes.length-8)/8;
    if(!Number.isInteger(n) || n>size) throw Error('Invalid entry count');
    const values=new Float32Array(n);
    let at=packed?12:8,last=-1;
    for(let i=0;i<n;i++){
      let k=0;
      if(packed){
        let shift=0,byte;
        do{
          if(shift>28) throw Error('Invalid gap');
          byte=data.getUint8(at++);
          k|=(byte&127)<<shift;shift+=7;
        }while(byte&128);
        k+=last;
      }else{
        k=data.getUint32(at,true);at+=4;
      }
      if(k<=last || k>=size) throw Error('Invalid correction key');
      last=k;
      masks[k>>>5]|=1<<(k&31);
      values[i]=data.getFloat32(at,true);at+=4;
      if(!Number.isFinite(values[i])) throw Error('Nonfinite weight');
    }
    if(at!==bytes.length) throw Error('Trailing checkpoint data');
    return fromSparse(base,masks,values,data.getUint32(4,true),width);
  }
  // Precomputed occupancy masks can be streamed independently of values.
  function fromSparse(base,masks,values,games,width=6){
    const blocks=Math.ceil(8*18**width/32),n=values.length;
    if(base.length!==stride*8 || masks.length!==blocks) throw Error('Wrong table size');
    const start=new Uint32Array(blocks);
    let pos=0;
    for(let i=0;i<blocks;i++){start[i]=pos;pos+=count(masks[i]);}
    if(pos!==n) throw Error('Correction count mismatch');
    function correction(key){
      const block=key>>>5,mask=masks[block],bit=1<<(key&31);
      if(!(mask&bit)) return 0;
      return values[start[block]+count(mask&(bit-1))];
    }
    function value(b,parts){
      let sum=0;
      for(let i=0,p=0;i<64;i++,p+=6){
        const k=(i>>3)*stride+b[offsets[p]]+18*(b[offsets[p+1]]+18*(b[offsets[p+2]]+18*(b[offsets[p+3]]+18*b[offsets[p+4]])));
        const v=base[k]+correction(width===5?k:k*18+b[offsets[p+5]]);
        if(parts) parts.push(v);
        sum+=v;
      }
      return sum;
    }
    return {value,correction,width,entries:n,games};
  }
  async function load(base,spec,progress=()=>{}){
    const packed=new Uint8Array(spec.bytes);
    let at=0;
    globalThis.fluxSixChunk=encoded=>{
      const raw=atob(encoded);
      for(let i=0;i<raw.length;i++) packed[at++]=raw.charCodeAt(i);
    };
    try{
      for(let i=0;i<spec.parts;i++){
        if(typeof document==='undefined'){
          importScripts('sixPart'+i+'.js');
          progress(i+1,spec.parts);
          continue;
        }
        await new Promise((resolve,reject)=>{
          const script=document.createElement('script');
          script.onload=()=>{script.remove();resolve();};
          script.onerror=()=>{script.remove();reject(Error('Missing '+script.src));};
          script.src='sixPart'+i+'.js';
          document.head.append(script);
        });
      }
      if(at!==spec.bytes) throw Error('Incomplete model download');
      const model=create(base,packed,true);
      if(model.entries!==spec.entries||model.games!==spec.games) throw Error('Wrong checkpoint');
      return model.value;
    }finally{
      delete globalThis.fluxSixChunk;
    }
  }
  return {create,count,load,fromSparse};
})();
if(typeof module!=='undefined') module.exports=Six;
