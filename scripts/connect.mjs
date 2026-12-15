// Local, interactive OAuth setup. Never commit the output or credentials.
import http from 'node:http';
import {randomBytes} from 'node:crypto';
import readline from 'node:readline/promises';
const rl=readline.createInterface({input:process.stdin,output:process.stdout});
const client_id=await rl.question('Google desktop OAuth client ID: '),client_secret=await rl.question('Google desktop OAuth client secret: ');rl.close();
const redirect_uri='http://127.0.0.1:8765',state=randomBytes(24).toString('hex'),verifier=randomBytes(48).toString('base64url');
const {createHash}=await import('node:crypto');const challenge=createHash('sha256').update(verifier).digest('base64url');
const u=new URL('https://accounts.google.com/o/oauth2/v2/auth');u.search=new URLSearchParams({client_id,redirect_uri,response_type:'code',scope:'https://www.googleapis.com/auth/drive',access_type:'offline',prompt:'consent',state,code_challenge:challenge,code_challenge_method:'S256'}).toString();
const server=http.createServer(async(req,res)=>{const q=new URL(req.url,redirect_uri).searchParams;if(q.get('state')!==state||!q.get('code')){res.writeHead(400);res.end('Invalid or cancelled authorization');return}try{const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({client_id,client_secret,redirect_uri,code:q.get('code'),code_verifier:verifier,grant_type:'authorization_code'})});const data=await r.json();if(!r.ok||!data.refresh_token)throw Error('No refresh token returned');res.end('Connected. Return to the terminal.');console.log('\nStore privately in Netlify environment variables:\nGK_GOOGLE_REFRESH_TOKEN='+data.refresh_token+'\nNever commit this value.')}catch(e){res.writeHead(500);res.end('Authorization failed');console.error(e.message)}finally{server.close()}});
server.listen(8765,'127.0.0.1',()=>console.log('Open this URL in your browser:\n'+u.toString()));
setTimeout(()=>server.close(),300000).unref();
