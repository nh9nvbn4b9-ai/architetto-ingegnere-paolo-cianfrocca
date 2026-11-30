/* Studio Zerboni — interazioni */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------- Menu a tendina ---------------- */
  const body = document.body;
  const menuBtn = $('#menuBtn');
  const menuPanel = $('#menuPanel');
  const scrim = $('#menuScrim');

  const setMenu = (open) => {
    body.classList.toggle('menu-open', open);
    menuBtn.setAttribute('aria-expanded', String(open));
    if (open) { menuPanel.hidden = false; scrim.hidden = false; }
    else {
      setTimeout(() => {
        if (!body.classList.contains('menu-open')) { menuPanel.hidden = true; scrim.hidden = true; }
      }, 600);
    }
  };
  menuBtn.addEventListener('click', () => setMenu(!body.classList.contains('menu-open')));
  scrim.addEventListener('click', () => setMenu(false));
  menuPanel.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });

  /* ---------------- Topbar solida allo scroll ---------------- */
  const topbar = $('#topbar');
  const onScroll = () => topbar.classList.toggle('is-solid', scrollY > 40);
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------------- Reveal dal basso verso l'alto ---------------- */
  const reveals = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window && !reduceMotion) {
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
    reveals.forEach((el) => io.observe(el));
  } else {
    reveals.forEach((el) => el.classList.add('in'));
  }

  $('#year').textContent = new Date().getFullYear();

  /* ---------------- Animazione guidata dal mouse ---------------- */
  const FRAME_COUNT = 97;
  const src = (i) => `assets/frames/f${String(i + 1).padStart(3, '0')}.webp`;

  const hero = $('#home');
  const canvas = $('#scrub');
  const ctx = canvas.getContext('2d');
  const backdrop = $('#backdrop');
  const bctx = backdrop.getContext('2d');
  const hint = $('#hint');
  const replay = $('#replay');
  const bar = $('#progressBar');

  const frames = new Array(FRAME_COUNT);
  const ready = new Uint8Array(FRAME_COUNT);

  // Ordine di caricamento: primo fotogramma, poi una griglia rada, poi il resto
  const order = [];
  const seen = new Set();
  for (const step of [FRAME_COUNT, 16, 4, 1]) {
    for (let i = 0; i < FRAME_COUNT; i += step) if (!seen.has(i)) { seen.add(i); order.push(i); }
  }
  if (!seen.has(FRAME_COUNT - 1)) order.push(FRAME_COUNT - 1);

  let lastDrawn = -1;
  let needsDraw = true;

  const load = (i) => new Promise((res) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => { frames[i] = img; ready[i] = 1; needsDraw = true; res(); };
    img.onerror = res;
    img.src = src(i);
  });

  (async () => {
    await load(order[0]);
    // caricamento in parallelo a piccoli gruppi
    const rest = order.slice(1);
    const POOL = 6;
    let k = 0;
    const worker = async () => { while (k < rest.length) await load(rest[k++]); };
    await Promise.all(Array.from({ length: POOL }, worker));
  })();

  const nearestReady = (i) => {
    if (ready[i]) return i;
    for (let d = 1; d < FRAME_COUNT; d++) {
      if (i - d >= 0 && ready[i - d]) return i - d;
      if (i + d < FRAME_COUNT && ready[i + d]) return i + d;
    }
    return -1;
  };

  const drawCover = (c, cx, img) => {
    const cw = c.width, ch = c.height;
    const ir = img.naturalWidth / img.naturalHeight, cr = cw / ch;
    let w, h;
    if (ir > cr) { h = ch; w = h * ir; } else { w = cw; h = w / ir; }
    // su schermi larghi teniamo la parte bassa (la casa) in vista
    const x = (cw - w) / 2;
    const y = (ch - h) * 0.55;
    cx.drawImage(img, x, y, w, h);
  };

  const resize = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const r = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    backdrop.width = 90; backdrop.height = 60;
    needsDraw = true;
  };
  addEventListener('resize', resize);
  resize();

  // progresso: target (dato dall'input) e current (interpolato per fluidità)
  let target = 0;
  let current = 0;
  let interacted = false;
  let lastInput = performance.now();
  const isTouch = matchMedia('(hover: none)').matches;

  const advance = (amount) => {
    target = Math.min(1, target + amount);
    interacted = true;
    lastInput = performance.now();
  };

  // Desktop: ogni movimento del mouse sopra la home fa avanzare la costruzione
  let px = null, py = null;
  hero.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    if (px !== null) {
      const d = Math.hypot(e.clientX - px, e.clientY - py);
      advance(d / (innerWidth * 2.4));
    }
    px = e.clientX; py = e.clientY;
  });
  hero.addEventListener('pointerleave', () => { px = py = null; });

  // Touch: trascinare il dito sull'immagine fa avanzare
  let tx = null, ty = null;
  hero.addEventListener('touchstart', (e) => { const t = e.touches[0]; tx = t.clientX; ty = t.clientY; }, { passive: true });
  hero.addEventListener('touchmove', (e) => {
    const t = e.touches[0];
    if (tx !== null) advance(Math.hypot(t.clientX - tx, t.clientY - ty) / (innerHeight * 1.2));
    tx = t.clientX; ty = t.clientY;
  }, { passive: true });
  hero.addEventListener('touchend', () => { tx = ty = null; }, { passive: true });

  replay.addEventListener('click', () => {
    target = 0; current = 0; interacted = false; lastInput = performance.now();
    replay.hidden = true;
    hint.classList.remove('is-hidden');
  });

  let heroVisible = true;
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([en]) => { heroVisible = en.isIntersecting; }, { threshold: 0 }).observe(hero);
  }

  let prev = performance.now();
  const tick = (now) => {
    const dt = Math.min(64, now - prev); prev = now;

    // Sui dispositivi touch, se nessuno interagisce, l'animazione avanza lentamente da sola
    if (isTouch && !reduceMotion && heroVisible && target < 1 && now - lastInput > 1500) {
      target = Math.min(1, target + dt / 9000);
    }

    const ease = reduceMotion ? 1 : 1 - Math.pow(0.0015, dt / 1000);
    current += (target - current) * ease;
    if (Math.abs(target - current) < 0.0005) current = target;

    const idx = nearestReady(Math.round(current * (FRAME_COUNT - 1)));
    if (heroVisible && idx >= 0 && (idx !== lastDrawn || needsDraw)) {
      const img = frames[idx];
      drawCover(canvas, ctx, img);
      if (getComputedStyle(backdrop).display !== 'none') drawCover(backdrop, bctx, img);
      lastDrawn = idx; needsDraw = false;
    }

    bar.style.transform = `scaleX(${current})`;
    if (interacted && current > 0.04) hint.classList.add('is-hidden');
    if (current >= 0.999 && replay.hidden) replay.hidden = false;

    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})();
