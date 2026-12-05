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
const MOBILE_COVER_VIDEOS = {
  'tar_drone_flight.mov': '/assets/cover_video/mobile_cover_video/tar_drone_flight.mp4',
  'shooting_targeting_algorithm.MOV': '/assets/cover_video/mobile_cover_video/shooting_targeting_algorithm.mp4',
};

const siteNav = document.querySelector('.site-nav');
const heroTitle = document.querySelector('.home-text');
const experienceSection = document.querySelector('#experience');
const profileHeader = experienceSection?.querySelector('.site-header');
const profilePhoto = profileHeader?.querySelector('.pfp');
const profileText = profileHeader?.querySelector('.site-header-text');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

if (siteNav && experienceSection) {
  const desktopNav = window.matchMedia('(width > 600px)');
  let profileOpacity = 1;
  let navDarkness = 0;
  let titleExit = 0;
  let titleClip = 0;
  let previousScrollY = window.scrollY;

  const updateNavVisibility = (event) => {
    const nav = siteNav.getBoundingClientRect();
    if (!desktopNav.matches) {
      const experienceTop = experienceSection.getBoundingClientRect().top;
      siteNav.classList.toggle('is-outside-hero', experienceTop <= nav.bottom);

      if (!heroTitle) return;

      const scrollY = window.scrollY;
      const scrollStep = scrollY - previousScrollY;
      previousScrollY = scrollY;
      const titleTop = heroTitle.getBoundingClientRect().top;
      const clearance = titleTop - nav.bottom - 4;
      const initialClearance = clearance + Math.max(0, scrollY);
      const exitDistance = Math.max(1, Math.min(nav.height * 1.5, initialClearance / 2));
      const exit = reducedMotion.matches
        ? Number(clearance <= 0)
        : Math.max(0, Math.min(1, 1 - clearance / exitDistance));
      if (titleExit !== exit) {
        const fastExit = event?.type === 'scroll' && scrollStep >= 24 && exit > titleExit;
        heroTitle.classList.toggle('is-fast-scroll-exit', fastExit);
        titleExit = exit;
        heroTitle.style.setProperty('--hero-title-transform',
          exit ? `translateX(calc(${exit} * var(--title-exit-distance)))` : '');
      }

      const clip = Math.max(0, nav.bottom - titleTop);
      if (titleClip !== clip) {
        titleClip = clip;
        heroTitle.style.setProperty('--hero-title-mask',
          clip ? `inset(${clip}px -0.25rem -0.25rem)` : '');
      }
      return;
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

  window.addEventListener('scroll', updateNavVisibility, { passive: true });
  window.addEventListener('resize', updateNavVisibility);
  reducedMotion.addEventListener('change', updateNavVisibility);
  updateNavVisibility();
}

if (siteNav) {
  const sectionLinks = siteNav.querySelectorAll('.nav-link[href^="#"]');
  let headingPulse;
  let cancelSectionScroll;

  const updateCurrentSection = () => {
    for (const link of sectionLinks) {
      if (link.hash === window.location.hash) {
        link.setAttribute('aria-current', 'location');
      } else {
        link.removeAttribute('aria-current');
      }
    }
  };

  window.addEventListener('hashchange', updateCurrentSection);
  updateCurrentSection();

  siteNav.addEventListener('click', (event) => {
    const link = event.target.closest('.nav-link[href^="#"]');
    if (!link || event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    const section = document.getElementById(link.hash.slice(1));
    const heading = section?.querySelector('h1, .section-title');
    if (!heading) return;

    cancelSectionScroll?.();
    headingPulse?.cancel();
    if (reducedMotion.matches) return;

    event.preventDefault();
    if (location.hash !== link.hash) {
      history.pushState(null, '', link.hash);
      updateCurrentSection();
    }

    const scrollRoot = document.scrollingElement;
    const margin = parseFloat(getComputedStyle(section).scrollMarginTop) || 0;
    const startY = window.scrollY;
    const startTime = performance.now();
    const interruption = new AbortController();
    let frame;
    cancelSectionScroll = () => {
      cancelAnimationFrame(frame);
      interruption.abort();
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

const openingBackground = document.getElementById('opening-bg');
const layers = Array.from(openingBackground?.querySelectorAll('.opening-bg-layer') || []);

if (layers.length === 2 && COVER_VIDEOS.length > 0) {
  const toggle = document.getElementById('hero-video-toggle');
  const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
  const mobileVideo = window.matchMedia('(max-width: 768px)').matches;
  const playlist = mobileVideo
    ? COVER_VIDEOS.map(([file, rate, position, mobilePosition]) => [file, rate, mobilePosition ?? position])
    : COVER_VIDEOS;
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
  let heroVisible = false;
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
    const label = userPaused ? 'Play background video' : 'Pause background video';
    toggle.textContent = label;
    toggle.setAttribute('aria-label', label);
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
    video.dataset.file = file;
    video.dataset.rate = rate;
    video.dataset.playlistIndex = i;
    video.muted = true;
    video.preload = 'auto';
    video.src = mobileOverride || `${COVER_VIDEO_DIR}optimized/${stem}${mobileVideo ? '-mobile' : ''}.mp4`;
    video.playbackRate = rate;
    video.load();
  };

  const prepareNext = (start = index + 1) => {
    const video = displayed ? otherLayer(displayed) : layers[0];
    if (video.getAttribute('src') &&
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
  new IntersectionObserver(([entry]) => {
    heroVisible = entry.isIntersecting;
    syncPlayback();
  }).observe(document.getElementById('home'));
  document.addEventListener('visibilitychange', syncPlayback);
  motionPreference.addEventListener('change', syncPlayback);
  connection?.addEventListener?.('change', syncPlayback);
  updateVideoUI();
}

const EXPERIENCE_DATA = '/data/experience.json?v=4';

const experienceMount = document.getElementById('experience-list');
const experienceToggle = document.querySelector('.experience-toggle');
if (experienceMount) experienceMount.setAttribute('aria-busy', 'true');

const buildOrgIcon = (entry) => {
  const logo = document.createElement('img');
  logo.src = entry.logo;
  logo.alt = (entry.org || entry.title) + ' logo';
  logo.loading = 'lazy';
  logo.decoding = 'async';
  logo.width = 144;
  logo.height = 144;
  if (entry.logoContentWidth != null) {
    const tile = document.createElement('span');
    tile.className = 'org-icon org-icon-scaled';
    logo.className = 'org-icon-artwork';
    logo.style.transform = `scale(${entry.logoScale / entry.logoContentWidth})`;
    tile.appendChild(logo);
    return tile;
  }
  logo.className = entry.logoLight ? 'org-icon org-icon-light' : 'org-icon';
  return logo;
};

const compactExperienceDate = (date) => date.split(/\s+[–—-]\s+/).map((part) => {
  if (/^present$/i.test(part)) return 'pres.';
  return part.match(/\b\d{4}\b/)?.[0] ?? part;
}).join('-');

const buildEntry = (entry, showLogo) => {
  const li = document.createElement('li');
  li.className = 'entry';
  if (entry.fullOnly) {
    li.dataset.fullOnly = '';
    li.hidden = !experienceExpanded;
  }
  if (entry.education) li.classList.add('education');

  const link = showLogo || entry.href ? document.createElement('a') : null;
  if (link && entry.href) {
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.href = entry.href;
  }
  if (showLogo) {
    link.className = 'org-link';
    link.setAttribute('aria-label', entry.org || entry.title);
    link.appendChild(buildOrgIcon(entry));
    li.appendChild(link);
  }

  const text = document.createElement('div');
  text.className = 'entry-text';
  const title = document.createElement('span');
  title.className = 'entry-role';
  title.textContent = entry.title || '';
  text.appendChild(title);

  if (entry.org) {
    const org = document.createElement('span');
    org.className = 'entry-org';
    org.textContent = entry.org;
    text.appendChild(org);
  }

  li.appendChild(text);

  const sourceLink = showLogo ? null : link;
  if (entry.date || entry.location || sourceLink) {
    const timing = document.createElement('div');
    timing.className = 'entry-timing';
    if (entry.date) {
      const date = document.createElement('span');
      date.className = 'entry-date';
      if (showLogo) {
        const fullDate = document.createElement('span');
        fullDate.className = 'entry-date-full';
        fullDate.textContent = entry.date;
        const shortDate = document.createElement('span');
        shortDate.className = 'entry-date-short';
        shortDate.setAttribute('aria-hidden', 'true');
        shortDate.textContent = entry.dateShort ?? compactExperienceDate(entry.date);
        date.append(fullDate, shortDate);
      } else {
        date.textContent = entry.date;
      }
      timing.appendChild(date);
    }
    if (sourceLink) {
      sourceLink.className = 'entry-source-link';
      sourceLink.textContent = 'Link';
      sourceLink.setAttribute('aria-label', `Link for ${entry.title}`);
      timing.appendChild(sourceLink);
    }
    if (entry.location) {
      const location = document.createElement('span');
      location.className = 'entry-meta';
      location.textContent = entry.location;
      timing.appendChild(location);
    }
    li.appendChild(timing);
  }

  if (!experienceToggle) return li;

  const description =
      Array.isArray(entry.description) ? entry.description : [];
  const skills = Array.isArray(entry.skills) ? entry.skills : [];

  if (description.length > 0 || skills.length > 0) {
    const details = document.createElement('div');
    details.className = 'entry-details';
    details.setAttribute('aria-hidden', 'true');

    const inner = document.createElement('div');
    inner.className = 'entry-details-inner';

    if (description.length > 0) {
      const list = document.createElement('ul');
      list.className = 'entry-description';
      description.forEach((line) => {
        const item = document.createElement('li');
        const span = document.createElement('span');
        span.className = 'typewriter';
        span.dataset.text = line;
        // Reserve the final line wrapping so typing never changes page height.
        const reserved = document.createElement('span');
        reserved.className = 'typewriter-reserved';
        reserved.setAttribute('aria-hidden', 'true');
        reserved.textContent = line;
        item.append(reserved, span);
        list.appendChild(item);
      });
      inner.appendChild(list);
    }

    if (skills.length > 0) {
      const chips = document.createElement('ul');
      chips.className = 'entry-skills';
      skills.forEach((skill) => {
        const chip = document.createElement('li');
        chip.textContent = skill;
        chips.appendChild(chip);
      });
      inner.appendChild(chips);
    }

    details.appendChild(inner);
    li.appendChild(details);
  }

  return li;
};

const SLIDE_DURATION = 380;
const STAGGER = 70;
const TYPE_SPEED = 9;
const UNTYPE_SPEED = 4;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const runTokens = new WeakMap();

const isCurrent = (details, token) => runTokens.get(details) === token;

// IntersectionObserver wakes paused writers; there are no offscreen polling timers.
const visibleTypewriters = new WeakSet();
const textJobs = new Map();
let textFrame = 0;
const typewriterObserver = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (entry.isIntersecting) visibleTypewriters.add(entry.target);
    else {
      visibleTypewriters.delete(entry.target);
      for (const job of textJobs.values()) {
        if (job.span.parentElement !== entry.target) continue;
        job.last = null;
        job.span.classList.remove('is-typing');
      }
    }
  }
  scheduleTextFrame();
});

const scheduleTextFrame = () => {
  if (textFrame || document.hidden) return;
  const runnable = [...textJobs.values()].some((job) =>
      job.erasing || visibleTypewriters.has(job.span.parentElement));
  if (runnable) textFrame = requestAnimationFrame(advanceText);
};

const advanceText = (now) => {
  textFrame = 0;
  for (const [span, job] of textJobs) {
    if (!isCurrent(job.details, job.token)) {
      textJobs.delete(span);
      job.resolve(false);
      continue;
    }
    if (!job.erasing && !visibleTypewriters.has(span.parentElement)) {
      job.last = null;
      span.classList.remove('is-typing');
      continue;
    }
    span.classList.add('is-typing');
    const elapsed = job.last == null ? 0 : now - job.last;
    const count = Math.max(1, Math.floor(elapsed / job.speed));
    if (job.last != null && elapsed < job.speed) continue;
    job.last = now;
    job.length = job.erasing ? Math.max(0, job.length - count) :
        Math.min(job.text.length, job.length + count);
    span.textContent = job.text.slice(0, job.length);
    if (job.length === (job.erasing ? 0 : job.text.length)) {
      textJobs.delete(span);
      span.classList.remove('is-typing');
      job.resolve(true);
    }
  }
  scheduleTextFrame();
};

const animateText = (details, span, token, erasing) => new Promise((resolve) => {
  textJobs.set(span, {details, span, token, erasing, resolve,
    text: erasing ? span.textContent : span.dataset.text || '',
    length: span.textContent.length, last: null,
    speed: erasing ? UNTYPE_SPEED : TYPE_SPEED});
  scheduleTextFrame();
});
const typeText = (details, span, token) => animateText(details, span, token, false);
const untypeText = (details, span, token) => animateText(details, span, token, true);

const cancelTextJobs = (details) => {
  for (const [span, job] of textJobs) {
    if (job.details !== details) continue;
    textJobs.delete(span);
    span.classList.remove('is-typing');
    job.resolve(false);
  }
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    cancelAnimationFrame(textFrame);
    textFrame = 0;
    textJobs.forEach((job) => { job.last = null; });
  } else scheduleTextFrame();
});

const measure = (details) =>
    details.firstElementChild ? details.firstElementChild.scrollHeight : 0;

const openEntryDetails = async (details, delay) => {
  const token = Symbol('open');
  runTokens.set(details, token);
  cancelTextJobs(details);

  if (delay) await wait(delay);
  if (!isCurrent(details, token)) return;

  details.classList.add('is-open');
  details.setAttribute('aria-hidden', 'false');
  details.style.maxHeight = measure(details) + 'px';

  if (reducedMotion.matches) {
    details.querySelectorAll('.typewriter')
        .forEach((span) => (span.textContent = span.dataset.text || ''));
    details.style.maxHeight = measure(details) + 'px';
    return;
  }

  await wait(SLIDE_DURATION);
  if (!isCurrent(details, token)) return;

  // Each visible line can start even when an earlier line is offscreen.
  await Promise.all(Array.from(details.querySelectorAll('.typewriter'),
      (span) => typeText(details, span, token)));
};

const closeEntryDetails = async (details, delay) => {
  const token = Symbol('close');
  runTokens.set(details, token);
  cancelTextJobs(details);
  details.setAttribute('aria-hidden', 'true');

  if (delay) await wait(delay);
  if (!isCurrent(details, token)) return;

  if (reducedMotion.matches) {
    details.classList.remove('is-open');
    details.style.maxHeight = '';
    details.querySelectorAll('.typewriter')
        .forEach((span) => (span.textContent = ''));
    return;
  }

  const spans = Array.from(details.querySelectorAll('.typewriter')).reverse();
  for (const span of spans) {
    if (!await untypeText(details, span, token)) return;
  }

  details.classList.remove('is-open');
  details.style.maxHeight = '';
};

let experienceExpanded = false;
if (experienceToggle) experienceToggle.hidden = true;

if (experienceMount && experienceToggle) {
  const toggleExperience = () => {
    experienceExpanded = !experienceExpanded;
    experienceToggle.setAttribute('aria-expanded', String(experienceExpanded));
    experienceToggle.textContent = experienceExpanded ? 'Hide details' : 'See details';

    experienceMount.querySelectorAll('[data-full-only]')
        .forEach((element) => { element.hidden = !experienceExpanded; });

    const all = Array.from(experienceMount.querySelectorAll('.entry-details'));
    const ordered = experienceExpanded ? all : all.slice().reverse();

    ordered.forEach((details, index) => {
      const delay = index * STAGGER;
      if (experienceExpanded)
        openEntryDetails(details, delay);
      else
        closeEntryDetails(details, delay);
    });
  };
  experienceToggle.addEventListener('click', toggleExperience);
}

if (experienceMount) {
  fetch(EXPERIENCE_DATA)
      .then((response) => {
        if (!response.ok)
          throw new Error(response.status + ' ' + response.statusText);
        return response.json();
      })
      .then((data) => {
        const fragment = document.createDocumentFragment();

        (data.sections || []).forEach((section) => {
          if (section.label) {
            const label = document.createElement('h3');
            label.className = 'bullets-label';
            if (section.fullOnly) {
              label.dataset.fullOnly = '';
              label.hidden = !experienceExpanded;
            }
            label.textContent = section.label;
            fragment.appendChild(label);
          }

          const list = document.createElement('ul');
          list.className = 'bullets';
          const showLogos = section.showLogos !== false;
          if (!showLogos) list.classList.add('entries-without-logos');
          if (section.fullOnly) {
            list.dataset.fullOnly = '';
            list.hidden = !experienceExpanded;
          }
          (section.entries ||
           []).forEach((entry) => list.appendChild(buildEntry(entry, showLogos)));
          fragment.appendChild(list);
        });

        experienceMount.replaceChildren(fragment);
        experienceMount.setAttribute('aria-busy', 'false');
        if (!experienceToggle) return;

        experienceToggle.hidden = false;
        experienceMount.querySelectorAll('.entry-description li')
            .forEach((line) => typewriterObserver.observe(line));
        const detailsObserver = new ResizeObserver((entries) => {
          for (const {target} of entries) {
            const details = target.parentElement;
            if (details.classList.contains('is-open'))
              details.style.maxHeight = target.scrollHeight + 'px';
          }
        });
        experienceMount.querySelectorAll('.entry-details-inner')
            .forEach((inner) => detailsObserver.observe(inner));
        if (experienceExpanded) {
          experienceMount.querySelectorAll('.entry-details')
              .forEach((details) => openEntryDetails(details, 0));
        }
      })
      .catch((error) => {
        console.error('could not load experience data:', error);
        experienceMount.setAttribute('aria-busy', 'false');
        if (experienceToggle) experienceToggle.hidden = true;
        const message = document.createElement('p');
        message.textContent = 'Experience details could not load. ';
        const resume = document.createElement('a');
        resume.href = '/resume.pdf';
        resume.target = '_blank';
        resume.rel = 'noopener noreferrer';
        resume.textContent = 'View my résumé instead.';
        message.appendChild(resume);
        experienceMount.replaceChildren(message);
      });
}

// Use a native modal above the page content.
const imageViewer = document.createElement('dialog');
imageViewer.className = 'image-viewer';
imageViewer.setAttribute('aria-label', 'Image preview');
imageViewer.innerHTML = `
  <div class="image-viewer-content">
    <img alt="">
    <button type="button" aria-label="Close image preview">&times;</button>
  </div>`;
document.body.appendChild(imageViewer);

const previewImage = imageViewer.querySelector('img');
imageViewer.querySelector('button').addEventListener('click', () => imageViewer.close());
imageViewer.addEventListener('click', (event) => {
  if (event.target === imageViewer) imageViewer.close();
});
imageViewer.addEventListener('close', () => previewImage.removeAttribute('src'));

document.querySelectorAll('.project-images img, img.pfp').forEach((image) => {
  image.classList.add('image-preview-trigger');
  image.tabIndex = 0;
  image.setAttribute('role', 'button');
  image.setAttribute('aria-haspopup', 'dialog');
  image.setAttribute('aria-label', `Open ${image.alt || 'image'}`);
  const openImage = () => {
    previewImage.src = image.dataset.previewSrc || image.currentSrc || image.src;
    previewImage.alt = image.alt;
    imageViewer.showModal();
  };
  image.addEventListener('click', openImage);
  image.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openImage();
    }
  });
});
