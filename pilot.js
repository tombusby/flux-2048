'use strict';
const Summit=(()=>{
  const F=typeof module==='undefined'?Flux:require('../../engine');
  const S=typeof module==='undefined'?ScoreOnly:require('../../score');
  // Match mt19937 and the integer draws in the native evaluation.
  function random(seed){
    const a=new Uint32Array(624);
    a[0]=seed;
    for(let i=1;i<624;i++) a[i]=Math.imul(1812433253,a[i-1]^(a[i-1]>>>30))+i;
    let at=624;
    function word(){
      if(at===624){
        for(let i=0;i<624;i++){
          const x=(a[i]&0x80000000)|(a[(i+1)%624]&0x7fffffff);
          a[i]=a[(i+397)%624]^(x>>>1)^((x&1)?0x9908b0df:0);
        }
        at=0;
      }
      let x=a[at++];
      x^=x>>>11;
      x^=(x<<7)&0x9d2c5680;
      x^=(x<<15)&0xefc60000;
      return (x^(x>>>18))>>>0;
    }
    function index(n){
      let v;
      do v=word()*n; while((v>>>0)<4294967296%n);
      return Math.floor(v/4294967296);
    }
    const draw=()=>index(10)===0?.95:0;
    draw.index=index;
    return draw;
  }
  function transfer(board,peak){
    if(peak<14) return board;
    if(peak===14) return S.transfer(board);
    for(let high=Math.max(...board);high>13;high--){
      let gap=high-1;
      while(gap>2 && board.includes(gap)) gap--;
      if(gap===2) break;
      board=board.map(x=>x>gap?x-1:x);
    }
    return board;
  }
  function game(seed,threshold,policy,expert,general){
    const draw=random(seed);
    let s=F.start(draw,false),undos=0,last=-100,previous=null;
    function frame(){
      return {...s,undos,attempts:s.moves+undos,canUndo:!!previous,
        over:Math.max(...s.board)>=17 || (!s.board.includes(0) && F.directions.every((_,d)=>!F.slide(s,d)))};
    }
    function undo(){
      if(previous){
        last=s.moves+undos++;
        s=previous;
        previous=null;
      }
      return frame();
    }
    function step(direction){
      const peak=Math.max(...s.board);
      if(peak>=17) return false;
      let next;
      if(direction!==undefined){
        next=F.advance(s,direction,draw);
        if(!next) return false;
      }else{
        const value=peak>=threshold?expert:general;
        const ranked=S.rank(s,b=>value(transfer(b,peak))),choice=F.choose(ranked);
        if(!choice) return false;
        direction=choice.d;
        next=policy?S.recover(s,direction,draw,ranked,s.moves+undos,last,policy===7):F.advance(s,direction,draw);
      }
      if(next.retries){
        undos+=next.retries;
        last=next.moves+undos-1;
      }
      previous=s;
      next.direction??=direction;
      s=next;
      return true;
    }
    return {step,frame,undo};
  }
  // The byte stream includes discarded slides. Checkpoints keep seeking cheap.
  function tape(record){
    const bytes=atob(record.attempts),checkpoints=[],first={};
    let s={board:Array.from(record.initial,c=>parseInt(c,18)),moves:0,score:0,bonus:false,charge:0,
      undos:0,attempts:0};
    function advance(state){
      let i=state.attempts;
      while(bytes.charCodeAt(i)&128) i++;
      const byte=bytes.charCodeAt(i),d=(byte>>5)&3,cell=byte&15;
      const next=F.slide(state,d);
      if(!next || next.board[cell] || !Number.isFinite(byte)) throw Error('Invalid recording');
      next.added=cell;
      next.board[cell]=1+((byte>>4)&1);
      next.retries=i-state.attempts;
      next.attempts=i+1;
      next.undos=state.undos+next.retries;
      next.direction=d;
      return next;
    }
    while(s.attempts<bytes.length){
      if(s.moves%128===0) checkpoints.push(s);
      s=advance(s);
      const peak=Math.max(...s.board);
      first[peak]??=s.moves;
    }
    if(s.score!==record.score || s.undos!==record.undos || s.attempts!==record.moves) throw Error('Incomplete recording');
    const length=s.moves;
    function seek(move){
      move=Math.max(0,Math.min(length,Math.floor(move)));
      if(move===length) return {...s,over:true};
      let current=checkpoints[move>>7];
      while(current.moves<move) current=advance(current);
      return current;
    }
    return {length,first,seek};
  }
  return {game,tape,transfer,random};
})();
if(typeof module!=='undefined') module.exports=Summit;
