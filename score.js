'use strict';
// Greedy final-score prediction. Only the board and banked points are inputs.
const ScoreOnly=(()=>{
  const F=typeof module==='undefined'?Flux:require('./engine');
  const w=typeof module==='undefined'?scoreWeights:require('./scoreWeights');
  function pairValue(b,parts,weights=w){
    let sum=0,base=0;
    for(let i=0;i<15;i++) for(let j=i+1;j<16;j++,base+=324){
      const v=weights[base+18*b[i]+b[j]];
      if(parts) parts.push(v);
      sum+=v;
    }
    return sum;
  }
  function rank(state,value=pairValue){
    return F.directions.map((_,d)=>{
      const next=F.slide(state,d);
      return next?{d,board:next.board,value:next.score+value(next.board)}:null;
    });
  }
  // An optional one-shot redraw. Decide before seeing the second draw.
  function retry(state,d,random=Math.random,policy=rank){
    const first=F.advance(state,d,random);
    if(!first || first.skip) return first;
    const estimate=s=>F.choose(policy(s))?.value ?? s.score;
    const actual=estimate(first);
    const trial=F.slide(state,d);
    let sum=0,count=0;
    for(let i=0;i<16;i++) if(!trial.board[i]){
      trial.board[i]=1;
      sum+=.9*estimate(trial);
      trial.board[i]=2;
      sum+=.1*estimate(trial);
      trial.board[i]=0;
      count++;
    }
    if(actual+1e-7>=sum/count) return first;
    return {...F.advance(state,d,random),retried:true};
  }
  return {value:pairValue,rank,retry};
})();
if(typeof module!=='undefined') module.exports=ScoreOnly;
