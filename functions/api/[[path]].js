// Cloudflare Pages API: secure account setup, media library, static refs and D1 uploads.
import { PBKDF2_ITERATIONS } from '../password-policy.js';
const CHUNK = 1024 * 1024;
const VIDEO_MAX = 50 * 1024 * 1024;
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const enc = new TextEncoder();
const json = (data, status=200, headers={}) => new Response(JSON.stringify(data), {status, headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...headers}});
const id = () => crypto.randomUUID();
const hex = b => [...new Uint8Array(b)].map(v=>v.toString(16).padStart(2,'0')).join('');
async function sha(text) { return hex(await crypto.subtle.digest('SHA-256',enc.encode(text))); }
async function pwHash(password,salt,iterations=PBKDF2_ITERATIONS) { if(!Number.isInteger(iterations)||iterations<1||iterations>1000000)throw new Error('Invalid password hash iteration setting');const key=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveBits']);return hex(await crypto.subtle.deriveBits({name:'PBKDF2',salt:enc.encode(salt),iterations,hash:'SHA-256'},key,256)); }
const salt = () => hex(crypto.getRandomValues(new Uint8Array(24)));
function cookie(value,seconds) { return `sd_session=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${seconds}`; }
function cookies(req) { const out={};for(const part of (req.headers.get('Cookie')||'').split(';')){const i=part.indexOf('=');if(i>0)out[part.slice(0,i).trim()]=decodeURIComponent(part.slice(i+1).trim());}return out; }
async function currentUser(req,env) { const token=cookies(req).sd_session;if(!token)return null;return env.DB.prepare('SELECT u.id,u.email,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?').bind(await sha(token),new Date().toISOString()).first(); }
async function readJson(req,max=1024*1024) { const bytes=await req.arrayBuffer();if(bytes.byteLength>max)throw new Error('Request is too large');return JSON.parse(new TextDecoder().decode(bytes)); }
async function mediaRows(env,where='WHERE 1=1',binds=[]) { return (await env.DB.prepare(`SELECT m.*,c.name AS category FROM media m LEFT JOIN categories c ON c.id=m.category_id ${where} ORDER BY m.is_pinned DESC,m.sort_order,m.created_at`).bind(...binds).all()).results; }
function externalVideo(value) {
  let u;try{u=new URL(value);}catch{return null;}
  if(['youtube.com','www.youtube.com','m.youtube.com','youtu.be'].includes(u.hostname)) { const videoId=u.hostname==='youtu.be'?u.pathname.slice(1):u.searchParams.get('v')||u.pathname.match(/\/embed\/([^/]+)/)?.[1]||u.pathname.match(/\/shorts\/([^/]+)/)?.[1];if(!videoId||! /^[A-Za-z0-9_-]{6,20}$/.test(videoId))return null;return {source:'youtube',url:`https://www.youtube.com/watch?v=${videoId}`,embed:`https://www.youtube-nocookie.com/embed/${videoId}`,poster:`https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`};}
  if(['vimeo.com','www.vimeo.com','player.vimeo.com'].includes(u.hostname)){const videoId=u.pathname.match(/\/(?:video\/)?(\d{5,15})/)?.[1];if(!videoId)return null;return {source:'vimeo',url:`https://vimeo.com/${videoId}`,embed:`https://player.vimeo.com/video/${videoId}`,poster:''};}
  return null;
}
function parseRange(value,size) { if(!value)return [0,size-1,200];const m=value.match(/^bytes=(\d*)-(\d*)$/);if(!m)return null;let start,end;if(!m[1]){const suffix=Number(m[2]);if(!suffix)return null;start=Math.max(size-suffix,0);end=size-1;}else{start=Number(m[1]);end=m[2]?Math.min(Number(m[2]),size-1):size-1;}return start<=end&&start<size?[start,end,206]:null; }
async function fileResponse(req,env,mediaId) {
  const u=await currentUser(req,env),m=await env.DB.prepare('SELECT * FROM media WHERE id=? AND (is_visible=1 OR ?=1 OR EXISTS(SELECT 1 FROM media parent WHERE parent.thumbnail_id=media.id AND parent.is_visible=1))').bind(mediaId,u?1:0).first();if(!m)return new Response('Not found',{status:404});
  if(m.source==='static')return Response.redirect(new URL(m.external_url,req.url).href,302);
  if(m.source==='youtube'||m.source==='vimeo')return json({error:'External video is embedded by the page'},400);
  const range=parseRange(req.headers.get('Range'),m.size_bytes);if(!range)return new Response(null,{status:416,headers:{'Content-Range':`bytes */${m.size_bytes}`,'Accept-Ranges':'bytes'}});
  const [start,end,status]=range,first=Math.floor(start/CHUNK),last=Math.floor(end/CHUNK);
  const result=await env.DB.prepare('SELECT chunk_index,data FROM media_blobs WHERE media_id=? AND chunk_index BETWEEN ? AND ? ORDER BY chunk_index').bind(mediaId,first,last).all();
  const out=new Uint8Array(end-start+1);let written=0;for(const row of result.results){const chunk=new Uint8Array(row.data),chunkStart=row.chunk_index*CHUNK,from=Math.max(start,chunkStart)-chunkStart,to=Math.min(end,chunkStart+chunk.length-1)-chunkStart,part=chunk.subarray(from,to+1);out.set(part,written);written+=part.length;}
  if(written!==out.length)return new Response('Media data incomplete',{status:500});
  const etag='"'+await sha(`${mediaId}:${m.updated_at}`)+'"',cache=m.is_visible && new URL(req.url).searchParams.get('v')===m.updated_at?'public, max-age=31536000, immutable':'private, no-store';if(req.headers.get('If-None-Match')===etag)return new Response(null,{status:304,headers:{ETag:etag,'Cache-Control':cache}});
  return new Response(out,{status,headers:{'Content-Type':m.mime_type||'application/octet-stream','Content-Length':String(out.length),'Accept-Ranges':'bytes','Content-Range':status===206?`bytes ${start}-${end}/${m.size_bytes}`:'','ETag':etag,'Cache-Control':cache}});
}
// Queue metadata and bytes together so a failed write rolls back the previous version.
function fileWrites(env, mediaId, bytes) {
  const statements = [];
  for (let offset = 0; offset < bytes.length; offset += CHUNK) {
    statements.push(env.DB.prepare('INSERT INTO media_blobs(id,media_id,chunk_index,data) VALUES(?,?,?,?)')
      .bind(id(), mediaId, offset / CHUNK, bytes.subarray(offset, offset + CHUNK)));
  }
  return statements;
}
async function checkSpace(env, size, replacedId = '') {
  const { used } = await env.DB.prepare('SELECT COALESCE(SUM(size_bytes),0) used FROM media WHERE id<>?').bind(replacedId).first();
  if (used + size > 500 * 1024 * 1024) throw Error('Not enough storage. Free space or choose a smaller file.');
}
async function videoCategory(env) {
  const find = () => env.DB.prepare("SELECT id FROM categories WHERE lower(trim(name)) IN ('video gallery','video gallary') LIMIT 1").first();
  const existing = await find();
  if (existing) return existing.id;
  await env.DB.prepare("INSERT OR IGNORE INTO categories(id,name,sort_order) SELECT ?, 'Video Gallery', COALESCE(MAX(sort_order),0)+1 FROM categories").bind(id()).run();
  return (await find()).id;
}
const ensureTrash = env => env.DB.prepare('CREATE TABLE IF NOT EXISTS media_trash (media_id TEXT PRIMARY KEY REFERENCES media(id) ON DELETE CASCADE, removed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)').run();
const cleanPoster = (env, poster) => env.DB.prepare("DELETE FROM media WHERE id=? AND source='upload' AND is_visible=0 AND NOT EXISTS (SELECT 1 FROM media WHERE thumbnail_id=?)").bind(poster, poster);
async function bulk(env, b) {
  if (!Array.isArray(b.ids) || !b.ids.length || b.ids.length > 500) throw Error('Choose 1 to 500 items.');
  await ensureTrash(env);
  const writes = [];
  for (const mid of new Set(b.ids)) {
    if (typeof mid !== 'string') throw Error('Invalid media selection.');
    const field = { hide:'is_visible', show:'is_visible', pin:'is_pinned', unpin:'is_pinned', feature:'is_featured', unfeature:'is_featured' }[b.action];
    if (b.action === 'trash' || b.action === 'restore') {
      writes.push(env.DB.prepare('UPDATE media SET is_visible=0,updated_at=CURRENT_TIMESTAMP WHERE id=?').bind(mid));
      writes.push(env.DB.prepare(b.action === 'trash' ? 'INSERT OR IGNORE INTO media_trash(media_id) VALUES(?)' : 'DELETE FROM media_trash WHERE media_id=?').bind(mid));
    } else if (b.action === 'delete') {
      const item = await env.DB.prepare("SELECT thumbnail_id FROM media JOIN media_trash ON media_id=id WHERE id=?").bind(mid).first();
      if (!item) throw Error('Move items to Trash before permanently deleting them.');
      writes.push(env.DB.prepare('DELETE FROM media WHERE id=?').bind(mid));
      if (item.thumbnail_id) writes.push(cleanPoster(env, item.thumbnail_id));
    } else if (b.action === 'category' && b.category_id) {
      writes.push(env.DB.prepare("UPDATE media SET category_id=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND type='image'").bind(b.category_id,mid));
    } else if (typeof field === 'string') {
      const enabled = ['show','pin','feature'].includes(b.action);
      writes.push(env.DB.prepare(`UPDATE media SET ${field}=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND id NOT IN (SELECT media_id FROM media_trash)${field === 'is_pinned' ? " AND type='image'" : ''}`).bind(+enabled,mid));
    } else throw Error('Unknown action.');
  }
  await env.DB.batch(writes);
  return json({ok:true});
}
async function editDetails(env, mid, values) {
  await ensureTrash(env);
  const item = await env.DB.prepare('SELECT type,thumbnail_id FROM media WHERE id=? AND id NOT IN (SELECT media_id FROM media_trash)').bind(mid).first();
  if (!item) throw Error('Item unavailable. Refresh your library.');
  const fields = [], args = [];
  for (const [key, value] of Object.entries(values)) {
    let result;
    if (['is_visible','is_pinned','is_featured'].includes(key)) {
      if (typeof value !== 'boolean') throw Error('Choose an on or off value.');
      if (key === 'is_pinned' && value && item.type !== 'image') throw Error('Only photos can be pinned.');
      result = Number(value);
    } else if (['title','alt_text','caption'].includes(key)) {
      result = String(value).slice(0, {title:200,alt_text:500,caption:1000}[key]);
    } else if (key === 'category_id' && item.type === 'image') result = value || null;
    else if (key === 'sort_order') result = Number(value);
    else if (key === 'thumbnail_id' && item.type === 'video') result = value || null;
    else if (key === 'poster_url' && item.type === 'video') {
      if (value && !/^(https:\/\/|\/api\/file\/)/i.test(value)) throw Error('Invalid poster.');
      result = value || null;
    } else continue;
    fields.push(key + '=?');
    args.push(result);
  }
  if (fields.length) {
    const writes = [env.DB.prepare(`UPDATE media SET ${fields.join(',')},updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?`).bind(...args,mid)];
    if (item.thumbnail_id && 'thumbnail_id' in values && item.thumbnail_id !== values.thumbnail_id) writes.push(cleanPoster(env,item.thumbnail_id));
    await env.DB.batch(writes);
  }
  return json({ok:true});
}
function b64bytes(text) { if(typeof text!=='string'||text.length>15_000_000)throw new Error('Invalid or oversized file data');const raw=atob(text),out=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);return out; }
function validFile(bytes,mime){if(mime==='image/png')return bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71;if(mime==='image/jpeg')return bytes[0]===255&&bytes[1]===216;if(mime==='image/webp')return new TextDecoder().decode(bytes.slice(0,4))==='RIFF'&&new TextDecoder().decode(bytes.slice(8,12))==='WEBP';if(mime==='video/mp4')return bytes.length>12&&new TextDecoder().decode(bytes.slice(4,8))==='ftyp';if(mime==='video/webm')return bytes[0]===0x1a&&bytes[1]===0x45&&bytes[2]===0xdf&&bytes[3]===0xa3;return false;}
const responseCookie = (value,seconds) => ({'set-cookie':cookie(value,seconds)});

