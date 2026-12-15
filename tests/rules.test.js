import test from 'node:test';import assert from 'node:assert/strict';import {assess,matchTemplate,summarize,safeName} from '../src/rules.js';
test('empty required and default placeholders are missing',()=>{assert.equal(assess({required:true},' ').status,'missing');assert.equal(assess({required:true,placeholders:['Select type']},'Select type').status,'missing')});
test('zero and No are real answers',()=>{assert.equal(assess({required:true,type:'number'},'0').status,'present');assert.equal(assess({required:true},'No').status,'present')});
test('NA and structural errors are review, not complete',()=>{assert.equal(assess({required:true},'NA').status,'review');assert.equal(assess({},'x','Anchor missing').status,'review')});
test('ambiguous mapping is not chosen',()=>{const f={name:'Proposal.docx'},t={format:'docx',match:['proposal']};assert.equal(matchTemplate(f,[t,t]),null);assert.equal(matchTemplate(f,[t]),t)});
test('summary and filenames',()=>{assert.equal(summarize([{status:'missing'}]).missing,1);assert.equal(safeName('a/b'),'a-b')});

test('variant exclusions prevent wrong template selection',()=>{const standard={format:'docx',match:['proposal'],excludeMatch:['purchased']},purchased={format:'docx',match:['proposal (purchased)']};assert.equal(matchTemplate({name:'Proposal (Purchased).docx'},[standard,purchased]),purchased)});
