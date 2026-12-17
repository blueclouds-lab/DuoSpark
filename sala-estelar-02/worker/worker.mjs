import {buildPushPayload} from '@block65/webcrypto-web-push';
const ORIGIN='https://blueclouds-lab.github.io';
const PHRASES=['¿Has jugado hoy?','¿Te apetece un reto?','¿Una partida rápida?','¡Activa tu modo arcade!','¿Aceptas el desafío?','¡Vuelve a la aventura!'];
const DAY=86400000,HOUR=3600000,TTL=90*DAY;
const enc=new TextEncoder(),hex=b=>Array.from(new Uint8Array(b),x=>x.toString(16).padStart(2,'0')).join(''),random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const hash=async s=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
async function keyed(secret,s){const k=await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',k,enc.encode(s)))}
const identityValid=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const headers={'Access-Control-Allow-Origin':ORIGIN,'Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Allow-Methods':'GET, POST, OPTIONS','Cache-Control':'no-store','Content-Type':'application/json','Vary':'Origin'};
const out=(x,status=200)=>new Response(JSON.stringify(x),{status,headers});
const phrase=()=>PHRASES[crypto.getRandomValues(new Uint32Array(1))[0]%PHRASES.length];
const code8=()=>String(crypto.getRandomValues(new Uint32Array(1))[0]%100000000).padStart(8,'0');
const configured=e=>Boolean(e.ROOM_SECRET&&e.VAPID_PUBLIC_KEY&&e.VAPID_PRIVATE_KEY&&e.VAPID_SUBJECT&&e.DB&&e.ENTRY_LIMIT&&e.CHAT_LIMIT&&e.PUSH_LIMIT&&e.SEND_LIMIT);
export function validSubscription(s){try{if(typeof s.endpoint!=='string'||s.endpoint.length>2048)return false;const u=new URL(s.endpoint);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&(u.hostname.endsWith('.push.apple.com')||u.hostname==='web.push.apple.com'||u.hostname==='fcm.googleapis.com'||u.hostname==='updates.push.services.mozilla.com')&&/^[A-Za-z0-9_-]{87}$/.test(s.keys.p256dh)&&/^[A-Za-z0-9_-]{22}$/.test(s.keys.auth)}catch{return false}}
const subscription=s=>({endpoint:s.endpoint,keys:{p256dh:s.keys.p256dh,auth:s.keys.auth}});
async function sendPush(e,s,payload){
  if(!validSubscription(s))return {ok:false,status:400};
  const details=await buildPushPayload({data:JSON.stringify(payload),options:{ttl:60,urgency:'normal'}},{endpoint:s.endpoint,expirationTime:null,keys:s.keys},{subject:e.VAPID_SUBJECT,publicKey:e.VAPID_PUBLIC_KEY,privateKey:e.VAPID_PRIVATE_KEY});
  const h=new Headers(details.headers);h.delete('Content-Length');
  const r=await fetch(s.endpoint,{method:'POST',headers:h,body:new Uint8Array(details.body),redirect:'manual',signal:AbortSignal.timeout(10000)});
  return {ok:r.ok,status:r.status};
}
const stmt=(db,q,...a)=>db.prepare(q).bind(...a),run=(db,q,...a)=>stmt(db,q,...a).run(),first=(db,q,...a)=>stmt(db,q,...a).first(),all=async(db,q,...a)=>(await stmt(db,q,...a).all()).results;
async function purge(db,now){await db.batch([
  stmt(db,'DELETE FROM sessions WHERE expires<=?',now),
  stmt(db,'DELETE FROM room_push_pending WHERE expires<=?',now),
  stmt(db,'DELETE FROM room_push WHERE expires<=?',now),
  stmt(db,'DELETE FROM messages WHERE created<=? AND room IN (SELECT id FROM rooms WHERE temporary=1)',now-DAY)
])}
async function notify(e,s,now,push){
  const rows=await all(e.DB,'SELECT actor, endpoint, subscription, updated FROM room_push WHERE room=? AND actor<>? AND expires>? ORDER BY updated DESC LIMIT 10',s.room,s.actor,now);
  await Promise.allSettled(rows.map(async row=>{
    try{const r=await push(e,JSON.parse(row.subscription),{body:phrase()});
    if(r.status===404||r.status===410)await run(e.DB,'DELETE FROM room_push WHERE room=? AND actor=? AND endpoint=? AND updated=?',s.room,row.actor,row.endpoint,row.updated)}
    catch{/* Never log subscription credentials, room, name or text. */}
  }));
}
export function makeWorker(push=sendPush){return {
  async scheduled(_event,e,ctx){ctx.waitUntil(purge(e.DB,Date.now()))},
  async fetch(req,e,ctx){
    const path=new URL(req.url).pathname,db=e.DB,now=Date.now(),ip=req.headers.get('CF-Connecting-IP')||'unknown';
    try{
      if(req.method==='GET'&&path==='/')return out({service:'DuoSpark',configured:configured(e),version:'sala-02'});
      if(req.headers.get('Origin')!==ORIGIN)return out({error:'Origen no permitido'},403);
      if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
      if(!configured(e))return out({error:'Servicio en preparación'},503);
      if(req.method==='GET'&&path==='/public-key')return out({key:e.VAPID_PUBLIC_KEY});
      if(req.method!=='POST')return out({error:'Ruta no disponible'},404);
      if(!(await e.CHAT_LIMIT.limit({key:ip})).success)return out({error:'Espera un minuto'},429);
      const raw=await req.text();if(raw.length>16000)return out({error:'Solicitud demasiado larga'},413);
      let b;try{b=JSON.parse(raw)}catch{return out({error:'Solicitud incorrecta'},400)}
      if(!b||typeof b!=='object'||Array.isArray(b))return out({error:'Solicitud incorrecta'},400);
      if(path==='/create'||path==='/join'){
        if(!(await e.ENTRY_LIMIT.limit({key:ip})).success)return out({error:'Demasiados intentos. Espera un minuto.'},429);
        if(typeof b.key!=='string'||!b.key.trim()||b.key.length>128||typeof b.nick!=='string'||!b.nick.trim()||b.nick.length>30||!identityValid(b.identity))return out({error:'Datos de acceso no válidos'},400);
        const kh=await keyed(e.ROOM_SECRET,b.key.normalize('NFC')),actor=await hash(b.identity);
        let room=await first(db,'SELECT * FROM rooms WHERE keyhash=?',kh);
        if(path==='/create'){
          if(room)return out({error:'No se pudo crear. Elige otra clave.'},409);
          const id=crypto.randomUUID();
          const r=await run(db,'INSERT OR IGNORE INTO rooms(id,keyhash,ownerhash,temporary) VALUES(?,?,?,?)',id,kh,actor,b.temporary===true?1:0);
          if(!r.meta.changes)return out({error:'No se pudo crear. Elige otra clave.'},409);
          room={id,ownerhash:actor,temporary:b.temporary===true?1:0};
        }
        if(!room)return out({error:'No se pudo acceder'},403);
        const token=random(),owner=room.ownerhash===actor?1:0;
        await db.batch([
          stmt(db,'DELETE FROM sessions WHERE expires<=?',now),
          stmt(db,'INSERT INTO sessions(token,room,actor,nick,owner,expires) VALUES(?,?,?,?,?,?)',await hash(token),room.id,actor,b.nick.trim(),owner,now+HOUR),
          stmt(db,'UPDATE room_push SET expires=? WHERE room=? AND actor=? AND expires>?',now+TTL,room.id,actor,now)
        ]);
        return out({token,owner:!!owner,temporary:!!room.temporary});
      }
      // An unguessable browser credential can only turn OFF alerts without a room session.
      if(path==='/push/off-all'){
        if(!identityValid(b.identity))return out({error:'Dispositivo no válido'},400);
        const actor=await hash(b.identity);
        await db.batch([stmt(db,'DELETE FROM room_push WHERE actor=?',actor),stmt(db,'DELETE FROM room_push_pending WHERE actor=?',actor)]);
        return out({ok:true});
      }
      const token=req.headers.get('Authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
      if(!token)return out({error:'Acceso requerido'},401);
      const th=await hash(token),s=await first(db,'SELECT * FROM sessions WHERE token=? AND expires>?',th,now);
      if(!s)return out({error:'Vuelve a introducir la palabra clave'},401);
      if(path==='/leave'){await run(db,'DELETE FROM sessions WHERE token=?',th);return out({ok:true})}
      const room=await first(db,'SELECT temporary FROM rooms WHERE id=?',s.room);
      if(!room)return out({error:'Sala no disponible'},404);
      if(room.temporary)await run(db,'DELETE FROM messages WHERE room=? AND created<=?',s.room,now-DAY);
      if(path==='/list'){
        const before=Number.isSafeInteger(b.beforeCreated)&&typeof b.beforeId==='string'&&b.beforeId.length<=64;
        const rows=before?await all(db,'SELECT id,nick,body,created,edited,actor FROM messages WHERE room=? AND (created<? OR (created=? AND id<?)) ORDER BY created DESC,id DESC LIMIT 101',s.room,b.beforeCreated,b.beforeCreated,b.beforeId):await all(db,'SELECT id,nick,body,created,edited,actor FROM messages WHERE room=? ORDER BY created DESC,id DESC LIMIT 101',s.room);
        return out({more:rows.length>100,messages:rows.slice(0,100).reverse().map(({actor,...m})=>({...m,mine:actor===s.actor}))});
      }
      if(path==='/clear'){
        if(!s.owner)return out({error:'Solo el creador puede vaciar la sala'},403);
        await run(db,'DELETE FROM messages WHERE room=?',s.room);return out({ok:true});
      }
      if(path==='/delete'){await run(db,'DELETE FROM messages WHERE room=? AND actor=? AND id=?',s.room,s.actor,String(b.id));return out({ok:true})}
      if(path==='/send'||path==='/edit'){
        if(typeof b.body!=='string'||!b.body.trim()||b.body.length>2000)return out({error:'Mensaje no válido'},400);
        if(path==='/edit'){await run(db,'UPDATE messages SET body=?,edited=1 WHERE room=? AND actor=? AND id=?',b.body.trim(),s.room,s.actor,String(b.id));return out({ok:true})}
        if(!(await e.SEND_LIMIT.limit({key:'actor:'+s.actor})).success||!(await e.SEND_LIMIT.limit({key:'room:'+s.room})).success)return out({error:'Demasiados mensajes. Espera un minuto.'},429);
        if(typeof b.id!=='string'||!/^[a-f0-9-]{36}$/.test(b.id))return out({error:'Identificador no válido'},400);
        const r=await run(db,'INSERT OR IGNORE INTO messages(id,room,actor,nick,body,created,edited) VALUES(?,?,?,?,?,?,0)',b.id,s.room,s.actor,s.nick,b.body.trim(),now);
        if(r.meta.changes)ctx.waitUntil(notify(e,s,now,push).catch(()=>{}));
        else if(!await first(db,'SELECT id FROM messages WHERE room=? AND actor=? AND id=?',s.room,s.actor,b.id))return out({error:'No se pudo guardar'},409);
        return out({ok:true});
      }
      if(path==='/push/status'){
        const active=await first(db,'SELECT expires FROM room_push WHERE room=? AND actor=? AND expires>?',s.room,s.actor,now);
        const pending=await first(db,'SELECT expires FROM room_push_pending WHERE room=? AND actor=? AND expires>? AND tries<5',s.room,s.actor,now);
        return out({active:!!active,pending:!!pending});
      }
      if(path==='/push/off'){
        await db.batch([stmt(db,'DELETE FROM room_push WHERE room=? AND actor=?',s.room,s.actor),stmt(db,'DELETE FROM room_push_pending WHERE room=? AND actor=?',s.room,s.actor)]);
        return out({ok:true});
      }
      if(path==='/push/start'){
        if(!(await e.PUSH_LIMIT.limit({key:'ip:'+ip})).success||!(await e.PUSH_LIMIT.limit({key:'actor:'+s.actor})).success)return out({error:'Espera un minuto antes de repetir la activación'},429);
        if(!validSubscription(b.subscription))return out({error:'Dispositivo no compatible'},400);
        const sub=subscription(b.subscription),code=code8(),challenge=await keyed(e.ROOM_SECRET,'push:'+s.room+':'+s.actor+':'+code),expires=now+5*60000;
        await run(db,'INSERT INTO room_push_pending(room,actor,endpoint,subscription,codehash,expires,tries) VALUES(?,?,?,?,?,?,0) ON CONFLICT(room,actor) DO UPDATE SET endpoint=excluded.endpoint,subscription=excluded.subscription,codehash=excluded.codehash,expires=excluded.expires,tries=0',s.room,s.actor,sub.endpoint,JSON.stringify(sub),challenge,expires);
        let result;try{result=await push(e,sub,{setupCode:code})}catch{}
        if(!result?.ok){await run(db,'DELETE FROM room_push_pending WHERE room=? AND actor=? AND codehash=?',s.room,s.actor,challenge);return out({error:'No se pudo enviar el código de activación'},502)}
        return out({ok:true});
      }
      if(path==='/push/confirm'){
        if(typeof b.code!=='string'||!/^\d{8}$/.test(b.code))return out({error:'Introduce el código de ocho cifras'},400);
        const codehash=await keyed(e.ROOM_SECRET,'push:'+s.room+':'+s.actor+':'+b.code);
        const pending=await first(db,'SELECT * FROM room_push_pending WHERE room=? AND actor=? AND expires>? AND tries<5',s.room,s.actor,now);
        if(!pending)return out({error:'Solicita un nuevo código'},400);
        if(pending.codehash!==codehash){
          await run(db,'UPDATE room_push_pending SET tries=tries+1 WHERE room=? AND actor=? AND codehash=? AND tries<5',s.room,s.actor,pending.codehash);
          return out({error:'Código incorrecto'},403);
        }
        // D1 batch is atomic; the insert requires a live challenge and a bounded room size.
        const results=await db.batch([
          stmt(db,'DELETE FROM room_push WHERE room=? AND expires<=?',s.room,now),
          stmt(db,'INSERT INTO room_push(room,actor,endpoint,subscription,expires,updated) SELECT room,actor,endpoint,subscription,?,? FROM room_push_pending WHERE room=? AND actor=? AND codehash=? AND expires>? AND tries<5 AND ((SELECT COUNT(*) FROM room_push WHERE room=?)<10 OR EXISTS(SELECT 1 FROM room_push WHERE room=? AND actor=?) OR EXISTS(SELECT 1 FROM room_push WHERE room=? AND endpoint=?)) ON CONFLICT(room,endpoint) DO UPDATE SET actor=excluded.actor,subscription=excluded.subscription,expires=excluded.expires,updated=excluded.updated',now+TTL,now,s.room,s.actor,codehash,now,s.room,s.room,s.actor,s.room,pending.endpoint),
          stmt(db,'DELETE FROM room_push WHERE room=? AND actor=? AND endpoint<>? AND EXISTS(SELECT 1 FROM room_push WHERE room=? AND actor=? AND endpoint=?)',s.room,s.actor,pending.endpoint,s.room,s.actor,pending.endpoint),
          stmt(db,'DELETE FROM room_push_pending WHERE room=? AND actor=? AND codehash=?',s.room,s.actor,codehash)
        ]);
        if(!results[1].meta.changes)return out({error:'No se pudo activar. Solicita un nuevo código (máximo 10 dispositivos por sala).'},409);
        return out({ok:true});
      }
      return out({error:'Ruta desconocida'},404);
    }catch{return out({error:'No se pudo completar la operación'},500)}
  }
}}
export default makeWorker();