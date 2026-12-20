window.HHinit=async()=>{const bc=new BroadcastChannel('mockfs');const subs={},mem={};
 const get=p=>{if(p in mem)return mem[p];const v=localStorage.getItem('fs:'+p);return v?JSON.parse(v):undefined};
 const fire=p=>(subs[p]||[]).forEach(cb=>{const d=get(p);cb({exists:d!==undefined,data:()=>JSON.parse(JSON.stringify(d)),metadata:{hasPendingWrites:false,fromCache:false}})});
 bc.onmessage=e=>{mem[e.data.p]=e.data.o;fire(e.data.p)};
 return {doc:p=>({set:async o=>{mem[p]=JSON.parse(JSON.stringify(o));localStorage.setItem('fs:'+p,JSON.stringify(o));bc.postMessage({p,o});setTimeout(()=>fire(p),20)},onSnapshot:(cb)=>{(subs[p]||(subs[p]=[])).push(cb);setTimeout(()=>fire(p),50)}}),
   exists:async p=>get(p)!==undefined}};
