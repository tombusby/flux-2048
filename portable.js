'use strict';
// Inference-only code. Both formats are independent of the teacher weights.
const FluxStudent=(()=>{
  const views=Array.from({length:8},(_,t)=>Array.from({length:16},(_,p)=>{
    let x=p&3,y=p>>2;
    if(t&1) [x,y]=[y,x];
    if(t&2) x=3-x;
    if(t&4) y=3-y;
    return 4*y+x;
  }));
  const patterns=[[0,1,2,3,4],[4,5,6,7,1],[0,1,4,5,2],[1,2,5,6,0],
                  [5,6,9,10,1],[0,1,2,4,5],[0,1,2,6,3],[0,1,5,9,13]];
  const offsets=Uint8Array.from(patterns.flatMap(p=>views.flatMap(v=>p.map(i=>v[i]))));
  function unpack(bytes){
    const count=8*14**4;
    const stride=bytes.length/count;
    if(stride!==12 && stride!==16) throw Error('Invalid row stride');
    const bits=stride===12?5:7,mask=(1<<bits)-1;
    const weights=new Float32Array(count*14);
    for(let i=0,k=0;i<bytes.length;i+=stride){
      const mid=((bytes[i]|(bytes[i+1]<<8))<<16>>16)*2;
      const radius=2**(bytes[i+2]/16);
      for(let j=0;j<14;j++){
        const bit=24+j*bits,b=i+(bit>>3);
        const code=((bytes[b]|(bytes[b+1]<<8))>>(bit&7))&mask;
        weights[k++]=mid+radius*(2*code/mask-1);
      }
    }
    return weights;
  }
  function table(bytes){
    const w=unpack(bytes),ranks=new Uint8Array(16);
    return function value(b){
      for(let i=0;i<16;i++) ranks[i]=Math.min(b[i],13);
      let sum=0;
      for(let i=0,k=0;i<64;i++,k+=5){
        let key=i>>3;
        for(let j=3;j>=0;j--) key=key*14+ranks[offsets[k+j]];
        sum+=w[key*14+ranks[offsets[k+4]]];
      }
      return sum;
    };
  }
  function network(bytes){
    const h=bytes.length/(290*4);
    if(!Number.isInteger(h) || h<1 || h>512) throw Error('Invalid network width');
    const w=new Float32Array(Uint8Array.from(bytes).buffer);
    if(w.some(x=>!Number.isFinite(x))) throw Error('Invalid weights');
    const a=new Float32Array(h),bias=w.subarray(288*h,289*h);
    return function value(b){
      let sum=0;
      for(const perm of views){
        a.set(bias);
        for(let k=0;k<16;k++){
          const index=(18*k+b[perm[k]])*h;
          for(let j=0;j<h;j++) a[j]+=w[index+j];
        }
        for(let j=0;j<h;j++) sum+=Math.max(.05*a[j],a[j])*w[289*h+j];
      }
      // The training logit is the mean over views plus slide points/800.
      // Scale to points before ScoreOnly.rank adds the slide reward.
      return 100*sum;
    };
  }
  return {table,network,unpack};
})();
if(typeof module!=='undefined') module.exports=FluxStudent;
