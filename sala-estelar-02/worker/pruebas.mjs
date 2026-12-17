import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {makeWorker,validSubscription} from './worker.mjs';
const db=new DatabaseSync(':memory:');
db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
// D1 batch simulation uses a real in-memory SQLite transaction.
const wrap=(sql,args=[])=>({
  bind(...a){return wrap(sql,a)},
  async first(){return db.prepare(sql).get(...args)||null},
  async all(){return {results:db.prepare(sql).all(...args)}},
  async run(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}}},
  sync(){return {meta:{changes:Number(db.prepare(sql).run(...args).changes)}}}
});
const D1={prepare:wrap,async batch(stmts){db.exec('BEGIN');try{const results=stmts.map(s=>s.sync());db.exec('COMMIT');return results}catch(e){db.exec('ROLLBACK');throw e}}};
const rate={async limit(){return {success:true}}};
const env={DB:D1,ROOM_SECRET:'test-secret-not-a-real-key',VAPID_PUBLIC_KEY:'test',VAPID_PRIVATE_KEY:'test',VAPID_SUBJECT:'https://example.com',ENTRY_LIMIT:rate,CHAT_LIMIT:rate,PUSH_LIMIT:rate,SEND_LIMIT:rate};
const pushes=[];
const worker=makeWorker(async(_env,s,payload)=>{pushes.push({endpoint:s.endpoint,payload});return {ok:true,status:201}});
const origin='https://blueclouds-lab.github.io';
async function req(path,body={},token='',status=200,customOrigin=origin){
  const waits=[];
  const r=await worker.fetch(new Request('https://test.invalid'+path,{method:'POST',headers:{Origin:customOrigin,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)}),env,{waitUntil(p){waits.push(p)}});
  const data=await r.json();assert.equal(r.status,status,path+': '+JSON.stringify(data));await Promise.all(waits);return data;
}
const aId='a'.repeat(64),bId='b'.repeat(64),cId='c'.repeat(64);
const a=await req('/create',{key:'x',nick:'A',identity:aId});
const b=await req('/join',{key:'x',nick:'B',identity:bId});
const c=await req('/create',{key:'y',nick:'C',identity:cId});
assert(a.owner&&!b.owner&&c.owner);
await req('/join',{key:'wrong',nick:'C',identity:cId},'',403);
await req('/list',{},'',401);
await req('/list',{},a.token,403,'https://other.invalid');
const ep=n=>({endpoint:'https://fcm.googleapis.com/fcm/send/'+n,keys:{p256dh:'A'.repeat(87),auth:'B'.repeat(22)}});
assert(validSubscription(ep('a')));
assert(!validSubscription({...ep('a'),endpoint:'https://push.apple.com.evil.example/a'}));
await req('/push/start',{subscription:ep('a')},a.token);
let code=pushes.at(-1).payload.setupCode;
assert.match(code,/^\d{8}$/);
await req('/push/confirm',{code},b.token,400);
await req('/push/confirm',{code:code==='00000000'?'11111111':'00000000'},a.token,403);
await req('/push/confirm',{code},a.token);
await req('/push/confirm',{code},a.token,400);
await req('/push/start',{subscription:ep('b')},b.token);
code=pushes.at(-1).payload.setupCode;await req('/push/confirm',{code},b.token);
await req('/push/start',{subscription:ep('c')},c.token);
code=pushes.at(-1).payload.setupCode;await req('/push/confirm',{code},c.token);
await req('/leave',{},b.token);
await req('/list',{},b.token,401);
const id=crypto.randomUUID();
const privateText='Contenido ficticio para prueba de privacidad';
let total=pushes.length;
await req('/send',{body:privateText,id},a.token);
assert.equal(pushes.length,total+1);assert.equal(pushes.at(-1).endpoint,ep('b').endpoint);
assert.deepEqual(Object.keys(pushes.at(-1).payload),['body']);
assert(!JSON.stringify(pushes.at(-1)).includes(privateText));
const neutral=['¿Has jugado hoy?','¿Te apetece un reto?','¿Una partida rápida?','¡Activa tu modo arcade!','¿Aceptas el desafío?','¡Vuelve a la aventura!'];
assert(neutral.includes(pushes.at(-1).payload.body));
await req('/send',{body:privateText,id},a.token);assert.equal(pushes.length,total+1);
const b2=await req('/join',{key:'x',nick:'B',identity:bId});
assert.equal((await req('/list',{},b2.token)).messages[0].body,privateText);
assert.equal((await req('/list',{},c.token)).messages.length,0);
await req('/edit',{id,body:'Intento ajeno'},b2.token);
await req('/delete',{id},b2.token);
await req('/clear',{},b2.token,403);
assert.equal((await req('/list',{},a.token)).messages[0].body,privateText);
await req('/edit',{id,body:'Editado'},a.token);
assert.equal((await req('/list',{},b2.token)).messages[0].body,'Editado');
assert.equal(pushes.length,total+1);
await req('/push/off-all',{identity:bId});
await req('/send',{id:crypto.randomUUID(),body:'Sin avisos'},a.token);
assert.equal(pushes.length,total+1);
await req('/clear',{},a.token);assert.equal((await req('/list',{},b2.token)).messages.length,0);
const temp=await req('/create',{key:'t',nick:'A',identity:aId,temporary:true});
const old=crypto.randomUUID();await req('/send',{id:old,body:'Temporal'},temp.token);
db.prepare('UPDATE messages SET created=? WHERE id=?').run(Date.now()-86400001,old);
assert.equal((await req('/list',{},temp.token)).messages.length,0);
await req('/push/off',{},a.token);assert.equal((await req('/push/status',{},a.token)).active,false);
await req('/leave',{},a.token);await req('/list',{},a.token,401);
console.log('OK: palabra clave sin mínimo, salas aisladas, edición y borrado, caducidad, verificación de dispositivo, aviso neutro sin remitente ni contenido, destinatario de la misma sala, reintentos y desactivación.');
