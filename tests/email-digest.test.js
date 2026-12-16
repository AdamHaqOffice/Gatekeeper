import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
const ctx=vm.createContext({console});vm.runInContext(fs.readFileSync(new URL('../email/WeeklyDigest.gs',import.meta.url),'utf8'),ctx);
const r=(title,owner,extra={})=>({title,owner,projectId:'p',due:'2026-12-15',snooze:'',done:false,link:null,notes:'PRIVATE NOTES',...extra});
test('approved recipients only, overdue and linked labels, no notes, no done or snoozed',()=>{const recipients=ctx.recipients_([{email:'a@example.com',owners:['Alice']},{email:'lead@example.com',owners:['Lead'],includeUnassigned:true},{email:'all@example.com',owners:[],includeAll:true}]);const rows=[r('Task A','Alice'),r('Task B',''),r('Task C','Other'),r('Task D','Alice',{done:true}),r('Task E','Alice',{snooze:'2026-12-17'}),r('Task F','Alice',{projectId:'outside'}),r('Task G','Alice',{link:{rootId:'x'},check:'missing'}),r('Task H','Alice',{conflict:true})];const o=ctx.plan_(rows,recipients,'2026-12-16',{p:'Test'},'https://example.com');assert.equal(o[0].count,2);assert.equal(o[1].count,2);assert.equal(o[2].count,5);assert.match(o[0].body,/OVERDUE/);assert.match(o[0].body,/Current document scan: required answer missing/);assert.doesNotMatch(o[0].body,/PRIVATE NOTES|Task D|Task E|Task H/);assert.match(o[2].body,/Review required/)});
test('weekly grouping and duplicate recipients',()=>{assert.equal(ctx.week_('2026-12-16'),'2026-12-14');assert.equal(ctx.validDay_('2026-02-30'),false);assert.throws(()=>ctx.recipients_([{email:'A@example.com',owners:[]},{email:'a@example.com',owners:[]}]))});
test('disabled by default and at most one send per recipient per week',()=>{const store=new Map(),sent=[];const p={getProperty:k=>store.get(k),setProperty:(k,v)=>store.set(k,v),getProperties:()=>Object.fromEntries(store),deleteProperty:k=>store.delete(k)};ctx.PropertiesService={getScriptProperties:()=>p};ctx.LockService={getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})};ctx.MailApp={getRemainingDailyQuota:()=>100,sendEmail:m=>sent.push(m)};let enabled=false;ctx.build_=()=>({c:{enabled},week:'2026-12-14',messages:[{email:'a@example.com',subject:'Test',body:'Synthetic',count:1}]});ctx.sendWeeklyDigest();assert.equal(sent.length,0);enabled=true;ctx.sendWeeklyDigest();ctx.sendWeeklyDigest();assert.equal(sent.length,1)});

test('linked saved document completion automatically removes reminder; legacy manual done cannot hide missing data',()=>{
 const recipients=ctx.recipients_([{email:'a@example.com',owners:['Alice']}]);
 const rows=[r('Resolved','Alice',{link:{rootId:'x'},check:'resolved'}),r('Reopened','Alice',{done:true,link:{rootId:'x'},check:'missing'}),r('Verify','Alice',{link:{rootId:'y'},check:'review'})];
 const [m]=ctx.plan_(rows,recipients,'2026-12-16',{p:'Test'},'https://example.com');
 assert.equal(m.count,2);assert.doesNotMatch(m.body,/\] Resolved/);assert.match(m.body,/Reopened/);assert.match(m.body,/field needs review/);
});
test('scheduler groups linked fields, consumes current scan status and stops on scan-service failure',()=>{
 const rows=[r('A','Alice',{link:{rootId:'x',templateId:'t',fieldKey:'a'}}),r('B','Alice',{link:{rootId:'x',templateId:'t',fieldKey:'b'}})];
 ctx.UrlFetchApp={fetchAll:requests=>{assert.equal(requests.length,1);assert.deepEqual(JSON.parse(requests[0].payload).keys,['a','b']);return [{getResponseCode:()=>200,getContentText:()=>JSON.stringify({states:{a:'resolved',b:'missing'}})}]}};
 ctx.verifyLinked_({site:'https://example.com',digestKey:'synthetic'},rows,'2026-12-16',{p:'Test'});
 assert.equal(rows[0].check,'resolved');assert.equal(rows[1].check,'missing');
 ctx.UrlFetchApp={fetchAll:()=>[{getResponseCode:()=>503}]};assert.throws(()=>ctx.verifyLinked_({site:'https://example.com',digestKey:'synthetic'},rows,'2026-12-16',{p:'Test'}),/no email sent/);
});
