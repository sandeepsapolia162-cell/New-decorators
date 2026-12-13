// Shared by the featured work, decorations, portfolio and favorites galleries.
document.addEventListener('DOMContentLoaded', () => {
  const dialog = document.getElementById('lightbox');
  const image = dialog.querySelector('img');
  const close = dialog.querySelector('.lightbox-close');
  const prev = dialog.querySelector('.lightbox-prev');
  const next = dialog.querySelector('.lightbox-next');
  const stage = document.createElement('div');
  stage.className = 'photo-stage';
  image.before(stage);
  image.draggable = false;
  stage.append(image);

  const bar = document.createElement('div');
  bar.className = 'photo-tools';
  const count = document.createElement('span');
  count.setAttribute('aria-live', 'polite');
  bar.append(count, dialog.querySelector('.lightbox-like-btn'));
  dialog.prepend(bar);
  const icon = path => '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" aria-hidden="true"><path d="'+path+'"/></svg>';
  function label(button, text) {
    button.title = text;
    button.setAttribute('aria-label', text);
  }
  function tool(name, path) {
    const button = document.createElement('button');
    label(button, name);
    button.innerHTML = icon(path);
    bar.append(button);
    return button;
  }
  label(close, 'Close preview');
  label(prev, 'Previous photo');
  label(next, 'Next photo');
  const lens = 'M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0M16 16l6 6M7 10h6';
  const zoom = tool('Zoom in', lens+'M10 7v6');
  const sharePath = 'M10 13a5 5 0 0 0 7 .1l3-3a5 5 0 0 0-7-7l-2 2M14 11a5 5 0 0 0-7-.1l-3 3a5 5 0 0 0 7 7l2-2';
  const copy = tool('Copy design link', sharePath);
  const share = navigator.share && tool('Share design', 'M12 16V2M6 8l6-6 6 6M4 12v9h16v-9');
  bar.append(close);
  const selector = '.portfolio-item, .decor-img';
  const cards = () => [...document.querySelectorAll(selector)].filter(card => !card.closest('[hidden]'));
  let collection = [], index = 0;
  let scale = 1, x = 0, y = 0;
  const pointers = new Map();
  const clamp = (v, bound) => Math.max(-bound, Math.min(bound, v));

  function transform(factor, left, top) {
    const changed = (scale > 1) !== (factor > 1);
    scale = Math.min(5, Math.max(1, factor));
    x = clamp(left, Math.max(0, (image.offsetWidth * scale - stage.clientWidth) / 2));
    y = clamp(top, Math.max(0, (image.offsetHeight * scale - stage.clientHeight) / 2));
    image.style.transform = 'translate3d('+x+'px,'+y+'px,0) scale('+scale+')';
    if (changed) {
      label(zoom, scale > 1 ? 'Reset zoom' : 'Zoom in');
      zoom.innerHTML = icon(lens + (scale > 1 ? '' : 'M10 7v6'));
      stage.classList.toggle('zoomed', scale > 1);
    }
  }
  const reset = () => transform(1, 0, 0);
  zoom.onclick = () => scale > 1 ? reset() : transform(2.5, 0, 0);
  window.addEventListener('resize', reset);

  // Only resolve links against pictures already published on this site.
  const key = img => {
    const path = new URL(img.src).pathname;
    return location.protocol === 'file:' ? path.slice(path.lastIndexOf('/images/')) : path;
  };
  const extra = new Set(['/images/ceiling/ceiling-01.jpg', '/images/indoor/indoor-01.jpg',
    '/images/indoor/indoor-02.jpg', '/images/ceiling/ceiling-02.jpg', '/images/front-gate/frontgate-01.png',
    '/images/front-gate/frontgate-02.png', '/images/walkway/walkway1.webp']);
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let expansion;
  // Animate between the visible thumbnail and the uncropped, fitted photograph.
  function expandFrom(photo) {
    const from = photo.getBoundingClientRect();
    if (!from.width || from.bottom < 0 || from.top > innerHeight) return;
    const to = image.getBoundingClientRect();
    if (!to.width || !to.height) return;
    const scale = Math.max(from.width/to.width, from.height/to.height);
    const dx = from.left + from.width/2 - to.left - to.width/2;
    const dy = from.top + from.height/2 - to.top - to.height/2;
    const cropX = Math.max(0, 50 * (1 - from.width / (to.width * scale)));
    const cropY = Math.max(0, 50 * (1 - from.height / (to.height * scale)));
    stage.classList.add('expanding');
    expansion = image.animate([
      { transform:'translate('+dx+'px,'+dy+'px) scale('+scale+')', clipPath:'inset('+cropY+'% '+cropX+'% round 10px)' },
      { transform:'none', clipPath:'inset(0% 0% round 2px)' }
    ], {duration:490, easing:'cubic-bezier(.22,.75,.24,1)'});
    expansion.onfinish = expansion.oncancel = event => {
      if (event.target === expansion) stage.classList.remove('expanding');
    };
  }
  function show(position) {
    const opening = !dialog.open;
    expansion?.cancel();
    stage.classList.remove('expanding');
    index = (position + collection.length) % collection.length;
    const photo = collection[index];
    reset();
    pointers.clear();
    image.style.visibility = '';
    image.alt = photo.alt;
    image.setAttribute('src', photo.getAttribute('src'));
    count.textContent = (index + 1) + ' / ' + collection.length;
    prev.hidden = next.hidden = collection.length === 1;
    if (opening) dialog.showModal();
    if (motion.matches) return;
    if (opening && photo.isConnected && photo.complete) {
      // Wait for sizing without flashing the finished frame before expansion.
      image.style.visibility = 'hidden';
      image.decode().then(() => {
        if (dialog.open && collection[index] === photo && scale === 1) expandFrom(photo);
      }).catch(() => {}).finally(() => { image.style.visibility = ''; });
    } else {
      image.animate([{opacity: .4, clipPath:'inset(0 6%)'}, {opacity: 1, clipPath:'inset(0)'}], {duration: 350, easing: 'ease-out'});
    }
  }
  function open(card) {
    if (actions?.select(card)) return;
    collection = cards().map(item => item.querySelector('img'));
    show(collection.indexOf(card.querySelector('img')));
  }
  function openLink() {
    const design = new URLSearchParams(location.search).get('design');
    if (!design || dialog.open) return;
    const match = cards().find(card => key(card.querySelector('img')) === design);
    if (match) open(match);
    else if (extra.has(design)) {
      const photo = new Image();
      photo.src = design.slice(1);
      photo.alt = image.alt;
      collection = [photo];
      show(0);
    }
  }
  const grid = document.querySelector('.portfolio-grid');
  const actions = typeof setupCollections === 'function'
    ? setupCollections({grid, cards, key, extra, icon, label, motion}) : null;
  if (grid?.classList.contains('dynamic-loading')) {
    document.addEventListener('galleryready', openLink, {once: true});
  } else openLink();
  dialog.addEventListener('close', () => {
    expansion?.cancel();
    pointers.clear();
    reset();
    const url = new URL(location.href);
    if (!url.searchParams.has('design') || location.protocol === 'file:') return;
    url.searchParams.delete('design');
    history.replaceState(history.state, '', url);
  });
  close.onclick = () => dialog.close();
  prev.onclick = () => show(index - 1);
  next.onclick = () => show(index + 1);
  dialog.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') show(index + 1);
    if (e.key === 'ArrowLeft') show(index - 1);
    if (e.key === '+' || e.key === '=') transform(scale + .5, x, y);
    if (e.key === '-') transform(scale - .5, x, y);
  });

  function designLink() {
    // A file preview must never include the owner's local directory in a shared link.
    const url = new URL('portfolio.html', location.protocol === 'file:' ? 'https://www.sepoliadecorators.in/' : location.href);
    url.searchParams.set('design', key(image));
    return url.href;
  }
  if (share) share.onclick = async () => {
    try {
      await navigator.share({title: document.title, url: designLink()});
    } catch (error) {
      if (error.name !== 'AbortError') copy.click();
    }
  };
  copy.onclick = async () => {
    const link = designLink();
    try {
      await navigator.clipboard.writeText(link);
      copy.innerHTML = icon('M4 12l5 5L20 6');
      label(copy, 'Link copied');
      setTimeout(() => { copy.innerHTML = icon(sharePath); label(copy, 'Copy design link'); }, 1600);
    } catch {
      window.prompt('Copy design link', link);
    }
  };

  let start, pinch;
  function span() {
    const [a,b] = pointers.values();
    return {d: Math.max(1, Math.hypot(a.x-b.x,a.y-b.y)), x:(a.x+b.x)/2, y:(a.y+b.y)/2};
  }
  stage.onpointerdown = e => {
    expansion?.cancel();
    if (e.button !== 0 || pointers.size >= 2) return;
    stage.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, {x:e.clientX,y:e.clientY});
    if (pointers.size === 1) {
      start = {x:e.clientX, y:e.clientY, left:x, top:y, target:e.target};
    } else {
      const rect = stage.getBoundingClientRect();
      pinch = {...span(), scale, x0:rect.left+rect.width/2, y0:rect.top+rect.height/2, left:x, top:y};
    }
  };
  stage.onpointermove = e => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, {x:e.clientX,y:e.clientY});
    if (pointers.size === 2) {
      const now = span();
      const ratio = Math.min(5/pinch.scale, Math.max(1/pinch.scale, now.d/pinch.d));
      transform(pinch.scale*ratio, now.x-pinch.x0-(pinch.x-pinch.x0-pinch.left)*ratio,
        now.y-pinch.y0-(pinch.y-pinch.y0-pinch.top)*ratio);
    } else if (scale > 1 && !pinch) {
      transform(scale, start.left+e.clientX-start.x, start.top+e.clientY-start.y);
    }
  };
  stage.onpointercancel = stage.onpointerup = e => {
    if (!pointers.delete(e.pointerId) || pointers.size) return;
    const dx = e.clientX-start.x, dy = e.clientY-start.y;
    if (pinch || e.type === 'pointercancel') { pinch = null; return; }
    if (scale === 1 && Math.abs(dx) > Math.max(40, Math.abs(dy)*1.4)) show(index + (dx < 0 ? 1 : -1));
    else if (Math.hypot(dx, dy) < 7) {
      if (scale > 1) reset();
      else if (start.target === stage) dialog.close();
      else {
        const rect = image.getBoundingClientRect();
        transform(2.5, (rect.left+rect.width/2-e.clientX)*1.5, (rect.top+rect.height/2-e.clientY)*1.5);
      }
    }
  };

  // Keep the heart and the photo as separate keyboard targets.
  function prepare() {
    for (const card of cards()) {
      const photo = card.querySelector('img');
      photo.tabIndex = 0;
      photo.setAttribute('role','button');
      photo.setAttribute('aria-haspopup','dialog');
    }
  }
  prepare();
  if (grid) new MutationObserver(prepare).observe(grid, {childList:true});
  document.addEventListener('galleryready', prepare);
  document.querySelector('.portfolio-filters')?.addEventListener('click', prepare);
  document.addEventListener('click', e => {
    const card = e.target.closest(selector);
    if (card && !e.target.closest('button')) open(card);
  });
  document.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.portfolio-item img, .decor-img img')) {
      e.preventDefault();
      open(e.target.closest(selector));
    }
  });
});
