const COVER_VIDEOS = [
  // [filename, speed, fixed position, mobile position override]
  // Omit the position (or use null) to shuffle. 0 = first, 1 = second, -1 = last.
  ['tar_drone_flight.mov', 1.3, null, 0],
  ['shooting_targeting_algorithm.MOV', 1, null, 1],
  ['einstein_lidar.mp4', 1.5],
  ['flight_controls_demo.mov', 1],
  ['ARIA_goofing_off.MOV', 1, -1],
  ['uav_cad.mp4', 1],
];

// Pin explicitly positioned videos, then shuffle the remaining slots.
const orderCoverVideos = (videos, random = Math.random) => {
  const ordered = new Array(videos.length).fill(null);
  const unpinned = [];
  for (const video of videos) {
    const position = video[2];
    if (position == null) {
      unpinned.push(video);
      continue;
    }
    if (!Number.isInteger(position))
      throw new Error(`Video position must be an integer: ${video[0]}`);
    const slot = position < 0 ? videos.length + position : position;
    if (slot < 0 || slot >= videos.length)
      throw new Error(`Video position is out of range: ${video[0]} (${position})`);
    if (ordered[slot] !== null)
      throw new Error(`Videos share fixed position ${slot}: ${ordered[slot][0]}, ${video[0]}`);
    ordered[slot] = video;
  }
  for (let i = unpinned.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [unpinned[i], unpinned[j]] = [unpinned[j], unpinned[i]];
  }
  let next = 0;
  return ordered.map((video) => video ?? unpinned[next++]);
};

const COVER_VIDEO_DIR = '/assets/cover_video/';
const DESKTOP_ONLY = new Set(['flight_controls_demo.mov', 'ARIA_goofing_off.MOV', 'uav_cad.mp4']);
const MOBILE_COVER_VIDEOS = {
  'tar_drone_flight.mov': '/assets/cover_video/mobile_cover_video/tar_drone_flight.mp4?v=6',
  'shooting_targeting_algorithm.MOV': '/assets/cover_video/mobile_cover_video/shooting_targeting_algorithm.mp4?v=4',
  'einstein_lidar.mp4': '/assets/cover_video/mobile_cover_video/einstein_lidar.mp4',
};

const portraitPlaylist = COVER_VIDEOS
  .filter(([file]) => !DESKTOP_ONLY.has(file))
  .map(([file, rate, position, mobilePosition]) => [file, rate, mobilePosition ?? position]);

const openingBackground = document.getElementById('opening-bg');
const layers = Array.from(openingBackground?.querySelectorAll('.opening-bg-layer') || []);

