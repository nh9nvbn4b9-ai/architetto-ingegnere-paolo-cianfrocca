/* Studio Zerboni — Progetta la tua casa
   Editor di foto sferiche: visore a 360° a schermo intero, riconoscimento degli
   elementi della stanza con una pressione di 2 secondi, modifica di colore,
   materiale, dimensione e posizione. Tutto avviene nel browser: le foto non
   vengono caricate su nessun server. */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const section = $('#progetta');
  if (!section) return;

  const DEMO_URL = 'assets/progetta/stanza-esempio.jpg';
  const HOLD_MS = 2000;
  const CAM_HEIGHT = 1.5;   // metri: altezza tipica della fotocamera dal pavimento
  const CEIL_ABOVE = 1.2;   // metri: distanza tipica fotocamera-soffitto
  const PI = Math.PI;

  /* =====================================================================
     Tipi di elemento e materiali
     ===================================================================== */
  const TYPES = {
    parete:    { label: 'Parete', surface: 'vertical', movable: false, mats: ['intonaco', 'cemento', 'mattoni', 'pietra', 'doghe', 'righe', 'piastrelle', 'marmo'] },
    pavimento: { label: 'Pavimento', surface: 'floor', movable: false, mats: ['rovere-parquet', 'noce-parquet', 'gres', 'marmo', 'piastrelle', 'cemento', 'resina', 'moquette'] },
    soffitto:  { label: 'Soffitto', surface: 'ceiling', movable: false, mats: ['intonaco', 'doghe', 'cemento'] },
    divano:    { label: 'Divano / poltrona', surface: 'vertical', movable: true, mats: ['tessuto', 'velluto', 'lino', 'boucle', 'pelle'] },
    mobile:    { label: 'Mobile', surface: 'vertical', movable: true, mats: ['rovere', 'noce', 'laccato', 'marmo', 'metallo', 'cemento'] },
    tavolo:    { label: 'Tavolo', surface: 'vertical', movable: true, mats: ['rovere', 'noce', 'laccato', 'marmo', 'metallo', 'cemento'] },
    quadro:    { label: 'Quadro', surface: 'vertical', movable: true, mats: [], image: true },
    tenda:     { label: 'Tenda', surface: 'vertical', movable: true, mats: ['lino', 'velluto', 'tessuto'] },
    tappeto:   { label: 'Tappeto', surface: 'floor', movable: true, mats: ['moquette', 'lino', 'tessuto', 'boucle'] },
    porta:     { label: 'Porta / finestra', surface: 'vertical', movable: false, mats: ['rovere', 'noce', 'laccato', 'metallo'] },
    oggetto:   { label: 'Altro oggetto', surface: 'vertical', movable: true, mats: ['laccato', 'rovere', 'noce', 'metallo', 'marmo', 'tessuto', 'velluto', 'pelle', 'cemento'] },
  };

  const COLORS = [
    ['Bianco caldo', '#efe9df'], ['Grigio perla', '#cfcac2'], ['Tortora', '#a89a88'], ['Sabbia', '#d8c3a0'],
    ['Terracotta', '#b8633f'], ['Ocra', '#c99a3d'], ['Salvia', '#9aa98a'], ['Verde bosco', '#4b5e45'],
    ['Petrolio', '#2f5662'], ['Blu notte', '#27324a'], ['Cielo', '#9fb6c9'], ['Rosa antico', '#c79a94'],
    ['Bordeaux', '#6e2c32'], ['Antracite', '#3b3a39'], ['Nero', '#1c1b1a'], ['Senape', '#b8913a'],
  ];

  /* ---------- rumore procedurale ripetibile (per le texture) ---------- */
  const lattice = (() => { const a = new Float32Array(256 * 256); let s = 1234567; for (let i = 0; i < a.length; i++) { s = (s * 16807) % 2147483647; a[i] = s / 2147483647; } return a; })();
  const vnoise = (x, y, per, off = 0) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const x0 = ((xi % per) + per) % per, x1 = (x0 + 1) % per, y0 = ((yi % per) + per) % per, y1 = (y0 + 1) % per;
    const o = off & 255;
    const a = lattice[((y0 + o) & 255) * 256 + ((x0 + o * 7) & 255)], b = lattice[((y0 + o) & 255) * 256 + ((x1 + o * 7) & 255)];
    const c = lattice[((y1 + o) & 255) * 256 + ((x0 + o * 7) & 255)], d = lattice[((y1 + o) & 255) * 256 + ((x1 + o * 7) & 255)];
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
  const fbm = (u, v, per, oct, off = 0) => {
    let s = 0, amp = 0.5, tot = 0;
    for (let o = 0; o < oct; o++) { const p = per << o; s += amp * vnoise(u * p, v * p, p, off + o * 13); tot += amp; amp *= 0.5; }
    return s / tot;
  };
  const hash = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  const cellular = (u, v, n, off = 0) => { // distanze F1, F2 e id cella, ripetibile
    const x = u * n, y = v * n, xi = Math.floor(x), yi = Math.floor(y);
    let f1 = 9, f2 = 9, id = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const cx = xi + i, cy = yi + j, wx = ((cx % n) + n) % n, wy = ((cy % n) + n) % n;
      const px = cx + hash(wx + off, wy), py = cy + hash(wy + off * 3, wx + 17);
      const d = Math.hypot(px - x, py - y);
      if (d < f1) { f2 = f1; f1 = d; id = wy * n + wx; } else if (d < f2) f2 = d;
    }
    return [f1, f2, id];
  };
  const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };

  const planks = (u, v, rows, base, var_, off) => {
    const r = Math.floor(v * rows), shift = hash(r, off) ;
    const uu = (u + shift) % 1, seg = Math.floor(uu * 2);
    const tone = hash(r * 3 + seg, off + 5) - 0.5;
    const grain = fbm(uu * 0.25, v * rows * 0.25, 4, 3, off) * 0.5 + 0.5 * Math.sin((v * rows - r) * 18 + fbm(uu, v, 8, 3, off) * 8) * 0.5;
    let c = mul3(base, 1 + tone * var_ + (grain - 0.5) * 0.22);
    const fv = v * rows - r, fu = uu * 2 - seg;
    if (fv < 0.035 || fv > 0.965 || fu < 0.006 || fu > 0.994) c = mul3(c, 0.62);
    return c;
  };

  const MATERIALS = {
    'intonaco':       { name: 'Intonaco', tile: 1.2, gen: (u, v) => mul3([0.93, 0.92, 0.89], 0.93 + 0.1 * fbm(u, v, 8, 5) + 0.03 * (vnoise(u * 256, v * 256, 256) - 0.5)) },
    'cemento':        { name: 'Cemento', tile: 1.6, gen: (u, v) => { const n = fbm(u, v, 4, 6, 3), s = fbm(u, v, 32, 2, 9); return mul3([0.6, 0.6, 0.58], 0.78 + 0.42 * n - (s > 0.72 ? 0.12 : 0)); } },
    'mattoni':        { name: 'Mattoni a vista', tile: 1.0, gen: (u, v) => {
      const rows = 14, r = Math.floor(v * rows), uu = (u * 4 + (r % 2) * 0.5) % 4, b = Math.floor(uu);
      const fu = uu - b, fv = v * rows - r;
      if (fu < 0.03 || fv < 0.1) return mul3([0.74, 0.71, 0.66], 0.9 + 0.1 * fbm(u, v, 32, 2));
      const t = hash(r, b) - 0.5;
      return mul3([0.6 + t * 0.12, 0.3 + t * 0.06, 0.21 + t * 0.04], 0.85 + 0.3 * fbm(u, v, 16, 4, r));
    } },
    'pietra':         { name: 'Pietra', tile: 1.4, gen: (u, v) => {
      const [f1, f2, id] = cellular(u, v * 1.0, 6, 3);
      if (f2 - f1 < 0.06) return [0.55, 0.52, 0.47];
      const t = hash(id, 9) - 0.5;
      return mul3([0.78 + t * 0.12, 0.72 + t * 0.1, 0.62 + t * 0.08], 0.82 + 0.3 * fbm(u, v, 16, 4, id));
    } },
    'doghe':          { name: 'Doghe di legno', tile: 1.2, gen: (u, v) => planks(v, u, 7, [0.70, 0.53, 0.36], 0.35, 4) },
    'righe':          { name: 'Carta da parati a righe', tile: 0.8, gen: (u, v) => { const s = Math.floor(u * 12) % 2; return mul3(s ? [0.86, 0.82, 0.74] : [0.76, 0.7, 0.6], 0.96 + 0.06 * fbm(u, v, 32, 2)); } },
    'piastrelle':     { name: 'Piastrelle', tile: 0.6, gen: (u, v) => {
      const fu = (u * 2) % 1, fv = (v * 2) % 1;
      if (fu < 0.025 || fv < 0.025) return [0.72, 0.71, 0.69];
      const t = hash(Math.floor(u * 2), Math.floor(v * 2)) - 0.5;
      return mul3([0.94, 0.94, 0.93], 0.97 + t * 0.05 + 0.03 * fbm(u, v, 8, 3));
    } },
    'marmo':          { name: 'Marmo', tile: 1.6, gen: (u, v) => {
      const t = fbm(u, v, 3, 6, 21);
      const vein = Math.abs(Math.sin((u + v * 0.6) * PI * 4 + t * 9));
      const fine = Math.abs(Math.sin((u * 0.4 - v) * PI * 10 + t * 14));
      let c = mul3([0.94, 0.93, 0.91], 0.97 + 0.05 * fbm(u, v, 16, 3));
      c = mix3(c, [0.55, 0.55, 0.57], (1 - smooth(0, 0.07, vein)) * 0.7);
      return mix3(c, [0.7, 0.7, 0.72], (1 - smooth(0, 0.03, fine)) * 0.35);
    } },
    'rovere-parquet': { name: 'Parquet rovere', tile: 1.4, gen: (u, v) => planks(u, v, 8, [0.74, 0.57, 0.38], 0.3, 1) },
    'noce-parquet':   { name: 'Parquet noce', tile: 1.4, gen: (u, v) => planks(u, v, 8, [0.43, 0.29, 0.19], 0.35, 2) },
    'gres':           { name: 'Gres effetto pietra', tile: 1.2, gen: (u, v) => {
      const fu = (u * 2) % 1, fv = (v * 2) % 1;
      if (fu < 0.008 || fv < 0.008) return [0.5, 0.48, 0.45];
      return mul3([0.66, 0.63, 0.58], 0.85 + 0.3 * fbm(u, v, 6, 6, Math.floor(u * 2) + Math.floor(v * 2) * 2));
    } },
    'resina':         { name: 'Resina', tile: 2.0, gen: (u, v) => mul3([0.8, 0.79, 0.76], 0.96 + 0.07 * fbm(u, v, 3, 4, 7)) },
    'moquette':       { name: 'Moquette', tile: 0.5, gen: (u, v) => mul3([0.56, 0.53, 0.49], 0.82 + 0.3 * vnoise(u * 160, v * 160, 160) + 0.08 * fbm(u, v, 8, 3)) },
    'tessuto':        { name: 'Tessuto', tile: 0.35, gen: (u, v) => { const w = (Math.sin(u * PI * 2 * 64) * Math.sin(v * PI * 2 * 64)) * 0.06; return mul3([0.62, 0.61, 0.58], 0.92 + w + 0.12 * fbm(u, v, 16, 3, 2)); } },
    'velluto':        { name: 'Velluto', tile: 0.8, gen: (u, v) => mul3([0.36, 0.39, 0.52], 0.75 + 0.45 * fbm(u, v, 3, 5, 11)) },
    'lino':           { name: 'Lino', tile: 0.4, gen: (u, v) => { const sl = vnoise(u * 3, v * 90, 90, 4) * 0.5 + vnoise(u * 90, v * 3, 90, 8) * 0.5; return mul3([0.83, 0.79, 0.71], 0.86 + 0.24 * sl); } },
    'boucle':         { name: 'Bouclé', tile: 0.3, gen: (u, v) => { const [f1] = cellular(u, v, 40, 5); return mul3([0.91, 0.89, 0.85], 0.8 + 0.25 * smooth(0.05, 0.45, f1) + 0.05 * fbm(u, v, 8, 2)); } },
    'pelle':          { name: 'Pelle', tile: 0.5, gen: (u, v) => { const [f1, f2] = cellular(u, v, 48, 2); return mul3([0.47, 0.29, 0.18], 0.86 + 0.18 * smooth(0, 0.25, f2 - f1) + 0.12 * fbm(u, v, 4, 4, 3)); } },
    'rovere':         { name: 'Legno di rovere', tile: 1.0, gen: (u, v) => { const t = fbm(u, v, 4, 5, 31); const ring = 0.5 + 0.5 * Math.sin(v * PI * 2 * 18 + t * 10); return mul3([0.72, 0.55, 0.37], 0.86 + 0.2 * ring * 0.6 + 0.08 * t); } },
    'noce':           { name: 'Legno di noce', tile: 1.0, gen: (u, v) => { const t = fbm(u, v, 4, 5, 41); const ring = 0.5 + 0.5 * Math.sin(v * PI * 2 * 14 + t * 12); return mul3([0.42, 0.28, 0.18], 0.82 + 0.28 * ring * 0.6 + 0.1 * t); } },
    'laccato':        { name: 'Laccato opaco', tile: 1.0, gen: (u, v) => mul3([0.92, 0.91, 0.89], 0.98 + 0.03 * fbm(u, v, 4, 3)) },
    'metallo':        { name: 'Metallo spazzolato', tile: 0.6, gen: (u, v) => mul3([0.72, 0.73, 0.74], 0.86 + 0.18 * vnoise(u * 4, v * 220, 220, 6) + 0.06 * fbm(u, v, 4, 3)) },
  };

  const TEX = 512;
  const texCache = new Map();
  const getTexture = (id) => {
    if (texCache.has(id)) return texCache.get(id);
    const m = MATERIALS[id], data = new Uint8ClampedArray(TEX * TEX * 3);
    let sum = 0;
    for (let y = 0; y < TEX; y++) for (let x = 0; x < TEX; x++) {
      const c = m.gen(x / TEX, y / TEX), i = (y * TEX + x) * 3;
      data[i] = c[0] * 255; data[i + 1] = c[1] * 255; data[i + 2] = c[2] * 255;
      sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    }
    // livelli ridotti: le trame lontane si ammorbidiscono invece di sfarfallare
    const levels = [data];
    for (let size = TEX >> 1; size >= 8; size >>= 1) {
      const src = levels[levels.length - 1], ss = size * 2, d = new Uint8ClampedArray(size * size * 3);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) for (let c = 0; c < 3; c++) {
        const a = ((y * 2) * ss + x * 2) * 3 + c;
        d[(y * size + x) * 3 + c] = (src[a] + src[a + 3] + src[a + ss * 3] + src[a + ss * 3 + 3]) / 4;
      }
      levels.push(d);
    }
    const t = { data, levels, meanLum: sum / (TEX * TEX) };
    texCache.set(id, t);
    return t;
  };
  const thumbCache = new Map();
  const materialThumb = (id) => {
    if (thumbCache.has(id)) return thumbCache.get(id);
    const c = document.createElement('canvas'); c.width = c.height = 96;
    const g = c.getContext('2d'), img = g.createImageData(96, 96), t = getTexture(id);
    for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) {
      const s = (Math.floor(y * TEX / 192) * TEX + Math.floor(x * TEX / 192)) * 3, d = (y * 96 + x) * 4;
      img.data[d] = t.data[s]; img.data[d + 1] = t.data[s + 1]; img.data[d + 2] = t.data[s + 2]; img.data[d + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    const url = c.toDataURL('image/png');
    thumbCache.set(id, url);
    return url;
  };

  /* =====================================================================
     Analisi della foto (in un worker): superpixel SLIC che seguono i bordi
     ===================================================================== */
  const WORKER_SRC = `
  self.onmessage = (e) => {
    const { w, h, data, k } = e.data;
    const n = w * h;
    const lin = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const c = i / 255; lin[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
    const f = (t) => t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116;
    const L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const r = lin[data[i * 4]], g = lin[data[i * 4 + 1]], b = lin[data[i * 4 + 2]];
      const x = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047), y = f(r * 0.2126 + g * 0.7152 + b * 0.0722), z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
      L[i] = 116 * y - 16; A[i] = 500 * (x - y); B[i] = 200 * (y - z);
    }
    postMessage({ progress: 0.15 });
    const S = Math.max(4, Math.round(Math.sqrt(n / k)));
    const gx = Math.max(1, Math.round(w / S)), gy = Math.max(1, Math.round(h / S)), nc = gx * gy;
    const cx = new Float32Array(nc), cy = new Float32Array(nc), cl = new Float32Array(nc), ca = new Float32Array(nc), cb = new Float32Array(nc);
    for (let j = 0, c = 0; j < gy; j++) for (let i = 0; i < gx; i++, c++) {
      cx[c] = (i + 0.5) * w / gx; cy[c] = (j + 0.5) * h / gy;
      const p = Math.floor(cy[c]) * w + Math.floor(cx[c]); cl[c] = L[p]; ca[c] = A[p]; cb[c] = B[p];
    }
    let labels = new Int32Array(n).fill(-1);
    const dist = new Float32Array(n);
    const m = 11, inv = (m / S) * (m / S), S2 = 2 * S;
    const sl = new Float64Array(nc), sa = new Float64Array(nc), sb = new Float64Array(nc), sx = new Float64Array(nc), sy = new Float64Array(nc), cnt = new Float64Array(nc);
    for (let it = 0; it < 5; it++) {
      dist.fill(1e30);
      for (let c = 0; c < nc; c++) {
        const ccx = cx[c], ccy = cy[c], rx = Math.round(ccx);
        const y0 = Math.max(0, Math.floor(ccy - S2)), y1 = Math.min(h - 1, Math.ceil(ccy + S2));
        for (let yy = y0; yy <= y1; yy++) {
          const dy = yy - ccy, row = yy * w;
          for (let xo = -S2; xo <= S2; xo++) {
            let xx = rx + xo; if (xx < 0) xx += w; else if (xx >= w) xx -= w;
            const dx = rx + xo - ccx, i = row + xx;
            const dl = L[i] - cl[c], da = A[i] - ca[c], db = B[i] - cb[c];
            const d = dl * dl + da * da + db * db + (dx * dx + dy * dy) * inv;
            if (d < dist[i]) { dist[i] = d; labels[i] = c; }
          }
        }
      }
      sl.fill(0); sa.fill(0); sb.fill(0); sx.fill(0); sy.fill(0); cnt.fill(0);
      for (let i = 0; i < n; i++) {
        const c = labels[i]; if (c < 0) continue;
        const x = i % w; let ddx = x - cx[c]; if (ddx > w / 2) ddx -= w; else if (ddx < -w / 2) ddx += w;
        sl[c] += L[i]; sa[c] += A[i]; sb[c] += B[i]; sx[c] += ddx; sy[c] += (i - x) / w; cnt[c]++;
      }
      for (let c = 0; c < nc; c++) if (cnt[c] > 0) {
        cl[c] = sl[c] / cnt[c]; ca[c] = sa[c] / cnt[c]; cb[c] = sb[c] / cnt[c];
        cx[c] = (cx[c] + sx[c] / cnt[c] + w) % w; cy[c] = sy[c] / cnt[c];
      }
      postMessage({ progress: 0.15 + 0.12 * (it + 1) });
    }
    // connettività: ogni superpixel diventa una zona unica e continua
    const out = new Int32Array(n).fill(-1), q = new Int32Array(n);
    const minSize = Math.max(8, (S * S) >> 2);
    let nl = 0;
    for (let i = 0; i < n; i++) {
      if (out[i] >= 0) continue;
      const lab = labels[i];
      let adj = -1;
      const x = i % w;
      if (x > 0 && out[i - 1] >= 0) adj = out[i - 1]; else if (i >= w && out[i - w] >= 0) adj = out[i - w];
      let qh = 0, qt = 0; q[qt++] = i; out[i] = nl;
      while (qh < qt) {
        const p = q[qh++], px = p % w;
        const nb = [px > 0 ? p - 1 : p + w - 1, px < w - 1 ? p + 1 : p - w + 1, p - w, p + w];
        for (let t = 0; t < 4; t++) { const r = nb[t]; if (r < 0 || r >= n) continue; if (out[r] < 0 && labels[r] === lab) { out[r] = nl; q[qt++] = r; } }
      }
      if (qt < minSize && adj >= 0) { for (let t = 0; t < qt; t++) out[q[t]] = adj; }
      else nl++;
    }
    labels = out;
    postMessage({ progress: 0.85 });
    // statistiche e vicinanze tra zone
    const mL = new Float64Array(nl), mA = new Float64Array(nl), mB = new Float64Array(nl), mY = new Float64Array(nl), cntL = new Int32Array(nl);
    const sinS = new Float64Array(nl), cosS = new Float64Array(nl);
    for (let i = 0; i < n; i++) {
      const c = labels[i], x = i % w, a = (x + 0.5) / w * Math.PI * 2;
      mL[c] += L[i]; mA[c] += A[i]; mB[c] += B[i]; mY[c] += (i - x) / w; cntL[c]++; sinS[c] += Math.sin(a); cosS[c] += Math.cos(a);
    }
    const means = new Float32Array(nl * 3), cyO = new Float32Array(nl), cxO = new Float32Array(nl);
    for (let c = 0; c < nl; c++) {
      means[c * 3] = mL[c] / cntL[c]; means[c * 3 + 1] = mA[c] / cntL[c]; means[c * 3 + 2] = mB[c] / cntL[c];
      cyO[c] = mY[c] / cntL[c];
      let a = Math.atan2(sinS[c], cosS[c]); if (a < 0) a += Math.PI * 2; cxO[c] = a / (Math.PI * 2) * w;
    }
    const edges = new Map();
    const addE = (a, b, i, j) => {
      if (a > b) { const t = a; a = b; b = t; }
      const key = a * nl + b, dl = L[i] - L[j], da = A[i] - A[j], db = B[i] - B[j];
      const d = Math.sqrt(dl * dl + da * da + db * db);
      const e = edges.get(key); if (e) { e[0] += d; e[1]++; } else edges.set(key, [d, 1]);
    };
    // la forza del bordo si misura su 3 pixel: anche i contorni un po' sfumati contano
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = y * w + x, a = labels[i];
      const r = y * w + (x + 1) % w;
      if (labels[r] !== a) addE(a, labels[r], y * w + (x - 1 + w) % w, y * w + (x + 2) % w);
      if (y < h - 1) { const d = i + w; if (labels[d] !== a) addE(a, labels[d], Math.max(0, y - 1) * w + x, Math.min(h - 1, y + 2) * w + x); }
    }
    const deg = new Int32Array(nl + 1);
    for (const key of edges.keys()) { deg[Math.floor(key / nl) + 1]++; deg[key % nl + 1]++; }
    for (let c = 0; c < nl; c++) deg[c + 1] += deg[c];
    const fill = deg.slice(0, nl), adjList = new Int32Array(deg[nl]), adjEdge = new Float32Array(deg[nl]);
    for (const [key, e] of edges) {
      const a = Math.floor(key / nl), b = key % nl, v = e[0] / e[1];
      adjList[fill[a]] = b; adjEdge[fill[a]++] = v; adjList[fill[b]] = a; adjEdge[fill[b]++] = v;
    }
    postMessage({ done: true, labels, nl, means, count: cntL, cy: cyO, cx: cxO, adjStart: deg, adjList, adjEdge },
      [labels.buffer, means.buffer, cntL.buffer, cyO.buffer, cxO.buffer, deg.buffer, adjList.buffer, adjEdge.buffer]);
  };`;

  /* =====================================================================
     Stato delle stanze
     ===================================================================== */
  const rooms = [];
  let room = null;           // stanza aperta
  let nextObjId = 1;

  const lumOf = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

  // adatta qualsiasi foto panoramica al formato sferico 2:1
  function adaptToEquirect(img) {
    const sw = img.naturalWidth || img.width, sh = img.naturalHeight || img.height;
    const maxTex = viewer.maxTex;
    let EW = (sw >= 3000 && maxTex >= 4096) ? 4096 : 2048;
    const EH = EW / 2;
    const c = document.createElement('canvas'); c.width = EW; c.height = EH;
    const g = c.getContext('2d', { willReadFrequently: true });
    const aspect = sw / sh;
    let note = '';
    if (Math.abs(aspect - 2) < 0.06) {
      g.drawImage(img, 0, 0, EW, EH);
    } else if (aspect > 2) {
      // panorama a 360° in orizzontale ma più basso: si completa sopra e sotto
      const h = Math.round(EW / aspect), y = Math.round((EH - h) / 2);
      g.drawImage(img, 0, 0, EW, EH); // base sfumata
      g.filter = 'blur(40px)'; g.drawImage(c, 0, 0); g.filter = 'none';
      g.drawImage(img, 0, 0, sw, Math.max(1, sh * 0.02), 0, 0, EW, y + 2);
      g.drawImage(img, 0, sh * 0.98, sw, Math.max(1, sh * 0.02), 0, y + h - 2, EW, EH - y - h + 2);
      g.filter = 'blur(24px)'; g.drawImage(c, 0, 0, EW, y + 30, 0, 0, EW, y + 30); g.drawImage(c, 0, y + h - 30, EW, EH - y - h + 30, 0, y + h - 30, EW, EH - y - h + 30); g.filter = 'none';
      g.drawImage(img, 0, y, EW, h);
      note = 'La foto copre meno di 180° in verticale: soffitto e pavimento sono stati completati.';
    } else {
      g.drawImage(img, 0, 0, EW, EH);
      note = 'La foto non era in formato 2:1 ed è stata adattata alla sfera: le proporzioni possono risultare leggermente diverse.';
    }
    return { canvas: c, ctx: g, EW, EH, note };
  }

  function createRoom(img, name) {
    const ad = adaptToEquirect(img);
    const { EW, EH } = ad;
    const orig = ad.ctx.getImageData(0, 0, EW, EH);
    const out = new ImageData(new Uint8ClampedArray(orig.data), EW, EH);
    // tabelle trigonometriche per riga e colonna
    const sinLon = new Float32Array(EW), cosLon = new Float32Array(EW), sinLat = new Float32Array(EH), cosLat = new Float32Array(EH);
    for (let x = 0; x < EW; x++) { const lo = (x + 0.5) / EW * 2 * PI - PI; sinLon[x] = Math.sin(lo); cosLon[x] = Math.cos(lo); }
    for (let y = 0; y < EH; y++) { const la = PI / 2 - (y + 0.5) / EH * PI; sinLat[y] = Math.sin(la); cosLat[y] = Math.cos(la); }
    const thumb = document.createElement('canvas'); thumb.width = 480; thumb.height = 240;
    thumb.getContext('2d').drawImage(ad.canvas, 0, 0, 480, 240);
    const r = {
      id: rooms.length + 1, name, EW, EH, SW: EW / 2, SH: EH / 2, orig: orig.data, out, note: ad.note,
      sinLon, cosLon, sinLat, cosLat, thumb: thumb.toDataURL('image/jpeg', 0.8),
      seg: null, segProgress: 0, owner: null, objects: [], undo: [], view: { yaw: 0, pitch: -0.05, fov: 80 },
    };
    rooms.push(r);
    analyse(r, ad.canvas);
    return r;
  }

  function analyse(r, canvas) {
    const c = document.createElement('canvas'); c.width = r.SW; c.height = r.SH;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(canvas, 0, 0, r.SW, r.SH);
    const data = g.getImageData(0, 0, r.SW, r.SH).data;
    let worker;
    try {
      worker = new Worker(URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' })));
    } catch (e) { r.segError = true; ui.status(); return; }
    worker.onmessage = (e) => {
      const m = e.data;
      if (m.progress) { r.segProgress = m.progress; if (r === room) ui.status(); return; }
      if (m.done) {
        r.seg = m; r.segProgress = 1;
        r.owner = new Int32Array(m.nl).fill(-1);
        worker.terminate();
        if (r === room) ui.status();
      }
    };
    worker.onerror = () => { r.segError = true; if (r === room) ui.status(); };
    worker.postMessage({ w: r.SW, h: r.SH, data, k: Math.round(r.SW * r.SH / 380) }, [data.buffer]);
  }

  /* =====================================================================
     Riconoscimento di un elemento dal punto premuto
     ===================================================================== */
  const labDist = (m, a, b) => {
    const dl = m[a * 3] - m[b * 3], da = m[a * 3 + 1] - m[b * 3 + 1], db = m[a * 3 + 2] - m[b * 3 + 2];
    return Math.sqrt(dl * dl + da * da + db * db);
  };

  function grow(r, seed, tol, objId, blocked, plain) {
    const { means, count, adjStart, adjList, adjEdge, nl, cy } = r.seg;
    // fasce di altezza: da una parete non si sale nel soffitto né si scende nel pavimento (e viceversa)
    const latOf = (sp) => 90 - (cy[sp] + 0.5) / r.SH * 180, sLat = latOf(seed);
    const band = sLat > 30 ? [14, 91] : sLat < -30 ? [-91, -10] : [-52, 40];
    // Tg: distanza dal colore del punto premuto (ancorata: la selezione non "scivola" lungo le sfumature)
    // Tl: somiglianza con la zona vicina; Te: forza del bordo tra le due zone
    const Tg = 5 + tol * 0.2, Tl = 2 + tol * 0.12, Te = 4 + tol * 0.12;
    const inSet = new Uint8Array(nl), out = [seed];
    inSet[seed] = 1;
    // colore di riferimento: il punto premuto e le zone subito accanto molto simili
    let rL = means[seed * 3] * count[seed], rA = means[seed * 3 + 1] * count[seed], rB = means[seed * 3 + 2] * count[seed], rN = count[seed];
    for (let k = adjStart[seed]; k < adjStart[seed + 1]; k++) {
      const nb = adjList[k];
      if (labDist(means, nb, seed) < 4) { rL += means[nb * 3] * count[nb]; rA += means[nb * 3 + 1] * count[nb]; rB += means[nb * 3 + 2] * count[nb]; rN += count[nb]; }
    }
    const mL = rL / rN, mA = rA / rN, mB = rB / rN;
    let sN = count[seed];
    const total = r.SW * r.SH;
    const queue = [seed];
    let qh = 0;
    while (qh < queue.length) {
      const c = queue[qh++];
      for (let k = adjStart[c]; k < adjStart[c + 1]; k++) {
        const nb = adjList[k];
        if (inSet[nb]) continue;
        const ow = r.owner[nb];
        if (ow >= 0 && ow !== objId) continue;
        if (blocked && blocked.has(nb)) continue;
        const la = latOf(nb); if (la < band[0] || la > band[1]) continue;
        const dl = (means[nb * 3] - mL) * 0.6, da = means[nb * 3 + 1] - mA, db = means[nb * 3 + 2] - mB;
        if (Math.sqrt(dl * dl + da * da + db * db) > Tg) continue;
        if (adjEdge[k] > Te || labDist(means, nb, c) > Tl) continue;
        inSet[nb] = 1; out.push(nb); queue.push(nb);
        sN += count[nb];
        if (sN > total * 0.35) return out;
      }
    }
    if (plain) return out;
    // elemento piccolo dentro un'unica superficie (es. quadro sulla parete): si prende tutto ciò che la superficie racchiude
    if (sN < total * 0.015) {
      const enc = enclosedBy(r, inSet, out, objId);
      if (enc) { for (const c of enc) if (!inSet[c]) { inSet[c] = 1; out.push(c); } }
    }
    // elementi piccoli: si aggiungono le parti racchiuse (cuscini, la tela dentro una cornice…)
    if (out.reduce((a, c) => a + count[c], 0) < total * 0.03) fillEnclosed(r, inSet, out, objId);
    return out;
  }

  function enclosedBy(r, inSet, region, objId) {
    const { adjStart, adjList, count, nl } = r.seg;
    const total = r.SW * r.SH, cur = region.slice(), inCur = Uint8Array.from(inSet);
    let curN = cur.reduce((acc, c) => acc + count[c], 0);
    for (let level = 0; level < 20 && curN < total * 0.03; level++) {
      // la zona che circonda di più l'elemento
      const links = new Map();
      for (const c of cur) for (let k = adjStart[c]; k < adjStart[c + 1]; k++) { const nb = adjList[k]; if (!inCur[nb]) links.set(nb, (links.get(nb) || 0) + 1); }
      let best = -1, bestN = 0;
      for (const [nb, n] of links) if (n > bestN) { best = nb; bestN = n; }
      if (best < 0) return null;
      // se intorno c'è un elemento già modificato (es. la parete), è lui la superficie che racchiude
      const bo = r.owner[best];
      const around = bo >= 0 && bo !== objId ? (r.objects.find((x) => x.id === bo) || { sps: [] }).sps : grow(r, best, 45, -999, null, true);
      let aroundN = 0; for (const c of around) aroundN += count[c];
      if (aroundN < total * 0.012) {
        // anche la zona intorno è piccola: fa parte dello stesso elemento (es. la tela intorno a una macchia di colore)
        for (const c of around) if (!inCur[c] && (r.owner[c] < 0 || r.owner[c] === objId)) { inCur[c] = 1; cur.push(c); curN += count[c]; }
        continue;
      }
      // zona chiusa dentro la superficie che circonda l'elemento
      const inAround = new Uint8Array(nl); for (const c of around) inAround[c] = 1;
      const seen = new Uint8Array(nl), comp = [], q = [];
      for (const c of cur) { seen[c] = 1; q.push(c); comp.push(c); }
      let size = 0, qh = 0; const limit = total * 0.03;
      while (qh < q.length) {
        const c = q[qh++]; size += count[c];
        if (size > limit) return null;
        for (let k = adjStart[c]; k < adjStart[c + 1]; k++) {
          const nb = adjList[k];
          if (seen[nb] || inAround[nb]) continue;
          if (r.owner[nb] >= 0 && r.owner[nb] !== objId) continue;
          seen[nb] = 1; q.push(nb); comp.push(nb);
        }
      }
      return aroundN > size * 2 ? comp : null;
    }
    return null;
  }

  function fillEnclosed(r, inSet, out, objId) {
    const { adjStart, adjList, cy, count, nl } = r.seg;
    // candidati: zone vicine al bordo dell'elemento; si esplorano le zone esterne
    // e se un gruppo resta chiuso dentro l'elemento (piccolo, senza uscita) lo si aggiunge
    const seen = new Uint8Array(nl), limit = r.SW * r.SH * 0.02;
    for (const s0 of out.slice()) {
      for (let k = adjStart[s0]; k < adjStart[s0 + 1]; k++) {
        const start = adjList[k];
        if (inSet[start] || seen[start]) continue;
        const comp = [start], q = [start]; seen[start] = 1;
        let size = count[start], open = false, qh = 0;
        while (qh < q.length && !open) {
          const c = q[qh++];
          for (let j = adjStart[c]; j < adjStart[c + 1]; j++) {
            const nb = adjList[j];
            if (inSet[nb] || seen[nb]) continue;
            if (r.owner[nb] >= 0 && r.owner[nb] !== objId) { open = true; break; }
            seen[nb] = 1; comp.push(nb); q.push(nb); size += count[nb];
            if (size > limit) { open = true; break; }
          }
        }
        if (!open) for (const c of comp) { inSet[c] = 1; out.push(c); }
      }
    }
  }

  // forma dell'elemento in coordinate sferiche: serve a indovinare cos'è
  function shapeStats(r, sps) {
    const { cx, cy, count } = r.seg;
    let n = 0, topY = 1e9, botY = -1e9, sinS = 0, cosS = 0;
    for (const s of sps) { n += count[s]; const a = cx[s] / r.SW * 2 * PI; sinS += Math.sin(a) * count[s]; cosS += Math.cos(a) * count[s]; }
    let cAng = Math.atan2(sinS, cosS); if (cAng < 0) cAng += 2 * PI;
    const cX = cAng / (2 * PI) * r.SW;
    // estensione reale scandendo i pixel delle zone
    const labels = r.seg.labels, set = new Uint8Array(r.seg.nl);
    for (const s of sps) set[s] = 1;
    let minDx = 1e9, maxDx = -1e9, sumY = 0;
    const lowest = new Float32Array(r.SW).fill(-1), highest = new Float32Array(r.SW).fill(-1);
    for (let y = 0; y < r.SH; y++) {
      const row = y * r.SW;
      for (let x = 0; x < r.SW; x++) {
        if (!set[labels[row + x]]) continue;
        let dx = x - cX; if (dx > r.SW / 2) dx -= r.SW; else if (dx < -r.SW / 2) dx += r.SW;
        if (dx < minDx) minDx = dx; if (dx > maxDx) maxDx = dx;
        if (y < topY) topY = y; if (y > botY) botY = y;
        lowest[x] = y; if (highest[x] < 0) highest[x] = y; sumY += y;
      }
    }
    const latOf = (y) => (90 - (y + 0.5) / r.SH * 180);
    const top = latOf(topY), bottom = latOf(botY), centre = latOf(sumY / n);
    const lonSpan = (maxDx - minDx) / r.SW * 360;
    const bboxPx = (maxDx - minDx + 1) * (botY - topY + 1);
    // la parte più bassa del bordo inferiore indica il punto più vicino alla fotocamera
    let bestX = Math.round(cX), bestY = -1;
    for (let x = 0; x < r.SW; x++) if (lowest[x] > bestY) { bestY = lowest[x]; bestX = x; }
    let sumL = 0; for (const s of sps) sumL += r.seg.means[s * 3] * count[s];
    return { lowest, highest, meanL: sumL / n, n, top, bottom, centre, lonSpan, fill: n / bboxPx, cX, nearX: bestX, nearLat: latOf(bestY), frac: n / (r.SW * r.SH) };
  }

  function guessType(st) {
    if (st.centre < -38 && st.bottom < -60) return 'pavimento';
    if (st.centre > 38 && st.top > 60) return 'soffitto';
    if (st.top - st.bottom > 40 && st.lonSpan > 30) return 'parete';
    if (st.bottom > -14 && st.top > 0 && st.fill > 0.72 && st.lonSpan < 60 && st.top < 50) return st.meanL > 84 ? 'porta' : 'quadro';
    if (st.bottom < -14 && st.top < -24) return st.frac < 0.03 ? 'tavolo' : 'tappeto';
    if (st.bottom < -14 && st.top < 8 && st.lonSpan > 22) return 'divano';
    if (st.bottom < -14 && st.top < 8) return 'mobile';
    return 'oggetto';
  }

  /* =====================================================================
     Oggetti e composizione dell'immagine modificata
     ===================================================================== */
  const defaultEdits = () => ({ color: null, material: null, matScale: 1, bright: 1, scale: 1, dx: 0, dy: 0, removed: false, image: null });
  const hasEdits = (o) => { const e = o.edits, d = defaultEdits(); return Object.keys(d).some((k) => e[k] !== d[k]); };

  function makeObject(r, seed, tol, sam) {
    const o = { id: nextObjId++, seed, tol, add: new Set(), rem: new Set(), sps: [], type: 'oggetto', edits: defaultEdits(), sam: null };
    r.objects.push(o);
    const g = grow(r, seed, tol, o.id, o.rem);
    const gType = guessType(shapeStats(r, g));
    // pareti, pavimento e soffitto escono dall'inquadratura: per loro vale l'analisi della foto intera;
    // per gli oggetti (comodino, divano, quadro…) vale il riconoscimento intelligente
    if (sam && sam.levels.length && !['parete', 'pavimento', 'soffitto'].includes(gType)) o.sam = sam;
    setObjectSps(r, o, o.sam ? baseSps(r, o) : g);
    o.stats = shapeStats(r, o.sps);
    o.type = guessType(o.stats);
    refreshGeometry(r, o);
    return o;
  }

  // zone di partenza dell'elemento: livello scelto del riconoscimento intelligente, oppure crescita dal punto premuto
  function baseSps(r, o) {
    if (!o.sam) return grow(r, o.seed, o.tol, o.id, o.rem);
    const list = o.sam.levels[o.sam.idx].filter((sp) => !o.rem.has(sp));
    const inSet = new Uint8Array(r.seg.nl); for (const sp of list) inSet[sp] = 1;
    if (!inSet[o.seed] && !o.rem.has(o.seed)) { inSet[o.seed] = 1; list.push(o.seed); }
    fillEnclosed(r, inSet, list, o.id); // maniglie, pomelli, piccoli dettagli dentro l'oggetto
    return list;
  }

  function setObjectSps(r, o, list) {
    for (const s of o.sps) if (r.owner[s] === o.id) r.owner[s] = -1;
    const set = new Set(list);
    for (const s of o.add) set.add(s);
    for (const s of o.rem) set.delete(s);
    o.sps = [...set].filter((s) => r.owner[s] < 0 || r.owner[s] === o.id);
    for (const s of o.sps) r.owner[s] = o.id;
    o.mask = null; o.hole = null;
  }

  function refreshGeometry(r, o) {
    o.stats = shapeStats(r, o.sps);
    const st = o.stats;
    // stima di partenza: piano rivolto verso il punto più vicino dell'elemento
    o.planeLon = ((st.nearX + 0.5) / r.SW) * 2 * PI - PI;
    const lat = Math.min(-3, st.nearLat) * PI / 180;
    o.planeD = Math.min(8, Math.max(0.6, CAM_HEIGHT / Math.tan(-lat)));
    // stima migliore: la linea pavimento-parete (e per le pareti anche quella del soffitto)
    // segue f(θ) = cos(θ - θn) / D; i mobili davanti possono solo abbassarla, quindi si adatta l'inviluppo superiore
    const th = [], f = [];
    for (let x = 0; x < r.SW; x++) {
      if (st.lowest[x] < 0) continue;
      const t = (x + 0.5) / r.SW * 2 * PI - PI;
      const lb = (90 - (st.lowest[x] + 0.5) / r.SH * 180) * PI / 180;
      if (lb < -0.035) { th.push(t); f.push(Math.tan(-lb) / CAM_HEIGHT); }
      if (o.type === 'parete') {
        const lt = (90 - (st.highest[x] + 0.5) / r.SH * 180) * PI / 180;
        if (lt > 0.035) { th.push(t); f.push(Math.tan(lt) / CEIL_ABOVE); }
      }
    }
    if (th.length < 8 || !TYPES[o.type] || TYPES[o.type].surface !== 'vertical') return;
    let keep = th.map(() => true), A = 0, B = 0;
    for (let it = 0; it < 4; it++) {
      let cc = 0, ss = 0, cs = 0, fc = 0, fs = 0;
      for (let i = 0; i < th.length; i++) { if (!keep[i]) continue; const c = Math.cos(th[i]), sn = Math.sin(th[i]); cc += c * c; ss += sn * sn; cs += c * sn; fc += f[i] * c; fs += f[i] * sn; }
      const det = cc * ss - cs * cs; if (Math.abs(det) < 1e-9) return;
      A = (fc * ss - fs * cs) / det; B = (fs * cc - fc * cs) / det;
      for (let i = 0; i < th.length; i++) { const fit = A * Math.cos(th[i]) + B * Math.sin(th[i]); keep[i] = f[i] - fit > -0.12 * Math.abs(fit); }
    }
    const inv = Math.hypot(A, B);
    if (!(inv > 0.08 && inv < 3)) return;
    o.planeLon = Math.atan2(B, A);
    o.planeD = 1 / inv;
  }

  // maschera a piena risoluzione, con bordi ammorbiditi
  function buildMask(r, o) {
    const { labels } = r.seg, SW = r.SW, EW = r.EW, EH = r.EH;
    const own = r.owner, id = o.id;
    let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1, touchL = false, touchR = false;
    for (let y = 0; y < r.SH; y++) for (let x = 0; x < SW; x++) {
      if (own[labels[y * SW + x]] !== id) continue;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x === 0) touchL = true; if (x === SW - 1) touchR = true;
    }
    if (x1 < 0) { o.mask = { x0: 0, y0: 0, w: 0, h: 0, a: new Uint8Array(0) }; return o.mask; }
    if (touchL && touchR) { x0 = 0; x1 = SW - 1; }
    const bx = Math.max(0, x0 * 2 - 2), by = Math.max(0, y0 * 2 - 2), bx1 = Math.min(EW, x1 * 2 + 4), by1 = Math.min(EH, y1 * 2 + 4);
    const w = bx1 - bx, h = by1 - by, a = new Uint8Array(w * h), tmp = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) tmp[y * w + x] = own[labels[((by + y) >> 1) * SW + ((bx + x) >> 1)]] === id ? 255 : 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let s = 0, c = 0;
      for (let j = -1; j <= 1; j++) { const yy = y + j; if (yy < 0 || yy >= h) continue; for (let i = -1; i <= 1; i++) { const xx = x + i; if (xx < 0 || xx >= w) continue; s += tmp[yy * w + xx]; c++; } }
      a[y * w + x] = s / c;
    }
    let sumL = 0, n = 0;
    const O = r.orig;
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
      if (a[y * w + x] < 200) continue;
      const p = ((by + y) * EW + bx + x) * 4; sumL += lumOf(O[p], O[p + 1], O[p + 2]); n++;
    }
    let bot = by;
    for (let y = h - 1; y >= 0 && bot === by; y--) for (let x = 0; x < w; x++) if (a[y * w + x] > 128) { bot = by + y; break; }
    let sx = 0, sc = 0;
    for (let x = 0; x < w; x++) for (let y = 0; y < h; y += 3) if (a[y * w + x] > 128) { sx += x; sc++; }
    o.mask = { x0: bx, y0: by, w, h, a, meanLum: Math.max(8, n ? sumL / n : 128), ax: bx + (sc ? sx / sc : w / 2), ay: bot };
    return o.mask;
  }

  // riempie il posto lasciato libero da un elemento spostato o eliminato.
  // Ogni pixel ricorda da quale superficie proviene: se quella superficie ha un nuovo
  // materiale (mattoni, marmo…), il materiale viene ridisegnato anche qui.
  function buildHole(r, o) {
    const m = o.mask || buildMask(r, o);
    // il buco è un po' più grande dell'oggetto, soprattutto in basso: piedini e ombra sul pavimento
    const dil = Math.max(4, Math.round(Math.min(m.w, m.h) * 0.05)), down = Math.round(m.h * 0.12) + dil;
    const pad = down + 4, EW = r.EW, EH = r.EH, O = r.orig, L = r.seg.labels, SW = r.SW;
    const x0 = Math.max(0, m.x0 - pad), y0 = Math.max(0, m.y0 - pad), x1 = Math.min(EW, m.x0 + m.w + pad), y1 = Math.min(EH, m.y0 + m.h + pad);
    const w = x1 - x0, h = y1 - y0, n = w * h;
    const px = new Uint8ClampedArray(n * 4), inHole = new Uint8Array(n), known = new Uint8Array(n), usable = new Uint8Array(n);
    const srcX = new Int32Array(n).fill(-1), srcY = new Int32Array(n).fill(-1);
    const movable = new Map(r.objects.map((q) => [q.id, q !== o && TYPES[q.type].movable]));
    // maschera allargata: prima in orizzontale, poi in verticale (più verso il basso)
    const base = new Uint8Array(n), horiz = new Uint8Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const mx = x0 + x - m.x0, my = y0 + y - m.y0;
      base[y * w + x] = mx >= 0 && my >= 0 && mx < m.w && my < m.h && m.a[my * m.w + mx] > 20 ? 1 : 0;
    }
    for (let y = 0; y < h; y++) { let last = -1e9; for (let x = 0; x < w; x++) { if (base[y * w + x]) last = x; if (x - last <= dil) horiz[y * w + x] = 1; }
      last = 1e9; for (let x = w - 1; x >= 0; x--) { if (base[y * w + x]) last = x; if (last - x <= dil) horiz[y * w + x] = 1; } }
    for (let x = 0; x < w; x++) { let last = -1e9; for (let y = 0; y < h; y++) { if (horiz[y * w + x]) last = y; if (y - last <= down) inHole[y * w + x] = 1; }
      last = 1e9; for (let y = h - 1; y >= 0; y--) { if (horiz[y * w + x]) last = y; if (last - y <= dil) inHole[y * w + x] = 1; } }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const gx = x0 + x, gy = y0 + y, i = y * w + x, sP = (gy * EW + gx) * 4, d = i * 4;
      const hole = inHole[i] === 1;
      px[d] = O[sP]; px[d + 1] = O[sP + 1]; px[d + 2] = O[sP + 2]; px[d + 3] = 255;
      known[i] = hole ? 0 : 1;
      // i pixel di altri oggetti mobili (es. il divano accanto al tavolino) non si usano come sorgente
      const ow = r.owner[L[(gy >> 1) * SW + (gx >> 1)]];
      usable[i] = hole ? 0 : (ow >= 0 && movable.get(ow) ? 0 : 1);
      if (usable[i]) { srcX[i] = gx; srcY[i] = gy; }
    }
    let remaining = 0; for (let i = 0; i < n; i++) if (!known[i]) remaining++;
    const R = 3;
    let guard = 0;
    while (remaining > 0 && guard++ < 6000) {
      const front = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const i = y * w + x; if (known[i]) continue;
        if ((x > 0 && usable[i - 1]) || (x < w - 1 && usable[i + 1]) || (y > 0 && usable[i - w]) || (y < h - 1 && usable[i + w])) front.push(i);
      }
      if (!front.length) {
        // nessuna sorgente utile vicino: si accettano anche i pixel degli altri oggetti
        for (let i = 0; i < n; i++) if (known[i] && !usable[i]) { usable[i] = 1; srcX[i] = x0 + (i % w); srcY[i] = y0 + Math.floor(i / w); }
        continue;
      }
      const vals = new Float32Array(front.length * 3), src = new Int32Array(front.length);
      front.forEach((i, k) => {
        const x = i % w, y = (i - x) / w;
        let s0 = 0, s1 = 0, s2 = 0, c = 0, best = -1, bd = 1e9;
        for (let j = -R; j <= R; j++) { const yy = y + j; if (yy < 0 || yy >= h) continue; for (let t = -R; t <= R; t++) { const xx = x + t; if (xx < 0 || xx >= w) continue; const q = yy * w + xx; if (!usable[q]) continue; const d = q * 4; s0 += px[d]; s1 += px[d + 1]; s2 += px[d + 2]; c++; const dd = j * j + t * t; if (dd < bd) { bd = dd; best = q; } } }
        vals[k * 3] = s0 / c; vals[k * 3 + 1] = s1 / c; vals[k * 3 + 2] = s2 / c; src[k] = best;
      });
      front.forEach((i, k) => {
        const nz = (((i * 2654435761) >>> 0) % 1000 / 1000 - 0.5) * 4, d = i * 4;
        px[d] = vals[k * 3] + nz; px[d + 1] = vals[k * 3 + 1] + nz; px[d + 2] = vals[k * 3 + 2] + nz;
        known[i] = 1; usable[i] = 1;
        const b = src[k]; if (b >= 0) { srcX[i] = srcX[b]; srcY[i] = srcY[b]; }
      });
      remaining -= front.length;
    }
    o.hole = { x0, y0, w, h, px, inHole, srcX, srcY };
    requestInpaint(r, o);
    return o.hole;
  }

  // coordinate della trama sul piano reale (pavimento, soffitto o parete)
  function surfaceUV(r, o, x, y, outUV) {
    const cl = r.cosLat[y], dx = cl * r.sinLon[x], dy = r.sinLat[y], dz = -cl * r.cosLon[x];
    const surf = TYPES[o.type].surface;
    if (surf === 'floor' && dy < -0.02) { const t = -CAM_HEIGHT / dy; outUV[0] = dx * t; outUV[1] = dz * t; outUV[2] = t / Math.max(0.12, -dy); return; }
    if (surf === 'ceiling' && dy > 0.02) { const t = CEIL_ABOVE / dy; outUV[0] = dx * t; outUV[1] = dz * t; outUV[2] = t / Math.max(0.12, dy); return; }
    // piano verticale con normale n = (sin θ, 0, -cos θ) e tangente T = (cos θ, 0, sin θ)
    const sn = Math.sin(o.planeLon), cn = Math.cos(o.planeLon);
    const dn = Math.max(0.08, dx * sn - dz * cn), t = o.planeD / dn;
    outUV[0] = (dx * cn + dz * sn) * t;
    outUV[1] = -dy * t;
    outUV[2] = t / Math.max(0.12, dn);
  }

  const uv = [0, 0, 1];
  const hexRGB = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

  // colore finale di un punto dell'elemento (x, y nella posizione originale)
  function shade(r, o, x, y, res, base) {
    const e = o.edits, O = r.orig, p = (y * r.EW + x) * 4;
    let R = base ? base[0] : O[p], G = base ? base[1] : O[p + 1], B = base ? base[2] : O[p + 2];
    const m = o.mask;
    if (e.image) {
      const img = e.image;
      surfaceUV(r, o, x, y, uv);
      const u = (uv[0] - img.u0) / (img.u1 - img.u0), v = (uv[1] - img.v0) / (img.v1 - img.v0);
      const ix = Math.min(img.w - 1, Math.max(0, Math.floor(u * img.w))), iy = Math.min(img.h - 1, Math.max(0, Math.floor(v * img.h)));
      const q = (iy * img.w + ix) * 4;
      const s = Math.min(1.25, Math.max(0.6, lumOf(R, G, B) / m.meanLum)) * 0.25 + 0.75;
      R = img.data[q] * s; G = img.data[q + 1] * s; B = img.data[q + 2] * s;
    } else if (e.material || e.color) {
      const s = Math.min(1.7, Math.max(0.28, lumOf(R, G, B) / m.meanLum));
      let cr, cg, cb;
      if (e.material) {
        const t = getTexture(e.material), tile = MATERIALS[e.material].tile * e.matScale;
        surfaceUV(r, o, x, y, uv);
        let u = uv[0] / tile, v = uv[1] / tile; u -= Math.floor(u); v -= Math.floor(v);
        // quanti texel finiscono in un pixel della foto: si sceglie il livello adatto
        const texels = uv[2] * (2 * PI / r.EW) / tile * TEX;
        const lvl = Math.min(t.levels.length - 1, Math.max(0, Math.floor(Math.log2(Math.max(1, texels)))));
        const S = TEX >> lvl, L = t.levels[lvl];
        const q = ((Math.floor(v * S) & (S - 1)) * S + (Math.floor(u * S) & (S - 1))) * 3;
        cr = L[q]; cg = L[q + 1]; cb = L[q + 2];
        if (e.color) { const c = e.colorRGB, k = lumOf(cr, cg, cb) / t.meanLum; cr = c[0] * k; cg = c[1] * k; cb = c[2] * k; }
      } else { const c = e.colorRGB; cr = c[0]; cg = c[1]; cb = c[2]; }
      R = cr * s * 0.93 + R * 0.07; G = cg * s * 0.93 + G * 0.07; B = cb * s * 0.93 + B * 0.07;
    }
    if (e.bright !== 1) { R *= e.bright; G *= e.bright; B *= e.bright; }
    res[0] = R; res[1] = G; res[2] = B;
  }

  const tmpC = [0, 0, 0];
  const objRect = (r, o) => {
    const m = o.mask || buildMask(r, o), e = o.edits;
    if (!m.w) return null;
    if (e.scale === 1 && !e.dx && !e.dy) return { x0: m.x0, y0: m.y0, x1: m.x0 + m.w, y1: m.y0 + m.h };
    const s = e.scale;
    const X0 = m.ax + (m.x0 - m.ax) * s + e.dx, X1 = m.ax + (m.x0 + m.w - m.ax) * s + e.dx;
    const Y0 = m.ay + (m.y0 - m.ay) * s + e.dy, Y1 = m.ay + (m.y0 + m.h - m.ay) * s + e.dy;
    return { x0: Math.floor(X0) - 1, y0: Math.floor(Y0) - 1, x1: Math.ceil(X1) + 1, y1: Math.ceil(Y1) + 1 };
  };
  const unionRect = (a, b) => !a ? b : !b ? a : { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
  const clipRect = (r, a) => a && { x0: Math.max(0, a.x0), y0: Math.max(0, a.y0), x1: Math.min(r.EW, a.x1), y1: Math.min(r.EH, a.y1) };
  const footprint = (r, o) => { const m = o.mask || buildMask(r, o); if (!m.w) return null; return { x0: m.x0 - 12, y0: m.y0 - 12, x1: m.x0 + m.w + 12, y1: m.y0 + m.h + 12 }; };
  const affected = (r, o) => unionRect(footprint(r, o), objRect(r, o));

  // i buchi riempiti copiando da una superficie modificata (parete, pavimento…) ne prendono il materiale
  const baseC = [0, 0, 0];
  function adoptHoles(r, o, rect, D) {
    const L = r.seg.labels, SW = r.SW, EW = r.EW;
    for (const q of r.objects) {
      if (q === o || !q.hole || !(q.edits.removed || q.edits.scale !== 1 || q.edits.dx || q.edits.dy)) continue;
      const hl = q.hole;
      const xa = Math.max(rect.x0, hl.x0), xb = Math.min(rect.x1, hl.x0 + hl.w), ya = Math.max(rect.y0, hl.y0), yb = Math.min(rect.y1, hl.y0 + hl.h);
      for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) {
        const i = (y - hl.y0) * hl.w + (x - hl.x0);
        if (!hl.inHole[i] || hl.srcX[i] < 0) continue;
        if (r.owner[L[(hl.srcY[i] >> 1) * SW + (hl.srcX[i] >> 1)]] !== o.id) continue;
        const d = (y * EW + x) * 4;
        baseC[0] = D[d]; baseC[1] = D[d + 1]; baseC[2] = D[d + 2];
        shade(r, o, x, y, tmpC, baseC);
        D[d] = tmpC[0]; D[d + 1] = tmpC[1]; D[d + 2] = tmpC[2];
      }
    }
  }

  // ricompone solo il rettangolo cambiato e lo invia al visore
  function composite(r, rect) {
    rect = clipRect(r, rect);
    if (!rect || rect.x1 <= rect.x0 || rect.y1 <= rect.y0) return;
    r.version = (r.version || 0) + 1;
    const { EW } = r, O = r.orig, D = r.out.data;
    for (let y = rect.y0; y < rect.y1; y++) { const a = (y * EW + rect.x0) * 4, b = (y * EW + rect.x1) * 4; D.set(O.subarray(a, b), a); }
    const moved = (o) => o.edits.removed || o.edits.scale !== 1 || o.edits.dx || o.edits.dy;
    // 1. buchi lasciati dagli elementi spostati o eliminati
    for (const o of r.objects) {
      if (!moved(o)) continue;
      const hl = o.hole || buildHole(r, o);
      const xa = Math.max(rect.x0, hl.x0), xb = Math.min(rect.x1, hl.x0 + hl.w), ya = Math.max(rect.y0, hl.y0), yb = Math.min(rect.y1, hl.y0 + hl.h);
      for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) {
        const i = (y - hl.y0) * hl.w + (x - hl.x0); if (!hl.inHole[i]) continue;
        const s = i * 4, d = (y * EW + x) * 4; D[d] = hl.px[s]; D[d + 1] = hl.px[s + 1]; D[d + 2] = hl.px[s + 2];
      }
    }
    // 2. elementi modificati: prima quelli al loro posto, poi quelli spostati (che stanno sopra)
    const order = r.objects.filter((o) => !moved(o)).concat(r.objects.filter((o) => moved(o)));
    for (const o of order) {
      const e = o.edits;
      if (e.removed || !hasEdits(o)) continue;
      const m = o.mask || buildMask(r, o); if (!m.w) continue;
      const dst = objRect(r, o);
      const xa = Math.max(rect.x0, dst.x0), xb = Math.min(rect.x1, dst.x1), ya = Math.max(rect.y0, dst.y0), yb = Math.min(rect.y1, dst.y1);
      const s = e.scale, ident = s === 1 && !e.dx && !e.dy;
      if (ident) adoptHoles(r, o, rect, D);
      for (let y = ya; y < yb; y++) for (let x = xa; x < xb; x++) {
        let sx = x, sy = y;
        if (!ident) { sx = Math.round(m.ax + (x - e.dx - m.ax) / s); sy = Math.round(m.ay + (y - e.dy - m.ay) / s); }
        const mx = sx - m.x0, my = sy - m.y0;
        if (mx < 0 || my < 0 || mx >= m.w || my >= m.h) continue;
        const al = m.a[my * m.w + mx]; if (!al) continue;
        shade(r, o, sx, sy, tmpC);
        const d = (y * EW + x) * 4, k = al / 255;
        D[d] += (tmpC[0] - D[d]) * k; D[d + 1] += (tmpC[1] - D[d + 1]) * k; D[d + 2] += (tmpC[2] - D[d + 2]) * k;
      }
    }
    viewer.uploadRect(r, rect);
  }

  /* =====================================================================
     Visore a 360° (WebGL)
     ===================================================================== */
  const viewer = (() => {
    const v = { maxTex: 4096 };
    let gl, prog, panoTex, selTex, canvas, U = {}, needs = true, raf = 0, start = performance.now();
    const VS = 'attribute vec2 p;varying vec2 q;void main(){q=p;gl_Position=vec4(p,0.,1.);}';
    const FS = `precision highp float;varying vec2 q;uniform sampler2D pano,sel;uniform float yaw,pitch,th,asp,time,hasSel;uniform vec2 st;
      const float PI=3.14159265;
      void main(){
        vec3 d=normalize(vec3(q.x*th*asp,q.y*th,-1.));
        float cp=cos(pitch),sp=sin(pitch);d=vec3(d.x,d.y*cp-d.z*sp,d.y*sp+d.z*cp);
        float cy=cos(yaw),sy=sin(yaw);d=vec3(d.x*cy-d.z*sy,d.y,d.x*sy+d.z*cy);
        float lon=atan(d.x,-d.z),lat=asin(clamp(d.y,-1.,1.));
        vec2 uv=vec2(lon/(2.*PI)+.5,.5-lat/PI);
        vec3 c=texture2D(pano,uv).rgb;
        if(hasSel>.5){
          float m=texture2D(sel,uv).r;
          float e=abs(texture2D(sel,uv+vec2(st.x*1.5,0.)).r-m)+abs(texture2D(sel,uv-vec2(st.x*1.5,0.)).r-m)+abs(texture2D(sel,uv+vec2(0.,st.y*1.5)).r-m)+abs(texture2D(sel,uv-vec2(0.,st.y*1.5)).r-m);
          vec3 acc=vec3(.84,.72,.56);
          float pulse=.5+.5*sin(time*3.);
          c=mix(c,acc,m*(.16+.10*pulse));
          c=mix(c,vec3(1.,.93,.8),clamp(e*1.6,0.,1.)*(.75+.25*pulse));
        }
        gl_FragColor=vec4(c,1.);
      }`;
    v.init = (cv) => {
      canvas = cv;
      gl = cv.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: true }) || cv.getContext('experimental-webgl');
      if (!gl) return false;
      v.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
      prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
      gl.useProgram(prog);
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      ['pano', 'sel', 'yaw', 'pitch', 'th', 'asp', 'time', 'hasSel', 'st'].forEach((n) => { U[n] = gl.getUniformLocation(prog, n); });
      const mk = (unit, wrapS) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapS); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); return t; };
      panoTex = mk(0, gl.REPEAT); selTex = mk(1, gl.REPEAT);
      gl.uniform1i(U.pano, 0); gl.uniform1i(U.sel, 1);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      return true;
    };
    v.setRoom = (r) => {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, panoTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, r.out);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, selTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, r.SW, r.SH, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, new Uint8Array(r.SW * r.SH));
      gl.uniform2f(U.st, 1 / r.SW, 1 / r.SH);
      v.request();
    };
    v.uploadRect = (r, rc) => {
      if (r !== room || !gl) return;
      const w = rc.x1 - rc.x0, h = rc.y1 - rc.y0, buf = new Uint8Array(w * h * 4), D = r.out.data;
      for (let y = 0; y < h; y++) buf.set(D.subarray(((rc.y0 + y) * r.EW + rc.x0) * 4, ((rc.y0 + y) * r.EW + rc.x1) * 4), y * w * 4);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, panoTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, rc.x0, rc.y0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      v.request();
    };
    v.setSelection = (r, o) => {
      const mask = new Uint8Array(r.SW * r.SH);
      if (o) {
        const e = o.edits;
        if (e.scale === 1 && !e.dx && !e.dy) { const L = r.seg.labels, own = r.owner; for (let i = 0; i < mask.length; i++) if (own[L[i]] === o.id) mask[i] = 255; }
        else {
          // contorno nella nuova posizione
          const m = o.mask || buildMask(r, o), rc = objRect(r, o);
          for (let sy = Math.max(0, rc.y0 >> 1); sy < Math.min(r.SH, (rc.y1 >> 1) + 1); sy++) for (let sx = Math.max(0, rc.x0 >> 1); sx < Math.min(r.SW, (rc.x1 >> 1) + 1); sx++) {
            const ex = Math.round(m.ax + (sx * 2 - e.dx - m.ax) / e.scale) - m.x0, ey = Math.round(m.ay + (sy * 2 - e.dy - m.ay) / e.scale) - m.y0;
            if (ex >= 0 && ey >= 0 && ex < m.w && ey < m.h && m.a[ey * m.w + ex] > 128) mask[sy * r.SW + sx] = 255;
          }
        }
      }
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, selTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, r.SW, r.SH, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, mask);
      v.hasSel = !!o; v.request();
    };
    v.resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      v.request();
    };
    v.request = () => { needs = true; if (!raf) raf = requestAnimationFrame(frame); };
    const draw = (now, sel) => {
      const vw = room.view;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform1f(U.yaw, vw.yaw); gl.uniform1f(U.pitch, vw.pitch);
      gl.uniform1f(U.th, Math.tan(vw.fov * PI / 360)); gl.uniform1f(U.asp, canvas.width / canvas.height);
      gl.uniform1f(U.time, (now - start) / 1000); gl.uniform1f(U.hasSel, sel ? 1 : 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    function frame(now) {
      raf = 0;
      if (!room || !editor.open) return;
      draw(now, v.hasSel);
      needs = false;
      if (v.hasSel) raf = requestAnimationFrame(frame); // fa pulsare il contorno
    }
    // l'inquadratura attuale senza evidenziazioni, con il lato lungo di 1024 px (per il riconoscimento)
    v.snapshot = (side) => {
      draw(performance.now(), false);
      const W = canvas.width, H = canvas.height, s = side / Math.max(W, H);
      const w = Math.round(W * s), h = Math.round(H * s);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.drawImage(canvas, 0, 0, w, h);
      v.request();
      return { data: g.getImageData(0, 0, w, h).data, w, h };
    };
    // direzione dello sguardo in un punto dello schermo → coordinate sulla sfera
    v.pick = (clientX, clientY) => {
      const rc = canvas.getBoundingClientRect(), vw = room.view;
      const nx = ((clientX - rc.left) / rc.width) * 2 - 1, ny = 1 - ((clientY - rc.top) / rc.height) * 2;
      const th = Math.tan(vw.fov * PI / 360), asp = rc.width / rc.height;
      let x = nx * th * asp, y = ny * th, z = -1; const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l;
      const cp = Math.cos(vw.pitch), sp = Math.sin(vw.pitch); [y, z] = [y * cp - z * sp, y * sp + z * cp];
      const cy = Math.cos(vw.yaw), sy = Math.sin(vw.yaw); [x, z] = [x * cy - z * sy, x * sy + z * cy];
      const lon = Math.atan2(x, -z), lat = Math.asin(Math.max(-1, Math.min(1, y)));
      return { lon, lat, u: lon / (2 * PI) + 0.5, v: 0.5 - lat / PI };
    };
    return v;
  })();

  /* =====================================================================
     Intelligenza artificiale (in un worker): riconoscimento e ricostruzione
     ===================================================================== */
  const AI_WORKER_URL = 'js/ai-worker.js';
  const ai = (() => {
    const a = { sam: 'idle', migan: 'idle', samProgress: 0, miganProgress: 0, busy: '' };
    let worker = null, failed = false, nextId = 1;
    const pending = new Map();
    const start = () => {
      if (worker || failed) return worker;
      try { worker = new Worker(AI_WORKER_URL); } catch (e) { failed = true; a.sam = a.migan = 'error'; return null; }
      worker.onmessage = (e) => {
        const m = e.data;
        if (m.type === 'progress') { a[m.group + 'Progress'] = m.value; ui.status(); return; }
        const p = pending.get(m.id); if (!p) return;
        pending.delete(m.id);
        if (m.type === 'error') p.reject(new Error(m.message)); else p.resolve(m);
      };
      worker.onerror = () => {
        failed = true;
        if (a.sam !== 'ready') a.sam = 'error';
        if (a.migan !== 'ready') a.migan = 'error';
        for (const p of pending.values()) p.reject(new Error('worker'));
        pending.clear(); ui.status();
      };
      return worker;
    };
    a.call = (msg, transfer) => new Promise((resolve, reject) => {
      if (!start()) { reject(new Error('worker')); return; }
      const id = nextId++;
      pending.set(id, { resolve, reject });
      worker.postMessage(Object.assign({ id }, msg), transfer || []);
    });
    a.load = (group) => {
      if (a[group] !== 'idle') return;
      a[group] = 'loading'; ui.status();
      a.call({ type: 'load', group }).then(
        () => { a[group] = 'ready'; ui.status(); if (group === 'sam') scheduleEncode(300); },
        () => { a[group] = 'error'; ui.status(); });
    };
    return a;
  })();

  /* ---------- analisi dell'inquadratura (fatta in anticipo, mentre si guarda) ---------- */
  let viewEnc = null, encBusy = false, encWanted = false, encTimer = 0, encSeq = 0;
  const sameView = (e, r) => e && e.room === r && Math.abs(e.yaw - r.view.yaw) < 1e-5 && Math.abs(e.pitch - r.view.pitch) < 1e-5 &&
    Math.abs(e.fov - r.view.fov) < 1e-4 && e.cw === cv.width && e.ch === cv.height && e.version === (r.version || 0);
  function encodeView() {
    if (ai.sam !== 'ready' || !room || !editor.open) return null;
    if (sameView(viewEnc, room)) return viewEnc;
    if (encBusy) { encWanted = true; return null; }
    const snap = viewer.snapshot(1024);
    const e = { key: ++encSeq, room, yaw: room.view.yaw, pitch: room.view.pitch, fov: room.view.fov, cw: cv.width, ch: cv.height, version: room.version || 0, w: snap.w, h: snap.h };
    encBusy = true;
    e.promise = ai.call({ type: 'encode', key: e.key, w: snap.w, h: snap.h, data: snap.data }, [snap.data.buffer])
      .finally(() => { encBusy = false; if (encWanted) { encWanted = false; scheduleEncode(50); } });
    e.promise.catch(() => {});
    viewEnc = e;
    return e;
  }
  function scheduleEncode(ms) { clearTimeout(encTimer); encTimer = setTimeout(encodeView, ms); }
  const waitForView = async () => {
    for (let i = 0; i < 40; i++) {
      const e = encodeView();
      if (e) { await e.promise; if (sameView(e, room)) return e; }
      else await new Promise((res) => setTimeout(res, 150));
    }
    return null;
  };

  // tabelle trigonometriche alla risoluzione dell'analisi
  function segTrig(r) {
    if (r.segTrig) return r.segTrig;
    const t = { sinLon: new Float32Array(r.SW), cosLon: new Float32Array(r.SW), sinLat: new Float32Array(r.SH), cosLat: new Float32Array(r.SH) };
    for (let x = 0; x < r.SW; x++) { const lo = (x + 0.5) / r.SW * 2 * PI - PI; t.sinLon[x] = Math.sin(lo); t.cosLon[x] = Math.cos(lo); }
    for (let y = 0; y < r.SH; y++) { const la = PI / 2 - (y + 0.5) / r.SH * PI; t.sinLat[y] = Math.sin(la); t.cosLat[y] = Math.cos(la); }
    return (r.segTrig = t);
  }

  // sagome trovate nell'inquadratura → zone della foto a 360°
  function masksToSps(r, e, res) {
    const { n, w, h, masks } = res, nl = r.seg.nl, L = r.seg.labels, T = segTrig(r);
    const inView = new Int32Array(nl), inMask = Array.from({ length: n }, () => new Int32Array(nl));
    const th = Math.tan(e.fov * PI / 360), asp = e.cw / e.ch;
    const cy = Math.cos(e.yaw), sy = Math.sin(e.yaw), cp = Math.cos(e.pitch), sp = Math.sin(e.pitch);
    const plane = w * h;
    for (let y = 0; y < r.SH; y++) {
      const cl = T.cosLat[y], dyw = T.sinLat[y];
      for (let x = 0; x < r.SW; x++) {
        const dx = cl * T.sinLon[x], dz = -cl * T.cosLon[x];
        // dal mondo alla fotocamera: prima l'imbardata, poi l'inclinazione (inverse)
        const x1 = dx * cy + dz * sy, z1 = -dx * sy + dz * cy;
        const y2 = dyw * cp + z1 * sp, z2 = -dyw * sp + z1 * cp;
        if (z2 > -1e-3) continue;
        const nx = (x1 / -z2) / (th * asp), ny = (y2 / -z2) / th;
        if (nx <= -1 || nx >= 1 || ny <= -1 || ny >= 1) continue;
        const mx = Math.floor((nx + 1) / 2 * w), my = Math.floor((1 - ny) / 2 * h), q = my * w + mx;
        const lab = L[y * r.SW + x];
        inView[lab]++;
        for (let k = 0; k < n; k++) if (masks[k * plane + q]) inMask[k][lab]++;
      }
    }
    const out = [];
    for (let k = 0; k < n; k++) {
      const list = [];
      for (let lab = 0; lab < nl; lab++) if (inView[lab] && inMask[k][lab] * 2 >= inView[lab]) list.push(lab);
      out.push(list);
    }
    return out;
  }

  // riconoscimento intelligente: dal punto premuto all'oggetto intero
  async function samSelect(x, y, seedLab) {
    const e = await waitForView();
    if (!e) return null;
    const rc = cv.getBoundingClientRect();
    const px = (x - rc.left) / rc.width * e.w, py = (y - rc.top) / rc.height * e.h;
    const res = await ai.call({ type: 'decode', key: e.key, points: [[px, py, 1]] });
    const plane = res.w * res.h, qi = Math.min(res.h - 1, Math.max(0, Math.round(py))) * res.w + Math.min(res.w - 1, Math.max(0, Math.round(px)));
    // sagome affidabili, che contengono il punto e non coprono mezza inquadratura
    const cands = [];
    for (let k = 0; k < res.n; k++) {
      let area = 0; for (let i = k * plane, end = i + plane; i < end; i++) area += res.masks[i];
      if (res.iou[k] < 0.8 || !res.masks[k * plane + qi] || area > plane * 0.45 || area < 30) continue;
      cands.push({ k, area });
    }
    if (!cands.length) return null;
    cands.sort((a, b) => a.area - b.area);
    const lists = masksToSps(room, e, res);
    const levels = [];
    for (const c of cands) {
      const l = lists[c.k];
      if (!l.length) continue;
      if (!l.includes(seedLab)) l.push(seedLab);
      if (levels.length && levels[levels.length - 1].length === l.length) continue;
      levels.push(l);
    }
    if (!levels.length) return null;
    // si parte dall'oggetto intero: la sagoma più grande tra quelle affidabili
    return { levels, idx: levels.length - 1 };
  }

  // ricostruzione dello sfondo dietro un oggetto spostato o eliminato (MI-GAN)
  function requestInpaint(r, o) {
    const hl = o.hole;
    if (!hl || hl.ai || ai.migan === 'error') return;
    hl.ai = 'pending';
    if (ai.migan === 'idle') ai.load('migan');
    const EW = r.EW, EH = r.EH;
    const mx = Math.round(hl.w * 0.6) + 32, my = Math.round(hl.h * 0.6) + 32;
    const cx0 = Math.max(0, hl.x0 - mx), cy0 = Math.max(0, hl.y0 - my), cx1 = Math.min(EW, hl.x0 + hl.w + mx), cy1 = Math.min(EH, hl.y0 + hl.h + my);
    const cw = cx1 - cx0, ch = cy1 - cy0, s = Math.min(1, 1024 / Math.max(cw, ch));
    const w = Math.max(8, Math.round(cw * s)), h = Math.max(8, Math.round(ch * s));
    const full = new ImageData(cw, ch);
    for (let y = 0; y < ch; y++) full.data.set(r.orig.subarray(((cy0 + y) * EW + cx0) * 4, ((cy0 + y) * EW + cx1) * 4), y * cw * 4);
    const c1 = document.createElement('canvas'); c1.width = cw; c1.height = ch; c1.getContext('2d').putImageData(full, 0, 0);
    const c2 = document.createElement('canvas'); c2.width = w; c2.height = h;
    const g2 = c2.getContext('2d', { willReadFrequently: true }); g2.drawImage(c1, 0, 0, w, h);
    const rgba = g2.getImageData(0, 0, w, h).data, hole = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      // un pixel ridotto è "da ricostruire" se tocca il buco (con un piccolo margine)
      const gx0 = cx0 + Math.floor(x / s) - 2, gy0 = cy0 + Math.floor(y / s) - 2, gx1 = cx0 + Math.ceil((x + 1) / s) + 2, gy1 = cy0 + Math.ceil((y + 1) / s) + 2;
      let in_ = 0;
      for (let gy = Math.max(gy0, hl.y0); gy < Math.min(gy1, hl.y0 + hl.h) && !in_; gy++)
        for (let gx = Math.max(gx0, hl.x0); gx < Math.min(gx1, hl.x0 + hl.w); gx++) if (hl.inHole[(gy - hl.y0) * hl.w + gx - hl.x0]) { in_ = 1; break; }
      hole[y * w + x] = in_;
    }
    ai.busy = 'Ricostruisco lo sfondo dietro l\'oggetto…'; ui.status();
    ai.call({ type: 'inpaint', w, h, rgba, hole }, [rgba.buffer, hole.buffer]).then((res) => {
      if (o.hole !== hl) return;
      const c3 = document.createElement('canvas'); c3.width = w; c3.height = h; c3.getContext('2d').putImageData(new ImageData(res.rgba, w, h), 0, 0);
      const c4 = document.createElement('canvas'); c4.width = cw; c4.height = ch;
      const g4 = c4.getContext('2d', { willReadFrequently: true }); g4.drawImage(c3, 0, 0, cw, ch);
      const big = g4.getImageData(0, 0, cw, ch).data;
      for (let y = 0; y < hl.h; y++) for (let x = 0; x < hl.w; x++) {
        const i = y * hl.w + x; if (!hl.inHole[i]) continue;
        const q = ((hl.y0 + y - cy0) * cw + hl.x0 + x - cx0) * 4;
        hl.px[i * 4] = big[q]; hl.px[i * 4 + 1] = big[q + 1]; hl.px[i * 4 + 2] = big[q + 2];
      }
      hl.ai = 'done';
      if (r === room) composite(r, { x0: hl.x0, y0: hl.y0, x1: hl.x0 + hl.w, y1: hl.y0 + hl.h });
    }, () => { hl.ai = 'error'; }).finally(() => { ai.busy = ''; ui.status(); });
  }

  /* =====================================================================
     Interfaccia: sezione della pagina + editor a schermo intero
     ===================================================================== */
  const editor = { open: false, sel: null, mode: 'look', brushAdd: true };

  const el = document.createElement('div');
  el.className = 'pano-editor';
  el.id = 'panoEditor';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Progetta la tua casa a 360°');
  el.innerHTML = `
    <canvas class="pe-canvas" id="peCanvas"></canvas>
    <div class="pe-top">
      <div class="pe-title"><span class="pe-kicker">Progetta la tua casa</span><span class="pe-room" id="peRoom">Stanza</span></div>
      <div class="pe-actions">
        <button type="button" class="pe-btn" id="peUndo" disabled title="Annulla l'ultima modifica"><svg viewBox="0 0 24 24"><path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/></svg><span>Annulla</span></button>
        <button type="button" class="pe-btn" id="peDownload" title="Scarica la foto modificata"><svg viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M5 21h14"/></svg><span>Scarica</span></button>
        <button type="button" class="pe-btn pe-close" id="peClose" title="Chiudi"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg><span>Chiudi</span></button>
      </div>
    </div>
    <div class="pe-status" id="peStatus" aria-live="polite"></div>
    <div class="pe-hint" id="peHint">
      <span>Trascina per guardarti intorno</span>
      <span>Tieni premuto <strong>2 secondi</strong> su un elemento per modificarlo</span>
    </div>
    <div class="pe-ring" id="peRing" aria-hidden="true"><svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="27"/></svg></div>
    <div class="pe-modebar" id="peModebar" hidden>
      <span id="peModeText">Trascina per spostare</span>
      <button type="button" class="pe-chip" id="peModeDone">Fatto</button>
    </div>
    <aside class="pe-panel" id="pePanel" hidden>
      <div class="pe-panel-head">
        <label class="pe-type"><span>Che cos'è?</span><select id="peType"></select></label>
        <button type="button" class="pe-btn pe-done" id="peDone">Fatto</button>
      </div>
      <div class="pe-tabs" role="tablist" id="peTabs"></div>
      <div class="pe-body" id="peBody"></div>
    </aside>`;
  document.body.appendChild(el);

  const cv = $('#peCanvas', el), panel = $('#pePanel', el), ring = $('#peRing', el), statusEl = $('#peStatus', el);
  const hintEl = $('#peHint', el), typeSel = $('#peType', el), tabsEl = $('#peTabs', el), bodyEl = $('#peBody', el);
  const modebar = $('#peModebar', el), modeText = $('#peModeText', el);
  const glOK = viewer.init(cv);
  Object.entries(TYPES).forEach(([k, t]) => { const o = document.createElement('option'); o.value = k; o.textContent = t.label; typeSel.appendChild(o); });

  const ui = {};
  ui.status = () => {
    if (!room) return;
    let t = '';
    if (room.note && performance.now() < (room.noteUntil || 0)) t = room.note;
    else if (room.segError) t = 'Non è stato possibile analizzare la foto su questo dispositivo.';
    else if (!room.seg) t = `Sto analizzando la stanza… ${Math.round(room.segProgress * 100)}%`;
    else if (ai.busy) t = ai.busy;
    else if (ai.sam === 'loading') t = `Preparo il riconoscimento intelligente degli oggetti… ${Math.round(ai.samProgress * 100)}%`;
    statusEl.textContent = t; statusEl.hidden = !t;
  };

  /* ---------- annulla ---------- */
  const snapshot = () => {
    if (!room) return;
    room.undo.push(room.objects.map((o) => ({ id: o.id, seed: o.seed, tol: o.tol, add: [...o.add], rem: [...o.rem], sps: [...o.sps], type: o.type, edits: { ...o.edits }, sam: o.sam ? { ...o.sam } : null })));
    if (room.undo.length > 40) room.undo.shift();
    $('#peUndo', el).disabled = false;
  };
  const undo = () => {
    if (!room || !room.undo.length) return;
    const before = room.objects.reduce((a, o) => unionRect(a, affected(room, o)), null);
    const snap = room.undo.pop();
    room.owner.fill(-1);
    room.objects = snap.map((s) => { const o = { ...s, add: new Set(s.add), rem: new Set(s.rem), edits: { ...s.edits }, sam: s.sam ? { ...s.sam } : null }; for (const sp of o.sps) room.owner[sp] = o.id; return o; });
    room.objects.forEach((o) => refreshGeometry(room, o));
    const after = room.objects.reduce((a, o) => unionRect(a, affected(room, o)), null);
    composite(room, unionRect(before, after));
    const still = editor.sel && room.objects.find((o) => o.id === editor.sel.id);
    select(still || null);
    $('#peUndo', el).disabled = !room.undo.length;
  };

  /* ---------- aggiornamento con limitazione (cursori) ---------- */
  let pendingRect = null, pendingRaf = 0;
  const schedule = (rect) => {
    pendingRect = unionRect(pendingRect, rect);
    if (!pendingRaf) pendingRaf = requestAnimationFrame(() => { pendingRaf = 0; const r = pendingRect; pendingRect = null; composite(room, r); });
  };
  let selRaf = 0;
  const editObj = (o, fn) => {
    const before = affected(room, o), t0 = [o.edits.scale, o.edits.dx, o.edits.dy].join();
    fn(o.edits);
    if (o.edits.color) o.edits.colorRGB = hexRGB(o.edits.color);
    schedule(unionRect(before, affected(room, o)));
    if ([o.edits.scale, o.edits.dx, o.edits.dy].join() !== t0 && o === editor.sel && !selRaf) selRaf = requestAnimationFrame(() => { selRaf = 0; if (editor.sel) viewer.setSelection(room, editor.sel); });
  };

  /* ---------- pannello di modifica ---------- */
  let activeTab = 'colore';
  const tabsFor = (o) => {
    const t = TYPES[o.type], list = [['colore', 'Colore']];
    if (t.mats.length) list.push(['materiale', 'Materiale']);
    if (t.image) list.push(['immagine', 'Immagine']);
    list.push(['dimensione', t.movable ? 'Dimensione' : 'Trama']);
    if (t.movable) list.push(['posizione', 'Posizione']);
    list.push(['selezione', 'Selezione']);
    return list;
  };

  function renderPanel() {
    const o = editor.sel;
    if (!o) { panel.hidden = true; return; }
    panel.hidden = false;
    typeSel.value = o.type;
    const tabs = tabsFor(o);
    if (!tabs.some(([k]) => k === activeTab)) activeTab = tabs[0][0];
    tabsEl.innerHTML = tabs.map(([k, l]) => `<button type="button" role="tab" class="pe-tab" data-tab="${k}" aria-selected="${k === activeTab}">${l}</button>`).join('');
    const e = o.edits, t = TYPES[o.type];
    let h = '';
    if (activeTab === 'colore') {
      h = `<div class="pe-swatches">${COLORS.map(([n, c]) => `<button type="button" class="pe-swatch${e.color === c ? ' is-on' : ''}" data-color="${c}" style="background:${c}" title="${n}" aria-label="${n}"></button>`).join('')}
        <label class="pe-swatch pe-custom" title="Scegli un altro colore"><input type="color" id="peColor" value="${e.color || '#d6b88f'}" aria-label="Scegli un altro colore"><span>+</span></label></div>
        <label class="pe-range"><span>Luminosità</span><input type="range" id="peBright" min="0.5" max="1.5" step="0.01" value="${e.bright}"></label>
        ${e.color ? '<button type="button" class="pe-link" id="peNoColor">Togli il colore</button>' : ''}`;
    } else if (activeTab === 'materiale') {
      h = `<div class="pe-mats">${t.mats.map((m) => `<button type="button" class="pe-mat${e.material === m ? ' is-on' : ''}" data-mat="${m}"><img src="${materialThumb(m)}" alt=""><span>${MATERIALS[m].name}</span></button>`).join('')}</div>
        ${e.material ? '<button type="button" class="pe-link" id="peNoMat">Torna al materiale originale</button>' : ''}
        <p class="pe-note">Scegli anche un colore nella scheda Colore per tingere il materiale.</p>`;
    } else if (activeTab === 'immagine') {
      h = `<p class="pe-note">Sostituisci il quadro con una tua immagine.</p>
        <label class="pe-upload"><input type="file" accept="image/*" id="peImg">Scegli un'immagine</label>
        ${e.image ? '<button type="button" class="pe-link" id="peNoImg">Rimetti il quadro originale</button>' : ''}`;
    } else if (activeTab === 'dimensione') {
      h = t.movable
        ? `<label class="pe-range"><span>Grandezza <output id="peScaleOut">${Math.round(e.scale * 100)}%</output></span><input type="range" id="peScale" min="0.5" max="1.6" step="0.01" value="${e.scale}"></label>
           <label class="pe-range"><span>Grandezza della trama</span><input type="range" id="peMatScale" min="0.4" max="2.5" step="0.01" value="${e.matScale}"></label>`
        : `<label class="pe-range"><span>Grandezza della trama <output id="peMatOut">${Math.round(e.matScale * 100)}%</output></span><input type="range" id="peMatScale" min="0.4" max="2.5" step="0.01" value="${e.matScale}"></label>
           <p class="pe-note">Per pareti, pavimenti e soffitti cambia la misura di piastrelle, doghe, mattoni e motivi.</p>`;
    } else if (activeTab === 'posizione') {
      h = `<button type="button" class="pe-wide" id="peMove">Sposta trascinando</button>
        <div class="pe-nudge" role="group" aria-label="Sposta di poco">
          <button type="button" data-nudge="0,-1" aria-label="Su">↑</button><button type="button" data-nudge="-1,0" aria-label="Sinistra">←</button>
          <button type="button" data-nudge="1,0" aria-label="Destra">→</button><button type="button" data-nudge="0,1" aria-label="Giù">↓</button></div>
        <button type="button" class="pe-link" id="peResetPos">Rimetti al suo posto</button>
        <button type="button" class="pe-wide pe-danger" id="peRemove">${e.removed ? 'Ripristina elemento' : 'Elimina dalla stanza'}</button>`;
    } else if (activeTab === 'selezione') {
      h = o.sam
        ? `<p class="pe-note">Elemento riconosciuto dall'intelligenza artificiale. Se ha preso solo una parte, o troppo, cambia livello.</p>
           <div class="pe-split"><button type="button" class="pe-wide" id="peSamLess" ${o.sam.idx <= 0 ? 'disabled' : ''}>Più piccolo</button><button type="button" class="pe-wide" id="peSamMore" ${o.sam.idx >= o.sam.levels.length - 1 ? 'disabled' : ''}>Più grande</button></div>`
        : `<label class="pe-range"><span>Ampiezza della selezione</span><input type="range" id="peTol" min="0" max="100" step="1" value="${o.tol}"></label>`;
      h += `
        <div class="pe-split"><button type="button" class="pe-wide" id="peBrushAdd">Aggiungi parti</button><button type="button" class="pe-wide" id="peBrushRem">Togli parti</button></div>
        <p class="pe-note">Puoi anche passare il dito sulle parti da aggiungere o da togliere.</p>`;
    }
    h += `<div class="pe-foot"><button type="button" class="pe-link" id="peReset">Annulla le modifiche a questo elemento</button></div>`;
    bodyEl.innerHTML = h;
  }

  function select(o) {
    editor.sel = o;
    if (room && room.seg) viewer.setSelection(room, o);
    if (o) { hintEl.classList.add('is-hidden'); }
    renderPanel();
  }

  function closeSelection() {
    const o = editor.sel;
    if (o && !hasEdits(o)) { // elemento solo selezionato: lo si libera
      for (const s of o.sps) if (room.owner[s] === o.id) room.owner[s] = -1;
      room.objects = room.objects.filter((x) => x !== o);
    }
    setMode('look');
    select(null);
  }

  function setMode(m, add) {
    editor.mode = m;
    if (add !== undefined) editor.brushAdd = add;
    modebar.hidden = m === 'look';
    modeText.textContent = m === 'move' ? 'Trascina per spostare l\'elemento' : editor.brushAdd ? 'Passa il dito sulle parti da aggiungere' : 'Passa il dito sulle parti da togliere';
    el.classList.toggle('is-moving', m !== 'look');
  }

  typeSel.addEventListener('change', () => {
    const o = editor.sel; if (!o) return;
    snapshot();
    editObj(o, () => { o.type = typeSel.value; refreshGeometry(room, o); if (o.edits.material && !TYPES[o.type].mats.includes(o.edits.material)) o.edits.material = null; });
    renderPanel();
  });
  tabsEl.addEventListener('click', (ev) => { const b = ev.target.closest('[data-tab]'); if (!b) return; activeTab = b.dataset.tab; renderPanel(); });

  bodyEl.addEventListener('click', (ev) => {
    const o = editor.sel; if (!o) return;
    const b = ev.target.closest('button'); if (!b) return;
    if (b.dataset.color) { snapshot(); editObj(o, (e) => { e.color = b.dataset.color; }); renderPanel(); }
    else if (b.dataset.mat) { snapshot(); editObj(o, (e) => { e.material = b.dataset.mat; e.image = null; }); renderPanel(); }
    else if (b.dataset.nudge) {
      snapshot(); const [nx, ny] = b.dataset.nudge.split(',').map(Number), step = room.EW / 360;
      editObj(o, (e) => { e.dx += nx * step * 2; e.dy += ny * step * 2; });
    } else switch (b.id) {
      case 'peNoColor': snapshot(); editObj(o, (e) => { e.color = null; }); renderPanel(); break;
      case 'peNoMat': snapshot(); editObj(o, (e) => { e.material = null; }); renderPanel(); break;
      case 'peNoImg': snapshot(); editObj(o, (e) => { e.image = null; }); renderPanel(); break;
      case 'peMove': setMode('move'); break;
      case 'peResetPos': snapshot(); editObj(o, (e) => { e.dx = 0; e.dy = 0; e.scale = 1; }); renderPanel(); break;
      case 'peRemove': snapshot(); editObj(o, (e) => { e.removed = !e.removed; }); renderPanel(); break;
      case 'peSamLess': case 'peSamMore': {
        snapshot(); const before = affected(room, o);
        o.sam.idx = Math.max(0, Math.min(o.sam.levels.length - 1, o.sam.idx + (b.id === 'peSamMore' ? 1 : -1)));
        setObjectSps(room, o, baseSps(room, o)); refreshGeometry(room, o);
        viewer.setSelection(room, o); schedule(unionRect(before, affected(room, o))); renderPanel(); break;
      }
      case 'peBrushAdd': setMode('brush', true); break;
      case 'peBrushRem': setMode('brush', false); break;
      case 'peReset': snapshot(); editObj(o, (e) => { Object.assign(e, defaultEdits()); }); renderPanel(); break;
    }
  });

  // cursori: un solo passo di "annulla" per ogni trascinamento
  bodyEl.addEventListener('pointerdown', (ev) => { if (ev.target.matches('input[type=range]')) snapshot(); });
  bodyEl.addEventListener('keydown', (ev) => { if (ev.target.matches('input[type=range]') && /Arrow|Page|Home|End/.test(ev.key)) snapshot(); });
  bodyEl.addEventListener('input', (ev) => {
    const o = editor.sel; if (!o) return;
    const t = ev.target, val = parseFloat(t.value);
    if (t.id === 'peBright') editObj(o, (e) => { e.bright = val; });
    else if (t.id === 'peScale') { editObj(o, (e) => { e.scale = val; }); const out = $('#peScaleOut', el); if (out) out.textContent = Math.round(val * 100) + '%'; }
    else if (t.id === 'peMatScale') { editObj(o, (e) => { e.matScale = val; }); const out = $('#peMatOut', el); if (out) out.textContent = Math.round(val * 100) + '%'; }
    else if (t.id === 'peColor') { editObj(o, (e) => { e.color = t.value; }); }
    else if (t.id === 'peTol') {
      const before = affected(room, o);
      o.tol = val; setObjectSps(room, o, baseSps(room, o)); refreshGeometry(room, o);
      viewer.setSelection(room, o); schedule(unionRect(before, affected(room, o)));
    }
  });
  bodyEl.addEventListener('change', (ev) => {
    const o = editor.sel; if (!o) return;
    if (ev.target.id === 'peColor') { snapshot(); renderPanel(); }
    if (ev.target.id === 'peImg' && ev.target.files[0]) {
      const f = ev.target.files[0], img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas'); const w = Math.min(1024, img.naturalWidth), h = Math.round(w * img.naturalHeight / img.naturalWidth);
        c.width = w; c.height = h; const g = c.getContext('2d'); g.drawImage(img, 0, 0, w, h);
        // limiti della superficie del quadro nel suo piano
        const m = o.mask || buildMask(room, o);
        let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
        for (let y = 0; y < m.h; y += 2) for (let x = 0; x < m.w; x += 2) {
          if (m.a[y * m.w + x] < 128) continue;
          surfaceUV(room, o, m.x0 + x, m.y0 + y, uv);
          if (uv[0] < u0) u0 = uv[0]; if (uv[0] > u1) u1 = uv[0]; if (uv[1] < v0) v0 = uv[1]; if (uv[1] > v1) v1 = uv[1];
        }
        snapshot();
        editObj(o, (e) => { e.image = { data: g.getImageData(0, 0, w, h).data, w, h, u0, u1, v0, v1 }; e.material = null; });
        URL.revokeObjectURL(img.src); renderPanel();
      };
      img.src = URL.createObjectURL(f);
    }
  });

  $('#peDone', el).addEventListener('click', closeSelection);
  $('#peModeDone', el).addEventListener('click', () => { setMode('look'); renderPanel(); });
  $('#peUndo', el).addEventListener('click', undo);
  $('#peClose', el).addEventListener('click', () => closeEditor());
  $('#peDownload', el).addEventListener('click', () => {
    if (!room) return;
    const c = document.createElement('canvas'); c.width = room.EW; c.height = room.EH;
    c.getContext('2d').putImageData(room.out, 0, 0);
    c.toBlob((b) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = `studio-zerboni-${room.name.toLowerCase().replace(/\s+/g, '-')}.jpg`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, 'image/jpeg', 0.92);
  });

  /* ---------- gesti nel visore ---------- */
  const pointers = new Map();
  let press = null, pinch = null, drag = null;

  const cancelPress = () => { if (press) { clearTimeout(press.timer); press = null; } ring.classList.remove('is-on'); };

  async function longPress(x, y) {
    ring.classList.remove('is-on');
    if (!room.seg) { ui.status(); statusEl.textContent = 'Un attimo: sto ancora analizzando la stanza.'; statusEl.hidden = false; return; }
    const p = viewer.pick(x, y);
    const sx = Math.min(room.SW - 1, Math.floor(p.u * room.SW)), sy = Math.min(room.SH - 1, Math.max(0, Math.floor(p.v * room.SH)));
    const lab = room.seg.labels[sy * room.SW + sx];
    if (navigator.vibrate) try { navigator.vibrate(25); } catch (e) { /* facoltativo */ }
    const ow = room.owner[lab];
    if (editor.sel && editor.sel.id !== ow) closeSelection();
    let o = ow >= 0 ? room.objects.find((q) => q.id === ow) : null;
    if (!o) {
      const r0 = room;
      let sam = null;
      if (ai.sam === 'ready') {
        ai.busy = 'Riconosco l\'oggetto…'; ui.status();
        ring.classList.add('is-wait');
        try { sam = await samSelect(x, y, lab); } catch (e) { sam = null; }
        ai.busy = ''; ring.classList.remove('is-wait'); ui.status();
        if (room !== r0 || !editor.open || room.owner[lab] >= 0) return;
      }
      o = makeObject(room, lab, 45, sam);
      activeTab = TYPES[o.type].mats.length ? 'materiale' : 'colore';
    }
    select(o);
  }

  function brushAt(x, y) {
    const o = editor.sel; if (!o || !room.seg) return;
    const before = affected(room, o);
    let changed = false;
    for (const [ox, oy] of [[0, 0], [10, 0], [-10, 0], [0, 10], [0, -10]]) {
      const p = viewer.pick(x + ox, y + oy);
      const sx = Math.min(room.SW - 1, Math.floor(p.u * room.SW)), sy = Math.min(room.SH - 1, Math.max(0, Math.floor(p.v * room.SH)));
      const lab = room.seg.labels[sy * room.SW + sx], ow = room.owner[lab];
      if (editor.brushAdd) { if (ow < 0) { o.add.add(lab); o.rem.delete(lab); changed = true; } }
      else if (ow === o.id && lab !== o.seed) { o.rem.add(lab); o.add.delete(lab); changed = true; }
    }
    if (!changed) return;
    setObjectSps(room, o, baseSps(room, o)); refreshGeometry(room, o);
    viewer.setSelection(room, o); schedule(unionRect(before, affected(room, o)));
  }

  cv.addEventListener('pointerdown', (ev) => {
    cv.setPointerCapture(ev.pointerId);
    pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pointers.size === 2) {
      cancelPress();
      const [a, b] = [...pointers.values()];
      pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), fov: room.view.fov };
      return;
    }
    drag = { x: ev.clientX, y: ev.clientY, sx: ev.clientX, sy: ev.clientY, moved: false };
    if (editor.mode === 'move' && editor.sel) {
      snapshot();
      drag.pick = viewer.pick(ev.clientX, ev.clientY); drag.dx = editor.sel.edits.dx; drag.dy = editor.sel.edits.dy;
    } else if (editor.mode === 'brush') {
      snapshot(); brushAt(ev.clientX, ev.clientY);
    } else {
      encodeView(); // il riconoscimento comincia subito, mentre si tiene premuto
      press = { timer: setTimeout(() => { const p = press; press = null; if (p) longPress(p.x, p.y); }, HOLD_MS), x: ev.clientX, y: ev.clientY };
      ring.style.left = ev.clientX + 'px'; ring.style.top = ev.clientY + 'px';
      ring.classList.remove('is-on'); void ring.offsetWidth; ring.classList.add('is-on');
    }
  });
  cv.addEventListener('pointermove', (ev) => {
    if (!pointers.has(ev.pointerId)) return;
    pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (pinch && pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      room.view.fov = Math.min(115, Math.max(30, pinch.fov * pinch.d / Math.max(10, Math.hypot(a.x - b.x, a.y - b.y))));
      viewer.request(); scheduleEncode(700); return;
    }
    if (!drag) return;
    const tot = Math.hypot(ev.clientX - drag.sx, ev.clientY - drag.sy);
    if (press && tot > 9) cancelPress();
    if (editor.mode === 'move' && editor.sel) {
      const p = viewer.pick(ev.clientX, ev.clientY);
      let dl = p.u - drag.pick.u; if (dl > 0.5) dl -= 1; if (dl < -0.5) dl += 1;
      const o = editor.sel;
      editObj(o, (e) => { e.dx = drag.dx + dl * room.EW; e.dy = drag.dy + (p.v - drag.pick.v) * room.EH; });
    } else if (editor.mode === 'brush') {
      brushAt(ev.clientX, ev.clientY);
    } else if (!press) {
      const k = (room.view.fov * PI / 180) / cv.clientHeight;
      room.view.yaw -= (ev.clientX - drag.x) * k;
      room.view.pitch = Math.max(-1.45, Math.min(1.45, room.view.pitch + (ev.clientY - drag.y) * k));
      viewer.request(); scheduleEncode(700);
    }
    drag.x = ev.clientX; drag.y = ev.clientY;
  });
  const endPointer = (ev) => {
    pointers.delete(ev.pointerId);
    if (pointers.size < 2) pinch = null;
    if (!pointers.size) { cancelPress(); drag = null; }
  };
  cv.addEventListener('pointerup', endPointer);
  cv.addEventListener('pointercancel', endPointer);
  cv.addEventListener('contextmenu', (ev) => ev.preventDefault());
  cv.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    room.view.fov = Math.min(115, Math.max(30, room.view.fov * Math.exp(ev.deltaY * 0.0012)));
    viewer.request(); scheduleEncode(700);
  }, { passive: false });
  el.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape') { if (editor.mode !== 'look') setMode('look'); else if (editor.sel) closeSelection(); else closeEditor(); }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') { ev.preventDefault(); undo(); }
  });
  window.addEventListener('resize', () => { if (editor.open) viewer.resize(); });

  /* ---------- apertura e chiusura ---------- */
  function openEditor(r) {
    if (!glOK) { alertBox('Il tuo browser non supporta la visualizzazione a 360° (WebGL).'); return; }
    room = r; editor.open = true;
    el.classList.add('is-open');
    document.documentElement.classList.add('pe-lock');
    $('#peRoom', el).textContent = r.name;
    $('#peUndo', el).disabled = !r.undo.length;
    hintEl.classList.remove('is-hidden');
    if (!r.viewSet) { r.view.fov = cv.clientWidth < cv.clientHeight ? 105 : 80; r.viewSet = true; }
    viewer.resize(); viewer.setRoom(r);
    if (r.seg) viewer.setSelection(r, null);
    select(null); setMode('look'); ai.load('sam'); scheduleEncode(400); ui.status();
    if (r.note && !r.noteShown) { r.noteShown = true; r.noteUntil = performance.now() + 7000; setTimeout(ui.status, 7100); }
    ui.status();
    if (el.requestFullscreen && !document.fullscreenElement) el.requestFullscreen().catch(() => {});
    el.tabIndex = -1; el.focus({ preventScroll: true });
  }
  function closeEditor() {
    if (editor.sel) closeSelection();
    editor.open = false;
    el.classList.remove('is-open');
    document.documentElement.classList.remove('pe-lock');
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    renderRooms();
    const opener = $('#plannerDrop'); if (opener) opener.focus({ preventScroll: true });
  }

  /* ---------- sezione nella pagina ---------- */
  const input = $('#panoInput'), drop = $('#plannerDrop'), demoBtn = $('#demoRoom'), roomsEl = $('#plannerRooms'), msg = $('#plannerMsg');
  const alertBox = (t) => { if (msg) { msg.textContent = t; msg.hidden = false; } };

  function renderRooms() {
    if (!roomsEl) return;
    roomsEl.hidden = !rooms.length;
    roomsEl.innerHTML = rooms.map((r) => `<button type="button" class="room-card" data-room="${r.id}">
        <img src="${r.thumb}" alt="">
        <span class="room-name">${r.name}</span>
        <span class="room-meta">${r.objects.filter(hasEdits).length ? r.objects.filter(hasEdits).length + ' elementi modificati' : 'Nessuna modifica'} · Apri</span>
      </button>`).join('');
  }
  roomsEl && roomsEl.addEventListener('click', (ev) => { const b = ev.target.closest('[data-room]'); if (b) openEditor(rooms.find((r) => r.id === +b.dataset.room)); });

  const loadImage = (src) => new Promise((res, rej) => { const i = new Image(); i.decoding = 'async'; i.onload = () => res(i); i.onerror = rej; i.src = src; });

  async function addFiles(files) {
    const list = [...files].filter((f) => f.type.startsWith('image/'));
    if (!list.length) { alertBox('Seleziona una foto in formato JPG o PNG.'); return; }
    if (msg) msg.hidden = true;
    let last = null;
    for (const f of list) {
      const url = URL.createObjectURL(f);
      try { const img = await loadImage(url); last = createRoom(img, `Stanza ${rooms.length + 1}`); }
      catch (e) { alertBox(`Non riesco ad aprire "${f.name}". Prova con una foto JPG o PNG.`); }
      URL.revokeObjectURL(url);
    }
    renderRooms();
    if (last) openEditor(last);
  }

  input && input.addEventListener('change', () => { if (input.files.length) addFiles(input.files); input.value = ''; });
  if (drop) {
    ['dragenter', 'dragover'].forEach((t) => drop.addEventListener(t, (ev) => { ev.preventDefault(); drop.classList.add('is-over'); }));
    ['dragleave', 'drop'].forEach((t) => drop.addEventListener(t, (ev) => { ev.preventDefault(); drop.classList.remove('is-over'); }));
    drop.addEventListener('drop', (ev) => { if (ev.dataTransfer.files.length) addFiles(ev.dataTransfer.files); });
  }
  // accesso per i test automatici
  section.zbPlanner = { get room() { return room; }, get sel() { return editor.sel; }, get ai() { return ai; } };

  demoBtn && demoBtn.addEventListener('click', async () => {
    const existing = rooms.find((r) => r.demo);
    if (existing) { openEditor(existing); return; }
    demoBtn.disabled = true; demoBtn.textContent = 'Apro la stanza…';
    try { const img = await loadImage(DEMO_URL); const r = createRoom(img, 'Stanza di esempio'); r.demo = true; renderRooms(); openEditor(r); }
    catch (e) { alertBox('Non riesco ad aprire la stanza di esempio.'); }
    demoBtn.disabled = false; demoBtn.textContent = 'Prova con una stanza di esempio';
  });
})();
