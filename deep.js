'use strict';
// Flat layout shared with deep-train.cpp. One active rank per board position.
const Deep=(()=>{
  const A=128,B=64,H=16*18*A,J=H+A,K=J+A*B,L=K+B;
  const length=L+B+1;
  function create(weights){
    if(weights.length!==length || !weights.every(Number.isFinite)) throw Error('Invalid dense checkpoint');
    const a=new Float32Array(A), b=new Float32Array(B);
    function value(board,activations){
      for(let i=0;i<A;i++) a[i]=weights[H+i];
      for(let p=0;p<16;p++){
        const row=(p*18+board[p])*A;
        for(let i=0;i<A;i++) a[i]+=weights[row+i];
      }
      for(let j=0;j<B;j++) b[j]=weights[K+j];
      for(let i=0;i<A;i++){
        if(a[i]<0) a[i]*=.05;
        const row=J+i*B;
        for(let j=0;j<B;j++) b[j]+=a[i]*weights[row+j];
      }
      let y=weights[length-1];
      for(let j=0;j<B;j++){
        if(b[j]<0) b[j]*=.05;
        y+=b[j]*weights[L+j];
      }
      if(activations) activations.push(...a,...b);
      return y*10000;
    }
    return value;
  }
  return {create,length};
})();
if(typeof module!=='undefined') module.exports=Deep;
