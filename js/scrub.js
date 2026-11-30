/* Studio Zerboni — Home: il video avanza solo muovendo il mouse (o il dito) */
(() => {
  'use strict';

  const FRAME_COUNT = 193;
  // su computer i fotogrammi in alta risoluzione, sul telefono quelli leggeri
  const desktop = window.matchMedia('(min-width: 861px)').matches;
  const dir = desktop ? 'assets/frames-hd' : 'assets/frames';
  const src = (i) => `${dir}/f${String(i + 1).padStart(3, '0')}.webp`;

  const hero = document.getElementById('home');
  const canvas = document.getElementById('scrub');
  const hint = document.getElementById('hint');
  const replay = document.getElementById('replay');
  const bar = document.getElementById('progressBar');
  if (!hero || !canvas) return;
  const ctx = canvas.getContext('2d', { alpha: false });

  /* ---------- caricamento fotogrammi ---------- */
  const frames = new Array(FRAME_COUNT);
  const ready = new Uint8Array(FRAME_COUNT);
  let dirty = true;

  // primo fotogramma, poi una griglia sempre più fitta: l'animazione è usabile subito
  const order = [];
  const seen = new Uint8Array(FRAME_COUNT);
  for (const step of [FRAME_COUNT, 32, 8, 2, 1]) {
    for (let i = 0; i < FRAME_COUNT; i += step) if (!seen[i]) { seen[i] = 1; order.push(i); }
  }
  if (!seen[FRAME_COUNT - 1]) order.push(FRAME_COUNT - 1);

  const load = (i) => new Promise((res) => {
    const img = new Image();
    img.decoding = 'async';
    img.src = src(i);
    const done = () => { frames[i] = img; ready[i] = 1; dirty = true; requestTick(); res(); };
    // decode() prepara l'immagine prima del disegno: niente scatti durante lo scorrimento
    (img.decode ? img.decode() : new Promise((r, j) => { img.onload = r; img.onerror = j; }))
      .then(done, () => (img.complete && img.naturalWidth ? done() : res()));
  });

  (async () => {
    await load(order[0]);
    let k = 1;
    const worker = async () => { while (k < order.length) await load(order[k++]); };
    await Promise.all(Array.from({ length: 6 }, worker));
  })();

  const nearestReady = (i) => {
    if (ready[i]) return i;
    for (let d = 1; d < FRAME_COUNT; d++) {
      if (i - d >= 0 && ready[i - d]) return i - d;
      if (i + d < FRAME_COUNT && ready[i + d]) return i + d;
    }
    return -1;
  };

  /* ---------- disegno ---------- */
  let geom = null;
  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = canvas.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    geom = null; dirty = true; requestTick();
  };
  const cover = (img) => {
    if (geom) return geom;
    const cw = canvas.width, ch = canvas.height;
    const ir = img.naturalWidth / img.naturalHeight, cr = cw / ch;
    let w, h;
    if (ir > cr) { h = ch; w = h * ir; } else { w = cw; h = w / ir; }
    geom = [(cw - w) / 2, (ch - h) * (desktop ? 0.5 : 0.55), w, h];
    return geom;
  };

  // pos è un numero con la virgola: tra due fotogrammi si fa una dissolvenza, così il movimento resta continuo
  let drawnPos = -1;
  const draw = (pos) => {
    const i = Math.floor(pos), f = pos - i;
    const a = nearestReady(i);
    if (a < 0) { dirty = false; return; }
    const g = cover(frames[a]);
    ctx.globalAlpha = 1;
    ctx.drawImage(frames[a], g[0], g[1], g[2], g[3]);
    if (a === i && f > 0.02 && i + 1 < FRAME_COUNT && ready[i + 1]) {
      ctx.globalAlpha = f;
      ctx.drawImage(frames[i + 1], g[0], g[1], g[2], g[3]);
      ctx.globalAlpha = 1;
    }
    drawnPos = pos; dirty = false;
  };

  /* ---------- input: si muove solo se muovi il mouse ---------- */
  let target = 0, current = 0, interacted = false;
  const advance = (amount) => {
    if (amount <= 0) return;
    target = Math.min(1, target + amount);
    interacted = true;
    requestTick();
  };

  let px = null, py = null;
  hero.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    if (px !== null) advance(Math.hypot(e.clientX - px, e.clientY - py) / (window.innerWidth * 6));
    px = e.clientX; py = e.clientY;
  });
  hero.addEventListener('pointerleave', () => { px = py = null; });

  let tx = null, ty = null;
  hero.addEventListener('touchstart', (e) => { const t = e.touches[0]; tx = t.clientX; ty = t.clientY; }, { passive: true });
  hero.addEventListener('touchmove', (e) => {
    const t = e.touches[0];
    if (tx !== null) advance(Math.hypot(t.clientX - tx, t.clientY - ty) / (window.innerWidth * 4));
    tx = t.clientX; ty = t.clientY;
  }, { passive: true });
  hero.addEventListener('touchend', () => { tx = ty = null; }, { passive: true });

  replay.addEventListener('click', () => {
    target = 0; current = 0; interacted = false;
    replay.hidden = true;
    hint.classList.remove('is-hidden');
    dirty = true; requestTick();
  });

  /* ---------- ciclo: gira solo mentre c'è movimento da mostrare ---------- */
  let raf = 0, prev = 0;
  function requestTick() { if (!raf) { prev = performance.now(); raf = requestAnimationFrame(tick); } }
  function tick(now) {
    raf = 0;
    const dt = Math.min(64, now - prev); prev = now;

    // inseguimento breve (circa 1/10 di secondo): fluido, ma si ferma appena fermi il mouse
    current += (target - current) * (1 - Math.exp(-dt / 55));
    if (Math.abs(target - current) < 0.0002) current = target;

    const pos = current * (FRAME_COUNT - 1);
    if (dirty || Math.abs(pos - drawnPos) > 0.004) draw(pos);

    bar.style.transform = `scaleX(${current})`;
    if (interacted && current > 0.02) hint.classList.add('is-hidden');
    if (current >= 0.999 && replay.hidden) replay.hidden = false;

    if (current !== target || dirty) raf = requestAnimationFrame(tick);
  }

  window.addEventListener('resize', resize);
  resize();
})();
