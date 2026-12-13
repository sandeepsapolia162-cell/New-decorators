// Collection tools use only the designs already available in the public gallery.
function setupCollections({grid, cards, key, extra, icon, label, motion}) {
  const favorites = grid.id === 'liked-designs-grid';
  const filters = document.querySelector('.portfolio-filters');
  const toolbar = document.createElement('div');
  toolbar.className = 'collection-tools';
  toolbar.setAttribute('role','group');
  toolbar.setAttribute('aria-label','Design tools');
  grid.before(toolbar);

  function button(parent, text, path, visible = true) {
    const el = document.createElement('button');
    el.type = 'button';
    label(el, text);
    el.innerHTML = icon(path);
    if (visible) el.append(text);
    parent.append(el);
    return el;
  }
  const cross = 'M5 5l14 14M19 5L5 19';
  const play = 'M6 4l13 8-13 8Z';
  const compare = button(toolbar, 'Compare', 'M3 4h7v16H3zM14 4h7v16h-7z');
  const present = button(toolbar, 'Slideshow', 'M2 4h20v14H2zM9 8l6 3-6 3zM12 18v3M8 21h8');
  const share = favorites && button(toolbar,'Share on WhatsApp',
    'M8 11l8-5M8 13l8 5M8 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0M22 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0M22 19a3 3 0 1 1-6 0 3 3 0 1 1 6 0');
  if (share) share.className = 'share-list';

  // Stable, compact path fingerprints keep even the full static catalog in one link.
  // The receiver matches these against published items, never arbitrary incoming URLs.
  function token(path) {
    let hash = 14695981039346656037n;
    for (const ch of path) {
      hash = BigInt.asUintN(64, (hash ^ BigInt(ch.codePointAt(0))) * 1099511628211n);
    }
    return hash.toString(36);
  }
  const photoKey = card => key(card.querySelector('img'));
  if (share) share.onclick = () => {
    const codes = [...new Set(cards().map(card => token(photoKey(card))))];
    if (!codes.length) return;
    const base = location.protocol === 'file:' ? 'https://www.sepoliadecorators.in/' : location.href;
    const url = new URL('portfolio.html', base);
    url.hash = 'wishlist=' + codes.join('.');
    const message = 'Hello Sepolia Decorators, could you share details and pricing for my shortlisted designs? (' +
      codes.length + ')\n\n' + url.href;
    window.open('https://wa.me/' + BUSINESS_CONFIG.whatsapp + '?text=' + encodeURIComponent(message), '_blank', 'noopener');
  };

  function receiveList() {
    if (favorites || !location.hash.startsWith('#wishlist=')) return;
    const requested = [...new Set(location.hash.slice(10).split('.').filter(code => /^[a-z0-9]{1,13}$/.test(code)))];
    if (!requested.length) return;
    const all = [...grid.querySelectorAll('.portfolio-item')];
    const byCode = new Map(all.map(card => [token(photoKey(card)),card]));
    for (const path of extra) {
      const code = token(path);
      if (byCode.has(code) || !requested.includes(code)) continue;
      const photo = new Image();
      photo.src = path.slice(1);
      photo.alt = 'Shortlisted design';
      const card = document.createElement('div');
      card.className = 'portfolio-item';
      card.append(photo);
      byCode.set(code, card);
    }
    const matched = requested.map(code => byCode.get(code)).filter(Boolean);
    grid.replaceChildren(...matched);
    grid.classList.add('shared-grid');
    grid.hidden = false;
    for (const card of matched) card.hidden = false;
    LikeManager.injectHearts();
    filters.hidden = true;
    document.querySelector('.video-gallery-section').hidden = true;
    const notice = document.createElement('div');
    notice.className = 'shared-heading';
    notice.textContent = 'Shared designs · ' + matched.length +
      (matched.length === requested.length ? '' : ' of ' + requested.length + ' available');
    const reset = document.createElement('a');
    reset.href = 'portfolio.html';
    reset.textContent = 'View all designs';
    notice.append(reset);
    toolbar.before(notice);
    update();
  }

  const tray = document.createElement('div');
  tray.className = 'compare-tray';
  tray.hidden = true;
  const instruction = document.createElement('span');
  instruction.setAttribute('role','status');
  tray.append(instruction);
  const cancel = button(tray, 'Cancel', cross);
  document.body.append(tray);
  let choosing = false, first = null;
  function update() {
    const available = cards();
    grid.classList.toggle('short-grid', available.length > 0 && available.length <= 3);
    toolbar.hidden = !available.length;
    compare.disabled = available.length < 2 && !choosing;
    compare.setAttribute('aria-pressed', String(choosing));
    grid.classList.toggle('choosing', choosing);
    tray.hidden = !choosing;
    instruction.textContent = first ? 'Select a second design' : 'Select two designs';
    for (const card of available) {
      const photo = card.querySelector('img');
      const picked = choosing && !!first && photoKey(card) === key(first);
      card.classList.toggle('picked', picked);
      if (choosing) photo.setAttribute('aria-pressed', String(picked));
      else photo.removeAttribute('aria-pressed');
    }
  }
  function choose(active) {
    choosing = active;
    first = null;
    grid.querySelectorAll('.picked').forEach(card => card.classList.remove('picked'));
    update();
  }
  compare.onclick = () => choose(!choosing);
  cancel.onclick = () => choose(false);
  document.addEventListener('keydown', event => {
    if (choosing && event.key === 'Escape') choose(false);
  });
  filters?.addEventListener('click', () => {
    if (grid.hidden) choose(false);
    else update();
  });
  new MutationObserver(() => {
    if (favorites && first && !cards().some(card => photoKey(card) === key(first))) first = null;
    if (!cards().length) choose(false);
    else update();
  }).observe(grid, {childList:true});
  if (grid.classList.contains('dynamic-loading')) {
    document.addEventListener('galleryready', () => { receiveList(); update(); }, {once:true});
  } else receiveList();
  update();

  const room = document.createElement('dialog');
  room.className = 'design-room';
  room.innerHTML = '<div class="room-heading"><span></span></div><div class="room-photos"></div><div class="room-controls"></div>';
  const heading = room.querySelector('.room-heading');
  const title = heading.querySelector('span');
  const photos = room.querySelector('.room-photos');
  const controls = room.querySelector('.room-controls');
  const exit = button(heading,'Close',cross,false);
  const back = button(controls,'Previous slide','M15 4l-8 8 8 8',false);
  const toggle = button(controls,'Pause slideshow','M8 5v14M16 5v14',false);
  const forward = button(controls,'Next slide','M9 4l8 8-8 8',false);
  document.body.append(room);
  exit.onclick = () => room.close();

  function duplicate(photo) {
    const image = new Image();
    image.alt = photo.alt;
    image.src = photo.getAttribute('src');
    return image;
  }
  function pair(left, right) {
    room.classList.remove('presenting','idle');
    room.setAttribute('aria-label','Compare designs');
    title.textContent = 'Compare designs';
    photos.replaceChildren();
    for (const photo of [left, right]) {
      const pane = document.createElement('div');
      pane.className = 'comparison-photo';
      const heart = document.createElement('button');
      heart.className = 'like-btn';
      heart.dataset.src = photo.getAttribute('src');
      pane.append(duplicate(photo),heart);
      photos.append(pane);
    }
    LikeManager.updateAllHeartUIs();
    room.showModal();
  }
  function select(card) {
    if (!choosing) return false;
    const photo = card.querySelector('img');
    if (!first || key(photo) === key(first)) {
      first = first ? null : photo;
      update();
    } else {
      const left = first;
      choose(false);
      pair(left,photo);
    }
    return true;
  }

  // A native modal covers the viewport even on browsers without fullscreen support.
  let queue = [], position = 0, playing = false, timer, idle, serial = 0;
  let ownsFullscreen = false;
  const running = () => room.open && room.classList.contains('presenting');
  function wake() {
    clearTimeout(idle);
    room.classList.remove('idle');
    if (playing && running()) idle = setTimeout(() => room.classList.add('idle'), 2600);
  }
  function schedule() {
    clearTimeout(timer);
    if (running() && playing && !document.hidden) timer = setTimeout(() => slide(1), 5500);
  }
  function setPlaying(state) {
    playing = state;
    toggle.innerHTML = icon(playing ? 'M8 5v14M16 5v14' : play);
    label(toggle, playing ? 'Pause slideshow' : 'Play slideshow');
    wake();
    schedule();
  }
  async function slide(step) {
    clearTimeout(timer);
    const id = ++serial;
    position = (position + step + queue.length) % queue.length;
    const incoming = duplicate(queue[position]);
    try { await incoming.decode(); } catch { /* Keep the image alt text if unavailable. */ }
    if (!running() || serial !== id) return;
    title.textContent = (position+1) + ' / ' + queue.length;
    const previous = photos.lastElementChild;
    photos.append(incoming);
    if (!motion.matches && previous) {
      const animation = incoming.animate([{opacity:0},{opacity:1}],{duration:450});
      previous.animate([{opacity:1},{opacity:0}],{duration:450,fill:'forwards'});
      animation.onfinish = () => previous.remove();
    } else previous?.remove();
    schedule();
  }
  present.onclick = () => {
    queue = cards().map(card => card.querySelector('img'));
    if (!queue.length) return;
    choose(false);
    position = 0;
    room.classList.add('presenting');
    room.setAttribute('aria-label','Design slideshow');
    title.textContent = '';
    photos.replaceChildren();
    room.showModal();
    // Fullscreen the document because browsers disallow fullscreen on a dialog itself.
    if (document.fullscreenEnabled && !document.fullscreenElement) {
      document.documentElement.requestFullscreen().then(() => {
        ownsFullscreen = true;
        if (!running()) document.exitFullscreen().catch(() => {});
      }).catch(() => {});
    }
    controls.hidden = queue.length < 2;
    setPlaying(queue.length > 1 && !motion.matches);
    slide(0);
  };
  back.onclick = () => slide(-1);
  forward.onclick = () => slide(1);
  toggle.onclick = () => setPlaying(!playing);
  room.addEventListener('keydown', event => {
    if (!running()) return;
    wake();
    if (event.key === 'ArrowRight') slide(1);
    if (event.key === 'ArrowLeft') slide(-1);
    if (event.code === 'Space') { event.preventDefault(); setPlaying(!playing); }
  });
  let touch;
  photos.addEventListener('touchstart', e => { touch = e.touches[0]; },{passive:true});
  photos.addEventListener('touchend', e => {
    if (!running() || !touch) return;
    const dx = e.changedTouches[0].clientX - touch.clientX;
    if (Math.abs(dx) > 45) slide(dx < 0 ? 1 : -1);
    wake();
  },{passive:true});
  room.addEventListener('pointermove',wake);
  room.addEventListener('pointerdown',wake);
  document.addEventListener('visibilitychange',schedule);
  document.addEventListener('fullscreenchange', () => {
    if (ownsFullscreen && !document.fullscreenElement) {
      ownsFullscreen = false;
      if (running()) room.close();
    }
  });
  room.addEventListener('close', () => {
    serial++;
    clearTimeout(timer);
    clearTimeout(idle);
    playing = false;
    queue = [];
    photos.replaceChildren();
    if (ownsFullscreen && document.fullscreenElement === document.documentElement) {
      document.exitFullscreen().catch(() => {});
    }
  });
  return {select};
}