export async function onRequest({request:req,env,params}) {
  const raw=params.path||'',path='/api/'+(Array.isArray(raw)?raw:String(raw).split('/').filter(Boolean)).join('/'),method=req.method;
  try {
    if(['POST'].includes(method)&&['/api/setup','/api/login','/api/logout'].includes(path)){const origin=req.headers.get('Origin');if(!origin||origin!==new URL(req.url).origin)return json({error:'Request origin rejected'},403);}
    if(path==='/api/setup-status'&&method==='GET')return json({needed:!(await env.DB.prepare('SELECT id FROM users LIMIT 1').first())});
    if(path==='/api/setup'&&method==='POST'){
      if(await env.DB.prepare('SELECT id FROM users LIMIT 1').first())return json({error:'Setup is already complete'},409);
      if(!env.SETUP_KEY||req.headers.get('x-setup-key')!==env.SETUP_KEY)return json({error:'Invalid setup key'},403);
      const b=await readJson(req,4096);if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(b.email||''))||String(b.password||'').length<12)return json({error:'Use a valid email and password of at least 12 characters'},400);
      const s=salt(),result=await env.DB.prepare('INSERT INTO users(id,email,password_hash,salt,password_iterations,role) SELECT ?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM users)').bind(id(),String(b.email).slice(0,254),await pwHash(b.password,s),s,PBKDF2_ITERATIONS,'admin').run();if(!result.meta?.changes)return json({error:'Setup is already complete'},409);return json({ok:true});
    }
    if(path==='/api/login'&&method==='POST'){
      const ip=req.headers.get('CF-Connecting-IP')||'local',key=await sha(ip),now=Date.now(),a=await env.DB.prepare('SELECT * FROM login_attempts WHERE key=?').bind(key).first();if(a?.blocked_until>now)return json({error:'Too many attempts. Try again in 15 minutes.'},429);
      const b=await readJson(req,4096),user=await env.DB.prepare('SELECT * FROM users WHERE email=? COLLATE NOCASE').bind(String(b.email||'').slice(0,254)).first(),valid=user&&await pwHash(String(b.password||''),user.salt,Number(user.password_iterations))===user.password_hash;
      if(!valid){const count=a&&now-a.window_start<900000?a.attempts+1:1;await env.DB.prepare('INSERT OR REPLACE INTO login_attempts(key,attempts,window_start,blocked_until) VALUES(?,?,?,?)').bind(key,count,now,count>=8?now+900000:0).run();return json({error:'Email or password is incorrect'},401);}
      await env.DB.prepare('DELETE FROM login_attempts WHERE key=?').bind(key).run();const token=hex(crypto.getRandomValues(new Uint8Array(32)));await env.DB.prepare('INSERT INTO sessions(id,user_id,token_hash,expires_at) VALUES(?,?,?,?)').bind(id(),user.id,await sha(token),new Date(now+SESSION_MS).toISOString()).run();return json({ok:true,role:user.role,email:user.email},200,responseCookie(token,SESSION_MS/1000));
    }
    if(path==='/api/logout'&&method==='POST'){const token=cookies(req).sd_session;if(token)await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(await sha(token)).run();return json({ok:true},200,responseCookie('',0));}
    if(path==='/api/categories'&&method==='GET')return json((await env.DB.prepare('SELECT * FROM categories ORDER BY sort_order,name').all()).results,200,{'cache-control':'no-store'});
    if(path==='/api/media'&&method==='GET')return json(await mediaRows(env,'WHERE m.is_visible=1'));
    if(path.startsWith('/api/file/')&&method==='GET')return fileResponse(req,env,decodeURIComponent(path.slice(10)));

    const user=await currentUser(req,env);if(!user)return json({error:'Sign in required'},401);
    if(!['GET','HEAD','OPTIONS'].includes(method)){const origin=req.headers.get('Origin');if(!origin||origin!==new URL(req.url).origin)return json({error:'Request origin rejected'},403);}
    const adminOnly=()=>user.role==='admin'?null:json({error:'Administrator permission required'},403);
    if(path==='/api/admin/session'&&method==='GET')return json({user});
    if(path==='/api/admin/summary'&&method==='GET'){const s=await env.DB.prepare('SELECT (SELECT COUNT(*) FROM media m WHERE NOT EXISTS(SELECT 1 FROM media parent WHERE parent.thumbnail_id=m.id)) count,(SELECT COALESCE(SUM(size_bytes),0) FROM media) bytes').first(),recent=(await env.DB.prepare('SELECT m.id,m.title,m.type,m.created_at FROM media m WHERE NOT EXISTS(SELECT 1 FROM media parent WHERE parent.thumbnail_id=m.id) ORDER BY m.created_at DESC LIMIT 8').all()).results;return json({count:s.count,bytes:s.bytes,recent,user,limit:500*1024*1024});}
    if(path==='/api/admin/media' && method==='GET'){
      await ensureTrash(env);
      const items=await mediaRows(env,'WHERE NOT EXISTS(SELECT 1 FROM media parent WHERE parent.thumbnail_id=m.id)');
      const removed=new Map((await env.DB.prepare('SELECT * FROM media_trash').all()).results.map(r=>[r.media_id,r.removed_at]));
      return json(items.map(row=>({...row,removed_at:removed.get(row.id)||null})));
    }
    if(path==='/api/admin/media'&&method==='POST'){
      let b,bytes;const contentType=req.headers.get('Content-Type')||'';if(contentType==='application/octet-stream'||contentType.startsWith('video/')){const meta=req.headers.get('X-Media-Meta')||'';b=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(meta),c=>c.charCodeAt(0))));if(contentType.startsWith('video/')){if(!['video/mp4','video/webm'].includes(contentType))return json({error:'Choose MP4 or WebM'},415);b.type='video';b.mime_type=contentType;}bytes=new Uint8Array(await req.arrayBuffer());}else{b=await readJson(req,15*1024*1024);bytes=b64bytes(b.data);}
      if(!['image','video'].includes(b.type))return json({error:'Choose image or video'},400);const max=b.type==='video'?VIDEO_MAX:10*1024*1024,allowed=b.type==='image'?['image/webp','image/jpeg','image/png'].includes(b.mime_type):['video/mp4','video/webm'].includes(b.mime_type);if(bytes.length>max)return json({error:'File exceeds the 50 MB video or 10 MB image limit'},413);if(!allowed||!validFile(bytes,b.mime_type))return json({error:'The file type does not match its contents'},415);
      await checkSpace(env,bytes.length);
      const mid=id(), category=b.type==='video'?await videoCategory(env):b.category_id||null;
      const insert=env.DB.prepare(`INSERT INTO media(id,type,title,caption,alt_text,category_id,source,mime_type,size_bytes,width,height,poster_url,thumbnail_id,sort_order,is_visible,is_featured,is_pinned)
        VALUES(?,?,?,?,?,?,'upload',?,?,?,?,?,?,?,?,?,?)`).bind(mid,b.type,String(b.title||'').slice(0,200),String(b.caption||'').slice(0,1000),String(b.alt_text||'').slice(0,500),category,b.mime_type,bytes.length,Number(b.width)||null,Number(b.height)||null,String(b.poster_url||'').slice(0,1000),b.thumbnail_id||null,Date.now(),b.hidden?0:1,b.is_featured?1:0,b.type==='image'&&b.is_pinned?1:0);
      await env.DB.batch([insert,...fileWrites(env,mid,bytes)]);
      return json({ok:true,id:mid});
    }
    if(path==='/api/admin/media/link'&&method==='POST'){const b=await readJson(req,8192),video=externalVideo(String(b.url||''));if(!video)return json({error:'Paste a valid public YouTube or Vimeo link'},400);let poster=video.poster;if(video.source==='vimeo'&&!poster){try{const o=await fetch(`https://vimeo.com/api/oembed.json?url=${encodeURIComponent(video.url)}`);if(o.ok){const info=await o.json();if(/^https:\/\//.test(info.thumbnail_url||''))poster=info.thumbnail_url;}}catch{}}const mid=id();await env.DB.prepare('INSERT INTO media(id,type,title,caption,alt_text,category_id,source,external_url,poster_url,sort_order,is_visible) VALUES(?,\'video\',?,?,?,?,?,?,?,?,?)').bind(mid,String(b.title||'').slice(0,200)||'Video',String(b.caption||'').slice(0,1000),String(b.alt_text||'').slice(0,500),await videoCategory(env),video.source,video.url,String(b.poster_url||poster).slice(0,1000),Date.now(),b.hidden?0:1).run();return json({ok:true,id:mid,provider:video.source,embed:video.embed,poster});}
    const replace=path.match(/^\/api\/admin\/media\/([\w-]+)\/replace$/);if(replace&&method==='POST'){let b,bytes;const ct=req.headers.get('Content-Type')||'';if(ct==='application/octet-stream'||ct.startsWith('video/')){const meta=req.headers.get('X-Media-Meta')||'';b=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(meta),c=>c.charCodeAt(0))));if(ct.startsWith('video/')){if(!['video/mp4','video/webm'].includes(ct))return json({error:'Choose MP4 or WebM'},415);b.mime_type=ct;}bytes=new Uint8Array(await req.arrayBuffer());}else{b=await readJson(req,15*1024*1024);bytes=b64bytes(b.data);}const target=await env.DB.prepare('SELECT id,type,thumbnail_id FROM media WHERE id=?').bind(replace[1]).first();if(!target)return json({error:'Media item not found'},404);if(!validFile(bytes,b.mime_type))return json({error:'File type does not match its contents'},415);const isVideo=b.mime_type.startsWith('video/');if(bytes.length>(isVideo?VIDEO_MAX:10*1024*1024))return json({error:'Replacement exceeds the 50 MB video or 10 MB image limit'},413);if(isVideo&&target.type!=='video'||!isVideo&&target.type!=='image')return json({error:'Replacement must match the media type'},400);
      await checkSpace(env,bytes.length,target.id);
      const writes = [
        env.DB.prepare('DELETE FROM media_blobs WHERE media_id=?').bind(target.id),
        ...fileWrites(env,target.id,bytes),
        env.DB.prepare("UPDATE media SET source='upload',external_url=NULL,mime_type=?,size_bytes=?,width=?,height=?,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?")
          .bind(b.mime_type,bytes.length,Number(b.width)||null,Number(b.height)||null,target.id)
      ];
      if (isVideo && 'thumbnail_id' in b) {
        writes.push(env.DB.prepare('UPDATE media SET thumbnail_id=?,poster_url=?,category_id=? WHERE id=?').bind(b.thumbnail_id||null,b.thumbnail_id?'/api/file/'+b.thumbnail_id:'',await videoCategory(env),target.id));
        if(target.thumbnail_id) writes.push(cleanPoster(env,target.thumbnail_id));
      }
      await env.DB.batch(writes);
      return json({ok:true});
    }
    if(path==='/api/admin/categories'&&method==='POST'){const b=await readJson(req,4096),name=String(b.name||'').trim();if(!name||name.length>80)return json({error:'Category name must be 1–80 characters'},400);const cid=id(),next=await env.DB.prepare('SELECT COALESCE(MAX(sort_order),-1)+1 AS n FROM categories').first();await env.DB.prepare('INSERT INTO categories(id,name,sort_order) VALUES(?,?,?)').bind(cid,name,Number.isFinite(Number(b.sort_order))?Number(b.sort_order):next.n).run();return json({ok:true,id:cid});}
    if(path==='/api/admin/categories/reorder'&&method==='POST'){const b=await readJson(req,64*1024);if(!Array.isArray(b.ids)||b.ids.length>100)return json({error:'Invalid category order'},400);for(let i=0;i<b.ids.length;i++)await env.DB.prepare('UPDATE categories SET sort_order=? WHERE id=?').bind(i,b.ids[i]).run();return json({ok:true});}
    const category=path.match(/^\/api\/admin\/categories\/([\w-]+)$/);if(category&&method==='PATCH'){const b=await readJson(req,4096),changes=[];if('name'in b){const name=String(b.name).trim();if(!name||name.length>80)return json({error:'Category name must be 1–80 characters'},400);changes.push(['name',name]);}if('sort_order'in b)changes.push(['sort_order',Number(b.sort_order)]);for(const [k,v]of changes)await env.DB.prepare(`UPDATE categories SET ${k}=? WHERE id=?`).bind(v,category[1]).run();return json({ok:true});}if(category&&method==='DELETE'){if(adminOnly())return adminOnly();const count=await env.DB.prepare('SELECT COUNT(*) count FROM media WHERE category_id=?').bind(category[1]).first();if(count.count)return json({error:`This category has ${count.count} media item(s). Move or delete them first.`},409);await env.DB.prepare('DELETE FROM categories WHERE id=?').bind(category[1]).run();return json({ok:true});}
    if(path==='/api/admin/reorder'&&method==='POST'){
      const {ids}=await readJson(req,256*1024);
      if(!Array.isArray(ids)||ids.length>5000||!ids.length)throw Error('Invalid item order');
      await env.DB.batch(ids.map((mid,i)=>env.DB.prepare('UPDATE media SET sort_order=? WHERE id=?').bind(i,mid)));
      return json({ok:true});
    }
    if(path==='/api/admin/bulk'&&method==='POST')return await bulk(env,await readJson(req,256*1024));
    const item=path.match(/^\/api\/admin\/media\/([\w-]+)$/);
    if(item&&method==='PATCH')return await editDetails(env,item[1],await readJson(req,16*1024));
    if(item&&method==='DELETE')return await bulk(env,{ids:[item[1]],action:'trash'});
    if(path==='/api/admin/users'&&method==='GET'){if(adminOnly())return adminOnly();return json((await env.DB.prepare("SELECT id,email,role,created_at FROM users WHERE role='editor' ORDER BY email").all()).results);}
    if(path==='/api/admin/users'&&method==='POST'){if(adminOnly())return adminOnly();const b=await readJson(req,4096);if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(b.email||''))||String(b.password||'').length<12)return json({error:'Use a valid email and password of at least 12 characters'},400);const s=salt(),uid=id();await env.DB.prepare('INSERT INTO users(id,email,password_hash,salt,password_iterations,role) VALUES(?,?,?,?,?,\'editor\')').bind(uid,String(b.email).slice(0,254),await pwHash(b.password,s),s,PBKDF2_ITERATIONS).run();return json({ok:true,id:uid});}
    const editor=path.match(/^\/api\/admin\/users\/([\w-]+)$/);if(editor&&method==='DELETE'){if(adminOnly())return adminOnly();await env.DB.prepare("DELETE FROM users WHERE id=? AND role='editor'").bind(editor[1]).run();return json({ok:true});}if(editor&&method==='PATCH'){if(adminOnly())return adminOnly();const b=await readJson(req,4096);if(String(b.password||'').length<12)return json({error:'Password must be at least 12 characters'},400);const s=salt();await env.DB.prepare("UPDATE users SET password_hash=?,salt=?,password_iterations=? WHERE id=? AND role='editor'").bind(await pwHash(b.password,s),s,PBKDF2_ITERATIONS,editor[1]).run();await env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(editor[1]).run();return json({ok:true});}
    if(path==='/api/admin/password'&&method==='POST'){const b=await readJson(req,4096);if(String(b.password||'').length<12)return json({error:'Password must be at least 12 characters'},400);const s=salt();await env.DB.prepare('UPDATE users SET password_hash=?,salt=?,password_iterations=? WHERE id=?').bind(await pwHash(b.password,s),s,PBKDF2_ITERATIONS,user.id).run();await env.DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(user.id).run();return json({ok:true},200,responseCookie('',0));}
    if(path==='/api/admin/export'&&method==='GET'){const all=await mediaRows(env),categories=(await env.DB.prepare('SELECT * FROM categories ORDER BY sort_order').all()).results;return json({exported_at:new Date().toISOString(),categories,media:all,static_files:[...new Set(all.filter(m=>m.source==='static').map(m=>m.external_url))]});}
    if(path==='/api/admin/restore/category'&&method==='POST'){if(adminOnly())return adminOnly();const b=await readJson(req,4096),name=String(b.name||'').trim();if(!name||name.length>80)return json({error:'Invalid category in backup'},400);const existing=await env.DB.prepare('SELECT id FROM categories WHERE name=? COLLATE NOCASE').bind(name).first();if(existing)return json({id:existing.id});const cid=/^[\w-]{1,36}$/.test(b.id||'')?b.id:id();await env.DB.prepare('INSERT INTO categories(id,name,sort_order) VALUES(?,?,?)').bind(cid,name,Number(b.sort_order)||0).run();return json({id:cid});}
    if(path==='/api/admin/restore/item'&&method==='POST'){if(adminOnly())return adminOnly();let b,bytes=null;const ct=req.headers.get('Content-Type')||'';if(ct==='application/octet-stream'){const meta=req.headers.get('X-Media-Meta')||'';b=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(meta),c=>c.charCodeAt(0))));bytes=new Uint8Array(await req.arrayBuffer());}else b=await readJson(req,16*1024);if(!/^[\w-]{1,36}$/.test(b.id||'')||!['image','video'].includes(b.type)||!['static','upload','youtube','vimeo'].includes(b.source))return json({error:'Invalid media in backup'},400);let external=b.external_url||null;if(b.source==='static'&&(!/^\/images\/[A-Za-z0-9_./-]+\.(?:webp|png|jpe?g)$/i.test(external)||external.split('/').includes('..')||b.type!=='image'))return json({error:'Backup has an invalid static image reference'},400);if(['youtube','vimeo'].includes(b.source)){const link=externalVideo(external||'');if(!link||link.source!==b.source||b.type!=='video')return json({error:'Backup has an invalid video link'},400);external=link.url;}if(b.source==='upload'){if(!bytes||!validFile(bytes,b.mime_type)||bytes.length>(b.type==='video'?VIDEO_MAX:10*1024*1024)||(b.type==='video')!==String(b.mime_type).startsWith('video/'))return json({error:'Uploaded file in backup is invalid or exceeds its size limit'},400);}const already=await env.DB.prepare('SELECT id FROM media WHERE id=?').bind(b.id).first();if(already)return json({ok:true,existing:true});if(bytes)await checkSpace(env,bytes.length);const insert=env.DB.prepare('INSERT INTO media(id,type,title,caption,alt_text,category_id,source,external_url,poster_url,mime_type,size_bytes,width,height,thumbnail_id,sort_order,is_visible,is_featured,is_pinned) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(b.id,b.type,String(b.title||'').slice(0,200),String(b.caption||'').slice(0,1000),String(b.alt_text||'').slice(0,500),b.category_id||null,b.source,external,b.poster_url||null,b.mime_type||null,bytes?.length||0,Number(b.width)||null,Number(b.height)||null,b.thumbnail_id||null,Number(b.sort_order)||0,b.is_visible?1:0,b.is_featured?1:0,b.type==='image'&&b.is_pinned?1:0);await env.DB.batch([insert,...(bytes?fileWrites(env,b.id,bytes):[])]);return json({ok:true});}
    return json({error:'Not found'},404);
  }catch(e){return json({error:e.message||'Request failed'},400);}
}
