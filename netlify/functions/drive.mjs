import {timingSafeEqual,createHash} from 'node:crypto';
import {validateReminder,foldReminderEvents} from '../../src/reminders.js';
import {resolveDigestSource,scanDigestFields} from '../../server/lib/digest-scan.mjs';
const MAX=4*1024*1024, BASE='https://www.googleapis.com/drive/v3', FOLDER='application/vnd.google-apps.folder', fields='id,name,mimeType,parents,createdTime,modifiedTime,version,size,webViewLink,trashed,appProperties';
const json=(statusCode,data)=>({statusCode,headers:{'Content-Type':'application/json','Cache-Control':'no-store'},body:JSON.stringify(data)});
const fail=(message,status=400)=>Object.assign(new Error(message),{status});
const hash=s=>createHash('sha256').update(s).digest();
async function config(){
  const rootId=process.env.GK_SANDBOX_ROOT_ID;
  if(!rootId)throw fail('Sandbox root is not configured',503);
  let c;
  if(process.env.GK_CONFIG_FILE_ID){
    const m=await inside(process.env.GK_CONFIG_FILE_ID,{rootId});
    if(m.mimeType===FOLDER||Number(m.size)>1024*1024||!m.name.endsWith('.json'))throw fail('Private mapping file is invalid',503);
    const response=await google('/files/'+m.id+'?alt=media&supportsAllDrives=true');
    const raw=await response.text();if(raw.length>1024*1024)throw fail('Private mapping file too large',503);
    c=JSON.parse(raw);
  }else c=JSON.parse(process.env.GK_CONFIG_JSON||'null');
  if(c?.rootId!==rootId)throw fail('Mapping root does not match the authorized sandbox',503);
  if(!c?.rootId||!Array.isArray(c.projectParents)||!Array.isArray(c.templates))throw fail('Private sandbox configuration is missing',503);
  if(!c.templates.every(t=>typeof t.id==='string'&&t.id&&['docx','xlsx'].includes(t.format)&&Array.isArray(t.fields)))throw fail('Template configuration is invalid',503);
  return {...c,remindersEnabled:!!process.env.GK_REMINDERS_FOLDER_ID};
}
let cached;
async function token(){
  if(cached?.expires>Date.now()+60000)return cached.value;
  const {GK_GOOGLE_CLIENT_ID:client_id,GK_GOOGLE_CLIENT_SECRET:client_secret,GK_GOOGLE_REFRESH_TOKEN:refresh_token}=process.env;
  if(!client_id||!client_secret||!refresh_token)throw fail('Google OAuth is not configured',503);
  const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({client_id,client_secret,refresh_token,grant_type:'refresh_token'})});if(!r.ok){
    let code='';try{const data=await r.json();if(['invalid_client','invalid_grant','unauthorized_client','invalid_request','unsupported_grant_type','invalid_scope','access_denied','temporarily_unavailable','server_error'].includes(data.error))code=data.error}catch{}
    const hints={invalid_client:'Check that the deployed Client ID and enabled secret match.',invalid_grant:'Check the refresh token, expiration and OAuth client.',unauthorized_client:'Check OAuth client configuration and consent.',invalid_request:'Check deployed credential values.',invalid_scope:'Check the authorized Drive scope.'};
    throw fail('Google authorization failed ('+(code||'HTTP '+r.status)+'). '+(hints[code]||'Check server credentials and Google availability.'),502);
  }
  const a=await r.json();cached={value:a.access_token,expires:Date.now()+a.expires_in*1000};return cached.value;
}
async function google(path,opts={},absolute=false){
  const r=await fetch(absolute?path:BASE+path,{...opts,headers:{Authorization:'Bearer '+await token(),...opts.headers}});
  if(!r.ok)throw fail('Google Drive request failed ('+r.status+')',r.status===404?404:502);return r;
}
async function meta(id){if(!/^[A-Za-z0-9_-]{4,200}$/.test(String(id)))throw fail('Invalid Drive ID');return (await google('/files/'+id+'?fields='+encodeURIComponent(fields)+'&supportsAllDrives=true')).json()}
async function inside(id,c){let x=await meta(id),original=x;const seen=new Set();while(x.id!==c.rootId){if(x.trashed||x.mimeType==='application/vnd.google-apps.shortcut'||seen.has(x.id)||x.parents?.length!==1||seen.size>35)throw fail('File is outside the authorized sandbox',403);seen.add(x.id);x=await meta(x.parents[0])}if(x.trashed||x.mimeType!==FOLDER)throw fail('Invalid sandbox root',403);return original}
const qstr=s=>String(s).replace(/\\/g,'\\\\').replace(/'/g,"\\'");
async function children(id){let out=[],pageToken;do{const params=new URLSearchParams({q:"'"+qstr(id)+"' in parents and trashed = false",fields:'nextPageToken,files('+fields+')',pageSize:'1000',supportsAllDrives:'true',includeItemsFromAllDrives:'true'});if(pageToken)params.set('pageToken',pageToken);const d=await(await google('/files?'+params)).json();out.push(...(d.files||[]));pageToken=d.nextPageToken;if(out.length>3000)throw fail('Folder exceeds V1 discovery limit',413)}while(pageToken);return out}
function cleanName(n){n=String(n||'').trim();if(!n||n.length>180||/[\/\\\u0000-\u001f]/.test(n))throw fail('Invalid filename');return n}
function mime(name){return /\.docx$/i.test(name)?'application/vnd.openxmlformats-officedocument.wordprocessingml.document':/\.xlsx$/i.test(name)?'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':null}
async function writeFolder(id,c){
  const m=await inside(id,c);if(m.mimeType!==FOLDER)throw fail('Destination is not a folder');let x=m,depth=0;
  while(x.id!==c.rootId&&depth<35){const path=c.projectParents.find(p=>p.id===x.id);if(path){if(depth===0&&!path.allowDirectFiles)throw fail('Select a project subfolder, not a template folder',403);if(depth>1)throw fail('Select a direct project folder',403);if(depth===1&&(path.exclude||[]).some(n=>n.toLowerCase()===m.name.toLowerCase()))throw fail('Archive and hold folders are not writable',403);return m}if(x.parents?.length!==1)break;x=await meta(x.parents[0]);depth++}throw fail('Destination is not an approved project location',403);
}
async function upload(folder,name,bytes,source,requestId,templateId,mode){
  const boundary='gk'+crypto.randomUUID().replaceAll('-','');const mt=mime(name);
  const md={name,parents:[folder],mimeType:mt,appProperties:{tabtell:'v1',sourceId:source,requestId,templateId,mode}};
  const body=Buffer.concat([Buffer.from('--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(md)+'\r\n--'+boundary+'\r\nContent-Type: '+mt+'\r\n\r\n'),bytes,Buffer.from('\r\n--'+boundary+'--\r\n')]);
  return (await google('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields='+encodeURIComponent(fields),{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body},true)).json();
}

async function reminderFolder(c){
  const id=process.env.GK_REMINDERS_FOLDER_ID;
  if(!id)throw fail('Persistent reminders are not configured',503);
  const m=await inside(id,c);
  if(m.mimeType!==FOLDER||m.parents?.[0]!==c.rootId||c.projectParents.some(p=>p.id===m.id))throw fail('Reminder storage must be a dedicated folder directly inside the sandbox',403);
  return m;
}
async function reminderEvents(c){
  const folder=await reminderFolder(c);
  const files=(await children(folder.id)).filter(x=>(x.appProperties?.tabtell==='reminder-event-v1'||x.appProperties?.gatekeeper==='reminder-event-v1'));
  if(files.length>500)throw fail('Reminder event limit reached; administrator archival required',413);
  const events=[];
  for(let i=0;i<files.length;i+=8){
    const batch=await Promise.all(files.slice(i,i+8).map(async x=>{
      if(x.mimeType!=='application/json'||Number(x.size)>12000)throw fail('Invalid reminder event file',409);
      const raw=await(await google('/files/'+x.id+'?alt=media&supportsAllDrives=true')).text();
      if(raw.length>12000)throw fail('Reminder event too large',409);
      const e=JSON.parse(raw);
      if(e.eventId!==x.appProperties.eventId||e.reminder?.id!==x.appProperties.reminderId)throw fail('Invalid reminder event metadata',409);
      e.reminder=validateReminder(e.reminder);return e;
    }));
    events.push(...batch)
  }
  return {folder,events};
}
async function saveReminder(c,p){
  let r;try{r=validateReminder(p.reminder)}catch(e){throw fail(e.message)}
  if(typeof p.eventId!=='string'||!/^[A-Za-z0-9-]{10,80}$/.test(p.eventId)||typeof p.previous!=='string'||p.previous.length>80)throw fail('Invalid reminder revision');
  const project=await writeFolder(r.projectId,c);
  if(r.link){
    const source=await inside(r.link.rootId,c),t=c.templates.find(x=>x.id===r.link.templateId);
    if(source.parents?.[0]!==project.id||!t?.fields.some(x=>x.key===r.link.fieldKey))throw fail('Invalid linked document field',403);
  }
  const {folder,events}=await reminderEvents(c),prior=events.find(x=>x.eventId===p.eventId),current=foldReminderEvents(events).find(x=>x.id===r.id);
  if(prior){if(prior.reminder.id!==r.id)throw fail('Event ID collision',409);return current}
  if(current?.conflict||String(current?.revision||'')!==p.previous)throw fail('Reminder changed in another session. Refresh before editing.',409);
  if(current&&(current.projectId!==r.projectId||JSON.stringify(current.link)!==JSON.stringify(r.link)))throw fail('Reminder project and linked field cannot be changed',409);
  if(events.length>=500)throw fail('Reminder event limit reached',413);
  const event={eventId:p.eventId,previous:p.previous,at:new Date().toISOString(),reminder:r};
  const boundary='gkr'+crypto.randomUUID().replaceAll('-',''),md={name:'reminder-'+p.eventId+'.json',parents:[folder.id],mimeType:'application/json',appProperties:{tabtell:'reminder-event-v1',eventId:p.eventId,reminderId:r.id}};
  const body=Buffer.from('--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(md)+'\r\n--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(event)+'\r\n--'+boundary+'--\r\n');
  await google('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body},true);
  return {...r,revision:p.eventId,conflict:false};
}


async function digestCheck(c,p){
  // Separate read-only credential; never accept arbitrary Drive downloads or writes.
  if(!p||!Array.isArray(p.keys)||p.keys.length<1||p.keys.length>200||p.keys.some(k=>typeof k!=='string'||!k||k.length>200)||typeof p.templateId!=='string'||typeof p.rootId!=='string')throw fail('Invalid digest scan request');
  const keys=[...new Set(p.keys)],review=()=>({states:Object.fromEntries(keys.map(k=>[k,'review']))});
  const project=await writeFolder(p.projectId,c);
  const path=c.projectParents.find(x=>x.id===project.id||project.parents?.includes(x.id));
  const scope={id:project.id,path:path?.name};
  const initial=await children(project.id);
  const source=resolveDigestSource(c,scope,initial,p.rootId,p.templateId);
  if(!source)return review();
  const m=await inside(source.file.id,c);
  if(m.parents?.[0]!==project.id||!mime(m.name)||m.mimeType!==mime(m.name)||Number(m.size)>MAX||String(m.version)!==String(source.file.version))return review();
  if(m.mimeType!==mime('file.'+source.template.format))return review();
  const bytes=Buffer.from(await(await google('/files/'+m.id+'?alt=media&supportsAllDrives=true')).arrayBuffer());
  if(bytes.length>MAX)return review();
  let states;try{states=await scanDigestFields(bytes,source.template,keys)}catch{return review()}
  // Recheck both the version and revision lineage after reading.
  const after=await inside(m.id,c);
  const current=resolveDigestSource(c,scope,await children(project.id),p.rootId,p.templateId);
  if(after.parents?.[0]!==project.id||String(after.version)!==String(m.version)||current?.file.id!==m.id||String(current?.file.version)!==String(m.version))return review();
  return {states};
}

export async function handler(event){
  try{
    const q=event.queryStringParameters||{},op=q.op;
    if(op==='digest-check'){
      const expected=process.env.GK_DIGEST_KEY,supplied=event.headers?.authorization||event.headers?.Authorization||'';
      if(!expected||expected.length<32||expected===process.env.GK_ACCESS_KEY)throw fail('Digest scan is disabled: configure a separate strong digest key',503);
      if(!timingSafeEqual(hash(supplied),hash('Bearer '+expected)))throw fail('Digest key required',401);
      if(event.httpMethod!=='POST'||!event.body||event.body.length>60000)throw fail('Invalid digest request',400);
      return json(200,await digestCheck(await config(),JSON.parse(event.body)));
    }
    const expected=process.env.GK_ACCESS_KEY;if(!expected||expected.length<24)throw fail('Live workspace disabled: configure a strong access key',503);
    const supplied=event.headers?.authorization||event.headers?.Authorization||'';
    if(!timingSafeEqual(hash(supplied),hash('Bearer '+expected)))throw fail('Access key required',401);
    const c=await config();
    if(event.httpMethod==='GET'&&op==='config'){await inside(c.rootId,c);return json(200,c)}
    if(event.httpMethod==='GET'&&op==='reminders'){const {events}=await reminderEvents(c);return json(200,{reminders:foldReminderEvents(events)})}
    if(event.httpMethod==='GET'&&op==='list'){
      await inside(c.rootId,c);const todo=[c.rootId], seen=new Set(), items=[];while(todo.length){const batch=todo.splice(0,5).filter(id=>!seen.has(id));batch.forEach(id=>seen.add(id));const result=await Promise.all(batch.map(id=>children(id)));for(const list of result)for(const x of list){if(x.mimeType==='application/vnd.google-apps.shortcut')continue;items.push(x);if(x.mimeType===FOLDER&&!seen.has(x.id))todo.push(x.id);if(items.length>3000)throw fail('Sandbox exceeds V1 discovery limit',413)}}return json(200,{items});
    }
    if(event.httpMethod==='GET'&&op==='download'){
      const m=await inside(q.id,c);if(q.version&&String(q.version)!==String(m.version))throw fail('Source changed. Refresh the project and reopen the document',409);if(!mime(m.name)||m.mimeType!==mime(m.name))throw fail('Only original DOCX and XLSX files are supported',415);if(Number(m.size)>MAX)throw fail('File exceeds the 4 MiB V1 editing limit',413);
      const data=Buffer.from(await(await google('/files/'+m.id+'?alt=media&supportsAllDrives=true')).arrayBuffer());if(data.length>MAX)throw fail('File too large',413);
      const after=await inside(m.id,c);if(String(after.version)!==String(m.version))throw fail('Source changed during download. Refresh and reopen',409);
      return {statusCode:200,headers:{'Content-Type':m.mimeType,'Cache-Control':'no-store'},isBase64Encoded:true,body:data.toString('base64')};
    }
    if(event.httpMethod!=='POST')throw fail('Unsupported operation',405);
    if(!event.body||event.body.length>5600000)throw fail('Request too large',413);
    const p=JSON.parse(event.body);
    if(op==='reminder-save')return json(201,await saveReminder(c,p));
    if(op==='folder'){
      if(!c.projectParents.some(x=>x.id===p.parentId&&x.create!==false))throw fail('Project parent not approved',403);
      const parent=await inside(p.parentId,c);if(parent.mimeType!==FOLDER)throw fail('Invalid parent');const name=cleanName(p.name);
      if((await children(parent.id)).some(x=>x.name.toLowerCase()===name.toLowerCase()))throw fail('A file or project with that name already exists',409);
      return json(201,await(await google('/files?supportsAllDrives=true&fields='+encodeURIComponent(fields),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,mimeType:FOLDER,parents:[parent.id]})})).json());
    }
    if(op==='save'){
      const folder=await writeFolder(p.folderId,c),source=await inside(p.sourceId,c),name=cleanName(p.name);
      const master=c.templates.find(t=>t.id===source.id),mapping=c.templates.find(t=>t.id===p.templateId);
      if(!mapping||mapping.readOnly||!mapping.fields.length||mime('file.'+mapping.format)!==source.mimeType)throw fail('Select an approved writable mapping for this file type',403);
      const path=c.projectParents.find(x=>x.id===folder.id||folder.parents?.includes(x.id));
      if(mapping.paths?.length&&!mapping.paths.includes(path?.name))throw fail('Template is not configured for this pathway',403);
      if(p.mode==='generate'){if(!master||master.readOnly||master.id!==mapping.id)throw fail('Source is not the selected approved writable master',403)}
      else if(p.mode==='revision'){if(master||(c.protectedIds||[]).includes(source.id)||source.id===process.env.GK_CONFIG_FILE_ID||source.parents?.[0]!==folder.id)throw fail('Select a non-master file in this project',403);if(source.appProperties?.templateId&&source.appProperties.templateId!==mapping.id)throw fail('Source has a different registered template mapping',409)}
      else throw fail('Invalid save mode');
      if(String(source.version)!==String(p.sourceVersion))throw fail('Source changed. Reopen and scan again before saving',409);
      if(!mime(name)||mime(name)!==source.mimeType)throw fail('File type must match source',415);
      const bytes=Buffer.from(String(p.base64||''),'base64');if(bytes.length<22||bytes.length>MAX||bytes[0]!==80||bytes[1]!==75)throw fail('Invalid or oversized Office package',413);
      if(!/^[A-Za-z0-9-]{10,80}$/.test(p.requestId||''))throw fail('Request ID missing');
      const siblings=await children(folder.id), prior=siblings.find(x=>x.appProperties?.requestId===p.requestId&&x.appProperties?.sourceId===source.id);if(prior)return json(200,prior);
      if(siblings.some(x=>x.name.toLowerCase()===name.toLowerCase()))throw fail('Filename already exists; choose a new revision name',409);
      return json(201,await upload(folder.id,name,bytes,source.id,p.requestId,mapping.id,p.mode));
    }
    throw fail('Unknown operation',404);
  }catch(e){return json(e.status||500,{error:e.status?e.message:'Server error; check the Netlify function log'})}
}
