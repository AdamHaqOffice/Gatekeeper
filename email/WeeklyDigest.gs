// Private standalone Apps Script. No actual addresses, IDs or secrets in source.
function settings_(){
  const p=PropertiesService.getScriptProperties(),root=p.getProperty('GK_SANDBOX_ROOT_ID')||'',folder=p.getProperty('GK_REMINDERS_FOLDER_ID')||'',site=p.getProperty('GK_SITE_URL')||'',zone=p.getProperty('GK_TIME_ZONE')||'America/Toronto';
  if(!/^[A-Za-z0-9_-]{4,200}$/.test(root)||!/^[A-Za-z0-9_-]{4,200}$/.test(folder)||root===folder||!/^https:\/\/[A-Za-z0-9.-]+\/?$/.test(site))throw Error('Configure sandbox, reminders folder and HTTPS site.');
  const digestKey=p.getProperty('GK_DIGEST_KEY')||'';if(digestKey.length<32)throw Error('Configure the private read-only digest key.');
  return {root,folder,site:site.replace(/\/$/,''),zone,digestKey,enabled:p.getProperty('GK_EMAIL_ENABLED')==='true',recipients:recipients_(JSON.parse(p.getProperty('GK_ENGINEERS_JSON')||'[]'))};
}
function norm_(v){return String(v||'').trim().toLowerCase()}
function recipients_(list){
  if(!Array.isArray(list)||!list.length||list.length>50)throw Error('Configure 1–50 approved recipients.');
  const seen=new Set();
  return list.map(x=>{const email=norm_(x.email);if(!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email)||seen.has(email)||!Array.isArray(x.owners)||x.owners.length>30||x.owners.some(v=>typeof v!=='string'||!v.trim()||v.length>100))throw Error('Invalid recipient or assignee aliases');seen.add(email);return {email,owners:x.owners.map(norm_),includeAll:x.includeAll===true,includeUnassigned:x.includeUnassigned===true}});
}
function addDays_(day,n){const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
function validDay_(s){return typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s+'T12:00:00Z'))&&addDays_(s,0)===s}
function week_(day){return addDays_(day,-((new Date(day+'T12:00:00Z').getUTCDay()+6)%7))}
function event_(e,name){
  const id=x=>typeof x==='string'&&/^[A-Za-z0-9-]{10,80}$/.test(x),str=(v,n)=>typeof v==='string'&&v.length<=n,r=e&&e.reminder;
  if(!e||!id(e.eventId)||name!=='reminder-'+e.eventId+'.json'||!(e.previous===''||id(e.previous))||typeof e.at!=='string'||isNaN(Date.parse(e.at))||!r||!id(r.id)||!str(r.projectId,200)||!r.projectId||!str(r.title,180)||!r.title.trim()||!str(r.owner,100)||typeof r.done!=='boolean'||!(r.due===''||validDay_(r.due))||!(r.snooze===''||validDay_(r.snooze)))throw Error('Invalid reminder event.');
  if(r.link!==null&&(!r.link||!str(r.link.rootId,200)||!str(r.link.templateId,200)||!str(r.link.fieldKey,200)))throw Error('Invalid reminder link.');
  return e;
}
function readEvents_(c){
  const folder=DriveApp.getFolderById(c.folder),parents=folder.getParents();
  if(!parents.hasNext()||parents.next().getId()!==c.root||parents.hasNext())throw Error('Reminder folder must be directly inside authorized sandbox.');
  const files=folder.getFiles(),out=[],seen=new Set();
  while(files.hasNext()){const f=files.next(),name=f.getName();if(!/^reminder-[A-Za-z0-9-]{10,80}\.json$/.test(name))continue;if(out.length>=500||f.getMimeType()!=='application/json'||f.getSize()>12000)throw Error('Invalid or excessive reminder events.');const e=event_(JSON.parse(f.getBlob().getDataAsString('UTF-8')),name);if(seen.has(e.eventId))throw Error('Duplicate event; review storage.');seen.add(e.eventId);out.push(e)}
  return out;
}
function fold_(events){
  const groups=new Map();events.forEach(e=>{if(!groups.has(e.reminder.id))groups.set(e.reminder.id,[]);groups.get(e.reminder.id).push(e)});
  return [...groups.values()].map(rows=>{const ids=new Set(rows.map(e=>e.eventId)),parents=new Set(rows.map(e=>e.previous).filter(Boolean)),leaves=rows.filter(e=>!parents.has(e.eventId));const latest=[...(leaves.length?leaves:rows)].sort((a,b)=>b.at.localeCompare(a.at)||b.eventId.localeCompare(a.eventId))[0];return {...latest.reminder,conflict:leaves.length!==1||rows.some(e=>e.previous&&!ids.has(e.previous))}});
}
function names_(c,ids){
  const wanted=new Set(ids),names=Object.create(null),top=DriveApp.getFolderById(c.root).getFolders();let n=0;
  function add(f){if(++n>3000)throw Error('Folder discovery limit exceeded');if(wanted.has(f.getId()))names[f.getId()]=f.getName()}
  while(top.hasNext()){const f=top.next();add(f);if(f.getId()===c.folder)continue;const children=f.getFolders();while(children.hasNext())add(children.next())}return names;
}
function plan_(rows,recipients,today,names,site){
  const active=rows.filter(r=>Object.prototype.hasOwnProperty.call(names,r.projectId)&&(r.conflict||((r.link||!r.done)&&r.check!=='resolved'&&(!r.snooze||r.snooze<=today))));
  const matches=(r,p)=>p.owners.includes(norm_(r.owner))||norm_(r.owner)===p.email;
  const rank=r=>r.conflict||r.check==='review'?0:r.due&&r.due<today?1:r.due===today?2:r.due&&r.due<=addDays_(today,7)?3:4;
  const labels=['Review required','OVERDUE','Due today','Due within 7 days','Open'],clean=s=>String(s).replace(/[\r\n\t]+/g,' ').slice(0,180);
  return recipients.map(p=>{
    const items=active.filter(r=>p.includeAll||(!r.conflict&&(matches(r,p)||(p.includeUnassigned&&!recipients.some(x=>matches(r,x))))));
    items.sort((a,b)=>rank(a)-rank(b)||String(a.due||'9999').localeCompare(String(b.due||'9999'))||a.title.localeCompare(b.title));
    const body=['Engineering — weekly GateKeeper follow-up','',items.length?items.length+' stored follow-up(s) to review:':'No matching open stored reminders this week.',''];
    items.forEach(r=>{body.push('['+labels[rank(r)]+'] '+clean(r.title),'  Project: '+clean(names[r.projectId])+' | Assigned: '+clean(r.owner||'Unassigned')+(r.due?' | Due: '+r.due:''));if(r.link)body.push(r.check==='missing'?'  Current document scan: required answer missing.':'  Current document scan: field needs review.');body.push('')});
    body.push('Open GateKeeper: '+site,'','Linked reminders were checked against the current saved Word or Excel revision before delivery. Completed fields are excluded automatically. Unassigned document findings may still need attention in GateKeeper. No approvals are inferred.');
    return {email:p.email,subject:'GateKeeper | Weekly Engineering follow-up',body:body.join('\n'),count:items.length};
  });
}

