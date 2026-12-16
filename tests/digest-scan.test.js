import test from 'node:test';import assert from 'node:assert/strict';
import {resolveDigestSource,scanDigestFields} from '../netlify/functions/digest-scan.mjs';
import {demoWorkspace} from '../src/demo.js';
import {openOffice} from '../src/office.js';
test('weekly scan of saved revision removes completed field without manual action; clearing it reopens the task',async()=>{
  const w=await demoWorkspace(),t=w.config.templates.find(t=>t.format==='docx'&&t.fields.some(f=>f.key==='price')),original=w.items.find(f=>f.id==='demo-doc'),project={id:'demo-project',path:'Development projects'};
  const before=await scanDigestFields(w.blobs.get(original.id),t,['price']);assert.equal(before.price,'missing');
  const edited=await(await openOffice(w.blobs.get(original.id),t)).update({price:'500 CAD'});
  const revision={...original,id:'revision-1',name:'Proposal - revision.docx',appProperties:{sourceId:original.id,templateId:t.id},version:'1'};
  w.items.push(revision);const source=resolveDigestSource(w.config,project,w.items,original.id,t.id);assert.equal(source.file.id,revision.id);
  const after=await scanDigestFields(edited,t,['price']);assert.deepEqual(after,{price:'resolved'});
  const cleared=await(await openOffice(edited,t)).update({price:''});assert.equal((await scanDigestFields(cleared,t,['price'])).price,'missing');
  w.items.push({...revision,id:'revision-2'});assert.equal(resolveDigestSource(w.config,project,w.items,original.id,t.id),null);
});
test('Excel fields use same rules and unknown keys stay review',async()=>{const w=await demoWorkspace(),t=w.config.templates.find(t=>t.format==='xlsx'),file=w.items.find(x=>x.id==='demo-spec');const bytes=w.blobs.get(file.id);assert.deepEqual(await scanDigestFields(bytes,t,['shipping','weight','unknown']),{shipping:'missing',weight:'resolved',unknown:'review'});const edited=await(await openOffice(bytes,t)).update({shipping:'2.3'});assert.equal((await scanDigestFields(edited,t,['shipping'])).shipping,'resolved')});
