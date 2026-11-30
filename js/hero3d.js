/* Studio Zerboni — Home: la casa si costruisce muovendo il mouse (Three.js r128) */
(() => {
  'use strict';

  const hero = document.getElementById('home');
  const canvas = document.getElementById('scene');
  const bar = document.getElementById('progressBar');
  const phaseEl = document.getElementById('phase');
  const hint = document.getElementById('hint');
  const replay = document.getElementById('replay');
  if (!hero || !canvas) return;

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isTouch = matchMedia('(hover: none)').matches;

  if (!window.THREE) { hero.classList.add('no-webgl'); return; }
  const T = window.THREE;

  let renderer;
  try {
    renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (e) { hero.classList.add('no-webgl'); return; }

  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, isTouch ? 1.5 : 1.75));
  renderer.outputEncoding = T.sRGBEncoding;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFSoftShadowMap;

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(35, 1, 0.5, 900);

  /* ---------- helpers ---------- */
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const seg = (p, a, b) => clamp01((p - a) / (b - a));
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const easeBack = (t) => { const c = 1.6; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); };
  const lerp = (a, b, t) => a + (b - a) * t;
  const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; })();
  const col = (h) => new T.Color(h).convertSRGBToLinear();

  const std = (o) => new T.MeshStandardMaterial(Object.assign({ roughness: 0.85, metalness: 0 }, o));
  const box = (w, h, d, mat, x = 0, y = 0, z = 0, base = true) => {
    const g = new T.BoxGeometry(w, h, d);
    if (base) g.translate(0, h / 2, 0);
    const m = new T.Mesh(g, mat);
    m.position.set(x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  };
  // box from min/max corners (base at y0)
  const boxMM = (x0, x1, y0, y1, z0, z1, mat) => box(x1 - x0, y1 - y0, z1 - z0, mat, (x0 + x1) / 2, y0, (z0 + z1) / 2);

  /* ---------- procedural textures ---------- */
  const stoneCanvas = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 512;
    const g = c.getContext('2d');
    g.fillStyle = '#a99a83'; g.fillRect(0, 0, 512, 512);
    const tones = ['#d9ccb4', '#cdbd9f', '#e4d9c4', '#c4b294', '#d3c3a6', '#bfae92'];
    let y = 0;
    while (y < 512) {
      const h = 26 + rnd() * 34;
      let x = -rnd() * 60;
      while (x < 512) {
        const w = 44 + rnd() * 90;
        g.fillStyle = tones[(rnd() * tones.length) | 0];
        const r = 6 + rnd() * 8;
        g.beginPath();
        g.moveTo(x + r + 2, y + 2);
        g.arcTo(x + w - 2, y + 2, x + w - 2, y + h - 2, r);
        g.arcTo(x + w - 2, y + h - 2, x + 2, y + h - 2, r);
        g.arcTo(x + 2, y + h - 2, x + 2, y + 2, r);
        g.arcTo(x + 2, y + 2, x + w - 2, y + 2, r);
        g.fill();
        // slight shading on each stone
        const grd = g.createLinearGradient(x, y, x, y + h);
        grd.addColorStop(0, 'rgba(255,255,255,.10)'); grd.addColorStop(1, 'rgba(0,0,0,.12)');
        g.fillStyle = grd; g.fill();
        x += w;
      }
      y += h;
    }
    // grain
    const id = g.getImageData(0, 0, 512, 512), d = id.data;
    for (let i = 0; i < d.length; i += 4) { const n = (rnd() - 0.5) * 18; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
    g.putImageData(id, 0, 0);
    return c;
  })();
  const stoneMat = (w, h) => {
    const t = new T.CanvasTexture(stoneCanvas);
    t.encoding = T.sRGBEncoding; t.wrapS = t.wrapT = T.RepeatWrapping;
    t.repeat.set(Math.max(1, w / 3.2), Math.max(1, h / 3.2));
    t.anisotropy = 4;
    return std({ map: t, roughness: 0.95 });
  };
  const glowTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.45)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    return new T.CanvasTexture(c);
  })();
  const cloudTex = (() => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    for (let i = 0; i < 26; i++) {
      const x = 30 + rnd() * 196, y = 24 + rnd() * 18, r = 10 + rnd() * 18;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, r * 1.8, r * 0.7, 0, 0, Math.PI * 2); g.fill();
    }
    return new T.CanvasTexture(c);
  })();

  /* ---------- sky ---------- */
  const sunDir = new T.Vector3(0.42, 0.055, -1).normalize();
  const skyU = {
    top: { value: col('#3f5a8f') }, mid: { value: col('#b7a3c4') }, horizon: { value: col('#ffb071') },
    ground: { value: col('#3c3442') }, sunDir: { value: sunDir.clone() }, dusk: { value: 0 },
  };
  const sky = new T.Mesh(
    new T.SphereGeometry(600, 32, 16),
    new T.ShaderMaterial({
      uniforms: skyU, side: T.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} ',
      fragmentShader: `
        uniform vec3 top, mid, horizon, ground, sunDir; uniform float dusk; varying vec3 vP;
        void main(){
          float h = vP.y;
          vec3 topC = mix(top, vec3(0.10,0.12,0.26), dusk);
          vec3 midC = mix(mid, vec3(0.42,0.30,0.45), dusk);
          vec3 horC = mix(horizon, vec3(0.95,0.45,0.30), dusk);
          vec3 c = mix(horC, midC, smoothstep(0.0, 0.16, h));
          c = mix(c, topC, smoothstep(0.12, 0.6, h));
          c = mix(ground, c, smoothstep(-0.06, 0.0, h));
          float s = max(dot(normalize(vP), sunDir), 0.0);
          c += vec3(1.0,0.62,0.32) * (pow(s, 6.0) * 0.45 + pow(s, 60.0) * 0.6) * (1.0 - dusk*0.6);
          c += vec3(1.0,0.93,0.8) * smoothstep(0.9993, 0.9997, s) * (1.0 - dusk);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <encodings_fragment>
        }`,
    })
  );
  scene.add(sky);
  scene.fog = new T.Fog(col('#d9a98d'), 60, 420);

  // clouds
  const clouds = [];
  for (let i = 0; i < 9; i++) {
    const m = new T.SpriteMaterial({ map: cloudTex, color: col(i % 2 ? '#ffd7c4' : '#f6c3b8'), transparent: true, opacity: 0.55, depthWrite: false, fog: false });
    const s = new T.Sprite(m);
    const a = -0.55 + rnd() * 1.4;
    s.position.set(Math.sin(a) * 420, 40 + rnd() * 70, -Math.cos(a) * 420);
    s.scale.set(140 + rnd() * 120, 22 + rnd() * 14, 1);
    scene.add(s); clouds.push(s);
  }
  const sunGlow = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color: col('#ffb36b'), transparent: true, opacity: 0.85, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
  sunGlow.position.copy(sunDir).multiplyScalar(500); sunGlow.scale.set(150, 150, 1);
  scene.add(sunGlow);

  /* ---------- lights ---------- */
  const hemi = new T.HemisphereLight(col('#ffd9b8'), col('#4a5a2c'), 0.75);
  scene.add(hemi);
  const sun = new T.DirectionalLight(col('#ffb070'), 2.1);
  sun.position.copy(sunDir).multiplyScalar(60).setY(14);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -22, right: 22, top: 18, bottom: -14, near: 10, far: 140 });
  sun.shadow.bias = -0.0006;
  scene.add(sun);
  const fill = new T.DirectionalLight(col('#9fb4e0'), 0.55);
  fill.position.set(-10, 12, 30);
  scene.add(fill);

  /* ---------- terrain ---------- */
  const groundGeo = new T.PlaneGeometry(320, 120, 90, 40).rotateX(-Math.PI / 2);
  {
    const pos = groundGeo.attributes.position, colors = [];
    const a = col('#4b6a2a'), b = col('#7a8f3c'), c = new T.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const n = 0.5 + 0.25 * Math.sin(x * 0.21 + z * 0.13) + 0.25 * Math.sin(x * 0.07 - z * 0.31) * Math.cos(z * 0.11);
      c.copy(a).lerp(b, clamp01(n * 0.9 + rnd() * 0.15));
      colors.push(c.r, c.g, c.b);
      const far = clamp01((-z - 25) / 30);
      pos.setY(i, far * (Math.sin(x * 0.08) * 1.4 + 1.2));
    }
    groundGeo.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
    groundGeo.computeVertexNormals();
  }
  const ground = new T.Mesh(groundGeo, std({ vertexColors: true, roughness: 1 }));
  ground.position.z = 15; ground.receiveShadow = true;
  scene.add(ground);

  // lake (Lario) and hills
  const lake = new T.Mesh(new T.PlaneGeometry(900, 260).rotateX(-Math.PI / 2), std({ color: col('#9cb0cf'), roughness: 0.25, metalness: 0.55 }));
  lake.position.set(0, -0.6, -170);
  scene.add(lake);
  const hillMat = (h) => std({ color: col(h), roughness: 1, flatShading: true });
  [['#7b6d8f', -260, -330, 150, 0.16], ['#857596', -60, -360, 190, 0.13], ['#6c6184', 150, -320, 130, 0.17], ['#8f7d97', 330, -380, 200, 0.12], ['#776a8a', -430, -360, 170, 0.13], ['#665a78', 40, -270, 90, 0.11]]
    .forEach(([c, x, z, r, k]) => {
      const m = new T.Mesh(new T.SphereGeometry(r, 18, 10), hillMat(c));
      m.position.set(x, -r * k * 0.25, z); m.scale.set(1, k, 0.5);
      scene.add(m);
    });

  // cypresses + bushes masking the ground edge
  const cypMat = std({ color: col('#2f4a26'), flatShading: true });
  for (let i = 0; i < 16; i++) {
    const h = 6 + rnd() * 5;
    const m = new T.Mesh(new T.ConeGeometry(0.9 + rnd() * 0.5, h, 6), cypMat);
    m.position.set(-90 + rnd() * 190, h / 2, -38 - rnd() * 8);
    m.castShadow = true;
    scene.add(m);
  }
  const bushMat = std({ color: col('#3f5a2b'), flatShading: true });
  for (let i = 0; i < 40; i++) {
    const r = 1.2 + rnd() * 2.2;
    const m = new T.Mesh(new T.IcosahedronGeometry(r, 0), bushMat);
    m.position.set(-120 + rnd() * 240, r * 0.4, -36 - rnd() * 6);
    m.scale.y = 0.7;
    scene.add(m);
  }

  // olive trees
  const trees = [];
  const oliveLeaf = [std({ color: col('#7f8c55'), flatShading: true, roughness: 0.9 }), std({ color: col('#93a06a'), flatShading: true, roughness: 0.9 }), std({ color: col('#6c7a48'), flatShading: true, roughness: 0.9 })];
  const barkMat = std({ color: col('#5b4a3a'), roughness: 1, flatShading: true });
  const makeOlive = (x, z, s, lean = 0.2) => {
    const g = new T.Group();
    const t1 = new T.Mesh(new T.CylinderGeometry(0.18, 0.32, 2.2, 6).translate(0, 1.1, 0), barkMat);
    t1.rotation.z = lean; t1.castShadow = true; g.add(t1);
    const t2 = new T.Mesh(new T.CylinderGeometry(0.1, 0.18, 1.8, 5).translate(0, 0.9, 0), barkMat);
    t2.position.set(-Math.sin(lean) * 2.1, Math.cos(lean) * 2.1, 0); t2.rotation.z = -lean * 1.6; t2.castShadow = true; g.add(t2);
    const crown = new T.Group();
    for (let i = 0; i < 11; i++) {
      const r = 0.7 + rnd() * 0.8;
      const m = new T.Mesh(new T.IcosahedronGeometry(r, 1), oliveLeaf[i % 3]);
      m.position.set((rnd() - 0.5) * 3.6, 3.2 + rnd() * 1.4, (rnd() - 0.5) * 3);
      m.scale.y = 0.65; m.castShadow = true;
      crown.add(m);
    }
    crown.position.x = -Math.sin(lean) * 1.6;
    g.add(crown);
    g.position.set(x, 0, z); g.scale.setScalar(s);
    g.userData.crown = crown; g.userData.ph = rnd() * 6;
    scene.add(g); trees.push(g);
    return g;
  };
  makeOlive(17, 12, 1.7, -0.25);
  makeOlive(-14, -9, 1.25, 0.2);
  makeOlive(14, -11, 1.1, -0.15);
  makeOlive(-24, 4, 1.4, 0.25);

  // drystone wall in the foreground
  const rockMats = ['#8f877a', '#a39a8a', '#7f776a', '#968b78'].map((h) => std({ color: col(h), flatShading: true, roughness: 1 }));
  {
    const a = new T.Vector3(5, 0, 17.5), b = new T.Vector3(24, 0, 9);
    const n = 34;
    for (let layer = 0; layer < 2; layer++) {
      for (let i = 0; i < n; i++) {
        const t = (i + (layer ? 0.5 : 0)) / n;
        const p = a.clone().lerp(b, t);
        const r = 0.38 + rnd() * 0.22;
        const m = new T.Mesh(new T.DodecahedronGeometry(r, 0), rockMats[(rnd() * 4) | 0]);
        m.position.set(p.x + (rnd() - 0.5) * 0.2, r * 0.75 + layer * 0.55, p.z + (rnd() - 0.5) * 0.25);
        m.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
        m.scale.set(1.2, 0.8, 1);
        m.castShadow = true; m.receiveShadow = true;
        scene.add(m);
      }
    }
  }

  /* ---------- the build timeline ---------- */
  const anims = [];
  const add = (obj, a, b, type, extra = {}) => { anims.push(Object.assign({ obj, a, b, type }, extra)); scene.add(obj); return obj; };

  // 1) glowing plot outline
  const lineMat = new T.MeshBasicMaterial({ color: col('#ffffff'), transparent: true, fog: false });
  const lineGlowMat = new T.MeshBasicMaterial({ color: col('#fff1dc'), transparent: true, opacity: 0.35, blending: T.AdditiveBlending, depthWrite: false, fog: false });
  const corners = [[-9.2, 6.0], [9.2, 6.0], [9.2, -5.6], [-9.2, -5.6]];
  for (let i = 0; i < 4; i++) {
    const [x0, z0] = corners[i], [x1, z1] = corners[(i + 1) % 4];
    const len = Math.hypot(x1 - x0, z1 - z0);
    const g = new T.Group();
    g.position.set(x0, 0.04, z0);
    g.rotation.y = Math.atan2(-(z1 - z0), x1 - x0);
    g.add(new T.Mesh(new T.BoxGeometry(len, 0.04, 0.07).translate(len / 2, 0, 0), lineMat));
    g.add(new T.Mesh(new T.BoxGeometry(len, 0.02, 0.5).translate(len / 2, 0, 0), lineGlowMat));
    add(g, 0.015 + i * 0.03, 0.045 + i * 0.03, 'grow');
    const post = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, 0.7, 8).translate(0, 0.35, 0), lineMat);
    post.position.set(x0, 0, z0);
    add(post, 0.012 + i * 0.03, 0.04 + i * 0.03, 'pop');
  }

  // 2) foundation + walls
  const plaster = std({ color: col('#ede6da'), roughness: 0.9 });
  const floorMat = std({ color: col('#cbbb9f'), roughness: 0.7 });
  add(boxMM(-8.3, 8.3, 0, 0.18, -4.8, 4.9, floorMat), 0.13, 0.19, 'rise');

  const H = 3.4;
  const walls = [
    [-8, -3.2, -4.5, 4.5, H],      // left stone volume
    [-3.4, -2.5, -4.5, 5.3, H],    // stone blade
    [-2.5, 8, -4.5, -4.1, H],      // back wall
    [7.6, 8, -4.1, 0.8, H],        // right side wall
  ];
  walls.forEach(([x0, x1, z0, z1, h], i) => {
    const w = Math.max(x1 - x0, z1 - z0);
    add(boxMM(x0, x1, 0.18, 0.18 + h, z0, z1, stoneMat(w, h)), 0.18 + i * 0.05, 0.3 + i * 0.05, 'rise');
  });
  // door + windows in the stone volume
  const woodMat = std({ color: col('#3a2a1d'), roughness: 0.6 });
  add(boxMM(-6.2, -5.0, 0.18, 2.7, 4.48, 4.58, woodMat), 0.36, 0.42, 'rise');
  const darkGlass = std({ color: col('#1b2428'), roughness: 0.1, metalness: 0.6 });
  add(boxMM(-7.6, -6.7, 1.2, 2.8, 4.48, 4.56, darkGlass), 0.38, 0.44, 'rise');

  // interior (visible through the glass)
  const glowWall = std({ color: col('#3d2f24'), emissive: col('#ffb46b'), emissiveIntensity: 0 });
  add(boxMM(-2.5, 7.6, 0.18, 3.4, -4.12, -4.08, glowWall), 0.3, 0.38, 'rise');
  const sofaMat = std({ color: col('#d8cfc2'), roughness: 1 });
  const interior = new T.Group();
  interior.add(boxMM(0.2, 4.8, 0.18, 0.95, -3.1, -2.1, sofaMat));
  interior.add(boxMM(3.8, 4.8, 0.18, 0.95, -2.1, 0.2, sofaMat));
  interior.add(boxMM(1.4, 3.2, 0.18, 0.55, -1.4, -0.4, std({ color: col('#6b5646'), roughness: 0.5 })));
  interior.add(boxMM(-1.8, 0.2, 0.18, 1.0, 0.4, 1.6, std({ color: col('#7a5c43'), roughness: 0.6 })));
  const pendantMat = std({ color: col('#2a2420'), emissive: col('#ffcf8a'), emissiveIntensity: 0 });
  interior.add(boxMM(-1.4, -0.2, 2.4, 2.5, 0.85, 1.15, pendantMat));
  add(interior, 0.6, 0.7, 'pop', { center: true });

  // 3) roof slab with LED strip
  const roof = new T.Group();
  roof.add(boxMM(-8.6, 8.7, 3.58, 3.98, -5.0, 5.9, plaster));
  const ledMat = std({ color: col('#fff4e0'), emissive: col('#ffd59a'), emissiveIntensity: 0 });
  roof.add(boxMM(-2.5, 8.6, 3.54, 3.58, 5.55, 5.75, ledMat));
  add(roof, 0.42, 0.54, 'drop');

  // 4) glass facade
  const glassMat = new T.MeshStandardMaterial({ color: col('#9fb7c2'), roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.28 });
  const frameMat = std({ color: col('#1d1d1d'), roughness: 0.5, metalness: 0.4 });
  const panels = 5, gx0 = -2.5, gx1 = 7.6, pw = (gx1 - gx0) / panels;
  for (let i = 0; i < panels; i++) {
    const g = new T.Group();
    const x0 = gx0 + i * pw;
    const pane = boxMM(x0 + 0.04, x0 + pw - 0.04, 0.18, 3.58, 4.44, 4.48, glassMat);
    pane.castShadow = false;
    g.add(pane);
    g.add(boxMM(x0, x0 + 0.08, 0.18, 3.58, 4.4, 4.52, frameMat));
    add(g, 0.52 + i * 0.022, 0.6 + i * 0.022, 'rise');
  }
  add(boxMM(gx1 - 0.08, gx1 + 0.06, 0.18, 3.58, 4.4, 4.52, frameMat), 0.62, 0.64, 'rise');
  {
    const g = new T.Group();
    const pane = boxMM(7.78, 7.82, 0.18, 3.58, 0.8, 4.45, glassMat); pane.castShadow = false;
    g.add(pane);
    add(g, 0.6, 0.66, 'rise');
  }

  // 5) terrace + pool
  const travertine = std({ color: col('#e0d4be'), roughness: 0.8 });
  const px0 = -0.6, px1 = 9.4, pz0 = 6.4, pz1 = 9.6, tY = 0.2;
  [[-9.4, 12, 4.9, pz0], [-9.4, 12, pz1, 11.2], [-9.4, px0, pz0, pz1], [px1, 12, pz0, pz1]].forEach(([x0, x1, z0, z1], i) => {
    add(boxMM(x0, x1, 0, tY, z0, z1, travertine), 0.62 + i * 0.02, 0.7 + i * 0.02, 'rise');
  });
  add(boxMM(px0, px1, 0, 0.02, pz0, pz1, std({ color: col('#145d68'), roughness: 0.6 })), 0.66, 0.7, 'rise');

  const waterGeo = new T.PlaneGeometry(px1 - px0, pz1 - pz0, 40, 12).rotateX(-Math.PI / 2).translate((px1 - px0) / 2, 0, 0);
  const waterMat = std({ color: col('#36c0c4'), roughness: 0.08, metalness: 0.25, emissive: col('#14a3ad'), emissiveIntensity: 0.05 });
  const water = new T.Mesh(waterGeo, waterMat);
  water.position.set(px0, tY - 0.05, (pz0 + pz1) / 2);
  water.receiveShadow = true;
  add(water, 0.7, 0.8, 'fill');

  // 6) garden details
  const loungerMat = std({ color: col('#f1ebe1'), roughness: 0.9 });
  [-6.6, -4.4].forEach((x, i) => {
    const g = new T.Group();
    g.add(boxMM(-0.45, 0.45, tY, tY + 0.35, -1.0, 1.0, loungerMat));
    const back = boxMM(-0.45, 0.45, 0, 0.12, 0, 0.8, loungerMat);
    back.position.set(0, tY + 0.35, -1.0); back.rotation.x = -0.9;
    g.add(back);
    g.position.set(x, 0, 8.2);
    add(g, 0.74 + i * 0.03, 0.82 + i * 0.03, 'pop');
  });
  const potMat = std({ color: col('#2b2a28'), roughness: 0.7 });
  [[-6.9, 5.4], [-4.3, 5.4], [7.2, 5.4]].forEach(([x, z], i) => {
    const g = new T.Group();
    g.add(new T.Mesh(new T.CylinderGeometry(0.34, 0.26, 0.75, 14).translate(0, tY + 0.37, 0), potMat));
    const t = new T.Mesh(new T.CylinderGeometry(0.04, 0.06, 1.0, 5).translate(0, tY + 1.2, 0), barkMat); g.add(t);
    for (let k = 0; k < 4; k++) {
      const m = new T.Mesh(new T.IcosahedronGeometry(0.38, 1), oliveLeaf[k % 3]);
      m.position.set((rnd() - 0.5) * 0.6, tY + 1.8 + rnd() * 0.4, (rnd() - 0.5) * 0.5); m.castShadow = true;
      g.add(m);
    }
    g.children.forEach((c) => { c.castShadow = true; });
    g.position.set(x, 0, z);
    add(g, 0.76 + i * 0.025, 0.84 + i * 0.025, 'pop');
  });
  // stepping stones
  for (let i = 0; i < 6; i++) {
    const m = boxMM(-0.7, 0.7, 0, 0.06, -0.4, 0.4, travertine);
    m.position.set(2.4 + i * 0.35, 0, 12.2 + i * 1.25);
    m.rotation.y = 0.15;
    add(m, 0.78 + i * 0.012, 0.82 + i * 0.012, 'pop');
  }

  // 7) evening lights
  const warmEmit = (o) => std(Object.assign({ color: col('#2a2420'), emissive: col('#ffc27a'), emissiveIntensity: 0 }, o));
  const sconceMat = warmEmit();
  const sconces = [[-2.95, 2.3, 5.33], [-5.6, 2.9, 4.6], [-7.3, 2.9, 4.6]];
  const glowSprites = [];
  const addGlow = (x, y, z, s, color = '#ffc27a') => {
    const sp = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color: col(color), transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false }));
    sp.position.set(x, y, z); sp.scale.set(s, s, 1);
    scene.add(sp); glowSprites.push(sp);
    return sp;
  };
  sconces.forEach(([x, y, z]) => {
    add(box(0.18, 0.32, 0.12, sconceMat, x, y, z), 0.7, 0.76, 'pop');
    addGlow(x, y + 0.1, z + 0.15, 1.1);
  });
  const bollardMat = std({ color: col('#262422'), roughness: 0.6 });
  const bollardTop = warmEmit();
  [[1.6, 12.4], [4.4, 14.0], [1.9, 15.2], [4.9, 16.6], [-9.0, 11.6], [11.6, 11.6]].forEach(([x, z]) => {
    const g = new T.Group();
    g.add(box(0.14, 0.55, 0.14, bollardMat), box(0.15, 0.08, 0.15, bollardTop, 0, 0.5, 0));
    g.position.set(x, 0, z);
    add(g, 0.78, 0.84, 'pop');
    addGlow(x, 0.5, z, 0.9);
  });
  const poolLightMat = warmEmit({ emissive: col('#bff6ff') });
  for (let i = 0; i < 4; i++) {
    const x = px0 + 1.2 + i * 2.5;
    add(box(0.18, 0.06, 0.04, poolLightMat, x, tY - 0.16, pz0 + 0.03), 0.72, 0.76, 'pop');
    addGlow(x, tY - 0.02, pz0 + 0.35, 1.0, '#9ff3ff');
  }
  const interiorLight = new T.PointLight(col('#ffb067'), 0, 16, 2);
  interiorLight.position.set(2.5, 2.7, 0.5);
  scene.add(interiorLight);
  const poolLight = new T.PointLight(col('#5fe3ff'), 0, 9, 2);
  poolLight.position.set(4.4, 0.6, 8.0);
  scene.add(poolLight);
  const ledGlow = addGlow(3, 3.3, 5.8, 0, '#ffd59a');

  // anims: initial state
  anims.forEach((an) => {
    an.base = an.obj.position.clone();
    an.done = -1;
  });

  const applyProgress = (p) => {
    for (const an of anims) {
      const t = seg(p, an.a, an.b);
      if (t === an.done) continue;
      an.done = t;
      const o = an.obj;
      o.visible = t > 0.0001;
      if (!o.visible) continue;
      switch (an.type) {
        case 'rise': o.scale.y = Math.max(0.0001, easeOut(t)); break;
        case 'grow': o.scale.x = Math.max(0.0001, easeInOut(t)); break;
        case 'pop': o.scale.setScalar(Math.max(0.0001, easeBack(t))); break;
        case 'fill': o.scale.x = Math.max(0.0001, easeInOut(t)); break;
        case 'drop': o.position.y = an.base.y + (1 - easeOut(t)) * 7; break;
      }
    }
    // outline fades once the walls are up
    const fade = 1 - seg(p, 0.46, 0.62);
    lineMat.opacity = fade; lineGlowMat.opacity = 0.35 * fade;

    // evening: lights on
    const L = easeInOut(seg(p, 0.8, 0.98));
    skyU.dusk.value = L * 0.75;
    sun.intensity = lerp(2.1, 1.0, L);
    hemi.intensity = lerp(0.75, 0.38, L);
    fill.intensity = lerp(0.55, 0.3, L);
    scene.fog.color.setRGB(lerp(0.85, 0.46, L), lerp(0.66, 0.36, L), lerp(0.55, 0.42, L));
    sunGlow.material.opacity = lerp(0.85, 0.5, L);
    clouds.forEach((c) => { c.material.opacity = lerp(0.55, 0.38, L); });
    glowWall.emissiveIntensity = L * 0.9;
    pendantMat.emissiveIntensity = L * 2.2;
    ledMat.emissiveIntensity = L * 2.5;
    sconceMat.emissiveIntensity = L * 3;
    bollardTop.emissiveIntensity = L * 3;
    poolLightMat.emissiveIntensity = L * 3;
    waterMat.emissiveIntensity = 0.05 + L * 0.55;
    interiorLight.intensity = L * 2.4;
    poolLight.intensity = L * 1.6;
    glowSprites.forEach((s) => { s.material.opacity = L * 0.55; });
    ledGlow.scale.set(11 * L + 0.001, 0.8 * L + 0.001, 1);
    renderer.toneMappingExposure = lerp(1.05, 1.12, L);
  };

  /* ---------- camera ---------- */
  const camFrom = { pos: new T.Vector3(3, 10, 40), look: new T.Vector3(0.5, 1.0, 0) };
  const camTo = { pos: new T.Vector3(13, 5, 30), look: new T.Vector3(2, 1.7, 2.5) };
  const tmpPos = new T.Vector3(), tmpLook = new T.Vector3();
  let aspect = 1;

  const placeCamera = (p, mx, my, time) => {
    const t = easeInOut(seg(p, 0.05, 1));
    tmpPos.lerpVectors(camFrom.pos, camTo.pos, t);
    tmpLook.lerpVectors(camFrom.look, camTo.look, t);
    // narrow screens: step back so the whole house fits
    const k = aspect < 1 ? 1 + (1 - aspect) * 1.25 : 1 + Math.min(0.15, Math.max(0, aspect - 1.2) * 0.3);
    tmpPos.sub(tmpLook).multiplyScalar(k).add(tmpLook);
    // gentle breathing + mouse parallax
    tmpPos.x += mx * 1.8 + Math.sin(time * 0.25) * 0.25;
    tmpPos.y += -my * 0.9 + Math.sin(time * 0.31) * 0.08;
    const look = tmpLook.clone();
    // keep the house clear of the text: right of centre on wide screens, high on tall ones
    if (aspect < 1) look.y -= (1 - aspect) * 6;
    camera.position.copy(tmpPos);
    camera.lookAt(look);
  };

  const resize = () => {
    const w = hero.clientWidth, h = hero.clientHeight;
    renderer.setSize(w, h, false);
    aspect = w / h;
    camera.aspect = aspect;
    camera.fov = aspect < 1 ? 42 : 35;
    // on wide screens shift the image right so the house sits beside the title
    camera.filmOffset = aspect > 1.15 ? -Math.min(10, (aspect - 1.15) * 22) : 0;
    camera.updateProjectionMatrix();
  };
  addEventListener('resize', resize);
  resize();

  /* ---------- input ---------- */
  let target = 0, current = 0, interacted = false, lastInput = performance.now();
  let mx = 0, my = 0, smx = 0, smy = 0;
  const advance = (amt) => { target = Math.min(1, target + amt); interacted = true; lastInput = performance.now(); };

  let px = null, py = null;
  hero.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const r = hero.getBoundingClientRect();
    mx = ((e.clientX - r.left) / r.width) * 2 - 1;
    my = ((e.clientY - r.top) / r.height) * 2 - 1;
    if (px !== null) advance(Math.hypot(e.clientX - px, e.clientY - py) / (innerWidth * 4.5));
    px = e.clientX; py = e.clientY;
  });
  hero.addEventListener('pointerleave', () => { px = py = null; mx = my = 0; });

  let tx = null, ty = null;
  hero.addEventListener('touchstart', (e) => { const t = e.touches[0]; tx = t.clientX; ty = t.clientY; }, { passive: true });
  hero.addEventListener('touchmove', (e) => {
    const t = e.touches[0];
    if (tx !== null) advance(Math.hypot(t.clientX - tx, t.clientY - ty) / (innerHeight * 2));
    tx = t.clientX; ty = t.clientY;
    mx = (t.clientX / innerWidth) * 2 - 1;
  }, { passive: true });
  hero.addEventListener('touchend', () => { tx = ty = null; }, { passive: true });

  replay.addEventListener('click', () => {
    target = 0; current = 0; interacted = false; lastInput = performance.now();
    replay.hidden = true; hint.classList.remove('is-hidden');
  });

  const phases = [
    [0, 'Il terreno'], [0.015, 'Il tracciato'], [0.13, 'Fondazioni e murature'], [0.42, 'La copertura'],
    [0.52, 'Le vetrate'], [0.62, 'Piscina e giardino'], [0.8, 'Luci accese'], [0.985, 'La tua casa'],
  ];
  let lastPhase = '';

  let visible = true;
  if ('IntersectionObserver' in window) new IntersectionObserver(([en]) => { visible = en.isIntersecting; }).observe(hero);

  /* ---------- loop ---------- */
  let prev = performance.now();
  const start = prev;
  const loop = (now) => {
    requestAnimationFrame(loop);
    const dt = Math.min(50, now - prev); prev = now;
    if (!visible || document.hidden) return;
    const time = (now - start) / 1000;

    if (isTouch && !reduceMotion && target < 1 && now - lastInput > 1400) target = Math.min(1, target + dt / 12000);

    const k = reduceMotion ? 1 : 1 - Math.pow(0.004, dt / 1000);
    current += (target - current) * k;
    if (Math.abs(target - current) < 0.0004) current = target;
    const mk = 1 - Math.pow(0.02, dt / 1000);
    smx += (mx - smx) * mk; smy += (my - smy) * mk;

    applyProgress(current);
    placeCamera(current, reduceMotion ? 0 : smx, reduceMotion ? 0 : smy, reduceMotion ? 0 : time);

    // ambient life
    if (!reduceMotion) {
      trees.forEach((g) => { g.userData.crown.rotation.z = Math.sin(time * 0.7 + g.userData.ph) * 0.02; });
      if (water.visible) {
        const pos = waterGeo.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i), z = pos.getZ(i);
          pos.setY(i, Math.sin(x * 1.6 + time * 1.6) * 0.012 + Math.cos(z * 2.3 - time * 1.2) * 0.01);
        }
        pos.needsUpdate = true;
        waterGeo.computeVertexNormals();
      }
    }

    renderer.render(scene, camera);

    bar.style.transform = `scaleX(${current})`;
    let label = phases[0][1];
    for (const [p, l] of phases) if (current >= p) label = l;
    if (label !== lastPhase) { phaseEl.textContent = label; lastPhase = label; }
    if (interacted && current > 0.03) hint.classList.add('is-hidden');
    if (current >= 0.999 && replay.hidden) replay.hidden = false;
  };
  requestAnimationFrame(loop);
  hero.classList.add('is-ready');
  hero.zbSet = (v) => { target = current = v; };
})();
