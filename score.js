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
    return Math.max(0,score-outcomes.cost*Math.max(0,undos-1));
  }
  const outcomes=typeof module==='undefined'?undoWeights:require('./undoWeights');
  function merge(b){
    for(let i=0;i<16;i++) if(b[i] && ((i%4 && b[i]===b[i-1]) || (i>=4 && b[i]===b[i-4]))) return true;
    return false;
  }
  // Match undo/train.cpp. We only need slide simulation for a single hole
  // with no merges. Each legal slide then leaves exactly one empty cell.
  function risk(first){
    const b=first.board,empty=b.indexOf(0);
    if((empty>=0 && b.indexOf(0,empty+1)>=0) || merge(b)) return -1;
    const trial=b.slice();
    trial[first.added]=0;
    let chances=0;
    for(let i=0;i<16;i++) if(!trial[i]){
      trial[i]=1; if(merge(trial)) chances+=9;
      trial[i]=2; if(merge(trial)) chances++;
      trial[i]=0;
    }
    if(!chances) return -1;
    if(empty<0) return Number(chances>=5);
    let danger=10;
    for(let d=0;d<4;d++){
      const next=F.slide(first,d);
      if(!next) continue;
      const t=next.board,i=t.indexOf(0);
      t[i]=1; let loss=merge(t)?0:9;
      t[i]=2; if(!merge(t)) loss++;
      danger=Math.min(danger,loss);
      if(!danger) return -1;
    }
    return (danger>=9?2:4)+Number(chances>=10);
  }
  function worthRetry(group,undos){
    if(group<0) return false;
    const row=outcomes.groups[group];
    return (undos===0?row.free:row.paid)>0;
  }
  function retry(state,d,random=Math.random,undos=0){
    const first=F.advance(state,d,random);
    if(!first || first.skip) return first;
    const group=risk(first);
    if(!worthRetry(group,undos)) return first;
    return {...F.advance(state,d,random),retried:true,risk:group};
  }
  // Match six/night/train.cpp policy 3. A fatal spawn has only one
  // possible cell, so each legal direction has at most two fatal draws.
  function recover(state,d,random,ranked,attempts,last,redraw=false){
    let next=F.advance(state,d,random);
    if(!next || next.skip) return next;
    let retries=0;
    if(next.board.includes(0) && attempts+1-last>8 && risk(next)>=0){
      next=F.advance(state,d,random);
      retries++;
    }
    const dead=()=>!next.board.includes(0) && !merge(next.board);
    if(dead()){
      const others=ranked.filter(r=>r && r.d!==d).sort((a,b)=>b.value-a.value);
      for(;;){
        if(redraw){
          const other=next.board.slice();
          other[next.added]=3-other[next.added];
          // Both ranks losing means this slide can't be rescued. Even when
          // a 4 is required, the chance of 256 misses is below 2e-12.
          if(merge(other)) for(let k=0;k<256 && dead();k++){
            next=F.advance(state,d,random);
            retries++;
          }
        }else{
          next.board[next.added]=3-next.board[next.added];
          retries++;
        }
        if(!dead() || !others.length) break;
        d=others.shift().d;
        next=F.advance(state,d,random);
        retries++;
        if(!dead()) break;
      }
    }
    return {...next,retries,direction:d};
  }
  return {value:pairValue,rank,retry,recover,adjusted,transfer,risk,worthRetry,undoCost:outcomes.cost};
})();
if(typeof module!=='undefined') module.exports=ScoreOnly;
