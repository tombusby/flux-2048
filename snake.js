'use strict';
const Snake=(()=>{
  const F=typeof module==='undefined'?Flux:require('./engine');
  const w=typeof module==='undefined'?snakeWeights:require('./weights');
  function transform(p,k){
    let x=p%4,y=p>>2;
    if(k&1) [x,y]=[y,x];
    if(k&2) x=3-x;
    if(k&4) y=3-y;
    return x+4*y;
  }
  const paths=Array.from({length:8},(_,k)=>[0,1,2,3,7,6,5,4,8,9,10,11,15,14,13,12].map(i=>transform(i,k)));
  function progress(b){
    const peak=Math.max(...b);
    let best=0;
    for(const path of paths){
      let n=0;
      while(n<16 && peak-n>=2 && b[path[n]]===peak-n) n++;
      best=Math.max(best,n);
    }
    return best;
  }
  const patterns=[[0,1,2,3],[4,5,6,7],[0,1,4,5],[1,2,5,6],[5,6,9,10],[0,1,2,4],[0,1,2,6],[0,1,5,9]];
  const offsets=patterns.flatMap(a=>paths.flatMap((_,k)=>a.map(p=>transform(p,k))));
  function value(b,parts){
    // Compress gaps among large ranks so rare tiles reuse trained patterns.
    let top=0, mask=0;
    for(const v of b){top=Math.max(top,v);mask|=1<<v;}
    while(top>12){
      let gap=top-1;
      while(gap>2 && (mask&(1<<gap))) gap--;
      if(gap<=2) break;
      b=b.map(v=>v>gap?v-1:v);
      top--;mask=0;
      for(const v of b) mask|=1<<v;
    }
    return rawValue(b,w,parts);
  }
  function rawValue(b,weights,parts){
    if(b.some(v=>v>15)) b=b.map(v=>Math.min(15,v));
    let sum=0;
    for(let i=0;i<256;i+=4){
      const key=b[offsets[i]]|(b[offsets[i+1]]<<4)|(b[offsets[i+2]]<<8)|(b[offsets[i+3]]<<12);
      const v=weights[((i>>5)<<16)+key];
      if(parts) parts.push(v);
      sum+=v;
    }
    return sum;
  }
  // Penalize reversals of large tiles along the best of eight snake paths.
  function order(b,space=40){
    let best=Infinity,empty=0;
    for(let i=0;i<16;i++) if(!b[i]) empty++;
    for(let k=0;k<8;k++){
      const path=paths[k];
      let cost=0,prev=b[path[0]];
      for(let j=1;j<16;j++){
        const v=b[path[j]];
        if(v>prev) cost+=v*v*v-prev*prev*prev;
        if(cost>=best) break;
        prev=v;
      }
      best=Math.min(cost,best);
    }
    return space*empty-best;
  }
  function rank(state,depth=2,scale=12,leaf=null){
    function evaluate(s,n,root){
      let best=-Infinity;
      const ranks=root?[]:null;
      for(let d=0;d<4;d++){
        const next=F.slide(s,d);
        if(!next){ if(root) ranks.push(null); continue; }
        let v=0;
        const b=next.board;
        if(n===1) v=leaf?leaf(b):value(b)+scale*order(b);
        else if(next.skip) v=evaluate(next,n-1,false);
        else {
          let count=0;
          for(let i=0;i<16;i++) if(!b[i]){
            b[i]=1;
            v+=.9*evaluate(next,n-1,false);
            b[i]=2;
            v+=.1*evaluate(next,n-1,false);
            b[i]=0;count++;
          }
          v/=count;
        }
        v+=next.score-s.score;
        if(root) ranks.push({d,value:v,board:b});
        best=Math.max(best,v);
      }
      if(root) return ranks;
      if(best!==-Infinity) return best;
      return !leaf && progress(s.board)===16 && Math.max(...s.board)===17?1e9:0;
    }
    // Spend an extra ply on cramped boards where spawn outcomes matter most.
    if(depth===3 && state.board.filter(v=>!v).length>2) depth=2;
    return evaluate(state,depth,true);
  }
  return {paths,progress,value,rawValue,order,rank};
})();
if(typeof module!=='undefined') module.exports=Snake;
