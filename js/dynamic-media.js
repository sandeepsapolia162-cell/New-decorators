/* Dynamic enhancements preserve the original HTML if the public API is unavailable. */
const CATEGORY_LABELS = {
  'front-gate': 'Entrance',
  walkway: 'WALKWAY',
  ceiling: 'Draping',
  indoor: 'INDOOR',
  'video-gallery': 'Video Gallery'
};

// Accept either database slugs or the visible category names used by the site.
function categoryKey(value) {
  const key = String(value || '').trim().toLowerCase().replace(/[\s_]+/g, '-');
  const aliases = {
    entrance: 'front-gate',
    'frontgate': 'front-gate',
    'front-gate': 'front-gate',
    walkway: 'walkway',
    draping: 'ceiling',
    ceiling: 'ceiling',
    indoor: 'indoor',
    'video-gallery': 'video-gallery',
    'video-gallary': 'video-gallery'
  };
  return aliases[key] || key;
}

document.addEventListener('DOMContentLoaded', async () => {
  const isPortfolio = /\/portfolio(?:\.html)?\/?$/.test(location.pathname);
  const isDecoration = /\/decoration(?:\.html)?\/?$/.test(location.pathname);
  const isHome = location.pathname === '/' || /\/index\.html$/.test(location.pathname);
  if (!isPortfolio && !isDecoration && !isHome) return;

  const grid = document.querySelector('.portfolio-grid');
  const videoGallery = document.querySelector('#videoGallery');
  const videoSection = document.querySelector('.video-gallery-section');
  const featuredVideos = document.querySelector('#featuredVideos');
  const featuredVideoSection = document.querySelector('#featured-video-section');
  const filterBox = document.querySelector('.portfolio-filters');
  const originalCards = grid ? [...grid.querySelectorAll(':scope > .portfolio-item')] : [];
  if (isPortfolio && grid) grid.classList.add('dynamic-loading');

  // Fill the shortest column in gallery order, without cropping portrait photos.
  // Measure again after a resize or when an upload without dimensions loads.
  function setSpans(entries) {
    const gap = window.innerWidth <= 768 ? 10 : 18;
    for (const {target, contentRect} of entries) {
      if (contentRect.height) {
        target.style.gridRowEnd = 'span ' + Math.ceil((contentRect.height + gap) / 4);
      }
    }
  }
  const sizeCards = isPortfolio && window.ResizeObserver && new ResizeObserver(setSpans);

  // One delegated filter works before and after the API replaces the cards.
  let selected = categoryKey(new URLSearchParams(location.search).get('category'));
  function applyFilter() {
    const buttons = [...filterBox.querySelectorAll('.filter-btn')];
    const current = buttons.find(button => !button.disabled && button.dataset.filter === selected) || buttons[0];
    const key = current.dataset.filter;
    buttons.forEach(button => {
      button.classList.toggle('active', button === current);
      button.setAttribute('aria-pressed', String(button === current));
    });
    grid.hidden = key === 'video-gallery';
    if (videoSection) videoSection.hidden = !grid.hidden;
    let visible = 0;
    grid.querySelectorAll('.portfolio-item').forEach(card => {
      card.hidden = key !== 'all' && categoryKey(card.dataset.category) !== key;
      if (!card.hidden) visible++;
    });
    // Establish the final layout before measuring the filter animation.
    grid.classList.toggle('short-grid', visible > 0 && visible <= 3);
    if (sizeCards) {
      sizeCards.disconnect();
      grid.classList.add('ranked-grid');
      const shown = [...grid.querySelectorAll('.portfolio-item:not([hidden])')];
      // Reserve space before the filter animation samples the final coordinates.
      setSpans(shown.map(target => ({target, contentRect: {height: target.offsetHeight}})));
      shown.forEach(card => sizeCards.observe(card));
    }
  }
  if (isPortfolio && grid && filterBox) {
    filterBox.querySelectorAll('.filter-btn').forEach(button => {
      const key = button.dataset.filter;
      const badge = document.createElement('span');
      badge.className = 'filter-count';
      badge.textContent = originalCards.filter(card => key === 'all' || categoryKey(card.dataset.category) === key).length;
      button.append(badge);
    });
    applyFilter();
    filterBox.addEventListener('click', event => {
      const button = event.target.closest('.filter-btn');
      if (!button || button.classList.contains('active')) return;
      const animate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
      const positions = new Map();
      if (animate) {
        for (const card of grid.querySelectorAll('.portfolio-item:not([hidden])')) {
          const rect = card.getBoundingClientRect();
          if (rect.bottom > 0 && rect.top < innerHeight) positions.set(card, rect);
        }
      }
      selected = button.dataset.filter;
      applyFilter();
      const url = new URL(location.href);
      if (selected === 'all') url.searchParams.delete('category');
      else url.searchParams.set('category', selected);
      if (location.protocol !== 'file:') history.replaceState(history.state, '', url);
      if (filterBox.getBoundingClientRect().top <= document.querySelector('.navbar').offsetHeight + 2) {
        grid.parentElement.scrollIntoView({ behavior: 'instant' });
      }
      if (!animate || grid.hidden) return;
      // Move existing photos from their previous positions. Reveal new ones in sequence.
      let incoming = 0;
      for (const card of grid.querySelectorAll('.portfolio-item:not([hidden])')) {
        card.getAnimations().filter(a => a.id === 'regroup').forEach(a => a.cancel());
        const after = card.getBoundingClientRect();
        if (after.top > innerHeight || after.bottom < 0) continue;
        const before = positions.get(card);
        const first = before
          ? { translate:(before.left-after.left)+'px '+(before.top-after.top)+'px' }
          : { translate:'0 28px', scale:.94, clipPath:'inset(0 0 38% 0)' };
        card.animate([first, {translate:'0 0',scale:1,clipPath:'inset(0)'}], {
          id:'regroup', duration:540, delay:before ? 0 : Math.min(incoming++, 6)*42,
          easing:'cubic-bezier(.2,.7,.2,1)', fill:'backwards'
        });
      }
    });
  }

  try {
    if (location.protocol === 'file:') return;
    const response = await fetch('/api/media', { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout?.(10000) });
    if (!response.ok) throw new Error(`Media API returned ${response.status}`);
    const media = await response.json();

    if (isHome && grid && Array.isArray(media)) {
      const featured = media.filter(item => item.type === 'image' && item.is_featured && item.is_visible !== 0);
      const featuredVideoItems = media.filter(item => item.type === 'video' && item.is_featured && item.is_visible !== 0);
      if (featured.length) {
        const fragment = document.createDocumentFragment();
        featured.forEach(item => {
          const card = document.createElement('div');
          card.className = 'portfolio-item is-visible';
          const image = document.createElement('img');
          image.src = item.source === 'static' ? item.external_url : `/api/file/${encodeURIComponent(item.id)}?v=${encodeURIComponent(item.updated_at || '1')}`;
          image.alt = item.alt_text || item.title || 'Featured decoration';
          image.loading = 'lazy';
          image.decoding = 'async';
          card.append(image);
          if (item.title) {
            const overlay = document.createElement('div');
            overlay.className = 'portfolio-overlay';
            const label = document.createElement('span');
            label.className = 'portfolio-category';
            label.textContent = item.title;
            overlay.append(label);
            card.append(overlay);
          }
          fragment.append(card);
        });
        grid.replaceChildren(fragment);
        LikeManager.injectHearts();
      }
      if(featuredVideos&&featuredVideoSection){
        const fragment=document.createDocumentFragment();
        featuredVideoItems.forEach(item=>{
          const card=document.createElement('article');card.className='video-gallery-card';
          const title=document.createElement('h3');title.textContent=item.title||'Featured video';
          if(item.source==='youtube'||item.source==='vimeo'){
            const frame=document.createElement('iframe');frame.src=item.source==='youtube'?item.external_url.replace('https://www.youtube.com/watch?v=','https://www.youtube-nocookie.com/embed/'):item.external_url.replace('https://vimeo.com/','https://player.vimeo.com/video/');frame.title=item.title||'Featured video';frame.loading='lazy';frame.allow='accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';frame.allowFullscreen=true;card.append(frame);
          }else{
            const video=document.createElement('video');video.src=`/api/file/${encodeURIComponent(item.id)}?v=${encodeURIComponent(item.updated_at||'1')}`;video.poster=item.poster_url||'';video.controls=true;video.playsInline=true;video.preload='metadata';card.append(video);
          }
          card.append(title);if(item.caption){const caption=document.createElement('p');caption.textContent=item.caption;card.append(caption);}fragment.append(card);
        });
        featuredVideos.replaceChildren(fragment);featuredVideoSection.hidden=featuredVideoItems.length===0;
      }
      return;
    }

    if (isDecoration) {
      if (!Array.isArray(media) || media.length === 0) return;
      const groups = ['front-gate', 'walkway', 'ceiling', 'indoor'];
      document.querySelectorAll('.decor-section').forEach((section, index) => {
        const image = section.querySelector('.decor-img img');
        if (!image) return;
        const originalPath = new URL(image.src, location.href).pathname;
        const candidate = media.find(item => item.type === 'image' && categoryKey(item.category) === groups[index] && item.source === 'static' && item.external_url === originalPath)
          || media.find(item => item.type === 'image' && categoryKey(item.category) === groups[index]);
        if (candidate) {
          image.src = candidate.source === 'static' ? candidate.external_url : `/api/file/${encodeURIComponent(candidate.id)}`;
          image.dataset.mediaId = candidate.id;
        }
      });
      return;
    }

    // Empty, malformed, or unavailable API data leaves every original card in place.
    if (!grid || !Array.isArray(media) || media.length === 0) return;
    const categoryResponse = await fetch('/api/categories', { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout?.(10000) });
    if (!categoryResponse.ok) throw new Error(`Category API returned ${categoryResponse.status}`);
    const categories = await categoryResponse.json();
    if (!Array.isArray(categories)) throw new Error('Category API did not return a list');

    const originalFilterLabels = new Map((filterBox ? [...filterBox.querySelectorAll('.filter-btn')] : [])
      .map(button => [categoryKey(button.dataset.filter), button.firstChild.textContent.trim()]));

    // Build all dynamic cards off-screen first; any construction error leaves the old grid intact.
    const dynamicByCategory = new Map();
    const renderedItems = [];
    for (const item of media) {
      if (!item || !['image', 'video'].includes(item.type) || !item.id) continue;
      if (item.type === 'video') {
        if (videoGallery) {
          const card = document.createElement('article');
          card.className = 'video-gallery-card';
          const title = document.createElement('h3');
          title.textContent = item.title || 'Video';
          if (item.source === 'youtube' || item.source === 'vimeo') {
            const frame = document.createElement('iframe');
            frame.src = item.source === 'youtube'
              ? item.external_url.replace('https://www.youtube.com/watch?v=', 'https://www.youtube-nocookie.com/embed/')
              : item.external_url.replace('https://vimeo.com/', 'https://player.vimeo.com/video/');
            frame.title = item.title || 'Sepolia Decorators video';
            frame.loading = 'lazy';
            frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
            frame.allowFullscreen = true;
            card.append(frame);
          } else {
            const video = document.createElement('video');
            video.src = `/api/file/${encodeURIComponent(item.id)}?v=${encodeURIComponent(item.updated_at || '1')}`;
            video.poster = item.poster_url || '';
            video.controls = true;
            video.playsInline = true;
            video.preload = 'metadata';
            card.append(video);
          }
          card.append(title);
          if (item.caption) {
            const caption = document.createElement('p');
            caption.textContent = item.caption;
            card.append(caption);
          }
          videoGallery.append(card);
          videoSection.hidden = false;
        }
        continue;
      }
      if (!item.category) continue;
      const key = categoryKey(item.category);
      const card = document.createElement('div');
      card.className = 'portfolio-item is-visible';
      card.dataset.category = key;
      card.dataset.mediaId = item.id;

      const version = encodeURIComponent(item.updated_at || '1');
      const image = document.createElement('img');
      image.src = item.source === 'static'
        ? item.external_url
        : item.type === 'image'
          ? `/api/file/${encodeURIComponent(item.id)}?v=${version}`
          : item.poster_url || '';
      image.alt = item.alt_text || item.title || '';
      image.loading = 'lazy';
      image.decoding = 'async';
      if (Number(item.width) > 0 && Number(item.height) > 0) {
        image.width = Number(item.width);
        image.height = Number(item.height);
      }
      image.className = 'media-fade';
      card.append(image);

      if (item.type === 'video') {
        card.classList.add('video-item');
        const play = document.createElement('span');
        play.className = 'media-play';
        play.setAttribute('aria-hidden', 'true');
        play.textContent = '▶';
        card.append(play);
      }

      const overlay = document.createElement('div');
      overlay.className = 'portfolio-overlay';
      const label = document.createElement('span');
      label.className = 'portfolio-category';
      label.textContent = ({ 'front-gate': 'Front Gate', walkway: 'Walkway', ceiling: 'Ceiling', indoor: 'Indoor' })[key] || item.category;
      overlay.append(label);
      card.append(overlay);

      const order = Number.isFinite(Number(item.sort_order)) ? Number(item.sort_order) : renderedItems.length;
      const pinned=item.is_pinned===1||item.is_pinned===true;
      renderedItems.push({ item, key, order, card, pinned });
      if (!dynamicByCategory.has(key)) dynamicByCategory.set(key, []);
      dynamicByCategory.get(key).push({ node: card, order, pinned });
    }

    // If nothing could be rendered, retain the complete static HTML gallery.
    if (renderedItems.length === 0) return;

    // For any category with no visible/renderable API items, keep its original cards.
    const staticCategories = new Set(originalCards.map(card => categoryKey(card.dataset.category)));
    const orderEntries = [...renderedItems.map(entry => ({ node: entry.card, order: entry.order, key: entry.key, pinned: entry.pinned }))];
    originalCards.forEach((card, index) => {
      const key = categoryKey(card.dataset.category);
      if (!dynamicByCategory.has(key)) {
        orderEntries.push({ node: card.cloneNode(true), order: index, key, pinned: false, staticFallback: true });
      }
    });
    orderEntries.sort((a, b) => Number(Boolean(b.pinned))-Number(Boolean(a.pinned)) || a.order - b.order || Number(Boolean(a.staticFallback)) - Number(Boolean(b.staticFallback)));

    // The HTML is the curated catalog. Reorder only its slots, preserving uploaded
    // photos' positions and the admin's pinned group across database refreshes.
    const pathOf = card => new URL(card.querySelector('img').src).pathname.toLowerCase();
    const ranks = new Map(originalCards.map((card, index) => [pathOf(card), index]));
    for (const entry of orderEntries) entry.rank = ranks.get(pathOf(entry.node));
    const curated = orderEntries.filter(entry => entry.rank !== undefined)
      .sort((a,b) => Number(b.pinned) - Number(a.pinned) || a.rank - b.rank);
    let cursor = 0;
    orderEntries.forEach((entry, index) => {
      if (entry.rank !== undefined) orderEntries[index] = curated[cursor++];
    });
    orderEntries.forEach(({node}, index) => {
      node.querySelector('img').loading = index < 8 ? 'eager' : 'lazy';
    });

    // Keep the familiar filter labels while matching by stable database category slugs.
    if (filterBox) {
      const filters = document.createDocumentFragment();
      const all = document.createElement('button');
      all.className = 'filter-btn active';
      all.dataset.filter = 'all';
      all.textContent = 'All';
      const allCount=document.createElement('span');allCount.className='filter-count';allCount.textContent=String(orderEntries.length);all.append(allCount);
      filters.append(all);
      const categoryByKey = new Map(categories.map(category => [categoryKey(category.name || category.slug), category]));
      const keys = [...new Set([
        ...categories.map(category => categoryKey(category.name || category.slug)),
        ...staticCategories,
        'video-gallery',
        ...renderedItems.map(entry => entry.key)
      ])];
      for (const key of keys) {
        const button = document.createElement('button');
        button.className = 'filter-btn';
        button.dataset.filter = key;
        button.append(document.createTextNode(CATEGORY_LABELS[key] || originalFilterLabels.get(key) || categoryByKey.get(key)?.name || key));
        const count=document.createElement('span');count.className='filter-count';count.textContent=String(key==='video-gallery'?media.filter(item=>item.type==='video').length:orderEntries.filter(entry=>entry.key===key).length);button.append(count);
        filters.append(button);
      }
      filterBox.replaceChildren(filters);
    }

    // Commit only after at least one item has been constructed successfully.
    const fragment = document.createDocumentFragment();
    for (const entry of orderEntries) fragment.append(entry.node);
    grid.replaceChildren(fragment);
    // script.js initializes hearts before this deferred API render replaces the
    // static cards. Re-run its idempotent injector after dynamic cards are in place.
    if (typeof LikeManager !== 'undefined' && typeof LikeManager.injectHearts === 'function') LikeManager.injectHearts();

    const revealImages=()=>grid.querySelectorAll('img').forEach(image=>image.classList.add('loaded'));
    grid.querySelectorAll('img').forEach(image => {
      if (image.complete) image.classList.add('loaded');
      else image.addEventListener('load', () => image.classList.add('loaded'), { once: true });
      image.addEventListener('error',()=>image.classList.add('loaded'),{once:true});
    });
    window.setTimeout(revealImages,2000);

  } catch (error) {
    console.info('Using original static gallery fallback.', error);
  } finally {
    grid?.classList.remove('dynamic-loading');
    if (isPortfolio) {
      const videos = filterBox.querySelector('[data-filter="video-gallery"]');
      if (videos) {
        const count = videoGallery.childElementCount;
        videos.querySelector('.filter-count').textContent = count;
        videos.disabled = !count;
      }
      applyFilter();
    }
    document.dispatchEvent(new Event('galleryready'));
  }
});
