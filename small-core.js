'use strict';
// The small full-snake player: one packed file of weights and small.wasm. Works in a worker, in a page and in Node. See README.md here.
const SmallPlayer=(()=>{
  const EVENTS=['moved','won','dead','stuck'],WHO=['sets','joins','doors','back','anneal'],HEAD=11;
  class Player{
    constructor(wasm){this.wasm=wasm;}
    static async create(bytes){return new Player((await WebAssembly.instantiate(bytes,{})).instance.exports);}
    // Reads the file from CHUNKS (an async iterable of Uint8Arrays) of BYTES in all; each part is written into the module and unpacked as
    // soon as it is there, which blocks for up to two seconds. progress({received,unpacked,bytes}) after every chunk and part.
    async load(chunks,bytes,progress=()=>{}){
      const head=new Uint8Array(HEAD),room=n=>this.wasm.room(n);
      let received=0,unpacked=0,at=0,have=0,size=0; // HAVE of the SIZE bytes of this part are there, from address AT once its head is known
      for await(let chunk of chunks){
        received+=chunk.length;
        progress({received,unpacked,bytes});
        while(chunk.length){
          const k=Math.min(chunk.length,(size||HEAD)-have),part=chunk.subarray(0,k);
          if(size) new Uint8Array(this.wasm.memory.buffer,at+have,k).set(part); else head.set(part,have);
          have+=k;chunk=chunk.subarray(k);
          if(!size&&have===HEAD){
            size=HEAD+new DataView(head.buffer).getUint32(3,true);at=room(size);
            new Uint8Array(this.wasm.memory.buffer,at,HEAD).set(head);
          }
          if(size&&have===size){
            this.wasm.load();unpacked+=size;size=have=0;
            progress({received,unpacked,bytes});
          }
        }
      }
      if(have||bytes&&received!==bytes) throw Error('The weights are not complete.');
    }
    // SEED: a whole number up to 2^53 or a BigInt. BOARD: 16 ranks (0 empty, 1 for a 2, 17 for 131,072) in rows, or none for two random tiles.
    start(seed,board){
      const s=BigInt(seed);
      new Uint32Array(this.wasm.memory.buffer,this.wasm.state(),16).set(board??Array(16).fill(0));
      this.wasm.start(Number(s&0xffffffffn),Number(s>>32n&0xffffffffn));
      this.event='moved';
      return this.frame();
    }
    // Up to N moves, each with its redraws. Returns the event: moved, won (full snake), dead or stuck (too much mass for a full snake).
    step(n=1){return this.event=EVENTS[this.wasm.step(n)];}
    frame(){
      const v=new Uint32Array(this.wasm.memory.buffer,this.wasm.state(),40);
      return {board:[...v.subarray(0,16)],moves:v[16],undos:v[17],direction:v[18],cell:v[19],retries:v[20],mass:v[21],who:WHO[v[22]],
        by:Object.fromEntries(WHO.map((w,i)=>[w,{moves:v[24+2*i],undos:v[25+2*i]}])),event:this.event,over:this.event!=='moved'};
    }
    // Every draw since the last call, in order: {direction, cell, rank, undone}. undone: this draw was taken back and drawn again.
    draws(){
      const raw=new Uint8Array(this.wasm.memory.buffer,this.wasm.log(),this.wasm.logged()),out=Array(raw.length);
      for(let i=0;i<raw.length;i++) out[i]={direction:raw[i]>>5&3,cell:raw[i]&15,rank:(raw[i]>>4&1)+1,undone:raw[i]>127};
      this.wasm.clear();
      return out;
    }
    forget(){this.wasm.clear();}
    get memory(){return this.wasm.memory.buffer.byteLength;}
  }
  return {Player,EVENTS,WHO};
})();
if(typeof module!=='undefined') module.exports=SmallPlayer;
