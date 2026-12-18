'use strict';
// Cells store exponents. Zero means empty.
const Flux = (() => {
  const directions = ['Up', 'Right', 'Down', 'Left'];
  const lines = directions.map((_, d) =>
    Array.from({length: 4}, (_, i) =>
      Array.from({length: 4}, (_, j) => [4*j+i, 4*i+3-j, 12-4*j+i, 4*i+j][d])));
  function rng(seed) {
    return () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
  }
  function spawn(board, random) {
    const empty = [];
    board.forEach((v,i) => { if (!v) empty.push(i); });
    if (!empty.length) return;
    const i = empty[random.index ? random.index(empty.length) : Math.floor(random()*empty.length)];
    board[i] = random() < .9 ? 1 : 2;
    return i;
  }
  function start(random = Math.random, bonus = true) {
    const board = Array(16).fill(0);
    spawn(board, random);
    spawn(board, random);
    return {board, bonus, charge:0, score:0, moves:0};
  }
  function slide(state, d) {
    const board = Array(16).fill(0);
    let gain = 0, merges = 0, changed = false;
    for (const line of lines[d]) {
      let n = 0, last = 0;
      for (const i of line) {
        const v = state.board[i];
        if (!v) continue;
        if (v === last) {
          board[line[n-1]]++;
          gain += 2 ** (v+1);
          merges++;
          last = 0;
        } else {
          if (line[n] !== i) changed = true;
          board[line[n++]] = last = v;
        }
      }
    }
    if (!changed && !merges) return null;
    const charge = state.bonus ? state.charge + merges : 0;
    return {board, bonus:state.bonus, charge:charge%8, skip:charge>=8, score:state.score+gain, moves:state.moves+1};
  }
  function advance(state,d,random = Math.random) {
    const next = slide(state,d);
    if (next && !next.skip) next.added = spawn(next.board,random);
    return next;
  }
  function features({board:b, charge, skip}) {
    let empty=0, pairs=0, rough=0, disorder=0, weighted=0, peak=0, edge=0, corner=0;
    for (let i=0;i<16;i++) {
      const v=b[i];
      if (!v) empty++;
      peak=Math.max(peak,v);
      const x=i%4, y=i>>2;
      if (x===0 || x===3 || y===0 || y===3) edge=Math.max(edge,v);
      if ((x===0 || x===3) && (y===0 || y===3)) corner=Math.max(corner,v);
    }
    for (const d of [0,3]) for (const line of lines[d]) {
      let up=0,down=0,a=0,c=0;
      for (let j=1;j<4;j++) {
        const v=b[line[j-1]], w=b[line[j]];
        if (v && w) {
          rough+=Math.abs(v-w);
          if (v===w) pairs++;
        }
        up+=Math.max(0,v-w);
        down+=Math.max(0,w-v);
        a+=Math.max(0,v*v-w*w);
        c+=Math.max(0,w*w-v*v);
      }
      disorder+=Math.min(up,down);
      weighted+=Math.min(a,c);
    }
    return [empty/16,pairs/8,rough/64,disorder/32,weighted/256,
      peak/12,(peak-edge)/8,(peak-corner)/8,charge/8,skip?1:0];
  }
  function forward(x,m) {
    const hidden = m.weights.map((row,j)=>{
      let z=m.bias[j];
      for(let i=0;i<x.length;i++) z+=x[i]*row[i];
      return Math.tanh(z);
    });
    let value=m.offset;
    for(let i=0;i<hidden.length;i++) value+=hidden[i]*m.out[i];
    return {value,hidden};
  }
  function rank(state,m,depth=1) {
    return directions.map((_,d)=>{
      const s=slide(state,d);
      if(!s) return null;
      const x=features(s), result=forward(x,m);
      if(depth>1) {
        let total=0,count=0;
        function best() {
          let v=-5;
          for(const r of rank(s,m,depth-1)) if(r) v=Math.max(v,r.value);
          return v;
        }
        if(s.skip) result.value=best();
        else {
          for(let i=0;i<16;i++) if(!s.board[i]) {
            s.board[i]=1;
            total+=.9*best();
            s.board[i]=2;
            total+=.1*best();
            s.board[i]=0;
            count++;
          }
          result.value=total/count;
        }
      }
      return {...result,x,d};
    });
  }
  function choose(ranks) {
    return ranks.reduce((a,b)=>b && (!a || b.value>a.value)?b:a,null);
  }
  return {directions,rng,start,slide,advance,features,forward,rank,choose};
})();
if(typeof module!=='undefined') module.exports=Flux;