if (layers.length === 2 && COVER_VIDEOS.length > 0) {
  const toggle = document.getElementById('hero-video-toggle');
  const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const portrait = window.matchMedia('(max-width: 768px) and (orientation: portrait)');
  let mobileVideo = portrait.matches;
  let playlist = mobileVideo ? portraitPlaylist : COVER_VIDEOS;
  const connection = navigator.connection;
  const failedFiles = new Set();
  let index = 0;
  const orders = new Map();
  const clip = (i) => {
    const cycle = Math.floor(i / playlist.length);
    if (!orders.has(cycle)) orders.set(cycle, orderCoverVideos(playlist));
    // Keep preloaded clips stable, and discard completed cycles.
    const currentCycle = Math.floor(index / playlist.length);
    for (const cachedCycle of orders.keys()) {
      if (cachedCycle < currentCycle) orders.delete(cachedCycle);
    }
    return orders.get(cycle)[i % playlist.length];
  };
  let heroVisible = !location.hash || location.hash === '#home';
  let userPaused = false;
  let controlAvailable = false;
  let displayed = null;
  let pending = null;
  const playAttempts = new WeakMap();

  const prefersPoster = () => motionPreference.matches || connection?.saveData;
  const shouldPlay = () =>
      heroVisible && !document.hidden && !userPaused && !prefersPoster();
  const otherLayer = (video) => layers.find((layer) => layer !== video);

  const updateVideoUI = () => {
    const staticRequested = Boolean(prefersPoster());
    openingBackground.classList.toggle('show-poster', staticRequested || (userPaused && !displayed));
    if (!toggle) return;
    toggle.hidden = !controlAvailable || staticRequested;
    toggle.classList.toggle('paused', userPaused);
    toggle.setAttribute('aria-label', userPaused ? 'Play video' : 'Pause video');
  };

  const findPlayable = (start) => {
    if (failedFiles.size >= playlist.length) return null;
    // Include a full next cycle when the current shuffle is almost finished.
    for (let i = start; i < start + playlist.length * 2; i++) {
      if (!failedFiles.has(clip(i)[0])) return i;
    }
    return null;
  };

  const prime = (video, i, useMobileOverride = mobileVideo) => {
    const [file, rate] = clip(i);
    const stem = file.replace(/\.[^.]+$/, '').toLowerCase();
    const mobileOverride = useMobileOverride ? MOBILE_COVER_VIDEOS[file] : null;
    video.dataset.mobile = String(mobileVideo);
    video.dataset.file = file;
    video.dataset.rate = rate;
    video.dataset.playlistIndex = i;
    video.muted = true;
    video.preload = 'auto';
    video.src = mobileOverride || `${COVER_VIDEO_DIR}optimized/${stem}${mobileVideo ? '-mobile' : ''}.mp4`;
    video.playbackRate = rate;
  };

  const prepareNext = (start = index + 1) => {
    const video = displayed ? otherLayer(displayed) : layers[0];
    if (video.getAttribute('src') &&
        video.dataset.mobile === String(mobileVideo) &&
        Number(video.dataset.playlistIndex) >= start &&
        !failedFiles.has(video.dataset.file)) return video;
    const nextIndex = findPlayable(start);
    if (nextIndex === null) return null;
    prime(video, nextIndex);
    return video;
  };

  const playVideo = (video) => {
    const attempt = Symbol('play');
    const source = video.src;
    playAttempts.set(video, attempt);
    video.play().catch((error) => {
      if (playAttempts.get(video) !== attempt || video.src !== source ||
          video !== (pending || displayed) || error.name === 'AbortError') return;
      // Media errors are handled by the error event; autoplay denial needs a tap.
      if (video.error || error.name === 'NotSupportedError') return;
      userPaused = true;
      controlAvailable = true;
      updateVideoUI();
    });
  };

  const syncPlayback = () => {
    if (prefersPoster()) {
      layers.forEach((video) => video.classList.remove('is-active'));
    }
    updateVideoUI();
    if (!shouldPlay()) {
      layers.forEach((video) => video.pause());
      return;
    }
    if (!pending && !displayed) {
      pending = prepareNext(0);
      if (!pending) return;
    }
    // Keep the old frame until the alternate crop can play.
    if (displayed && displayed.dataset.mobile !== String(mobileVideo) && !pending) {
      pending = otherLayer(displayed);
      prime(pending, index);
    }
    const target = pending || displayed;
    layers.forEach((video) => {
      if (video !== target) video.pause();
    });
    playVideo(target);
  };

  const showPosterAfterFailure = () => {
    pending = null;
    displayed = null;
    userPaused = true;
    controlAvailable = true;
    layers.forEach((video) => {
      video.pause();
      video.classList.remove('is-active');
      video.removeAttribute('src');
      video.load();
    });
    updateVideoUI();
  };

  layers.forEach((video) => {
    video.classList.remove('is-active');
    video.addEventListener('loadedmetadata', () => {
      video.playbackRate = Number(video.dataset.rate);
      if (displayed && video !== displayed && video.dataset.file === displayed.dataset.file &&
          video.dataset.mobile !== displayed.dataset.mobile) {
        // The portrait FRC clip starts later but ends on the same frame.
        const offset = video.dataset.file === 'shooting_targeting_algorithm.MOV'
          ? video.duration - displayed.duration : 0;
        video.currentTime = Math.max(0, displayed.currentTime + offset);
      }
    });
    video.addEventListener('playing', () => {
      if (video !== (pending || displayed) || !shouldPlay()) {
        video.pause();
        return;
      }
      const outgoing = displayed;
      displayed = video;
      pending = null;
      index = Number(video.dataset.playlistIndex);
      // Keep the outgoing frame visible until this clip is playing.
      layers.forEach((layer) => layer.classList.toggle('is-active', layer === video));
      if (outgoing && outgoing !== video) outgoing.pause();
      controlAvailable = true;
      updateVideoUI();
    });
    video.addEventListener('timeupdate', () => {
      if (video !== displayed || pending || !shouldPlay()) return;
      if (Number.isFinite(video.duration) && video.duration - video.currentTime <= 6)
        prepareNext();
    });
    video.addEventListener('ended', () => {
      if (video !== displayed || pending) return;
      pending = prepareNext();
      if (pending) syncPlayback();
      else showPosterAfterFailure();
    });
    video.addEventListener('error', () => {
      if (!video.error || !video.dataset.file) return;
      if (video.getAttribute('src') === MOBILE_COVER_VIDEOS[video.dataset.file]) {
        prime(video, Number(video.dataset.playlistIndex), false);
        if (video === (pending || displayed)) syncPlayback();
        return;
      }
      failedFiles.add(video.dataset.file);
      console.warn('cover video failed to load:', video.getAttribute('src'));
      const start = Number(video.dataset.playlistIndex) + 1;
      if (video === (pending || displayed)) {
        pending = prepareNext(start);
        if (pending) syncPlayback();
        else showPosterAfterFailure();
      } else if (video !== displayed) {
        prepareNext(start);
      }
    });
  });

  toggle?.addEventListener('click', () => {
    userPaused = !userPaused;
    if (!userPaused && !displayed && !pending) failedFiles.clear();
    syncPlayback();
  });
  portrait.addEventListener('change', () => {
    mobileVideo = portrait.matches;
    playlist = mobileVideo ? portraitPlaylist : COVER_VIDEOS;
    failedFiles.clear();
    // Match by filename across differently sized playlists, or start at the drone.
    const currentFile = (pending || displayed)?.dataset.file;
    orders.clear();
    const order = orderCoverVideos(playlist);
    orders.set(0, order);
    index = Math.max(0, order.findIndex(([file]) => file === currentFile));
    if (pending) prime(pending, index);
    else if (displayed) displayed.dataset.playlistIndex = index;
    syncPlayback();
  });
  syncPlayback();
  new IntersectionObserver(([entry]) => {
    if (heroVisible === entry.isIntersecting) return;
    heroVisible = entry.isIntersecting;
    syncPlayback();
  }).observe(document.getElementById('home'));
  document.addEventListener('visibilitychange', syncPlayback);
  motionPreference.addEventListener('change', syncPlayback);
  connection?.addEventListener?.('change', syncPlayback);
  updateVideoUI();
}

