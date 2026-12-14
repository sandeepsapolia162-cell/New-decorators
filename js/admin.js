import {createStudio} from './studio.js?v=studio1';

const paths = {
  overview:'M3 3h7v10H3z M14 3h7v6h-7z M3 17h7v4H3z M14 13h7v8h-7z',
  library:'M3 4h18v16H3z M3 17l5-6 4 4 3-3 6 6 M15 8h.1',
  upload:'M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6',
  categories:'M2 6V4h7l3 3h10v13H2z M2 10h20',
  team:'M16 21v-2a6 6 0 0 0-6-6H8a6 6 0 0 0-6 6v2 M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0 M17 4q6 3 0 7m1 3q4 1 4 6',
  settings:'M3 6h4m4 0h10M3 18h10m4 0h4M11 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0M17 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
  grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  list:'M3 5h2m4 0h12M3 12h2m4 0h12M3 19h2m4 0h12',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
  right:'M4 12h16m-6-6 6 6-6 6',menu:'M3 6h18M3 12h18M3 18h18',
  download:'M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5',
  exit:'M10 3H3v18h7m-2-9h13m-5-5 5 5-5 5',external:'M8 16 20 4m-9 0h9v9M6 5H3v16h16v-3',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M9 9a3 3 0 1 1 4 3q-1 0-1 2m0 3h.01',
  eye:'M2 12Q12-4 22 12 12 28 2 12M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  cloud:'M6 18a5 5 0 0 1 0-10 7 7 0 0 1 13 2 4 4 0 0 1 0 8z',
  video:'M2 5h13v14H2z M15 10l7-4v12l-7-4z',plus:'M12 4v16M4 12h16',close:'M6 6l12 12M6 18 18 6',
  edit:'M4 16 17 3l4 4L8 20l-5 1zM14 6l4 4',star:'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
  pin:'M14 3l7 7-4 1-4 6-6-6 6-4zM10 14l-7 7',drag:'M9 5h.1M15 5h.1M9 12h.1M15 12h.1M9 19h.1M15 19h.1',
  left:'M20 12H4m6-6-6 6 6 6',up:'M12 20V4m-6 6 6-6 6 6',down:'M12 4v16m-6-6 6 6 6-6'
};
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const icon=n=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[n]}"/></svg>`;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const size=n=>n>=1048576?`${(n/1048576).toFixed(1)} MB`:`${Math.ceil(n/1024)} KB`;
const src=m=>m.source==='static'?m.external_url:`/api/file/${encodeURIComponent(m.id)}?v=${encodeURIComponent(m.updated_at)}`;
const gallery=c=>/^video\s+gall[ea]ry$/i.test(c.name.trim());
const checked=v=>v?' checked':'';
const opt=(value,label,selected)=>`<option value="${esc(value)}"${selected===value?' selected':''}>${esc(label)}</option>`;
const pages={overview:'Overview',library:'Media library',upload:'Upload studio',categories:'Categories',trash:'Trash',team:'Team access',settings:'Settings'};
let user,media=[],categories=[],summary,team=[],page='overview',pageNo=0,selected=new Set(),shown=[],matches=[],listMode=false;
const perPage=24;
const live=()=>media.filter(x=>!x.removed_at);
const byId=id=>media.find(x=>x.id===id);
const photoOptions=value=>categories.filter(c=>!gallery(c)).map(c=>opt(c.id,c.name,value)).join('');
let toastTimer;
function say(message){
  const el=$('#notice');
  el.textContent=message;
  el.hidden=!message;
  clearTimeout(toastTimer);
  toastTimer=setTimeout(()=>el.hidden=true,5500);
}
function report(err){
  const box=$('dialog[open] .error');
  if(!err.message)err=Error(String(err));
  if(box){box.textContent=err.message;box.scrollIntoView({block:'nearest'});}
  else say(err.message);
}
async function run(fn,button){
  if(button?.disabled)return;
  if(button)button.disabled=true;
  try{await fn();}catch(error){report(error);}
  finally{if(button)button.disabled=false;}
}
function signedOut(message){
  user=null;studio.clear();
  for(const panel of ['cards','overview','categories','team','nav'])$('#'+panel).replaceChildren();
  $('#passwordForm').reset();$('#linkForm').reset();
  media=[];categories=[];team=[];selected.clear();
  $('dialog[open]')?.close();
  $('#app').hidden=true;$('#login').hidden=false;$('#message').textContent=message;
}
async function api(url,options={}){
  const res=await fetch(url,{cache:'no-store',...options});
  if(res.status===401&&user){signedOut('Your session ended. Sign in again.');}
  if(!res.headers.get('content-type')?.includes('application/json'))throw Error('Media service unavailable. Use the Cloudflare Pages site and retry.');
  const body=await res.json();
  if(!res.ok)throw Error(body.error||'Unable to save. Please retry.');
  return body;
}
const post=(path,data,method='POST')=>api('/api/admin/'+path,{method,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
const patch=(id,changes)=>post('media/'+id,changes,'PATCH');
async function refresh(){
  if(!user)return;
  const parts=await Promise.all(['admin/media','categories','admin/summary',...(user.role==='admin'?['admin/users']:[])].map(path=>api('/api/'+path)));
  if(!user)return;
  [media,categories,summary,team=[]]=parts;
  $('#loadError').hidden=true;
  $('#storage').textContent=`${size(summary.bytes)} of 500 MB`;
  $('#storageBar').value=summary.bytes/summary.limit*100;
  $('#profile').textContent=user.email[0].toUpperCase();
  $('#profile').title=user.email;
  $('#account').textContent=user.email+' · '+user.role;
  $('#restoreControls').hidden=user.role!=='admin';
  $('#nav').innerHTML=Object.entries(pages).filter(([id])=>user.role==='admin'||!['team','categories'].includes(id)).map(([id,name])=>
    `${id==='overview'?'<small>WORKSPACE</small>':id==='trash'?'<small>MANAGEMENT</small>':''}<button data-page="${id}">${icon(id)}${name}${id==='library'?`<span>${live().length}</span>`:''}</button>`).join('');
  for(const id of ['uploadCategory','categoryFilter']){
    const el=$('#'+id),value=el.value;
    el.innerHTML=id==='categoryFilter'?opt('','All categories',value)+categories.map(c=>opt(c.id,c.name,value)).join(''):photoOptions(value);
  }
  draw();
}
const studio=createStudio({$,esc,icon,src,size,run,say,refresh,api,patch,photoOptions,go,checked,signedOut});
// Keep the playable video control when a hosted provider has no preview image.
$('#app').addEventListener('error',event=>{
  const img=event.target;
  if(img.matches?.('.thumb img')&&img.nextElementSibling)img.hidden=true;
},true);
const menuHelp={
  overview:'Check storage and recent uploads. Choose a total to see those items in the library.',
  library:'Search and filter your media. Open a card to edit it or select several items for bulk actions.',
  upload:'Choose or drop files, edit each photo or video, then select Upload all. You can also add a hosted video link.',
  categories:'Create, rename or reorder portfolio categories. Move all items out of a category before deleting it.',
  trash:'Restore removed items as hidden, or delete them permanently. Publish restored items from the library.',
  team:'Add editors, reset their passwords or remove their access to the dashboard.',
  settings:'Change your password or download a ZIP backup. Administrators can also restore missing media.',
  logout:'End your session on this device. Finish any uploads before signing out.'
};
const hint=$('#menuHint');
let hintTimer,hintOwner;
function hideHint(){
  clearTimeout(hintTimer);
  hintOwner?.removeAttribute('aria-describedby');
  hintOwner=null;
  hint.hidden=true;
}
function scheduleHint(button){
  hideHint();
  hintOwner=button;
  hintTimer=setTimeout(()=>{
    if(!button.isConnected||!button.getClientRects().length)return hideHint();
    const rect=button.getBoundingClientRect();
    hint.textContent=menuHelp[button.dataset.page||button.id];
    hint.hidden=false;
    const beside=rect.right+hint.offsetWidth+24<=innerWidth;
    const top=beside?rect.top+(rect.height-hint.offsetHeight)/2:
      rect.bottom+hint.offsetHeight+24<=innerHeight?rect.bottom+8:rect.top-hint.offsetHeight-8;
    hint.style.left=(beside?rect.right+12:12)+'px';
    hint.style.top=Math.max(12,Math.min(top,innerHeight-hint.offsetHeight-12))+'px';
    button.setAttribute('aria-describedby',hint.id);
  },2000);
}
const rail=$('#rail');
rail.addEventListener('pointerover',e=>{
  const button=e.target.closest('button');
  if(button&&e.pointerType!=='touch'&&!button.contains(e.relatedTarget))scheduleHint(button);
});
rail.addEventListener('pointerout',e=>{
  if(hintOwner&&!hintOwner.contains(e.relatedTarget))hideHint();
});
rail.addEventListener('focusin',e=>{
  if(e.target.matches('button:focus-visible'))scheduleHint(e.target);
});
rail.addEventListener('focusout',e=>{if(e.target===hintOwner)hideHint();});
rail.addEventListener('click',hideHint);
window.addEventListener('scroll',()=>{if(!hint.hidden)hideHint();},true);
window.addEventListener('resize',hideHint);
window.addEventListener('blur',hideHint);
function menu(open){
  hideHint();
  $('#app').classList.toggle('expanded',open);
  $('#menu').setAttribute('aria-expanded',String(open));
}
function go(name,filter={}){
  if(!pages[name]||!document.querySelector(`#nav [data-page="${name}"]`))name='overview';
  if(page!==name||Object.keys(filter).length){
    selected.clear();pageNo=0;
    for(const id of ['typeFilter','categoryFilter','search','visibilityFilter','sort'])$('#'+id).value=filter[id]||(id==='sort'?'manual':'');
  }
  page=name;
  history.replaceState(null,'','#'+page);
  menu(false);draw();window.scrollTo(0,0);
}
const add=`<button data-page="upload" class="primary">${icon('plus')} Add media</button>`;
function draw(){
  $('#breadcrumb').textContent=pages[page];
  document.title=pages[page]+' · Sepolia Studio';
  $$('#nav button').forEach(b=>b.setAttribute('aria-current',b.dataset.page===page?'page':'false'));
  $$('main>section').forEach(s=>s.hidden=s.id!==(['trash','library'].includes(page)?'library':page));
  $('#pageHead').innerHTML=`<h1>${pages[page]}</h1>${['library','categories'].includes(page)?add:page==='overview'?`<span>${new Date().toLocaleDateString('en-IN',{weekday:'long',day:'numeric',month:'long'})}</span>`:''}`;
  if(page==='overview')overview();
  if(page==='library'||page==='trash')library();
  if(page==='categories')categoryPage();
  if(page==='team')teamPage();
}
function preview(m){
  const url=m.type==='image'?src(m):m.poster_url;
  return `<span class="thumb">${url?`<img loading="lazy" decoding="async" src="${esc(url)}" alt="${esc(m.alt_text||m.title)}">`:''}${m.type==='video'?icon('video'):''}</span>`;
}
function overview(){
  const items=live(), photos=items.filter(m=>m.type==='image'), featured=items.filter(m=>m.is_featured);
  const stats=[['library','Photos',photos.length,'image'],['video','Videos',items.length-photos.length,'video'],['star','Featured',featured.length,'featured'],['eye','Hidden',items.filter(m=>!m.is_visible).length,'hidden']];
  const recent=items.slice().sort((a,b)=>b.created_at.localeCompare(a.created_at)).slice(0,4);
  $('#overview').innerHTML=`<div class="hero"><small>SEPOLIA DECORATORS</small><h2>Portfolio studio</h2>
    <p>Prepare photos and videos, then choose what goes live.</p>${add}<button class="glass" data-page="library">Open library ${icon('right')}</button></div>
    <div class="stats">${stats.map(([glyph,name,count,key])=>`<button data-filter="${key}"><i>${icon(glyph)}</i><span>${name}<strong>${count}</strong></span>${icon('right')}</button>`).join('')}</div>
    <div class="spread sectionHead"><h2>Recently added</h2><button class="plain" data-filter="new">View all ${icon('right')}</button></div>
    <div class="recent">${recent.map(m=>`<button class="recentCard" data-open="${m.id}">${preview(m)}<strong>${esc(m.title||'Untitled')}</strong><span>${esc(m.category||'Uncategorized')} · ${m.is_visible?'Published':'Hidden'}</span></button>`).join('')||'<p>Use Add media to start your portfolio.</p>'}</div>
    <div class="spread sectionHead"><h2>Collections</h2></div><div class="collections">${categories.map(c=>`<button data-category="${c.id}">${icon('categories')} ${esc(c.name)} <b>${items.filter(m=>m.category_id===c.id).length}</b></button>`).join('')}</div>`;
}

function library(){
  const trash=page==='trash', q=$('#search').value.toLowerCase().trim(),type=$('#typeFilter').value,status=$('#visibilityFilter').value,cat=$('#categoryFilter').value,sort=$('#sort').value;
  $('#visibilityFilter').hidden=trash;
  matches=media.filter(m=>!!m.removed_at===trash&&(!cat||cat===m.category_id)&&(!type||type===m.type)&&
    (!q||[m.title,m.caption,m.alt_text,m.category].join(' ').toLowerCase().includes(q))&&
    (trash||!status||{hidden:!m.is_visible,visible:m.is_visible,featured:m.is_featured,pinned:m.is_pinned,missing:m.type==='image'&&!m.alt_text.trim()}[status]));
  if(sort==='title')matches.sort((a,b)=>a.title.localeCompare(b.title));
  if(sort==='new')matches.sort((a,b)=>b.created_at.localeCompare(a.created_at));
  if(sort==='size')matches.sort((a,b)=>b.size_bytes-a.size_bytes);
  const total=Math.ceil(matches.length/perPage);
  pageNo=Math.max(0,Math.min(pageNo,total-1));
  shown=matches.slice(pageNo*perPage,(pageNo+1)*perPage);
  $('#cards').className=listMode?'list':'grid';
  $('#listView').setAttribute('aria-pressed',listMode);
  $('#gridView').setAttribute('aria-pressed',!listMode);
  $('#resultCount').textContent=matches.length+' items';
  selected=new Set([...selected].filter(id=>matches.some(m=>m.id===id)));
  $('#cards').innerHTML=shown.map(m=>{
    const reorder=sort==='manual'&&!trash;
    return `<article data-id="${m.id}">
      <button class="preview" data-open="${m.id}" aria-label="Open ${esc(m.title)}">${preview(m)}</button>
      <label class="select"><input type="checkbox" value="${m.id}" aria-label="Select ${esc(m.title)}"${checked(selected.has(m.id))}></label>
      <div class="copy"><strong title="${esc(m.title)}">${esc(m.title||'Untitled')}</strong>
      <span>${esc(m.category||'Uncategorized')} · ${m.size_bytes?size(m.size_bytes):m.source==='static'?'Original':esc(m.source)}</span></div>
      <div class="cardActions">${trash?`<button data-act="restore">Restore</button><button class="danger" data-act="delete">Delete</button>`:
        `<button class="status ${m.is_visible?'published':''}" data-act="is_visible" title="Change visibility">${m.is_visible?'Published':'Hidden'}</button>
        ${['is_featured',...(m.type==='image'?['is_pinned']:[])].map(key=>`<button class="icon" data-act="${key}" aria-label="${key==='is_pinned'?'Pin':'Feature'}" aria-pressed="${!!m[key]}">${icon(key==='is_pinned'?'pin':'star')}</button>`).join('')}
        <button class="icon" data-open="${m.id}" aria-label="Edit details">${icon('edit')}</button>
        ${reorder?`<button class="icon grip" draggable="true" data-act="move" aria-label="Move in portfolio">${icon('drag')}</button>`:''}`}</div></article>`;
  }).join('')||`<div class="empty"><h2>${trash?'No items in Trash':'No matching media'}</h2><p>Try resetting filters or adding media.</p></div>`;
  for(const b of document.querySelectorAll('#cards button[aria-label]'))b.title=b.getAttribute('aria-label');
  $('#pager').innerHTML=total>1?`<button data-step="-1" ${!pageNo?'disabled':''}>${icon('left')} Previous</button> Page ${pageNo+1} of ${total} <button data-step="1" ${pageNo+1===total?'disabled':''}>Next ${icon('right')}</button>`:'';
  selection();
}
function selection(){
  const count=shown.filter(m=>selected.has(m.id)).length,all=$('#selectAll');
  all.checked=!!count&&count===shown.length;all.indeterminate=!!count&&!all.checked;all.disabled=!shown.length;
  const box=$('#bulkBar');
  box.hidden=!selected.size;
  const actions=page==='trash'?['restore','delete']:['show','hide','feature','unfeature','pin','unpin','category','trash'];
  box.innerHTML=`<b>${selected.size} selected</b>${matches.length>selected.size&&matches.length<=500?`<button data-bulk="all">Select all ${matches.length}</button>`:''}
    <select id="action" aria-label="Bulk action">${actions.map(a=>opt(a,({category:'Move photos',trash:'Move to Trash',delete:'Delete forever',pin:'Pin photos',unpin:'Unpin photos'})[a]||a[0].toUpperCase()+a.slice(1))).join('')}</select>
    <select id="destination" aria-label="Destination" hidden>${photoOptions()}</select><button data-bulk="apply">Apply</button><button data-bulk="clear" aria-label="Clear selection">${icon('close')}</button>`;
  $('#action').onchange=e=>$('#destination').hidden=e.target.value!=='category';
}
async function bulk(action,ids,category_id){
  if(['pin','unpin','category'].includes(action))ids=ids.filter(id=>byId(id)?.type==='image');
  if(!ids.length)throw Error('Select at least one eligible item.');
  if(action==='delete'&&!confirm(`Permanently delete ${ids.length} item(s)? Uploaded files cannot be recovered without a backup.`))return;
  if(action==='trash'&&!confirm(`Move ${ids.length} item(s) to Trash and remove them from your site?`))return;
  await post('bulk',{ids,action,category_id});
  selected.clear();$('#modal').close();await refresh();
  say(action==='restore'?'Restored as hidden. Publish when ready.':`Updated ${ids.length} item(s).`);
}
function modal(title,body){
  const el=$('#modal');
  el.innerHTML=`<div class="spread"><h2 id="modalTitle">${esc(title)}</h2><button aria-label="Close" class="icon" id="dismiss">${icon('close')}</button></div>${body}<p class="error" role="alert"></p>`;
  $('#dismiss').onclick=()=>el.close();
  el.onclose=()=>{if(!el.open)el.replaceChildren();};
  el.showModal();
}
function details(m){
  const external=['youtube','vimeo'].includes(m.source),image=m.type==='image',trash=!!m.removed_at;
  modal(trash?'In Trash':image?'Photo details':'Video details',`
    ${external?`<a class="block" href="${esc(m.external_url)}" target="_blank" rel="noopener">Open on ${m.source} ${icon('external')}</a>`:
      `<${image?'img':'video controls playsinline'} class="detailImage" src="${esc(src(m))}" ${image?`alt="${esc(m.alt_text)}">`:'></video>'}`}
    <p>${esc(m.category)} · ${m.width?m.width+' × '+m.height+' · ':''}${m.size_bytes?size(m.size_bytes):esc(m.source)} · ${esc(m.created_at.slice(0,10))}</p>
    ${trash?'<button id="recover">Restore as hidden</button>':`
    <div class="row">${external?'':`<button id="editFile">${icon('edit')} Edit ${image?'photo':'video'}</button><a download href="${esc(src(m))}">Download</a>`}
    <button id="swap">Replace file</button><input hidden id="replacement" type="file" accept="${m.type}/*"></div>
    <form id="details">
      <label>Title<input name="title" value="${esc(m.title)}" maxlength="200"></label>
      <label>Caption<textarea maxlength="1000" name="caption">${esc(m.caption)}</textarea></label>
      <label>Alt text<input name="alt_text" value="${esc(m.alt_text)}" maxlength="500"></label>
      ${image?`<label>Category<select name="category_id">${photoOptions(m.category_id)}</select></label>`:''}
      <div class="row">${[['is_visible','Published'],['is_featured','Feature on home'],...(image?[['is_pinned','Pin photo']]:[])].map(([key,label])=>`<label class="check"><input type="checkbox" name="${key}"${checked(m[key])}>${label}</label>`).join('')}</div>
      <div class="spread"><button type="button" class="danger" id="remove">Move to Trash</button><button class="primary">Save details</button></div>
    </form>`}`);
  if(trash){$('#recover').onclick=()=>run(()=>bulk('restore',[m.id]));return;}
  $('#remove').onclick=()=>run(()=>bulk('trash',[m.id]));
  $('#swap').onclick=()=>$('#replacement').click();
  $('#replacement').onchange=e=>{if(e.target.files.length)run(()=>studio.edit(m,e.target.files[0]));};
  if(!external)$('#editFile').onclick=e=>run(()=>studio.edit(m),e.currentTarget);
  $('#details').onsubmit=e=>{
    e.preventDefault();
    const changes={};
    for(const el of e.target.elements){
      if(!el.name)continue;
      const flag=el.type==='checkbox',value=flag?el.checked:el.value;
      if(value!==(flag?!!m[el.name]:m[el.name]))changes[el.name]=value;
    }
    run(async()=>{await patch(m.id,changes);$('#modal').close();await refresh();say('Details saved.');},e.submitter);
  };
}
async function move(m,target){
  const group=live().filter(x=>x.is_pinned===m.is_pinned);
  const from=group.indexOf(m);
  if(target<0||target>=group.length||from===target)return;
  group.splice(target,0,group.splice(from,1)[0]);
  const order=live().map(x=>x.is_pinned===m.is_pinned?group.shift().id:x.id);
  await post('reorder',{ids:order});$('#modal').close();await refresh();say('Portfolio order saved.');
}
function cardAction(act,m){
  if(act==='move'){
    const group=live().filter(x=>x.is_pinned===m.is_pinned);
    modal('Move in portfolio',`<form id="position"><label>Position among ${m.is_pinned?'pinned':'unpinned'} items (1–${group.length})<input type="number" min="1" max="${group.length}" required value="${group.indexOf(m)+1}"></label><button class="primary">Move</button></form>`);
    $('#position').onsubmit=e=>{e.preventDefault();run(()=>move(m,Number($('#position input').value)-1));};
  }else if(['restore','delete'].includes(act))return bulk(act,[m.id]);
  else return patch(m.id,{[act]:!m[act]}).then(refresh).then(()=>say('Updated.'));
}
// On touch screens a short tap opens numbered placement, a drag reorders.
let touch;
$('#cards').addEventListener('pointerdown',e=>{
  const grip=e.target.closest('.grip');
  if(!grip||e.pointerType!=='touch')return;
  grip.setPointerCapture(e.pointerId);
  touch={grip,m:byId(grip.closest('article').dataset.id),x:e.clientX,y:e.clientY};
});
$('#cards').addEventListener('pointermove',e=>{
  if(!touch||Math.hypot(touch.x-e.clientX,touch.y-e.clientY)<12)return;
  touch.moved=true;
  touch.over?.classList.remove('over');
  touch.over=document.elementFromPoint(e.clientX,e.clientY)?.closest('#cards article');
  touch.over?.classList.add('over');
});
$('#cards').addEventListener('pointercancel',()=>{touch?.over?.classList.remove('over');touch=null;});
$('#cards').addEventListener('pointerup',()=>{
  const drag=touch;touch=null;
  if(!drag?.moved)return;
  drag.over?.classList.remove('over');
  drag.grip.addEventListener('click',e=>e.stopPropagation(),{once:true});
  const to=byId(drag.over?.dataset.id);
  if(!to||to===drag.m)return library();
  if(to.is_pinned!==drag.m.is_pinned){library();return say('Move within the same pin group.');}
  run(()=>move(drag.m,live().filter(x=>x.is_pinned===drag.m.is_pinned).indexOf(to)));
});
let dragged;
$('#cards').ondragstart=e=>{if(!e.target.closest('.grip'))return e.preventDefault();dragged=byId(e.target.closest('article').dataset.id);e.dataTransfer.setData('text/plain',dragged.id);};
$('#cards').ondragover=e=>{if(dragged)e.preventDefault();};
$('#cards').ondragend=()=>dragged=null;
$('#cards').ondrop=e=>{
  e.preventDefault();
  const to=byId(e.target.closest('article')?.dataset.id),m=dragged;
  if(!m||!to)return;
  if(to.is_pinned!==m.is_pinned)return say('Move within the same pin group.');
  run(()=>move(m,live().filter(x=>x.is_pinned===m.is_pinned).indexOf(to)));
};
$('#cards').onchange=e=>{const el=e.target;if(el.type==='checkbox'){el.checked?selected.add(el.value):selected.delete(el.value);selection();}};
$('#selectAll').onchange=e=>{for(const m of shown)e.target.checked?selected.add(m.id):selected.delete(m.id);library();};
for(const id of ['search','categoryFilter','visibilityFilter','sort','typeFilter'])$('#'+id).oninput=()=>{pageNo=0;selected.clear();library();};
$('#clearFilters').onclick=()=>go(page,{search:''});
for(const id of ['gridView','listView'])$('#'+id).onclick=()=>{listMode=id==='listView';library();};

function categoryPage(){
  $('#categories').innerHTML=`<form class="panel row" id="categoryForm"><label>New category<input name="name" required maxlength="80" placeholder="e.g. Floral stages"></label><button class="primary">Add category</button></form>
  <div class="panel">${categories.map((c,i)=>`<div class="record row" data-category-id="${c.id}">
    <label>${media.filter(m=>m.category_id===c.id).length} items<input value="${esc(c.name)}" maxlength="80" aria-label="Category name" ${gallery(c)?'disabled':''}></label>
    <button data-cat="rename" ${gallery(c)?'disabled':''}>Rename</button>
    <button class="icon" data-cat="up" aria-label="Move up" ${i?'':'disabled'}>${icon('up')}</button>
    <button class="icon" data-cat="down" aria-label="Move down" ${i===categories.length-1?'disabled':''}>${icon('down')}</button>
    <button class="danger" data-cat="delete" ${gallery(c)?'disabled':''}>Delete</button></div>`).join('')}
    <p>Move all items out before deleting a category. Video Gallery is reserved for videos.</p></div>`;
  $('#categoryForm').onsubmit=e=>submit(e,'categories','Category added.');
}
function submit(e,route,msg){
  e.preventDefault();const data=Object.fromEntries(new FormData(e.target));
  run(async()=>{await post(route,data);await refresh();say(msg);},e.submitter);
}
async function categoryAction(b){
  const row=b.closest('.record'),id=row.dataset.categoryId,action=b.dataset.cat,path='categories/'+id;
  if(action==='delete'){
    if(!confirm('Delete this empty category?'))return;
    await post(path,{},'DELETE');
  }else if(action==='rename')await post(path,{name:row.querySelector('input').value},'PATCH');
  else{
    const ids=categories.map(c=>c.id),a=ids.indexOf(id),z=a+(action==='up'?-1:1);
    [ids[a],ids[z]]=[ids[z],ids[a]];await post('categories/reorder',{ids});
  }
  await refresh();say('Categories updated.');
}
function teamPage(){
  $('#team').innerHTML=`<form id="userForm" class="panel"><h2>Add an editor</h2><p>Editors can manage media and download backups. Only administrators manage the team and restore backups.</p>
    <div class="row"><label>Email<input name="email" type="email" required></label><label>Temporary password<input name="password" autocomplete="new-password" type="password" minlength="12" placeholder="12+ characters" required></label><button class="primary">Add editor</button></div></form>
    <div class="panel"><h2>Editors</h2>${team.map(u=>`<div class="record row"><b>${esc(u.email)}</b><button data-reset="${u.id}">Reset password</button><button class="danger" data-remove="${u.id}">Remove</button></div>`).join('')||'<p>No editors yet.</p>'}</div>`;
  $('#userForm').onsubmit=e=>submit(e,'users','Editor added.');
}
function resetPassword(id){
  modal('Reset editor password',`<form id="reset"><label>New password<input name="password" autocomplete="new-password" type="password" required minlength="12"></label><button class="primary">Reset password</button></form>`);
  $('#reset').onsubmit=e=>{e.preventDefault();run(async()=>{await post('users/'+id,{password:$('#reset input').value},'PATCH');$('#modal').close();say('Password reset. Previous sessions ended.');},e.submitter);};
}
$('#passwordForm').onsubmit=e=>{
  e.preventDefault();const {password,confirm}=Object.fromEntries(new FormData(e.target));
  if(password!==confirm)return say('Passwords do not match.');
  run(async()=>{await post('password',{password});location.reload();},e.submitter);
};
$('#linkForm').onsubmit=e=>{
  e.preventDefault();const form=e.target,{url,title,visible}=Object.fromEntries(new FormData(form));
  run(async()=>{await post('media/link',{url,title,hidden:!visible});form.reset();await refresh();say('Added to Video Gallery.');},e.submitter);
};
$('#app').addEventListener('click',e=>{
  const b=e.target.closest('button');
  if(!b)return;
  const d=b.dataset;
  if(d.page)return go(d.page);
  if(d.category)return go('library',{categoryFilter:d.category});
  if(d.filter)return go('library',d.filter==='new'?{sort:'new'}:['image','video'].includes(d.filter)?{typeFilter:d.filter}:{visibilityFilter:d.filter});
  if(d.open)return details(byId(d.open));
  if(d.step){pageNo+=Number(d.step);library();window.scrollTo(0,0);return;}
  if(d.bulk==='clear'){selected.clear();library();return;}
  if(d.bulk==='all'){selected=new Set(matches.map(m=>m.id));library();return;}
  if(d.bulk==='apply')return run(()=>bulk($('#action').value,[...selected],$('#destination').value),b);
  if(d.act)return run(()=>cardAction(d.act,byId(b.closest('article').dataset.id)),b);
  if(d.cat)return run(()=>categoryAction(b),b);
  if(d.reset)return resetPassword(d.reset);
  if(d.remove&&confirm('Remove this editor and end their sessions?'))run(async()=>{await post('users/'+d.remove,{},'DELETE');await refresh();},b);
});
$('#menu').onclick=()=>menu(true);
$('#scrim').onclick=()=>menu(false);
$('#profile').onclick=()=>go('settings');
$('#help').onclick=()=>modal('Studio guide',`<h3>Prepare your media</h3><p>Press U to open Upload studio. Choose files, edit each one and use Upload all when ready. Untick Publish to keep a draft.</p>
<h3>Organize your portfolio</h3><p>Press / to search. Open a card to edit its details. Use the star to feature it on the home page and the pin to put it first. Hidden items stay out of public galleries.</p>
<p>In Portfolio order, drag the dotted handle or click it to enter a position. Pinned photos stay together.</p>
<h3>Recover an item</h3><p>Open Trash and choose Restore. Publish it again when ready. Keep backups in Settings before deleting files permanently.</p>`);
document.addEventListener('keydown',e=>{
  if(e.key==='Escape')menu(false);
  if(!user||$('dialog[open]')||e.ctrlKey||e.altKey||e.metaKey||e.target.matches('input,textarea,select'))return;
  if(e.key==='/'){e.preventDefault();go('library');$('#search').focus();}
  if(e.key.toLowerCase()==='u')go('upload');
});
$$('[data-icon]').forEach(el=>{el.innerHTML=icon(el.dataset.icon);if(el.ariaLabel)el.title=el.ariaLabel;});
$('#reveal').onclick=()=>{const el=$('#loginForm [name=password]');el.type=el.type==='password'?'text':'password';$('#reveal').ariaLabel=el.type==='password'?'Show password':'Hide password';};
$('#logout').onclick=()=>run(async()=>{await api('/api/logout',{method:'POST'});location.reload();});
async function start(){
  const session=await api('/api/admin/session');
  user=session.user;
  $('#login').hidden=true;$('#app').hidden=false;$('#nav').textContent='Loading…';
  try{await refresh();go(location.hash.slice(1));}
  catch(error){$('#loadError').hidden=false;$('#loadError').textContent=error.message+' Reload the page to retry.';}
}
$('#loginForm').onsubmit=async e=>{
  e.preventDefault();const btn=e.submitter;btn.disabled=true;
  try{
    await api('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(e.target)))});
    e.target.reset();await start();
  }catch(err){$('#message').textContent=err.message;}
  finally{btn.disabled=false;}
};
start().catch(e=>{if(e.message!=='Sign in required')$('#message').textContent=e.message;});

function metaHeader(value){const bytes=new TextEncoder().encode(JSON.stringify(value));let raw='';for(const b of bytes)raw+=String.fromCharCode(b);return btoa(raw);}
const backupNote=message=>$('#backupStatus').textContent=message;
$('#restore').onclick=()=>$('#restoreZip').click();
const backupBtn=$('#backup'),restoreZip=$('#restoreZip');
if(backupBtn)backupBtn.onclick=async()=>{try{backupNote('Building ZIP backup. Large libraries may take a few minutes.');const data=await api('/api/admin/export'),filesMap={};for(const item of data.media.filter(m=>m.source==='upload'))filesMap[item.id]=`uploads/${item.id}${item.mime_type==='video/mp4'?'.mp4':item.mime_type==='video/webm'?'.webm':item.mime_type==='image/png'?'.png':item.mime_type==='image/jpeg'?'.jpg':'.webp'}`;data.uploaded_files=filesMap;const files=[{name:'backup.json',bytes:new TextEncoder().encode(JSON.stringify(data,null,2))}];for(const item of data.media.filter(m=>m.source==='upload')){const r=await fetch(src(item),{cache:'no-store'});if(!r.ok)throw Error(`Could not read ${item.title}`);files.push({name:filesMap[item.id],bytes:new Uint8Array(await r.arrayBuffer())});}const blob=zipStore(files);const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='sepolia-media-backup.zip';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000);backupNote('ZIP backup downloaded.');}catch(x){backupNote(`Backup failed: ${x.message}`);}};
function zipStore(files){const enc=new TextEncoder(),parts=[],central=[];let offset=0;const crc32=data=>{let c=0xffffffff;for(const byte of data){c^=byte;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0);}return(c^0xffffffff)>>>0;};for(const f of files){const name=enc.encode(f.name),data=f.bytes,crc=crc32(data),head=new Uint8Array(30+name.length),v=new DataView(head.buffer);v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(8,0,true);v.setUint32(14,crc,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,name.length,true);head.set(name,30);parts.push(head,data);const dir=new Uint8Array(46+name.length),d=new DataView(dir.buffer);d.setUint32(0,0x02014b50,true);d.setUint16(4,20,true);d.setUint16(6,20,true);d.setUint16(8,0x800,true);d.setUint16(10,0,true);d.setUint32(16,crc,true);d.setUint32(20,data.length,true);d.setUint32(24,data.length,true);d.setUint16(28,name.length,true);d.setUint32(42,offset,true);dir.set(name,46);central.push(dir);offset+=head.length+data.length;}const centralSize=central.reduce((n,x)=>n+x.length,0),end=new Uint8Array(22),e=new DataView(end.buffer);e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);return new Blob([...parts,...central,end],{type:'application/zip'});}
if(restoreZip)restoreZip.onchange=async()=>{const file=restoreZip.files[0];if(!file)return;if(!confirm('Restore items from this dashboard ZIP? Existing matching IDs will be skipped.'))return;try{backupNote('Reading backup…');const raw=new Uint8Array(await file.arrayBuffer()),view=new DataView(raw.buffer,raw.byteOffset,raw.byteLength),decoder=new TextDecoder(),entries=new Map();let p=0;while(p+30<raw.length&&view.getUint32(p,true)===0x04034b50){const method=view.getUint16(p+8,true),size=view.getUint32(p+18,true),nameLength=view.getUint16(p+26,true),extra=view.getUint16(p+28,true),name=decoder.decode(raw.slice(p+30,p+30+nameLength)),start=p+30+nameLength+extra;if(method!==0)throw Error('Choose an uncompressed ZIP made by this dashboard.');entries.set(name,raw.slice(start,start+size));p=start+size;}const backup=entries.get('backup.json');if(!backup)throw Error('ZIP does not contain backup.json.');const data=JSON.parse(decoder.decode(backup)),map={};for(const c of data.categories||[]){const result=await post('restore/category',c);map[c.id]=result.id;}let count=0,skipped=0;const ordered=[...data.media].sort((a,b)=>Number(!!a.thumbnail_id)-Number(!!b.thumbnail_id));for(const original of ordered){const item={...original,category_id:map[original.category_id]||null};if(original.source==='upload'){const fileBytes=entries.get(data.uploaded_files?.[original.id]);if(!fileBytes)throw Error(`Backup is missing the file for ${original.title||original.id}`);const r=await fetch('/api/admin/restore/item',{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Media-Meta':metaHeader(item)},body:fileBytes});const result=await r.json();if(!r.ok)throw Error(result.error||'Restore failed');if(result.existing)skipped++;}else if((await post('restore/item',item)).existing)skipped++;count++;}backupNote(`Restored ${count-skipped} items. Skipped ${skipped} existing items.`);await refresh();}catch(e){backupNote(`Restore failed: ${e.message}`);}finally{restoreZip.value='';}};
