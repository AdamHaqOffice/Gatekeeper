import test from 'node:test';import assert from 'node:assert/strict';import {handler} from '../netlify/functions/drive.mjs';
test('live API rejects unauthenticated calls before hitting Google',async()=>{const saved=process.env.GK_ACCESS_KEY;process.env.GK_ACCESS_KEY='a-test-key-not-a-real-secret-1234';try{const response=await handler({httpMethod:'GET',queryStringParameters:{op:'list'},headers:{}});assert.equal(response.statusCode,401);assert.equal(JSON.parse(response.body).error,'Access key required')}finally{if(saved===undefined)delete process.env.GK_ACCESS_KEY;else process.env.GK_ACCESS_KEY=saved}});
test('live API refuses to operate without configuration',async()=>{const saved=process.env.GK_ACCESS_KEY,root=process.env.GK_SANDBOX_ROOT_ID;const access='a-test-key-not-a-real-secret-1234';process.env.GK_ACCESS_KEY=access;delete process.env.GK_SANDBOX_ROOT_ID;try{const r=await handler({httpMethod:'GET',queryStringParameters:{op:'config'},headers:{authorization:'Bearer '+access}});assert.equal(r.statusCode,503)}finally{if(saved===undefined)delete process.env.GK_ACCESS_KEY;else process.env.GK_ACCESS_KEY=saved;if(root!==undefined)process.env.GK_SANDBOX_ROOT_ID=root}});

test('digest endpoint requires separate credential and does not authorize general API access',async()=>{
 const old=process.env.GK_DIGEST_KEY,access=process.env.GK_ACCESS_KEY;process.env.GK_DIGEST_KEY='separate-synthetic-digest-key-123456789';process.env.GK_ACCESS_KEY='synthetic-workspace-key-123456';
 try{
 const r=await handler({httpMethod:'POST',queryStringParameters:{op:'digest-check'},headers:{authorization:'Bearer '+process.env.GK_ACCESS_KEY},body:'{}'});assert.equal(r.statusCode,401);
 const w=await handler({httpMethod:'GET',queryStringParameters:{op:'list'},headers:{authorization:'Bearer '+process.env.GK_DIGEST_KEY}});assert.equal(w.statusCode,401)
 }finally{if(old===undefined)delete process.env.GK_DIGEST_KEY;else process.env.GK_DIGEST_KEY=old;if(access===undefined)delete process.env.GK_ACCESS_KEY;else process.env.GK_ACCESS_KEY=access}
});
