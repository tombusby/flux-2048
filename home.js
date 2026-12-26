'use strict';
// The front page: connects the solver (full.js) to the buttons, the keys and the address. #board- with 16 letters, one rank a cell, starts from that board.
(()=>{
  const $=id=>document.getElementById(id);
  const enter=()=>FullGame.open(/^(?:board|full)-([0-9a-h]{16})$/i.exec(location.hash.slice(1))?.[1]);
  $('play').onclick=FullGame.play;
  $('step').onclick=()=>FullGame.step(1);
  addEventListener('hashchange',enter);
  addEventListener('keydown',e=>{
    if(e.ctrlKey || e.metaKey || e.altKey || !FullGame.ready() || e.target.matches('select,input,summary')) return; // a key alone never starts a download
    if(e.code==='Space' && !e.target.matches('button,a')){e.preventDefault();FullGame.play();}
    else if(e.key==='ArrowRight'){e.preventDefault();FullGame.step(1);}
  });
  enter();
})();
