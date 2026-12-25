'use strict';
// Reads a recorded full snake and shows it one step at a time, undone slides included.
// A step is a slide with its new tile, or an undo. A kept slide is one step, an undone one is two.
// The recording is played once with the site's rules when it opens, which finds the milestones.
const WinTape=(()=>{
  const F=typeof module==='undefined'?Flux:require('../../../engine');
  const gap=512; // steps between saved boards, so that jumping about stays cheap
  // Largest tiles first: a first 32,768, 65,536 and 131,072, then the row below it again.
  const goals=[[15],[16],[17],[17,16],[17,16,15],[17,16,15,14],[17,16,15,14,13],[17,16,15,14,13,12],[17,16,15,14,13,12,11]];
  function open(record){
    const bytes=Uint8Array.from(atob(record.attempts),c=>c.charCodeAt(0));
    const player=i=>{ // who made slide i
      let a=0,b=record.players.length-1;
      while(a<b){const m=(a+b+1)>>1;if(record.players[m][0]<=i) a=m;else b=m-1;}
      return record.players[b][1];
    };
    function slide(s,i){
      const byte=bytes[i],d=byte>>5&3,cell=byte&15,next=F.slide(s,d);
      if(!next || next.board[cell]) throw Error('This recording is damaged.');
      next.board[cell]=1+(byte>>4&1);
      return {board:next.board,score:next.score,moves:next.moves,bonus:false,charge:0,direction:d,added:cell,tile:2<<(byte>>4&1)};
    }
    // From one kept slide to the next, past the undone ones between them.
    function keep(s){
      let i=s.at;
      while(bytes[i]&128) i++;
      const n=slide(s,i),retries=i-s.at;
      return Object.assign(n,{kind:'move',retries,at:i+1,step:s.step+2*retries+1,undos:s.undos+retries,player:player(i)});
    }
    const start={board:Array.from(record.initial,c=>parseInt(c,18)),score:0,moves:0,bonus:false,charge:0,
      kind:'start',retries:0,at:0,step:0,undos:0,player:player(0)};
    const saved=[start],marks=[];
    let s=start;
    while(s.at<bytes.length){
      const n=keep(s);
      while(saved.length*gap<n.step) saved.push(s);
      s=n;
      while(marks.length<goals.length && goals[marks.length].every(r=>s.board.includes(r))) marks.push({goal:goals[marks.length],step:s.step,move:s.moves});
    }
    const last=s,length=s.step;
    if(s.moves!==record.moves || s.undos!==record.undos || s.score!==record.score) throw Error('This recording is incomplete.');
    let near=start; // the kept slide shown last: playing on starts from there
    function seek(step){
      step=Math.max(0,Math.min(length,Math.floor(step)));
      let s=saved[Math.min(saved.length-1,Math.floor(step/gap))];
      if(near.step<=step && near.step>s.step) s=near;
      while(s.at<bytes.length){
        const n=keep(s);
        if(n.step>step) break;
        s=n;
      }
      near=s;
      const past=step-s.step;
      if(!past) return {...s,over:step===length};
      const i=s.at+(past-1>>1),n=slide(s,i),retry=(past+1)>>1;
      const shown={step,at:i+1,retries:retry,player:player(i),over:false};
      // Odd: the slide that will be taken back. Even: the board as it was before it.
      return past%2?{...n,...shown,kind:'try',undos:s.undos+retry-1}:
        {...s,...shown,kind:'undo',undos:s.undos+retry,added:undefined,direction:n.direction,tile:n.tile};
    }
    // The next slide that is taken back, or null.
    function undone(step){
      const s=seek(step);
      let i=s.at;
      while(i<bytes.length && !(bytes[i]&128)) i++;
      if(i===bytes.length) return null;
      let a=step,b=length; // steps never go back in slides
      while(a<b){const m=(a+b)>>1;if(seek(m).at<i+1) a=m+1;else b=m;}
      return a;
    }
    return {length,marks,seek,undone,last};
  }
  return {open};
})();
if(typeof module!=='undefined') module.exports=WinTape;
