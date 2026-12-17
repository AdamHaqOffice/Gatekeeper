// Only fictional demo data is persisted. Live credentials, scans and files never go into browser storage.
const KEY='tabtell-demo-v2', LEGACY_KEY='gatekeeper-demo-v2', LIMIT=2500000;
function encode(a){let s='';for(let i=0;i<a.length;i+=16384)s+=String.fromCharCode(...a.subarray(i,i+16384));return btoa(s)}
function decode(s){return Uint8Array.from(atob(s),x=>x.charCodeAt(0))}
export function loadDemo(fresh){
  try{const raw=localStorage.getItem(KEY)??localStorage.getItem(LEGACY_KEY);if(!raw||raw.length>LIMIT)return fresh;const d=JSON.parse(raw);if(d.schema!==2||!Array.isArray(d.items)||!Array.isArray(d.blobs))return fresh;
    const fixed=new Set(fresh.config.templates.map(t=>t.id));const items=d.items.filter(x=>!fixed.has(x.id));for(const x of fresh.items.filter(x=>fixed.has(x.id)))items.push(x);
    const blobs=new Map(d.blobs.filter(([id])=>!fixed.has(id)).map(([id,b])=>[id,decode(b)]));for(const id of fixed)blobs.set(id,fresh.blobs.get(id));
    return {...fresh,items,blobs,reminders:Array.isArray(d.reminders)?d.reminders:[]};
  }catch{return fresh}
}
export function storeDemo(w){try{const raw=JSON.stringify({schema:2,items:w.items,reminders:w.reminders||[],blobs:[...w.blobs].map(([id,b])=>[id,encode(b)])});if(raw.length>LIMIT)return false;localStorage.setItem(KEY,raw);localStorage.removeItem(LEGACY_KEY);return true}catch{return false}}
export function clearDemo(){try{localStorage.removeItem(KEY);localStorage.removeItem(LEGACY_KEY)}catch{}}
