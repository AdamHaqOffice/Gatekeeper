import {normalize} from './rules.js';
export function localDay(date=new Date()){return date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0')}
export function dayAfter(day,n){const [y,m,d]=day.split('-').map(Number);return localDay(new Date(y,m-1,d+n,12))}
export function validDay(v){return typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&dayAfter(v,0)===v}
export function validateReminder(r){
  if(!r||typeof r.id!=='string'||!/^[A-Za-z0-9-]{10,80}$/.test(r.id))throw Error('Invalid reminder ID');
  const text=(s,n,label,required=false)=>{if(typeof s!=='string'||s.length>n||(required&&!s.trim()))throw Error('Invalid '+label);return s.trim()};
  const out={id:r.id,projectId:text(r.projectId,200,'project',true),title:text(r.title,180,'title',true),owner:text(r.owner||'',100,'assignee'),notes:text(r.notes||'',1000,'notes'),due:r.due||'',snooze:r.snooze||'',done:r.done===true,link:null};
  for(const v of [out.due,out.snooze])if(v&&!validDay(v))throw Error('Invalid reminder date');
  if(r.link){out.link={rootId:text(r.link.rootId,200,'document reference',true),fieldKey:text(r.link.fieldKey,200,'field reference',true),templateId:text(r.link.templateId,200,'template reference',true)}}
  return out;
}
export function linkedState(reminder,reports){
  if(!reminder.link)return {state:'manual'};
  const p=reports.find(r=>r.project.id===reminder.projectId),row=p?.rows.find(r=>r.rootId===reminder.link.rootId);
  if(!row?.active||row.template?.id!==reminder.link.templateId||!row.scan||row.scan.error)return {state:'unverified'};
  const f=row.scan.fields?.find(f=>f.key===reminder.link.fieldKey);
  if(!f)return {state:'unverified'};
  return {state:f.status==='present'?'resolved':f.status==='missing'||f.status==='review'?'open':'unverified',file:row.active,field:f};
}
export function classifyReminder(r,reports,today=localDay()){
  const linked=linkedState(r,reports);
  let status='open';
  if(r.conflict)status='conflict';
  else if(r.done&&!r.link)status='done';
  else if(linked.state==='resolved')status='resolved';
  else if(r.snooze&&r.snooze>today)status='snoozed';
  else if(r.due&&r.due<today)status='overdue';
  else if(r.due===today)status='today';
  else if(r.due&&r.due<=dayAfter(today,7))status='upcoming';
  return {...r,status,linked,project:reports.find(x=>x.project.id===r.projectId)?.project};
}
export function notificationFeed(reports,reminders,today=localDay()){
  const classified=reminders.map(r=>classifyReminder(r,reports,today));
  const active=classified.filter(r=>!['done','resolved','snoozed'].includes(r.status));
  const covered=new Set(active.concat(classified.filter(r=>r.status==='snoozed')).filter(r=>r.link).map(r=>[r.projectId,r.link.rootId,r.link.templateId,r.link.fieldKey].join('|')));
  const findings=[];
  for(const report of reports){
    for(const row of report.rows){
      if(row.conflict){findings.push({kind:'review',project:report.project,file:row.file,rootId:row.rootId,title:'Competing document revisions need review',reason:'No current revision selected'});continue}
      if(row.state.key==='failed'||row.state.key==='unscanned'){findings.push({kind:'scan',project:report.project,file:row.file,rootId:row.rootId,title:row.state.key==='failed'?'Retry document scan':'Scan document',reason:row.scan?.error||row.state.label});continue}
      if(!row.template)continue;
      for(const field of row.scan?.fields||[]){
        if(!['missing','review'].includes(field.status))continue;
        const link={rootId:row.rootId,templateId:row.template.id,fieldKey:field.key};
        if(covered.has([report.project.id,link.rootId,link.templateId,link.fieldKey].join('|')))continue;
        findings.push({kind:field.status,project:report.project,file:row.file,link,title:field.label,reason:field.reason});
      }
    }
  }
  const order={conflict:0,overdue:1,today:2,upcoming:3,open:4};
  active.sort((a,b)=>order[a.status]-order[b.status]||String(a.due||'9999').localeCompare(String(b.due||'9999'))||a.title.localeCompare(b.title));
  return {active,classified,findings,count:active.length+findings.length,urgent:active.filter(r=>['conflict','overdue','today'].includes(r.status)).length};
}
// Append-only revisions. If two sessions update the same reminder, do not choose a winner silently.
export function foldReminderEvents(events){
  const groups=new Map();
  for(const e of events){if(!e?.eventId||!e.reminder?.id)continue;if(!groups.has(e.reminder.id))groups.set(e.reminder.id,new Map());groups.get(e.reminder.id).set(e.eventId,e)}
  return [...groups.values()].map(group=>{
    const rows=[...group.values()],parents=new Set(rows.map(e=>e.previous).filter(Boolean)),leaves=rows.filter(e=>!parents.has(e.eventId));
    const latest=[...(leaves.length?leaves:rows)].sort((a,b)=>String(b.at).localeCompare(String(a.at))||b.eventId.localeCompare(a.eventId))[0];
    const conflict=leaves.length!==1||rows.some(e=>e.previous&&!group.has(e.previous));
    return {...latest.reminder,revision:latest.eventId,conflict};
  });
}
