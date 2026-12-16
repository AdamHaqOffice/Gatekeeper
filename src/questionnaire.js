import {assess,normalize} from './rules.js';
import {sharedValues} from './workspace.js';

// Only explicitly mapped share keys can unify questions. No guessing from similar labels.
function signature(field){return JSON.stringify([field.type||'text',field.options?.length?[...field.options].sort():[]])}
export function buildQuestions(report,additional=[]){
  const sources=sharedValues(report),groups=new Map();
  const docs=[...report.rows.filter(r=>r.active&&r.template&&!r.template.readOnly&&r.scan&&!r.scan.error).map(r=>({file:r.active,template:r.template,mode:'revision',fields:r.scan.fields})),...additional];
  for(const d of docs){
    for(const field of d.fields){
      if(!field.editable||field.readOnly||field.status!=='missing')continue;
      const k=field.shareKey?'shared:'+field.shareKey+':'+signature(field):'unique:'+d.file.id+':'+field.key;
      if(!groups.has(k))groups.set(k,{id:k,label:field.label,field,targets:[],suggestions:[],conflict:false});
      const q=groups.get(k);
      q.targets.push({file:d.file,template:d.template,mode:d.mode,field});
      if(field.shareKey){
        const source=sources.get(field.shareKey);
        if(source){
          q.suggestions=source.values.filter(s=>assess(field,s.value).status==='present');
          q.conflict=source.conflict;
        }
      }
    }
  }
  return [...groups.values()].sort((a,b)=>b.targets.length-a.targets.length||a.label.localeCompare(b.label));
}
export function planQuestionAnswers(questions,answers){
  const documents=new Map(),issues=[];
  for(const q of questions){
    if(!Object.hasOwn(answers,q.id))continue;
    const value=String(answers[q.id]??'');
    if(!value.trim())continue;
    for(const t of q.targets){
      // Never prepare a write to a present, ambiguous, or read-only field.
      if(!t.field.editable||t.field.readOnly||t.field.status!=='missing'||t.template.readOnly){issues.push(q.label+': destination is not writable');continue}
      const check=assess(t.field,value);
      if(check.status!=='present'){issues.push(q.label+' ('+t.template.name+'): '+check.reason);continue}
      if(t.field.options?.length&&!t.field.options.includes(value)){issues.push(q.label+': select an exact configured option');continue}
      const id=t.mode+':'+t.file.id+':'+t.template.id;
      if(!documents.has(id))documents.set(id,{file:t.file,template:t.template,mode:t.mode,changes:{}});
      const d=documents.get(id);
      if(Object.hasOwn(d.changes,t.field.key)&&d.changes[t.field.key]!==value){issues.push(q.label+': competing answers');continue}
      d.changes[t.field.key]=value;
    }
  }
  return {documents:[...documents.values()],issues};
}
export function mergePreparedDraft(existing,prepared){
  if(existing&&String(existing.version)!==String(prepared.file.version))return {conflict:true,reason:'Existing draft was based on a different source version'};
  const changes={...(existing?.changes||{})};
  for(const [key,value] of Object.entries(prepared.changes)){
    if(Object.hasOwn(changes,key)&&changes[key]!==value)return {conflict:true,reason:'A different draft answer already exists'};
    changes[key]=value;
  }
  return {conflict:false,draft:{...existing,changes,version:prepared.file.version,mode:prepared.mode,prepared:true,templateId:prepared.template.id,fileId:prepared.file.id}};
}
