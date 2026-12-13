(() => {

  // Build branded Sepolia loader overlay (same structure as existing site)
  const screen = document.createElement('div');
  screen.className = 'page-transition-screen sepolia-loader';
  screen.setAttribute('aria-hidden', 'true');

  const emblem = document.createElement('img');
  emblem.className = 'loader-emblem';
  emblem.src = 'images/favicon.png';
  emblem.alt = '';

  const brand = document.createElement('div');
  brand.className = 'loader-brand';
  brand.innerHTML = 'SEPOLIA<span>DECORATORS &amp; CATERERS</span>';

  const orbit = document.createElement('div');
  orbit.className = 'loader-orbit';

  screen.append(emblem, brand, orbit);
  document.body.append(screen);

  document.body.classList.add('page-loaded');

  const hero = document.querySelector('.hero');
  const first = hero?.querySelector('.hero-image-bg img');
  // Don't hide a usable page while third-party scripts or gallery photos load.
  if (first && !first.complete) {
    const delay = setTimeout(() => screen.classList.add('is-active'), 1200);
    const finish = () => {
      clearTimeout(delay);
      screen.classList.remove('is-active');
    };
    first.addEventListener('load', finish, {once:true});
    first.addEventListener('error', finish, {once:true});
    setTimeout(finish, 4800);
  }

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  if (location.protocol !== 'file:' && !motion.matches && 'startViewTransition' in document) {
    const transition = document.createElement('style');
    transition.textContent = '@view-transition { navigation:auto; }';
    document.head.append(transition);
  }
  const reveal = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const el = entry.target;
      reveal.unobserve(el);
      if (motion.matches || el.getAnimations().some(a => a.id === 'regroup')) continue;
      const picture = el.matches('.portfolio-item,.decor-img');
      const delay = picture ? Math.min(3,Math.floor(entry.boundingClientRect.left / innerWidth * 4)) * 65 : 0;
      el.animate([
        picture ? {clipPath:'inset(0 0 100% 0)', translate:'0 32px'} : {opacity:0, translate:'0 42px'},
        {opacity:1, translate:'0 0', ...(picture && {clipPath:'inset(0)'})}
      ], {duration:picture ? 900 : 740, delay, fill:'backwards', easing:'cubic-bezier(.2,.72,.19,1)'});
    }
  }, {rootMargin:'0px 0px 30px'});
  document.querySelectorAll('.intro-text,.section-title,.service-card,.decor-img,.decor-text,.contact-info,.contact-form-wrapper,section > p,.footer-grid').forEach(el => reveal.observe(el));
  const grid = document.querySelector('.portfolio-grid');
  if (grid) {
    const observeCards = () => grid.querySelectorAll('.portfolio-item').forEach(card => reveal.observe(card));
    observeCards();
    new MutationObserver(observeCards).observe(grid,{childList:true});
  }
  // Only a fine pointer attracts a button. Keyboard and touch targets stay still.
  const magnetic = matchMedia('(hover:hover) and (pointer:fine) and (prefers-reduced-motion:no-preference)');
  document.querySelectorAll('.btn').forEach(button => {
    const reset = () => button.style.removeProperty('translate');
    button.addEventListener('pointermove', event => {
      if (!magnetic.matches || event.pointerType !== 'mouse') return;
      const box = button.getBoundingClientRect();
      const x = (event.clientX - box.left) / box.width - .5;
      const y = (event.clientY - box.top) / box.height - .5;
      button.style.translate = (x * 14) + 'px ' + (y * 8) + 'px';
    });
    button.addEventListener('pointerleave', reset);
    button.addEventListener('pointercancel', reset);
    button.addEventListener('blur', reset);
    magnetic.addEventListener('change', reset);
  });
  if (!hero) return;

  const backdrop = hero.querySelector('.hero-image-bg');
  const slides = [first, new Image(), new Image()];
  const sources = [first.src, 'images/front-gate/file_00000000880c820896693d9505ab4f6e.webp', 'images/walkway/walkway1.webp'];
  const controls = document.createElement('div');
  controls.className = 'reel';
  controls.innerHTML =
    '<button class="reel-prev" aria-label="Previous photograph"><svg viewBox="0 0 32 24"><path d="M29 12H3m10-10L3 12l10 10"/></svg></button>' +
    '<span class="reel-number">01</span><span class="reel-line"><i></i></span><span>03</span>' +
    '<button class="reel-next" aria-label="Next photograph"><svg viewBox="0 0 32 24"><path d="M3 12h26M19 2l10 10-10 10"/></svg></button>' +
    '<button class="reel-toggle" aria-label="Pause slideshow"><svg viewBox="0 0 24 24"><path d="M8 4v16M16 4v16"/></svg></button>';
  hero.append(controls);
  first.classList.add('current');
  const toggle = controls.querySelector('.reel-toggle');
  const line = controls.querySelector('i');
  const duration = 7500;
  let current = 0, request = 0, visible = true;
  let paused = motion.matches || !!navigator.connection?.saveData;
  const progress = line.animate([{transform:'scaleX(0)'},{transform:'scaleX(1)'}], {duration,fill:'forwards'});
  function sync() {
    toggle.setAttribute('aria-label', paused ? 'Play slideshow' : 'Pause slideshow');
    toggle.querySelector('path').setAttribute('d', paused ? 'M6 4l13 8-13 8Z' : 'M8 4v16M16 4v16');
    const playing = visible && !paused && !document.hidden;
    hero.classList.toggle('still', !playing);
    if (playing) progress.play();
    else progress.pause();
  }
  async function change(step) {
    const id = ++request;
    const target = (current + step + slides.length) % slides.length;
    const incoming = slides[target];
    if (!incoming.getAttribute('src')) {
      incoming.src = sources[target];
      incoming.alt = target === 1 ? 'Floral entrance at night' : 'Gold draped walkway';
    }
    try { await incoming.decode(); }
    catch { if (id === request) { paused = true; sync(); } return; }
    if (id !== request) return;
    const previous = slides[current];
    backdrop.append(incoming);
    previous.className = 'outgoing';
    incoming.className = step > 0 ? 'current forward' : 'current backward';
    current = target;
    controls.querySelector('.reel-number').textContent = '0'+(current+1);
    // Never remove a slide that has become active again after a quick reversal.
    setTimeout(() => {
      if (previous !== slides[current] && previous.className === 'outgoing') previous.remove();
    }, 1400);
    progress.currentTime = 0;
    sync();
  }
  controls.querySelector('.reel-next').onclick = () => change(1);
  controls.querySelector('.reel-prev').onclick = () => change(-1);
  let touch;
  hero.addEventListener('touchstart', event => {
    touch = event.touches.length === 1 && !event.target.closest('button,a') ? event.touches[0] : null;
  }, {passive:true});
  hero.addEventListener('touchend', event => {
    if (!touch) return;
    const end = event.changedTouches[0];
    const dx = end.clientX - touch.clientX;
    if (Math.abs(dx) > Math.max(50, 1.6 * Math.abs(end.clientY - touch.clientY))) change(dx < 0 ? 1 : -1);
    touch = null;
  }, {passive:true});
  toggle.onclick = () => { paused = !paused; sync(); };
  progress.onfinish = () => change(1);
  document.addEventListener('visibilitychange', sync);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(hero);
  motion.addEventListener('change', () => { paused = motion.matches; sync(); });
  sync();
})();
