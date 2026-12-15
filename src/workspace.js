import {matchTemplate,summarize,normalize,assess} from './rules.js';
export const FOLDER='application/vnd.google-apps.folder';
export function discoverProjects(w){
  return w.config.projectParents.flatMap(p=>{
    const excluded=new Set((p.exclude||[]).map(normalize));
    return w.items.filter(x=>x.mimeType===FOLDER&&x.parents?.includes(p.id)&&!excluded.has(normalize(x.name))).map(x=>({...x,path:p.name,pathId:p.id})).concat(p.allowDirectFiles?[{id:p.id,name:p.name+' — proposals',path:p.name,pathId:p.id,collection:true}]:[]);
  }).sort((a,b)=>a.path.localeCompare(b.path)||a.name.localeCompare(b.name));
}
export function projectFiles(w,projectId){
  const protectedIds=new Set([...w.config.templates.map(t=>t.id),...(w.config.protectedIds||[])]);
  // A project-specific checklist may also be the reference mapping source.
  const actualReference=new Set(w.config.templates.filter(t=>t.readOnly).map(t=>t.id));
  return w.items.filter(x=>x.parents?.includes(projectId)&&x.mimeType!==FOLDER&&(!protectedIds.has(x.id)||actualReference.has(x.id)));
}
export function templatesFor(w,p){return w.config.templates.filter(t=>!t.paths?.length||t.paths.includes(p?.path))}
export function mappingFor(w,p,file){
  const ts=templatesFor(w,p),explicit=file.appProperties?.templateId;
  if(explicit){const t=ts.find(t=>t.id===explicit);if(t&&t.format===String(file.name).split('.').pop().toLowerCase())return t}
  return matchTemplate(file,ts);
}
export function revisionGroups(files,masterIds=[]){
  const byId=new Map(files.map(f=>[f.id,f])),masters=new Set(masterIds);
  const roots=new Map();
  function root(f){
    if(roots.has(f.id))return roots.get(f.id);
    const visited=new Set();let x=f;
    while(x.appProperties?.sourceId&&byId.has(x.appProperties.sourceId)&&!masters.has(x.appProperties.sourceId)){
      if(visited.has(x.id))return f.id;visited.add(x.id);x=byId.get(x.appProperties.sourceId);
    }
    roots.set(f.id,x.id);return x.id;
  }
  const groups=new Map();
  for(const f of files){const k=root(f);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(f)}
  return Array.from(groups,([rootId,history])=>{
    const parents=new Set(history.map(x=>x.appProperties?.sourceId).filter(id=>byId.has(id)&&root(byId.get(id))===rootId));
    const leaves=history.filter(x=>!parents.has(x.id));
    const ordered=[...history].sort((a,b)=>String(b.createdTime||b.modifiedTime||'').localeCompare(String(a.createdTime||a.modifiedTime||''))||String(b.id).localeCompare(String(a.id)));
    return {rootId,history:ordered,active:leaves.length===1?leaves[0]:null,conflict:leaves.length!==1,leaves};
  }).sort((a,b)=>(a.active||a.history[0]).name.localeCompare((b.active||b.history[0]).name));
}
export function freshScan(file,cache){const s=cache.get(file.id);return s&&String(s.version)===String(file.version??file.modifiedTime??'')?s:null}
export function fileState(file,template,cache){
  if(!template)return {key:'unmapped',label:'Supporting / unmapped'};
  const s=freshScan(file,cache);
  if(!s)return {key:'unscanned',label:cache.has(file.id)?'Changed · rescan':'Not scanned'};
  if(s.error)return {key:'failed',label:'Scan failed'};
  const c=s.counts||summarize(s.fields||[]);
  if(c.missing||c.review)return {key:'attention',label:c.missing+' missing · '+c.review+' review',counts:c};
  if(!s.fields?.length)return {key:'unscanned',label:'No configured fields'};
  return {key:'clear',label:'Mapped fields checked',counts:c};
}
export function projectReport(w,p,cache){
  const files=projectFiles(w,p.id),groups=revisionGroups(files,w.config.templates.map(t=>t.id)), rows=[],findings=[];
  const totals={files:files.length,documents:groups.length,scanned:0,missing:0,review:0,unscanned:0,failed:0,unmapped:0,clear:0,conflicts:0};
  for(const g of groups){
    if(g.conflict){totals.conflicts++;rows.push({...g,file:g.history[0],state:{key:'conflict',label:'Multiple revision branches'}});findings.push({file:g.history[0],status:'review',label:'Multiple revision branches — choose the current file',group:g});continue}
    const file=g.active,t=mappingFor(w,p,file),state=fileState(file,t,cache),s=freshScan(file,cache);
    rows.push({...g,file,template:t,state,scan:s});
    if(state.key==='unmapped')totals.unmapped++;
    else if(state.key==='unscanned')totals.unscanned++;
    else if(state.key==='failed')totals.failed++;
    else{totals.scanned++;if(state.key==='clear')totals.clear++;totals.missing+=state.counts?.missing||0;totals.review+=state.counts?.review||0}
    if(s&&!s.error)for(const f of s.fields||[])if(['missing','review'].includes(f.status))findings.push({file,template:t,field:f,status:f.status,label:f.label});
  }
  const available=templatesFor(w,p).filter(t=>!t.readOnly);
  const coverage=available.map(t=>({template:t,present:files.some(f=>mappingFor(w,p,f)?.id===t.id)}));
  return {project:p,rows,findings,totals,coverage};
}
export function sharedValues(report,excludeFileId){
  const values=new Map();
  for(const row of report.rows){if(!row.active||row.active.id===excludeFileId||!row.scan||row.scan.error)continue;
    for(const f of row.scan.fields||[]){
      if(f.status!=='present'||!f.shareKey)continue;
      const old=values.get(f.shareKey)||{values:[],conflict:false};
      if(!old.values.some(v=>normalize(v.value)===normalize(f.value)&&v.fileId===row.active.id))old.values.push({value:f.value,fileId:row.active.id,fileName:row.active.name});
      old.conflict=new Set(old.values.map(v=>normalize(v.value))).size>1;values.set(f.shareKey,old);
    }
  }return values;
}
export function effectiveFields(fields,changes){
  return fields.map(f=>{
    if(!f.editable||!Object.hasOwn(changes,f.key)||changes[f.key].trim()==='')return f;
    const value=changes[f.key];return {...f,value,...assess(f,value),draft:true};
  });
}
export function validProjectName(name){return typeof name==='string'&&name.trim().length>=2&&name.trim().length<=150&&!/[\/\\\u0000-\u001f]/.test(name)&&!['.','..'].includes(name.trim())}
