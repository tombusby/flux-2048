'use strict';
// Addresses match wide-train.cpp. Eight patterns across all board symmetries.
const Wide=(()=>{
  const shapes=[[0,1,2,3,4],[4,5,6,7,1],[0,1,4,5,2],[1,2,5,6,0],
    [5,6,9,10,1],[0,1,2,4,5],[0,1,2,6,3],[0,1,5,9,13]];
  const offsets=Int8Array.from(shapes.flatMap(s=>Array.from({length:8},(_,k)=>s.map(p=>{
    let x=p&3,y=p>>2;
    if(k&1) [x,y]=[y,x];
    if(k&2) x=3-x;
    if(k&4) y=3-y;
    return x+4*y;
  })).flat()));
  function create(weights){
    const stride=weights.length/8;
    const fifth=stride===18**5;
    if(!fifth && stride!==18**4) throw Error('Wrong pattern count');
    return function value(b,parts){
      let sum=0;
      for(let i=0,k=0;i<64;i++,k+=5){
        const high=fifth?b[offsets[k+4]]:0;
        const key=b[offsets[k]]+18*(b[offsets[k+1]]+18*(b[offsets[k+2]]+18*(b[offsets[k+3]]+18*high)));
        const v=weights[(i>>3)*stride+key];
        sum+=v;
        if(parts) parts.push(v);
      }
      return sum;
    };
  }
  // Recover the exact starting values, then overwrite only changed entries.
  function unpack(width,base,data){
    if(![4,5].includes(width) || base.length!==8*65536) throw Error('Bad base model');
    const stride=18**width, weights=new Float32Array(8*stride);
    for(let s=0;s<8;s++){
      const start=s*stride;
      for(let i=0;i<18**4;i++){
        let j=i,key=0;
        for(let p=0;p<4;p++,j=Math.floor(j/18)) key|=Math.min(j%18,15)<<(4*p);
        weights[start+i]=base[s*65536+key];
      }
      for(let i=18**4;i<stride;i+=18**4) weights.copyWithin(start+i,start,start+18**4);
    }
    let bytes;
    if(typeof Buffer!=='undefined') bytes=Buffer.from(data,'base64');
    else {
      const raw=atob(data);
      bytes=new Uint8Array(raw.length);
      for(let i=0;i<raw.length;i++) bytes[i]=raw.charCodeAt(i);
    }
    const input=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    let last=-1;
    for(let pos=0;pos<bytes.length;){
      let delta=0,shift=0,byte;
      do{
        byte=input.getUint8(pos++);
        delta|=(byte&127)<<shift;
        shift+=7;
      }while(byte&128);
      last+=delta;
      if(delta<1||last>=weights.length) throw Error('Invalid pattern offset');
      weights[last]=input.getFloat32(pos,true);
      pos+=4;
    }
    return weights;
  }
  return {create,unpack};
})();
if(typeof module!=='undefined') module.exports=Wide;
