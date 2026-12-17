'use strict';
function paintBoard(element,state){
  const colors=['','#adefdf','#b1d9ff','#c6baff','#f8c1eb','#ffb297','#ffda7c','#dcfc87','#59e5c4','#739dff','#975cff','#ff785a','#ffce48','#99f7a5','#f892b4','#95c9ff','#ddadff','#fff3bd'];
  element.innerHTML=state.board.map((v,i)=>{
    const color=v?colors[Math.min(v,17)]:'';
    return '<div class="tile '+(i===state.added?'add ':'')+(v>=14?'huge':v>=10?'large':'')+'" style="background-color:'+color+';color:'+(v===10?'white':'inherit')+'">'+(v?2**v:'')+'</div>';
  }).join('');
}
