/* Studio Zerboni — Progetta la tua casa
   Worker che esegue i modelli di intelligenza artificiale senza bloccare la pagina:
   - MobileSAM (codificatore) + decodificatore Segment Anything: da un punto premuto
     riconosce l'oggetto intero;
   - MI-GAN: ricostruisce lo sfondo (muro, pavimento…) dietro un oggetto spostato o eliminato.
   I modelli sono divisi in parti da meno di 15 MB e vengono ricongiunti qui. */
'use strict';

const BASE = new URL('../assets/ai/', self.location.href).href;
// estensione delle parti dei modelli (sul sito .bin; dove servono altri tipi di file si può cambiare)
const EXT = new URL(self.location.href).searchParams.get('ext') || 'bin';
importScripts(BASE + 'ort.wasm.min.js');
ort.env.wasm.wasmPaths = BASE;
ort.env.wasm.numThreads = 1;
ort.env.wasm.proxy = false;

const MODELS = {
  encoder: { parts: ['sam-encoder.part0', 'sam-encoder.part1', 'sam-encoder.part2'], size: 28106856 },
  decoder: { parts: ['sam-decoder.part0', 'sam-decoder.part1'], size: 16509322 },
  migan: { parts: ['migan.part0', 'migan.part1', 'migan.part2'], size: 28079181 },
};
const GROUPS = { sam: ['encoder', 'decoder'], migan: ['migan'] };

const sessions = {};
const loading = {};
let embedding = null; // { id, tensor, w, h }
let queue = Promise.resolve();
const serial = (fn) => (queue = queue.then(fn, fn));

async function fetchModel(name, onBytes) {
  const m = MODELS[name], out = new Uint8Array(m.size);
  let off = 0;
  for (const p of m.parts) {
    const res = await fetch(BASE + p + '.' + EXT);
    if (!res.ok) throw new Error(`Download non riuscito (${res.status}) per ${p}`);
    if (res.body && res.body.getReader) {
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        out.set(value, off); off += value.length; onBytes(value.length);
      }
    } else {
      const buf = new Uint8Array(await res.arrayBuffer());
      out.set(buf, off); off += buf.length; onBytes(buf.length);
    }
  }
  if (off !== m.size) throw new Error(`File del modello incompleto: ${name}`);
  return out;
}

function loadGroup(group) {
  if (loading[group]) return loading[group];
  const names = GROUPS[group];
  const total = names.reduce((a, n) => a + MODELS[n].size, 0);
  let got = 0, last = 0;
  const onBytes = (n) => {
    got += n;
    const p = got / total;
    if (p - last > 0.01 || p === 1) { last = p; postMessage({ type: 'progress', group, value: p }); }
  };
  loading[group] = (async () => {
    for (const n of names) {
      const bytes = await fetchModel(n, onBytes);
      sessions[n] = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
    }
  })();
  return loading[group];
}

// immagine RGBA (lato lungo = 1024) → tensore normalizzato 1×3×1024×1024 con bordo nero
function samInput(data, w, h) {
  const S = 1024, t = new Float32Array(3 * S * S);
  const mean = [0.485, 0.456, 0.406], std = [0.229, 0.224, 0.225];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, o = y * S + x;
    for (let c = 0; c < 3; c++) t[c * S * S + o] = (data[i + c] / 255 - mean[c]) / std[c];
  }
  return new ort.Tensor('float32', t, [1, 3, S, S]);
}

async function encode(msg) {
  await loadGroup('sam');
  const t0 = performance.now();
  const out = await sessions.encoder.run({ x: samInput(msg.data, msg.w, msg.h) });
  embedding = { key: msg.key, tensor: out.image_embeddings, w: msg.w, h: msg.h };
  return { ms: Math.round(performance.now() - t0) };
}

async function decode(msg) {
  if (!embedding || embedding.key !== msg.key) throw new Error('stale');
  const { w, h } = embedding;
  const pc = [], pl = [];
  for (const [x, y, l] of msg.points) { pc.push(x, y); pl.push(l); }
  pc.push(0, 0); pl.push(-1);
  const feeds = {
    image_embeddings: embedding.tensor,
    point_coords: new ort.Tensor('float32', new Float32Array(pc), [1, pc.length / 2, 2]),
    point_labels: new ort.Tensor('float32', new Float32Array(pl), [1, pl.length]),
    mask_input: new ort.Tensor('float32', new Float32Array(256 * 256), [1, 1, 256, 256]),
    has_mask_input: new ort.Tensor('float32', new Float32Array([0]), [1]),
    orig_im_size: new ort.Tensor('float32', new Float32Array([h, w]), [2]),
  };
  const out = await sessions.decoder.run(feeds);
  const md = out.masks.data, n = out.masks.dims[1], mh = out.masks.dims[2], mw = out.masks.dims[3];
  const masks = new Uint8Array(n * mw * mh);
  for (let i = 0; i < masks.length; i++) masks[i] = md[i] > 0 ? 1 : 0;
  return { masks, n, w: mw, h: mh, iou: Float32Array.from(out.iou_predictions.data) };
}

async function inpaint(msg) {
  await loadGroup('migan');
  const { w, h, rgba, hole } = msg;
  const img = new Uint8Array(3 * w * h), mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    img[i] = rgba[i * 4]; img[w * h + i] = rgba[i * 4 + 1]; img[2 * w * h + i] = rgba[i * 4 + 2];
    mask[i] = hole[i] ? 0 : 255; // per MI-GAN 0 = parte da ricostruire
  }
  const out = await sessions.migan.run({
    image: new ort.Tensor('uint8', img, [1, 3, h, w]),
    mask: new ort.Tensor('uint8', mask, [1, 1, h, w]),
  });
  const r = out.result.data, res = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) { res[i * 4] = r[i]; res[i * 4 + 1] = r[w * h + i]; res[i * 4 + 2] = r[2 * w * h + i]; res[i * 4 + 3] = 255; }
  return { rgba: res };
}

self.onmessage = (e) => {
  const msg = e.data;
  const reply = (p) => p.then(
    (res) => { const tr = []; if (res && res.masks) tr.push(res.masks.buffer); if (res && res.rgba) tr.push(res.rgba.buffer); postMessage(Object.assign({ type: 'done', id: msg.id }, res), tr); },
    (err) => postMessage({ type: 'error', id: msg.id, message: String(err && err.message || err) }));
  if (msg.type === 'load') reply(loadGroup(msg.group).then(() => ({})));
  else if (msg.type === 'encode') reply(serial(() => encode(msg)));
  else if (msg.type === 'decode') reply(serial(() => decode(msg)));
  else if (msg.type === 'inpaint') reply(serial(() => inpaint(msg)));
};
