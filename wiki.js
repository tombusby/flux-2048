'use strict';
// Tooltips repeat values that the figures or their tables already show.
(()=>{
  const tip=document.createElement('div'),value=document.createElement('b'),label=document.createElement('span');
  tip.id='tooltip';
  tip.hidden=true;
  tip.append(value,label);
  document.body.append(tip);
  const show=(mark,x,y)=>{
    value.textContent=mark.dataset.value;
    label.textContent=mark.dataset.tip;
    tip.hidden=false;
    const r=tip.getBoundingClientRect();
    tip.style.left=Math.max(8,Math.min(innerWidth-r.width-8,x+14))+'px';
    tip.style.top=(y+r.height+24>innerHeight?y-r.height-12:y+16)+'px';
  };
  for(const mark of document.querySelectorAll('.mark')){
    mark.setAttribute('role','img');
    mark.setAttribute('aria-label',mark.dataset.value+', '+mark.dataset.tip);
    mark.onpointermove=e=>show(mark,e.clientX,e.clientY);
    mark.onfocus=()=>{const r=mark.getBoundingClientRect();show(mark,r.left+r.width/2,r.top+20);};
    mark.onpointerleave=mark.onblur=()=>{tip.hidden=true;};
  }
  addEventListener('keydown',e=>{if(e.key==='Escape') tip.hidden=true;});
  document.querySelector('nav [aria-current]').scrollIntoView({block:'nearest',inline:'center'});
})();
