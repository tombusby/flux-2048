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
  // Compress one absent rank for evaluation only. Distinct tiles stay distinct.
  function transfer(board){
    if(!board.includes(14) || board.some(r=>r>14)) return board;
    let gap=13;
    while(gap>2 && board.includes(gap)) gap--;
    return gap>2 ? board.map(r=>r>gap?r-1:r) : board;
  }
  function adjusted(score,undos){
    return score/Math.max(1,undos);
  }
  // A losing spawn fills the last empty cell. Only the other rank can save it.
  function retry(state,d,random=Math.random,undos=0){
    const first=F.advance(state,d,random);
    if(!first || first.skip || undos || first.board.includes(0)) return first;
    const playable=s=>F.directions.some((_,dir)=>F.slide(s,dir));
    if(playable(first)) return first;
    const alternate={...first,board:first.board.slice()};
    alternate.board[first.added]=3-first.board[first.added];
    if(!playable(alternate)) return first;
    return {...F.advance(state,d,random),retried:true};
  }
  return {value:pairValue,rank,retry,adjusted,transfer};
})();
if(typeof module!=='undefined') module.exports=ScoreOnly;
