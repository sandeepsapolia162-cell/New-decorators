let ffmpegInstance,ffmpegLoading,progress=()=>{};
function metaHeader(value){const bytes=new TextEncoder().encode(JSON.stringify(value));let raw='';for(const b of bytes)raw+=String.fromCharCode(b);return btoa(raw);}
const FFMPEG_VERSION='0.12.15',FFMPEG_CORE_VERSION='0.12.10',VIDEO_MAX=50*1024*1024,VIDEO_SOURCE_MAX=512*1024*1024;
async function getFFmpeg(){
  if(ffmpegInstance?.loaded)return ffmpegInstance;
  if(ffmpegLoading)return ffmpegLoading;
  ffmpegLoading=(async()=>{
    progress('Loading the video converter (about 31 MB on first use)…');
    const cdn='https://cdn.jsdelivr.net/npm/@ffmpeg';
    const {FFmpeg}=await import(`${cdn}/ffmpeg@${FFMPEG_VERSION}/dist/esm/index.js`);
    const ffmpeg=new FFmpeg();
    const core=`${cdn}/core@${FFMPEG_CORE_VERSION}/dist/esm/ffmpeg-core`;
    let timer;
    try{
      await Promise.race([
        ffmpeg.load({classWorkerURL:new URL('./video-worker.js?v=1',import.meta.url).href,coreURL:core+'.js',wasmURL:core+'.wasm'}),
        new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Video converter timed out. Check the connection and retry.')),75000);})
      ]);
      ffmpegInstance=ffmpeg;
      return ffmpeg;
    }catch(e){ffmpeg.terminate();throw Error('Could not start the video converter. '+(e.message||e));}
    finally{clearTimeout(timer);}
  })();
  try{return await ffmpegLoading;}finally{ffmpegLoading=null;}
}
function sourceExtension(file){const ext=file.name.split('.').pop().toLowerCase();if(/^[a-z0-9]{1,10}$/.test(ext)&&ext!==file.name.toLowerCase())return ext;return file.type==='video/mp4'?'mp4':file.type==='video/webm'?'webm':'bin';}
async function makeVideoPoster(ffmpeg){try{const code=await ffmpeg.exec(['-i','output.webm','-frames:v','1','-vf','scale=w=640:h=640:force_original_aspect_ratio=decrease','-c:v','libwebp','-quality','78','poster.webp']);if(code!==0)return null;const data=await ffmpeg.readFile('poster.webp');if(!data.length)return null;return new File([data],'video-poster.webp',{type:'image/webp'});}catch{return null;}}
function readVideoSize(blob){return new Promise(resolve=>{const video=document.createElement('video'),url=URL.createObjectURL(blob),done=()=>{const size={width:video.videoWidth||null,height:video.videoHeight||null};URL.revokeObjectURL(url);resolve(size);};video.onloadedmetadata=done;video.onerror=done;video.src=url;window.setTimeout(done,2500);});}