// The script can run as soon as the hero is parsed, before the rest of the page.
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', setupPage, { once: true });
} else {
  setupPage();
}

function setupPage() {
  const email = document.querySelector('.contact-email');
  if (email) {
    // Keep the address split in the DOM, even after activation.
    email.addEventListener('click', () => {
      window.location.href = 'mailto:' + email.querySelector('div').innerText;
    });
    email.addEventListener('keydown', event => {
      if (event.key === 'Enter') email.click();
    });
  }

  const siteNav = document.querySelector('.site-nav');

  const experienceSection = document.querySelector('#experience');
  const profileHeader = experienceSection?.querySelector('.site-header');
  const profilePhoto = profileHeader?.querySelector('.pfp');
  const profileText = profileHeader?.querySelector('.site-header-text');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  if (siteNav && experienceSection) {
    let selectedDestination;
    let profileOpacity = 1;
    let navDarkness = 0;

    const destinations = Array.from(siteNav.querySelectorAll('a[href^="#"]'), link => ({
      link, section: document.getElementById(link.hash.slice(1))
    }));
    let currentLink;
    const updateNavVisibility = () => {
      const nav = siteNav.getBoundingClientRect();
      if (!nav.height) return;
      const remaining = document.documentElement.scrollHeight - innerHeight - window.scrollY;
      const atEnd = remaining <= 1;
      // Awards and Contact can share the same final scroll position.
      if (!atEnd) selectedDestination = null;
      const active = atEnd ? destinations.find(item => item.link === selectedDestination) || destinations.at(-1) :
        destinations.findLast(({section}) => {
          const bounds = section.getBoundingClientRect();
          // Leave Awards a visible interval even when it can't reach the nav.
          if (section.id === 'awards' && remaining <= Math.min(innerHeight / 3, bounds.height / 2)) return true;
          return bounds.top <= nav.bottom + 8;
        });
      if (currentLink !== active?.link) {
        currentLink?.removeAttribute('aria-current');
        currentLink = active?.link;
        currentLink?.setAttribute('aria-current', 'location');
      }
      if (!profilePhoto || !profileText) return;

      const photo = profilePhoto.getBoundingClientRect();
      const text = profileText.getBoundingClientRect();
      const profileTop = Math.min(photo.top, text.top);
      const profileBottom = Math.max(photo.bottom, text.bottom);
      const profileOffset = profileBottom - nav.bottom;
      siteNav.classList.toggle('has-passed-profile', profileOffset <= 0);

      const opacity = Math.max(0, Math.min(1, profileOffset / (profileBottom - profileTop)));
      if (opacity !== profileOpacity) {
        profileOpacity = opacity;
        profileHeader.style.setProperty('--profile-opacity', opacity);
      }

      const darkness = 100 * Math.max(0, Math.min(1, -profileOffset / nav.height));
      if (darkness !== navDarkness) {
        navDarkness = darkness;
        siteNav.style.setProperty('--nav-background-darkness', `${darkness}%`);
      }
    };

    const selectDestination = link => {
      selectedDestination = link;
      updateNavVisibility();
    };
    window.addEventListener('scroll', updateNavVisibility, { passive: true });
    window.addEventListener('resize', updateNavVisibility);
    updateNavVisibility();

    const sectionLinks = destinations.map(item => item.link);
    let headingPulse;
    let cancelSectionScroll;

    const clearFragment = () => {
      if (sectionLinks.some(link => link.hash === location.hash))
        history.replaceState(history.state, '', location.pathname + location.search);
    };
    // Font swaps can move an initial target after the browser's first scroll.
    const finishNativeNavigation = () => {
      const link = sectionLinks.find(item => item.hash === location.hash);
      if (!link) return;
      const interruption = new AbortController();
      const cancel = () => interruption.abort();
      for (const type of ['pointerdown', 'wheel', 'touchstart', 'keydown', 'hashchange']) {
        window.addEventListener(type, cancel, { passive: true, signal: interruption.signal });
      }
      document.fonts.ready.then(() => requestAnimationFrame(() => {
        if (location.hash !== link.hash) return cancel();
        if (!interruption.signal.aborted) {
          document.getElementById(link.hash.slice(1)).scrollIntoView({ behavior: 'instant' });
          selectDestination(link);
        }
        cancel();
        clearFragment();
      }));
    };
    window.addEventListener('hashchange', finishNativeNavigation);
    finishNativeNavigation();

    siteNav.addEventListener('click', (event) => {
      const link = event.target.closest('.nav-link[href^="#"]');
      if (!link || event.defaultPrevented || event.button !== 0 ||
          event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const section = document.getElementById(link.hash.slice(1));
      const heading = section?.querySelector('h1, .section-title');
      if (!heading) return;

      cancelSectionScroll?.();
      headingPulse?.cancel();
      event.preventDefault();
      history.replaceState(history.state, '', link.hash);

      const scrollRoot = document.scrollingElement;
      const margin = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      const startY = window.scrollY;
      const startTime = performance.now();
      const interruption = new AbortController();
      let frame;
      cancelSectionScroll = () => {
        cancelAnimationFrame(frame);
        interruption.abort();
        if (location.hash === link.hash) clearFragment();
        cancelSectionScroll = undefined;
      };
      for (const type of ['pointerdown', 'wheel', 'keydown', 'popstate', 'hashchange']) {
        window.addEventListener(type, cancelSectionScroll, { passive: true, signal: interruption.signal });
      }

      const scrollToSection = (now) => {
        const sectionY = window.scrollY + section.getBoundingClientRect().top - margin;
        const maxY = scrollRoot.scrollHeight - scrollRoot.clientHeight;
        const destinationY = Math.max(0, Math.min(sectionY, maxY));
        const progress = reducedMotion.matches || Math.abs(destinationY - startY) < 1
          ? 1 : Math.max(0, Math.min(1, (now - startTime) / 400));
        const eased = 1 - (1 - progress) ** 3;
        window.scrollTo({ top: startY + (destinationY - startY) * eased, behavior: 'instant' });
        if (progress < 1) {
          frame = requestAnimationFrame(scrollToSection);
          return;
        }

        cancelSectionScroll();
        selectDestination(link);
        heading.focus({ preventScroll: true });
        if (section.id === 'home' || reducedMotion.matches) return;
        headingPulse = heading.animate({
          fontWeight: ['400', '700', '400'],
          scale: ['1', '1.01', '1'],
          transformOrigin: ['left center', 'left center'],
          offset: [0, 1 / 3, 1],
          easing: 'ease-in-out',
        }, { duration: 900 });
      };
      frame = requestAnimationFrame(scrollToSection);
    });
  }

  setupViewer(reducedMotion);
}

function setupViewer(reducedMotion) {
  const imageViewer = document.createElement('dialog');
  imageViewer.className = 'image-viewer';
  imageViewer.setAttribute('aria-label', 'Image preview');
  imageViewer.innerHTML = `
    <div class="image-viewer-content">
      <div class="viewer-bar">
        <div class="paper-tools" hidden>
          <a target="_blank" rel="noopener noreferrer">Open full PDF</a>
          <output></output>
          <button aria-label="Zoom out" title="Zoom out (-)" data-zoom="-">&minus;</button>
          <button aria-label="Zoom in" title="Zoom in (+)" data-zoom="+">+</button>
        </div>
        <button class="close-viewer" aria-label="Close">&times;</button>
      </div>
      <div class="photo-frame"><img alt=""></div>
      <p id="photo-caption" hidden></p>
      <div class="photo-error" hidden role="status">Full image unavailable. <button>Retry</button></div>
      <div class="paper-reader" hidden tabindex="0" aria-label="PDF pages">
        <div class="paper-pages"></div>
      </div>
    </div>`;
  document.body.appendChild(imageViewer);

  const previewImage = imageViewer.querySelector('img');
  const caption = imageViewer.querySelector('#photo-caption');
  imageViewer.querySelector('.close-viewer').addEventListener('click', () => imageViewer.close());
  imageViewer.addEventListener('click', (event) => {
    if (event.target === imageViewer) imageViewer.close();
  });
  const frame = previewImage.parentElement;
  const reader = imageViewer.querySelector('.paper-reader');
  const pages = reader.querySelector('.paper-pages');
  const paperTools = imageViewer.querySelector('.paper-tools');
  const counter = paperTools.querySelector('output');
  const photoError = imageViewer.querySelector('.photo-error');
  let trigger;
  function showViewer(element) {
    trigger = element;
    trigger.focus({ preventScroll: true });
    if (!history.state?.preview) history.pushState({ preview: true }, '');
    imageViewer.showModal();
  }
  window.addEventListener('popstate', () => {
    if (imageViewer.open) imageViewer.close();
    else if (history.state?.preview && trigger) {
      trigger.click();
    }
  });
  function loadPhoto() {
    photoError.hidden = true;
    previewImage.hidden = false;
    previewImage.src = trigger.dataset.previewSrc || trigger.currentSrc || trigger.src;
  }
  previewImage.addEventListener('error', () => {
    if (!imageViewer.open || !reader.hidden) return;
    photoError.hidden = false;
    const thumbnail = trigger.currentSrc || trigger.src;
    if (previewImage.src !== thumbnail) previewImage.src = thumbnail;
    else previewImage.hidden = true;
  });
  photoError.querySelector('button').addEventListener('click', loadPhoto);

  let paperZoom = 1;
  let pinch;

  function measurePinch([a, b]) {
    return {
      x: (a.clientX + b.clientX) / 2,
      y: (a.clientY + b.clientY) / 2,
      distance: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
    };
  }

  reader.addEventListener('touchstart', (event) => {
    pinch = null;
    if (event.touches.length !== 2 || !pages.firstElementChild) return;
    event.preventDefault();
    const { x, y, distance } = measurePinch(event.touches);
    // Anchor to a single page so the fixed gaps between pages don't shift the text.
    const page = Array.from(pages.children).find(canvas => canvas.getBoundingClientRect().bottom >= y)
      || pages.lastElementChild;
    const rect = page.getBoundingClientRect();
    pinch = {
      page, distance: Math.max(1, distance), zoom: paperZoom,
      x: (x - rect.left) / rect.width,
      y: (y - rect.top) / rect.height
    };
  }, { passive: false });

  reader.addEventListener('touchmove', (event) => {
    if (!pinch || event.touches.length !== 2) return;
    event.preventDefault();
    const { x, y, distance } = measurePinch(event.touches);
    paperZoom = Math.max(1, Math.min(4, pinch.zoom * distance / pinch.distance));
    pages.style.setProperty('--paper-zoom', paperZoom);
    const rect = pinch.page.getBoundingClientRect();
    reader.scrollBy({
      left: rect.left + rect.width * pinch.x - x,
      top: rect.top + rect.height * pinch.y - y,
      behavior: 'instant'
    });
  }, { passive: false });

  for (const type of ['touchend', 'touchcancel']) {
    reader.addEventListener(type, () => { pinch = null; });
  }

  let pdfTask;
  imageViewer.addEventListener('close', () => {
    if (history.state?.preview) history.back();
    trigger?.focus({ preventScroll: true });
    photoError.hidden = paperTools.hidden = true;
    caption.hidden = true;
    imageViewer.removeAttribute('aria-describedby');
    pageObserver.disconnect();
    pageResize.disconnect();
    pinch = null;
    paperZoom = 1;
    pages.style.removeProperty('--paper-zoom');
    previewImage.removeAttribute('src');
    previewImage.style.transform = '';
    reader.hidden = true;
    frame.hidden = false;
    pages.replaceChildren();
    pdfTask?.destroy();
    pdfTask = null;
  });

  frame.addEventListener('pointermove', (event) => {
    if (reducedMotion.matches || event.pointerType !== 'mouse') return;
    const bounds = frame.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width;
    const y = (event.clientY - bounds.top) / bounds.height;
    previewImage.style.transformOrigin = `${x * 100}% ${y * 100}%`;
    previewImage.style.transform = 'scale(2.5)';
  });
  const resetPhotoZoom = () => { previewImage.style.transform = ''; };
  frame.addEventListener('pointerleave', resetPhotoZoom);
  reducedMotion.addEventListener('change', resetPhotoZoom);

  const sheets = new WeakMap();
  function updateCounter() {
    const middle = reader.getBoundingClientRect().top + reader.clientHeight / 2;
    const index = Array.from(pages.children).findIndex(sheet => sheet.getBoundingClientRect().bottom >= middle);
    if (index >= 0) counter.value = (index + 1) + '/' + pages.children.length;
  }
  reader.addEventListener('scroll', updateCounter, { passive: true });

  function renderSheet(sheet) {
    const data = sheets.get(sheet);
    if (!data.visible || !sheet.isConnected) return;
    const width = Math.min(2400, Math.ceil(sheet.clientWidth * Math.max(1.5, devicePixelRatio)));
    if (!width || width === data.width) return;
    data.width = width;
    data.render?.cancel();
    const canvas = document.createElement('canvas');
    const viewport = data.page.getViewport({ scale: width / data.viewport.width });
    canvas.width = width;
    canvas.height = Math.ceil(viewport.height);
    canvas.setAttribute('aria-hidden', 'true');
    const render = data.render = data.page.render({ canvasContext: canvas.getContext('2d'), viewport });
    render.promise.then(() => {
      if (render !== data.render || !sheet.isConnected) return;
      sheet.querySelector('canvas')?.remove();
      sheet.prepend(canvas);
    }).catch(error => {
      if (sheet.isConnected && error.name !== 'RenderingCancelledException')
        sheet.textContent = 'Preview unavailable. Use Open full PDF.';
    });
  }

  const pageObserver = new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
      const data = sheets.get(target);
      data.visible = isIntersecting;
      if (isIntersecting) renderSheet(target);
      else {
        data.render?.cancel();
        data.render = null;
        data.width = 0;
        target.querySelector('canvas')?.remove();
      }
    }
  }, { root: reader, rootMargin: '100px' });
  const pageResize = new ResizeObserver(entries => {
    for (const {target, contentRect} of entries) {
      const data = sheets.get(target);
      const layer = target.querySelector('.text-layer');
      if (layer) layer.style.transform = 'scale(' + contentRect.width / data.viewport.width + ')';
      clearTimeout(data.timer);
      data.timer = setTimeout(() => renderSheet(target), 150);
    }
    updateCounter();
  });

  function zoomPaper(key) {
    if (!pages.firstElementChild) return;
    const bounds = reader.getBoundingClientRect();
    const x = bounds.left + reader.clientWidth / 2;
    const y = bounds.top + reader.clientHeight / 2;
    const sheet = Array.from(pages.children).find(item => item.getBoundingClientRect().bottom >= y)
      || pages.lastElementChild;
    const before = sheet.getBoundingClientRect();
    const next = Math.min(4, Math.max(1, paperZoom * (key === '-' ? 0.8 : 1.25)));
    pages.style.setProperty('--paper-zoom', next);
    const after = sheet.getBoundingClientRect();
    reader.scrollBy(after.left + (x - before.left) * next / paperZoom - x,
                    after.top + (y - before.top) * next / paperZoom - y);
    paperZoom = next;
  }
  paperTools.addEventListener('click', event => {
    if (event.target.dataset.zoom) zoomPaper(event.target.dataset.zoom);
  });
  imageViewer.addEventListener('keydown', event => {
    if (reader.hidden || event.ctrlKey || event.metaKey || event.altKey) return;
    if (['+', '=', '-'].includes(event.key)) {
      event.preventDefault();
      zoomPaper(event.key);
    }
  });

  async function openPaper(link) {
    frame.hidden = true;
    reader.hidden = false;
    paperTools.hidden = false;
    counter.value = '';
    paperTools.querySelector('a').href = link.href;
    imageViewer.setAttribute('aria-label', link.getAttribute('aria-label') || 'PDF preview');
    pages.textContent = 'Loading PDF…';
    showViewer(link);
    reader.scrollTo(0, 0);
    let task;
    try {
      const pdfjs = await import('/assets/vendor/pdfjs/pdf.min.mjs');
      if (!imageViewer.open || reader.hidden || pdfTask) return;
      pdfjs.GlobalWorkerOptions.workerSrc = '/assets/vendor/pdfjs/pdf.worker.min.mjs';
      task = pdfTask = pdfjs.getDocument(link.href);
      const pdf = await task.promise;
      pages.replaceChildren();
      for (let n = 1; n <= pdf.numPages; n++) {
        const page = await pdf.getPage(n);
        if (task !== pdfTask) return;
        const viewport = page.getViewport({ scale: 1 });
        const sheet = document.createElement('div');
        sheet.className = 'paper-sheet';
        sheet.style.aspectRatio = viewport.width + ' / ' + viewport.height;
        sheet.setAttribute('role', 'group');
        sheet.setAttribute('aria-label', 'Page ' + n);
        sheet.innerHTML = '<div class="text-layer"></div>';
        pages.append(sheet);
        sheets.set(sheet, { page, viewport });
        pageResize.observe(sheet);
        pageObserver.observe(sheet);

        // Keep all text searchable, even before the page bitmap is needed.
        const layer = new pdfjs.TextLayer({
          textContentSource: page.streamTextContent(), container: sheet.firstChild, viewport
        });
        await layer.render();
        if (task !== pdfTask) return;
        for (const annotation of await page.getAnnotations()) {
          if (annotation.subtype !== 'Link' || !/^https?:/.test(annotation.url)) continue;
          const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(annotation.rect);
          const anchor = document.createElement('a');
          anchor.href = annotation.url;
          anchor.target = '_blank';
          anchor.rel = 'noopener noreferrer';
          anchor.setAttribute('aria-label', annotation.url);
          anchor.style.left = Math.min(x1, x2) / viewport.width * 100 + '%';
          anchor.style.top = Math.min(y1, y2) / viewport.height * 100 + '%';
          anchor.style.width = Math.abs(x2 - x1) / viewport.width * 100 + '%';
          anchor.style.height = Math.abs(y2 - y1) / viewport.height * 100 + '%';
          sheet.append(anchor);
        }
      }
      updateCounter();
    } catch (error) {
      if (!reader.hidden && (!task || task === pdfTask)) {
        pages.textContent = 'Preview unavailable. Use the Open full PDF link above.';
      }
    }
  }

  document.querySelectorAll('.paper-preview').forEach((link) => {
    link.addEventListener('click', (event) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      openPaper(link);
    });
  });

  document.querySelectorAll('.project-images > img, img.pfp').forEach((image) => {
    image.classList.add('image-preview-trigger');
    image.tabIndex = 0;
    image.setAttribute('role', 'button');
    image.setAttribute('aria-haspopup', 'dialog');
    image.setAttribute('aria-label', `Open ${image.alt || 'image'}`);
    const openImage = () => {
      imageViewer.setAttribute('aria-label', 'Image preview');
      caption.textContent = image.dataset.caption?.trim() || '';
      caption.hidden = !caption.textContent;
      if (!caption.hidden) imageViewer.setAttribute('aria-describedby', caption.id);
      previewImage.alt = image.alt;
      showViewer(image);
      loadPhoto();
    };
    image.addEventListener('click', openImage);
    image.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openImage();
      }
    });
  });
}
