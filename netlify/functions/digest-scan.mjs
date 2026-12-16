import {DOMParser,XMLSerializer} from '@xmldom/xmldom';
import {openOffice} from '../../src/office.js';
import {revisionGroups,mappingFor,projectFiles} from '../../src/workspace.js';

// The server and browser use the exact same deterministic Office engine.
globalThis.DOMParser=DOMParser;
globalThis.XMLSerializer=XMLSerializer;

export function resolveDigestSource(config,project,files,rootId,templateId){
  const w={config,items:files};
  const groups=revisionGroups(projectFiles(w,project.id),config.templates.map(t=>t.id));
  const group=groups.find(g=>g.rootId===rootId);
  if(!group||group.conflict||!group.active)return null;
  const template=mappingFor(w,project,group.active);
  if(!template||template.id!==templateId)return null;
  return {file:group.active,template};
}
export async function scanDigestFields(bytes,template,keys){
  const valid=new Set(keys);
  const scanner=await openOffice(bytes,{...template,fields:template.fields.filter(f=>valid.has(f.key))});
  const result=await scanner.scan();
  // No field values, document text or credentials are returned to the scheduler.
  return Object.fromEntries(keys.map(key=>{
    const field=result.find(f=>f.key===key);
    return [key,field?.status==='present'?'resolved':field?.status==='missing'?'missing':'review'];
  }));
}
