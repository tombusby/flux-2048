'use strict';
// A full game with a relay of players, off the UI thread. Each player's weights are fetched
// when its turn comes, and replace the previous player's in memory.
importScripts('relay-core.js');
let game,engine,manifest,loaded=-1,at=0,taken=[],over=null;
async function get(name,format='arrayBuffer'){
  for(let tries=0;;tries++){
    try{
      const res=await fetch(name,{cache:tries?'reload':'default'});
      if(!res.ok) throw Error(name+' returned '+res.status);
      return await res[format]();
    }catch(error){
      if(tries===2) throw error;
      await new Promise(resolve=>setTimeout(resolve,500*(tries+1)));
    }
  }
}
// The five-cell weights are a script. Unpack it in a worker of its own, which then goes away
// with its copies.
const fiveCell=()=>new Promise((resolve,reject)=>{
  const helper=new Worker('relay-base.js');
  helper.onmessage=({data})=>{helper.terminate();resolve(data);};
  helper.onerror=e=>{helper.terminate();reject(Error('The five-cell weights did not load.'));};
});
// Pass over players whose goal the board already meets, then load the one that is due.
async function prepare(){
  const {players}=manifest;
  for(;at<players.length-1;at++){
    engine.use(players[at]);
    if(!engine.due()) break;
  }
  const player=players[at];
  taken[at]=engine.frame().moves;
  if(loaded===at) return engine.use(player);
  postMessage({frame:frame(),loading:true,game});
  loaded=-1;
  const say=text=>postMessage({game,message:'Loading '+player.title+text});
  say('…');
  const files=player.weights?await get(player.weights,'json'):player;
  await engine.load(player,files,player.scoring==='points'?await fiveCell():null,get,
    (done,all)=>say(' · '+Math.round(done/1e6)+' of '+Math.round(all/1e6)+' MB'));
  loaded=at;
}
const frame=()=>({...engine.frame(),stage:at,taken:taken.slice(),over:!!over,end:over});
self.onmessage=async({data})=>{
  try{
    if(data.start){
      engine??=await Relay.create(await get('relay.wasm'));
      manifest??=await get('relay.json','json');
      game=data.game;
      at=0;
      taken=manifest.players.map(()=>null);
      over=null;
      engine.start(data.seed,data.board);
      await prepare();
    }else{
      // Skipping stops at the next handover ('player') or at the end ('end').
      const until=performance.now()+(data.skip?120:30),from=at;
      for(let left=data.skip?Infinity:data.steps;left>0 && !over;){
        const count=Math.min(left,16),event=engine.play(count);
        left-=count;
        if(event==='goal'){
          await prepare();
          if(data.skip!=='end') break;
        }else if(event!=='moved') over=event;
        if(performance.now()>=until) break;
      }
      if(data.skip && !over && (data.skip==='end' || at===from)) return postMessage({frame:frame(),skipping:data.skip,game});
    }
    postMessage({frame:frame(),game});
  }catch(error){
    postMessage({game,error:error instanceof RangeError?'This device does not have enough free memory.':error.message});
  }
};
