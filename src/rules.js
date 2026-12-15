export const normalize = v => String(v ?? '').replace(/\s+/g,' ').trim().toLowerCase();
export function assess(field,value,problem=''){
  if(problem) return {status:'review',reason:problem};
  const v=normalize(value);
  if(!v || (field.placeholders||[]).some(p=>normalize(p)===v)){
    return field.required ? {status:'missing',reason:'No confirmed answer'} : {status:'optional',reason:'Not yet confirmed'};
  }
  if(['n/a','na','not applicable'].includes(v)) return {status:'review',reason:'Applicability needs confirmation'};
  if(field.options?.length && !field.options.some(x=>normalize(x)===v)) return {status:'review',reason:'Value outside configured choices'};
  if(field.type==='number' && (!Number.isFinite(Number(value)) || v==='')) return {status:'review',reason:'Expected a number'};
  return {status:'present',reason:'Mapped value present; not an approval'};
}
export function safeName(s){return String(s||'').trim().replace(/[\/\\\u0000-\u001f]/g,'-').slice(0,180)}
export function formatOf(name){const ext=String(name).split('.').pop().toLowerCase();return ['docx','xlsx'].includes(ext)?ext:null}
export function matchTemplate(file,templates){
  const n=normalize(file.name);
  const m=templates.filter(t=>t.format===formatOf(file.name)&&(t.match||[]).some(x=>n.includes(normalize(x)))&&!(t.excludeMatch||[]).some(x=>n.includes(normalize(x))));
  return m.length===1?m[0]:null;
}
export function summarize(fields){return fields.reduce((a,f)=>(a[f.status]=(a[f.status]||0)+1,a),{present:0,missing:0,optional:0,review:0})}