function verifyLinked_(c,rows,today,names){
  const groups=new Map();
  for(const r of rows){
    if(!r.link||r.conflict||(r.snooze&&r.snooze>today)||!Object.prototype.hasOwnProperty.call(names,r.projectId))continue;
    const k=JSON.stringify([r.projectId,r.link.rootId,r.link.templateId]);
    if(!groups.has(k))groups.set(k,{projectId:r.projectId,rootId:r.link.rootId,templateId:r.link.templateId,rows:[]});
    groups.get(k).rows.push(r)
  }
  const jobs=[...groups.values()];
  for(let i=0;i<jobs.length;i+=4){
    const batch=jobs.slice(i,i+4),requests=batch.map(g=>({url:c.site+'/api/drive?op=digest-check',method:'post',contentType:'application/json',headers:{Authorization:'Bearer '+c.digestKey},payload:JSON.stringify({projectId:g.projectId,rootId:g.rootId,templateId:g.templateId,keys:[...new Set(g.rows.map(r=>r.link.fieldKey))]}),muteHttpExceptions:true,followRedirects:false}));
    const responses=UrlFetchApp.fetchAll(requests);
    for(let j=0;j<batch.length;j++){
      // If the scan service is unavailable, send no stale reminders. The trigger reports failure.
      if(responses[j].getResponseCode()!==200)throw Error('Weekly document verification failed (HTTP '+responses[j].getResponseCode()+'); no email sent.');
      const result=JSON.parse(responses[j].getContentText());
      for(const r of batch[j].rows){const state=result.states&&result.states[r.link.fieldKey];if(!['resolved','missing','review'].includes(state))throw Error('Incomplete scan result; no email sent.');r.check=state}
    }
  }
  return rows;
}

function build_(){const c=settings_(),today=Utilities.formatDate(new Date(),c.zone,'yyyy-MM-dd'),r=fold_(readEvents_(c)),names=names_(c,r.map(x=>x.projectId));verifyLinked_(c,r,today,names);return {c,week:week_(today),messages:plan_(r,c.recipients,today,names,c.site)}}
// Safe previews: never send, regardless of enable flag.
function previewWeeklyDigest(){const d=build_();console.log('Preview only: '+d.messages.length+' recipients, '+d.messages.reduce((n,m)=>n+m.count,0)+' reminder entries. No emails sent.')}
function previewFirstEmail(){const m=build_().messages[0];console.log(m.subject+'\n\n'+m.body)}
function sendWeeklyDigest(){
  const lock=LockService.getScriptLock();if(!lock.tryLock(1000))throw Error('Another digest is running.');
  try{const d=build_();if(!d.c.enabled){console.log('Email disabled. No sends.');return}
    const p=PropertiesService.getScriptProperties(),eligible=d.messages.filter(m=>m.count>0&&!p.getProperty('GK_SENT_'+d.week+'_'+m.email));
    if(MailApp.getRemainingDailyQuota()<eligible.length)throw Error('Insufficient remaining quota; no emails sent.');
    let sent=0;for(const m of eligible){const k='GK_SENT_'+d.week+'_'+m.email;p.setProperty(k,'reserved:'+new Date().toISOString());MailApp.sendEmail({to:m.email,subject:m.subject,body:m.body,name:'GateKeeper Engineering'});p.setProperty(k,'sent:'+new Date().toISOString());sent++}
    const cutoff=addDays_(d.week,-91);Object.keys(p.getProperties()).filter(k=>k.startsWith('GK_SENT_')&&k.slice(8,18)<cutoff).forEach(k=>p.deleteProperty(k));console.log('Sent to '+sent+' approved recipients.');
  }finally{lock.releaseLock()}
}
function installWeeklyDigest(){const c=settings_();if(!c.enabled)throw Error('Preview first, then explicitly enable email.');removeWeeklyDigest();ScriptApp.newTrigger('sendWeeklyDigest').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(8).inTimezone(c.zone).create();console.log('Scheduled Monday 8–9 AM local time.')}
function removeWeeklyDigest(){ScriptApp.getProjectTriggers().filter(t=>t.getHandlerFunction()==='sendWeeklyDigest').forEach(t=>ScriptApp.deleteTrigger(t))}