const defaults=()=>({brightness:100,contrast:100,saturation:100,hue:0,rotation:0,flip:false,x:0,y:0,w:1,h:1,start:0,end:0,mute:false,quality:34});
const presets={Original:[100,100,100,0],Radiant:[108,107,115,-4],Soft:[106,91,90,0],Dramatic:[95,125,110,3],Monochrome:[104,115,0,0]};
const controls=[['brightness','Brightness',50,150],['contrast','Contrast',50,160],['saturation','Saturation',0,200],['hue','Hue',-90,90]];
const color=s=>`brightness(${s.brightness}%) contrast(${s.contrast}%) saturate(${s.saturation}%) hue-rotate(${s.hue}deg)`;
const toBlob=canvas=>new Promise((resolve,reject)=>canvas.toBlob(b=>b&&b.type==='image/webp'?resolve(b):reject(Error('WebP export unavailable in this browser.')),'image/webp',.88));
async function imageFrom(url){
  const img=new Image();img.src=url;
  try{await img.decode();}catch{throw Error('Cannot read this photo. Choose another file.');}
  return img;
}
function dimensions(input,s){
  const w=input.videoWidth||input.naturalWidth,h=input.videoHeight||input.naturalHeight;
  return s.rotation%180?[h,w]:[w,h];
}
function paint(canvas,input,s,limit){
  const [w,h]=dimensions(input,s);
  if(!w||!h)return;
  const scale=Math.min(1,limit/Math.max(w*s.w,h*s.h));
  const cw=Math.max(1,Math.round(w*s.w*scale)),ch=Math.max(1,Math.round(h*s.h*scale));
  if(canvas.width!==cw)canvas.width=cw;
  if(canvas.height!==ch)canvas.height=ch;
  const ctx=canvas.getContext('2d');
  ctx.clearRect(0,0,cw,ch);ctx.save();
  ctx.scale(scale,scale);ctx.translate(w*(.5-s.x),h*(.5-s.y));
  if(s.flip)ctx.scale(-1,1);
  ctx.rotate(s.rotation*Math.PI/180);
  ctx.filter=color(s);
  const iw=input.naturalWidth||input.videoWidth,ih=input.naturalHeight||input.videoHeight;
  ctx.drawImage(input,-iw/2,-ih/2,iw,ih);ctx.restore();
}
async function photo(url,s){
  const canvas=document.createElement('canvas');
  paint(canvas,await imageFrom(url),s,1920);
  if(!('filter' in canvas.getContext('2d'))&&controls.some(([key])=>s[key]!==defaults()[key]))throw Error('Use Chrome or Edge to export color adjustments.');
  return {blob:await toBlob(canvas),width:canvas.width,height:canvas.height};
}
function graph(s){
  const rotation=['','transpose=1','hflip,vflip','transpose=2'][s.rotation/90];
  return [rotation,s.flip?'hflip':'',
    `crop=trunc(iw*${s.w}/2)*2:trunc(ih*${s.h}/2)*2:trunc(iw*${s.x}/2)*2:trunc(ih*${s.y}/2)*2`,
    "scale=w='min(1920,iw)':h='min(1920,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
    `eq=brightness=${(s.brightness-100)/100}:contrast=${s.contrast/100}:saturation=${s.saturation/100}`,s.hue?`hue=h=${s.hue}`:''].filter(Boolean).join(',');
}
async function video(file,s){
  if(file.size>VIDEO_SOURCE_MAX)throw Error('Choose a source video up to 512 MB.');
  const ff=await getFFmpeg(),name='input.'+sourceExtension(file);
  try{
    await ff.writeFile(name,new Uint8Array(await file.arrayBuffer()));
    for(let pass=0;pass<3;pass++){
      const notify=e=>progress(`Compressing · pass ${pass+1} of 3 · ${Math.round(100*Math.max(0,Math.min(1,e.progress)))}%`);
      ff.on('progress',notify);
      let result;
      try{
        result=await ff.exec(['-y','-i',name,...(s.start?['-ss',String(s.start)]:[]),...(s.end?['-t',String(s.end-s.start)]:[]),
          '-map','0:v:0',...(s.mute?['-an']:['-map','0:a?','-c:a','libopus','-b:a','96k']),
          '-vf',graph(s),'-c:v','libvpx','-crf',String(s.quality+pass*4),'-b:v',String(Math.floor(({30:4200,34:2400,38:1200}[s.quality])/(pass+1)))+'k','-threads','1','-deadline','good','-cpu-used','4','-pix_fmt','yuv420p','output.webm']);
      }finally{ff.off('progress',notify);}
      if(result!==0)throw Error('Cannot convert this video. Check its format and trim settings.');
      const blob=new Blob([await ff.readFile('output.webm')],{type:'video/webm'});
      if(blob.size<=VIDEO_MAX)return {blob,...await readVideoSize(blob),poster:await makeVideoPoster(ff)};
    }
    throw Error('Output exceeds 50 MB. Shorten the video or use smaller file quality.');
  }finally{
    for(const f of [name,'poster.webp','output.webm'])try{await ff.deleteFile(f);}catch{}
  }
}
export function createStudio({$,esc,icon,src,size,run,say,refresh,api,patch,photoOptions,go,checked,signedOut}){
  let queue=[],busy=false;
  const receipts=[];
  const dialog=$('#editor');
  const status=msg=>$('#progress').textContent=msg;
  function entry(file,m){
    const type=m?.type||(/^(video\/)/.test(file.type)||/\.(avi|mov|mkv|mp4|webm|mpg|wmv|flv|mts|m2ts|mpeg|ts|m4v|3gp|ogv|asf)$/i.test(file.name)?'video':'image');
    return {file,type,url:URL.createObjectURL(file),title:m?.title||file.name.replace(/\.[^.]+$/,'').slice(0,200),caption:m?.caption||'',alt_text:m?.alt_text||'',
      category_id:m?.category_id||$('#uploadCategory').value,visible:m?!!m.is_visible:$('#publishAll').checked,
      featured:!!m?.is_featured,pinned:!!m?.is_pinned,s:defaults(),m};
  }
  function remove(t){
    queue=queue.filter(x=>x!==t);URL.revokeObjectURL(t.url);list();
  }
  function list(){
    $('#queuePanel').hidden=!queue.length;
    $('#queue').innerHTML=queue.map((t,i)=>`<div class="record row" data-index="${i}">
      ${t.type==='image'?`<img alt="" src="${t.preview||t.url}" loading="lazy">`:icon('video')}
      <div class="copy"><strong>${esc(t.title)}</strong><span>${size(t.file.size)} · ${t.type==='image'?esc([...$('#uploadCategory').options].find(o=>o.value===t.category_id)?.text||'Choose category'):'Video Gallery'} · ${t.visible?'Publish':'Hidden'}${t.edited?' · Edited':''}</span>
      <span class="error">${esc(t.error)}</span></div><button data-edit>Edit ${t.type==='image'?'photo':'video'}</button><button aria-label="Remove file" class="icon" data-remove-file>${icon('close')}</button></div>`).join('');
    $('#queuePanel').querySelectorAll('button,select,input').forEach(el=>el.disabled=busy);
  }
  function add(files){
    if(busy)return;
    queue.push(...[...files].map(file=>entry(file)));list();status('');
    $('#queuePanel').scrollIntoView({block:'nearest'});
  }
  $('#choose').onclick=()=>busy?say('Wait for the current upload to finish.'):$('#files').click();
  $('#files').onchange=e=>{add(e.target.files);e.target.value='';};
  $('#drop').ondragover=e=>{e.preventDefault();$('#drop').classList.add('over');};
  $('#drop').ondragleave=()=>$('#drop').classList.remove('over');
  $('#drop').ondrop=e=>{e.preventDefault();$('#drop').classList.remove('over');add(e.dataTransfer.files);};
  $('#uploadCategory').onchange=()=>{queue.forEach(t=>t.category_id=$('#uploadCategory').value);list();};
  $('#publishAll').onchange=()=>{queue.forEach(t=>t.visible=$('#publishAll').checked);list();};
  $('#applyDefaults').onclick=()=>{queue.forEach(t=>{t.visible=$('#publishAll').checked;t.category_id=$('#uploadCategory').value;});list();status('Queue updated.');};
  $('#clearQueue').onclick=()=>{if(confirm('Discard all queued files and edits?'))queue.slice().forEach(remove);};
  $('#queue').onclick=e=>{
    const b=e.target.closest('button');if(!b||busy)return;
    const t=queue[Number(b.closest('.record').dataset.index)];
    if(b.hasAttribute('data-edit'))run(()=>open(t),b);else remove(t);
  };
  function transfer(url,blob,meta){
    return new Promise((resolve,reject)=>{
      const x=new XMLHttpRequest();x.open('POST',url);
      x.setRequestHeader('Content-Type','application/octet-stream');x.setRequestHeader('X-Media-Meta',metaHeader(meta));
      x.upload.onprogress=e=>{if(e.lengthComputable)progress('Uploading · '+Math.round(100*e.loaded/e.total)+'%');};
      x.onerror=()=>reject(Error('Upload interrupted. Check your connection.'));
      x.onload=()=>{
        let result={};try{result=JSON.parse(x.responseText);}catch{}
        if(x.status===401)signedOut('Sign in again to upload.');
        if(x.status<200||x.status>=300||!result.ok)reject(Error(result.error||'Upload failed. Please retry.'));
        else resolve(result);
      };
      x.send(blob);
    });
  }
  async function send(t){
    const isPhoto=t.type==='image';
    if(isPhoto&&!t.category_id)throw Error('Choose a category for this photo.');
    let payload;
    try { payload=isPhoto?await photo(t.url,t.s):await video(t.file,t.s); }
    catch(error){
      if(!isPhoto&&ffmpegInstance){ffmpegInstance.terminate();ffmpegInstance=null;}
      throw Error(error.message||String(error));
    }
    const {blob,width,height,poster}=payload;
    const meta={title:t.title,alt_text:t.alt_text,caption:t.caption,category_id:t.category_id,type:t.type,hidden:!t.visible,
      is_featured:t.featured,is_pinned:t.pinned,width,height,mime_type:blob.type};
    if(!isPhoto){
      meta.thumbnail_id=null;
      if(poster){
        const uploaded=await transfer('/api/admin/media',poster,{type:'image',title:'Video poster',hidden:true,mime_type:'image/webp'});
        meta.thumbnail_id=uploaded.id;meta.poster_url='/api/file/'+uploaded.id;
      }
    }
    const url=t.m?'/api/admin/media/'+t.m.id+'/replace':'/api/admin/media';
    try{await transfer(url,blob,meta);}
    catch(e){
      if(meta.thumbnail_id)await api('/api/admin/media/'+meta.thumbnail_id,{method:'DELETE'}).catch(()=>{});
      throw e;
    }
    return size(blob.size);
  }
  $('#sendQueue').onclick=()=>run(async()=>{
    if(busy)return;
    busy=true;list();let done=0;
    try{
      for(const t of queue.slice()){
        progress=msg=>status(t.title+' · '+msg);progress('Preparing…');
        try{const result=await send(t);done++;receipts.push(t.title+' · '+size(t.file.size)+' → '+result);$('#receipts').textContent=receipts.join('\n');$('#completed').hidden=false;remove(t);progress('Uploaded '+result);}
        catch(e){t.error=e.message||String(e);if($('#app').hidden)break;}
      }
      status(`${done} uploaded · ${queue.length} remaining`);say($('#progress').textContent);await refresh();
    }finally{busy=false;list();}
  });
  async function edit(m,file){
    if(busy)throw Error('Wait for the current upload to finish.');
    if(!file){
      const response=await fetch(src(m),{cache:'no-store'});
      if(!response.ok)throw Error('Cannot read this file.');
      const blob=await response.blob();
      file=new File([blob],'original.'+blob.type.split('/')[1],{type:blob.type});
    }
    const t=entry(file,m);
    try{await open(t);}catch(e){URL.revokeObjectURL(t.url);throw e;}
  }

  async function open(t){
    const isPhoto=t.type==='image',original=!!t.m;
    const input=isPhoto?await imageFrom(t.url):document.createElement('video');
    let s={...t.s},undo=[],redo=[],frame,compare=false,drag=null,saving=false;
    $('#modal').close();
    dialog.innerHTML=`<form id="editing">
      <div class="spread editHead"><h2 id="editorTitle">${isPhoto?'Photo':'Video'} editor</h2>
        <button type="button" id="cancelEdit" aria-label="Close editor" class="icon">${icon('close')}</button></div>
      <div class="editBody"><div class="stage">
        <div class="row"><button type="button" id="undo">Undo</button><button type="button" id="redo">Redo</button><button type="button" id="compare" aria-pressed="false">Original</button><button type="button" id="reset">Reset</button></div>
        <div class="canvasWrap"><canvas id="canvas" aria-label="Preview. Drag to crop."></canvas><div id="cropBox" hidden></div></div>
        ${isPhoto?'':`<div class="row playback"><button type="button" id="play">Play</button><input id="seek" type="range" min="0" step=".01" value="0" aria-label="Seek"><output id="clock">0 s</output></div>`}
        <p id="hint">Drag over the preview to crop, or use a ratio below.${isPhoto?'':' Video colors are approximate.'}</p>
      </div>
      <div class="adjust">
        <fieldset><legend>Crop &amp; rotate</legend><div class="row">
        ${['Full','1:1','4:5','16:9','9:16'].map(x=>`<button type="button" data-ratio="${x}">${x}</button>`).join('')}
        <button type="button" id="rotate">Rotate 90°</button><button type="button" id="flip">Flip</button></div></fieldset>
        ${isPhoto?'':`<fieldset><legend>Video</legend><div class="row">
          <label>Start (sec)<input id="start" type="number" min="0" step="any"></label>
          <label>End (sec)<input id="end" type="number" min="0" step="any" placeholder="Full length"></label></div>
          <div class="row"><button type="button" id="setStart">Start here</button><button type="button" id="setEnd">End here</button></div><label class="check"><input id="mute" type="checkbox">Mute audio</label>
          <label>Compression<select id="quality"><option value="34">Balanced</option><option value="38">Smaller file</option><option value="30">Higher quality</option></select></label></fieldset>`}
        <fieldset><legend>Color grading</legend><div class="row">${Object.keys(presets).map(n=>`<button type="button" data-preset="${n}">${n}</button>`).join('')}</div>
        ${controls.map(([key,label,min,max])=>`<label>${label}<output id="${key}Value"></output><input type="range" id="${key}" min="${min}" max="${max}"></label>`).join('')}</fieldset>
        ${original?'<p>Saving replaces the existing file. Download a copy first if you need the original.</p>':`<fieldset><legend>Publishing</legend>
        <label>Title<input id="title" value="${esc(t.title)}" maxlength="200"></label>
        ${isPhoto?`<label>Photo category<select id="editCategory" required>${photoOptions(t.category_id)}</select></label>`:'<p>Destination · Video Gallery</p>'}
        <label>Alt text<input id="alt" maxlength="500" value="${esc(t.alt_text)}"></label>
        <label>Caption<textarea id="caption" maxlength="1000">${esc(t.caption)}</textarea></label>
        <label class="check"><input type="checkbox" id="visible"${checked(t.visible)}>Publish on upload</label>
        <label class="check"><input type="checkbox" id="featured"${checked(t.featured)}>Feature on home page</label>
        ${isPhoto?`<label class="check"><input id="pinned" type="checkbox"${checked(t.pinned)}>Pin photo</label>`:''}</fieldset>`}
      </div></div>
      <div class="spread editFoot"><div class="error" role="status"></div><button class="primary" id="applyEdit">${original?'Save replacement':'Apply to queue'}</button></div>
    </form>`;
    const canvas=$('#canvas'),box=$('#cropBox');
    const draw=()=>paint(canvas,input,compare?defaults():s,1100);
    function sync(){
      for(const [key] of controls){$('#'+key).value=s[key];$('#'+key+'Value').textContent=s[key]+(key==='hue'?'°':'%');}
      if(!isPhoto){
        $('#start').value=s.start;$('#end').value=s.end||'';$('#mute').checked=input.muted=s.mute;$('#quality').value=s.quality;
      }
      $('#undo').disabled=!undo.length;$('#redo').disabled=!redo.length;
      $('#compare').setAttribute('aria-pressed',compare);draw();
    }
    function change(update){
      compare=false;undo.push(s);redo=[];s={...s,...update};sync();
    }
    $('#undo').onclick=()=>{if(undo.length){redo.push(s);s=undo.pop();sync();}};
    $('#redo').onclick=()=>{if(redo.length){undo.push(s);s=redo.pop();sync();}};
    $('#compare').onclick=()=>{compare=!compare;sync();};
    $('#reset').onclick=()=>change(defaults());
    const full={x:0,y:0,w:1,h:1};
    $('#rotate').onclick=()=>change({...full,rotation:(s.rotation+90)%360});
    $('#flip').onclick=()=>change({flip:!s.flip,x:1-s.x-s.w});
    for(const b of dialog.querySelectorAll('[data-ratio]'))b.onclick=()=>{
      const [a,bh]=b.dataset.ratio.split(':').map(Number),[iw,ih]=dimensions(input,s);
      if(!a)return change(full);
      if(!iw)return;
      const r=(a/bh)/(iw/ih),w=Math.min(1,r),h=Math.min(1,1/r);
      change({x:(1-w)/2,y:(1-h)/2,w,h});
    };
    for(const b of dialog.querySelectorAll('[data-preset]'))b.onclick=()=>change(Object.fromEntries(controls.map(([k],i)=>[k,presets[b.dataset.preset][i]])));
    for(const [key] of controls)$('#'+key).oninput=e=>change({[key]:Number(e.target.value)});
    const point=e=>{
      const r=canvas.getBoundingClientRect(),clamp=v=>Math.min(1,Math.max(0,v));
      return {x:clamp((e.clientX-r.left)/r.width),y:clamp((e.clientY-r.top)/r.height)};
    };
    const selection=e=>{
      const p=point(e);return {x:Math.min(p.x,drag.x),y:Math.min(p.y,drag.y),w:Math.abs(p.x-drag.x),h:Math.abs(p.y-drag.y)};
    };
    canvas.onpointerdown=e=>{if(!compare){drag=point(e);canvas.setPointerCapture(e.pointerId);}};
    canvas.onpointermove=e=>{
      if(!drag)return;
      const r=selection(e);box.hidden=false;
      Object.assign(box.style,{left:canvas.offsetLeft+r.x*canvas.clientWidth+'px',top:canvas.offsetTop+r.y*canvas.clientHeight+'px',width:r.w*canvas.clientWidth+'px',height:r.h*canvas.clientHeight+'px'});
    };
    canvas.onpointercancel=()=>{box.hidden=true;drag=null;};
    canvas.onpointerup=e=>{
      if(!drag)return;const r=selection(e);canvas.onpointercancel();
      if(r.w*canvas.width>16&&r.h*canvas.height>16)change({x:s.x+s.w*r.x,y:s.y+s.h*r.y,w:s.w*r.w,h:s.h*r.h});
    };
    if(!isPhoto){
      input.playsInline=true;input.preload='auto';
      input.onloadedmetadata=()=>{
        const duration=Number.isFinite(input.duration)?input.duration:3600;
        $('#seek').max=duration;$('#seek').value=s.start;
        if(Number.isFinite(input.duration))$('#end').placeholder=duration.toFixed(2);
        input.currentTime=s.start;
      };
      input.onloadeddata=input.onseeked=draw;
      input.onerror=()=>{$('#hint').textContent='Preview unavailable in this browser. You can still try converting this format.';};
      function tick(){
        if(!dialog.open||input.paused)return;
        draw();$('#seek').value=input.currentTime;$('#clock').textContent=input.currentTime.toFixed(1)+' s';
        if(s.end&&input.currentTime>=s.end){input.pause();input.currentTime=s.start;return;}
        frame=requestAnimationFrame(tick);
      }
      input.onplay=()=>{$('#play').textContent='Pause';tick();};
      input.onpause=()=>{cancelAnimationFrame(frame);if(dialog.open)$('#play').textContent='Play';};
      $('#play').onclick=()=>run(async()=>{if(input.paused){if(input.currentTime<s.start||(s.end&&input.currentTime>=s.end))input.currentTime=s.start;await input.play();}else input.pause();});
      $('#setStart').onclick=()=>change({start:Number(input.currentTime.toFixed(2))});
      $('#setEnd').onclick=()=>change({end:Number(input.currentTime.toFixed(2))});
      $('#seek').oninput=e=>{input.currentTime=Number(e.target.value);$('#clock').textContent=input.currentTime.toFixed(1)+' s';};
      for(const key of ['start','end','quality'])$('#'+key).onchange=e=>{const n=Number(e.target.value);change({[key]:n});if(key!=='quality')input.currentTime=n;};
      $('#mute').onchange=e=>change({mute:e.target.checked});
      input.src=t.url;
    }
    dialog.oncancel=e=>{if(saving)e.preventDefault();};
    $('#cancelEdit').onclick=()=>{if(!saving)dialog.close();};
    dialog.onclose=()=>{
      cancelAnimationFrame(frame);
      if(!isPhoto){input.onpause=input.onerror=input.onseeked=input.onloadedmetadata=input.onloadeddata=null;input.pause();input.removeAttribute('src');input.load();}
      if(original)URL.revokeObjectURL(t.url);
      dialog.replaceChildren();
    };
    $('#editing').onsubmit=e=>{
      e.preventDefault();
      run(async()=>{
        if(!isPhoto){
          input.pause();
          if((s.end&&s.end<=s.start)||s.start>=input.duration||s.end>input.duration+.05)throw Error('Choose a valid start and end within the video.');
        }
        if(original){
          if(busy)throw Error('An upload is in progress.');
          busy=saving=true;
          progress=msg=>$('#editor .error').textContent=msg;
          try{progress('Saving…');await send({...t,s});dialog.close();await refresh();say('Replacement saved.');}
          finally{busy=saving=false;}
        }else{
          if(isPhoto){
            const thumbnail=document.createElement('canvas');paint(thumbnail,input,s,180);
            t.preview=thumbnail.toDataURL('image/webp',.75);
          }
          Object.assign(t,{s,title:$('#title').value,alt_text:$('#alt').value,caption:$('#caption').value,
            category_id:$('#editCategory')?.value,visible:$('#visible').checked,featured:$('#featured').checked,pinned:!!$('#pinned')?.checked,edited:true,error:''});
          list();dialog.close();say('Edits applied. Choose Upload all when ready.');
        }
      },e.submitter);
    };
    dialog.showModal();sync();
  }
  window.addEventListener('beforeunload',e=>{if(busy||queue.length){e.preventDefault();e.returnValue='';}});
  return {edit,clear(){
    queue.slice().forEach(remove);receipts.length=0;
    $('#receipts').textContent='';$('#completed').hidden=true;
  }};
}
