/* Orbit Assay landing page: a scroll-driven mission story.
   Scroll progress p (0..1) drives two Three.js scenes (the globe and the ground),
   the captions, the telemetry panel and the mission strip.
   Every telemetry value here is simulated. */
(function () {
  'use strict';
  const T = window.THREE;
  if (!T || !window.OA_TEX) return;
  // physically based colour pipeline: hex colours are sRGB, lighting runs in linear space
  if (T.ColorManagement) T.ColorManagement.legacyMode = false;

  /* ------------------------------------------------------------------ helpers */
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (t) => t * t * (3 - 2 * t);
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const range = (p, a, b) => clamp((p - a) / (b - a), 0, 1);
  const bump = (x, c, w) => Math.exp(-((x - c) / w) * ((x - c) / w));
  const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
  const vnoise = (x) => { const i = Math.floor(x); const f = x - i; return lerp(hash(i), hash(i + 1), sstep(f)) * 2 - 1; };
  const mq = (q) => window.matchMedia(q).matches;
  const REDUCE = mq('(prefers-reduced-motion: reduce)');
  const SMALL = mq('(max-width: 760px)');
  const params = new URLSearchParams(location.search);
  const FORCED = params.has('p') ? clamp(parseFloat(params.get('p')) || 0, 0, 1) : null;
  const $ = (id) => document.getElementById(id);

  function keyed(keys, p) {
    if (p <= keys[0][0]) return keys[0].slice(1);
    for (let i = 0; i < keys.length - 1; i++) {
      const a = keys[i];
      const b = keys[i + 1];
      if (p <= b[0]) {
        const t = ease((p - a[0]) / (b[0] - a[0]));
        return a.slice(1).map((arr, k) => arr.map((v, j) => lerp(v, b[k + 1][j], t)));
      }
    }
    return keys[keys.length - 1].slice(1);
  }
  const V = (a) => new T.Vector3(a[0], a[1], a[2]);
  const A = (v) => [v.x, v.y, v.z];
  function slerpDir(a, b, t, out) {
    const d = clamp(a.dot(b), -1, 1);
    const th = Math.acos(d);
    if (th < 1e-5) return out.copy(a);
    const s = Math.sin(th);
    return out.copy(a).multiplyScalar(Math.sin((1 - t) * th) / s).addScaledVector(b, Math.sin(t * th) / s);
  }
  const mixDir = (a, b, t) => slerpDir(a, b, t, new T.Vector3());

  function radialTexture(stops, size) {
    const c = document.createElement('canvas');
    c.width = c.height = size || 128;
    const g = c.getContext('2d');
    const r = c.width / 2;
    const grd = g.createRadialGradient(r, r, 0, r, r, r);
    stops.forEach(([o, col]) => grd.addColorStop(o, col));
    g.fillStyle = grd;
    g.fillRect(0, 0, c.width, c.height);
    const t = new T.CanvasTexture(c);
    t.encoding = T.sRGBEncoding;
    return t;
  }
  const rnd = (a, b) => a + Math.random() * (b - a);
  function canvasTex(w, h, draw, srgb) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    draw(c.getContext('2d'), w, h);
    const t = new T.CanvasTexture(c);
    if (srgb) t.encoding = T.sRGBEncoding;
    t.anisotropy = 8;
    return t;
  }
  // crinkled multi-layer insulation foil: random folds -> height field -> normal map
  function crinkleNormal(size) {
    const H = new Float32Array(size * size);
    for (let k = 0; k < 70; k++) {
      const a = Math.random() * Math.PI;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const period = rnd(10, 46);
      const off = Math.random() * period;
      const amp = rnd(0.3, 1.0);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const t = ((((x * ca + y * sa + off) % period) + period) % period) / period;
          H[y * size + x] += amp * Math.abs(t - 0.5);
        }
      }
    }
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    const img = g.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        const dx = H[y * size + ((x + 1) % size)] - H[y * size + ((x - 1 + size) % size)];
        const dy = H[((y + 1) % size) * size + x] - H[((y - 1 + size) % size) * size + x];
        let nx = -dx * 1.6;
        let ny = -dy * 1.6;
        const l = Math.hypot(nx, ny, 1);
        nx /= l; ny /= l;
        img.data[i * 4] = (nx * 0.5 + 0.5) * 255;
        img.data[i * 4 + 1] = (ny * 0.5 + 0.5) * 255;
        img.data[i * 4 + 2] = (1 / l * 0.5 + 0.5) * 255;
        img.data[i * 4 + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    const t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    return t;
  }
  function buildEnv(renderer, fill) {
    const pm = new T.PMREMGenerator(renderer);
    const sc = new T.Scene();
    fill(sc);
    const tex = pm.fromScene(sc, 0.035).texture;
    pm.dispose();
    return tex;
  }
  const ENV_VS = 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  const DOT_TEX = radialTexture([[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,0.75)'], [1, 'rgba(255,255,255,0)']], 64);
  const GLOW_TEX = radialTexture([[0, 'rgba(255,250,235,1)'], [0.18, 'rgba(255,214,150,0.9)'], [0.45, 'rgba(255,128,60,0.35)'], [1, 'rgba(255,80,30,0)']], 128);
  const WARM_TEX = radialTexture([[0, 'rgba(255,244,220,1)'], [0.25, 'rgba(255,214,160,0.55)'], [1, 'rgba(255,190,120,0)']], 64);

  /* ------------------------------------------------------------ mission model */
  const P = { launch: 0.466, orbit: 0.64, deorbit: 0.745, entry: 0.755, chutes: 0.85, splash: 0.903, lab: 0.93 };
  const DAY = 86400;
  const ORBIT_S = 14 * DAY;
  const SPLASH_MET = ORBIT_S + 3060;

  function met(p) {
    if (p < 0.36) return -DAY * lerp(92, 1, p / 0.36);
    if (p < P.launch) return -21600 * (1 - range(p, 0.36, P.launch));
    if (p < P.orbit) return 530 * range(p, P.launch, P.orbit);
    if (p < P.deorbit) return 530 + (ORBIT_S - 530) * range(p, P.orbit, P.deorbit);
    if (p < P.entry) return ORBIT_S + 600 * range(p, P.deorbit, P.entry);
    if (p < P.chutes) return ORBIT_S + 600 + 1800 * range(p, P.entry, P.chutes);
    if (p < P.splash) return ORBIT_S + 2400 + 660 * range(p, P.chutes, P.splash);
    if (p < P.lab) return SPLASH_MET + 7200 * range(p, P.splash, P.lab);
    return SPLASH_MET + 7200 + (48 * 3600 - 7200) * range(p, P.lab, 1);
  }
  const pad2 = (n) => String(Math.floor(n)).padStart(2, '0');
  const hms = (s) => { s = Math.max(0, s); return pad2(s / 3600) + ':' + pad2((s % 3600) / 60) + ':' + pad2(s % 60); };
  function clockText(p) {
    const m = met(p);
    if (m <= -DAY) return 'L−' + Math.ceil(-m / DAY) + ' d';
    if (m < 0) return 'T−' + hms(-m);
    if (p >= P.splash) {
      const s = m - SPLASH_MET;
      return s < 6 * 3600 ? 'Splashdown +' + hms(s) : 'Splashdown +' + Math.floor(s / 3600) + ' h';
    }
    if (m < DAY) return 'T+' + hms(m);
    return 'T+' + Math.floor(m / DAY) + ' d ' + hms(m % DAY).slice(0, 5);
  }

  const PHASES = [
    [0, 'Defining the question'], [0.17, 'Fit assessment'], [0.265, 'Approval and booking'],
    [0.36, 'Integration'], [0.4, 'On the pad'], [P.launch, 'Liftoff'], [0.481, 'Max-Q'],
    [0.497, 'First stage burn'], [0.517, 'Main engine cutoff'], [0.5195, 'Stage separation'],
    [0.522, 'Second stage burn'], [0.632, 'Orbit insertion'], [0.645, 'Experiment running'],
    [P.deorbit, 'Deorbit burn'], [P.entry, 'Reentry'], [0.795, 'Peak heating'], [0.825, 'Descent'],
    [P.chutes, 'Parachutes'], [P.splash, 'Splashdown'], [0.912, 'Recovery'], [P.lab, 'Sample to lab'],
    [0.962, 'Comparison'],
  ];
  function phaseName(p) {
    let n = PHASES[0][1];
    for (let i = 0; i < PHASES.length; i++) if (p >= PHASES[i][0]) n = PHASES[i][1];
    return n;
  }

  function ascentAlt(s) {
    if (s <= 160) return 68 * Math.pow(s / 160, 2.1);
    if (s <= 168) return 68 + (s - 160) * 1.1;
    const u = clamp((s - 168) / 352, 0, 1);
    return 76.8 + (500 - 76.8) * (1 - Math.pow(1 - u, 2.2));
  }
  const orbitAngle = (p) => range(p, P.orbit, P.entry) * Math.PI * 2 * 9;
  function altKm(p) {
    if (p < P.launch) return 0.003;
    if (p < P.orbit) return ascentAlt(met(p));
    if (p < P.entry) return 500 + 7 * Math.sin(orbitAngle(p));
    if (p < P.chutes) {
      const r = range(p, P.entry, P.chutes);
      return r < 0.35 ? 500 - 380 * sstep(r / 0.35) : 8 + 112 * Math.pow(1 - (r - 0.35) / 0.65, 1.6);
    }
    if (p < P.splash) return 8 * (1 - sstep(range(p, P.chutes, P.splash)));
    return 0;
  }
  function airTemp(h) {
    if (h < 11) return 15 - 6.5 * h;
    if (h < 20) return -56.5;
    if (h < 32) return -56.5 + (h - 20);
    if (h < 47) return -44.5 + 2.8 * (h - 32);
    if (h < 51) return -2.5;
    if (h < 71) return -2.5 - 2.8 * (h - 51);
    return -58.5 - 2 * (h - 71);
  }
  const soundSpeed = (h) => 20.05 * Math.sqrt(airTemp(Math.min(h, 85)) + 273.15);
  const sunlit = (p) => sstep(clamp(Math.cos(orbitAngle(p) + 0.6) * 2 + 0.5, 0, 1));
  function saa(p) {
    const k = orbitAngle(p) / (Math.PI * 2);
    const frac = k - Math.floor(k);
    return bump(frac, 0.62, 0.028) * (Math.floor(k) % 3 === 1 ? 0.35 : 1);
  }

  function telemetry(p, t) {
    const j = (rate, seed) => vnoise(t * rate + seed * 17.3);
    const m = met(p);
    const h = altKm(p);
    const pre = p < P.launch;
    const asc = p >= P.launch && p < P.orbit;
    const orb = p >= P.orbit && p < P.entry;
    const ent = p >= P.entry && p < P.chutes;
    const chu = p >= P.chutes && p < P.splash;
    const aft = p >= P.splash;
    const lab = p >= P.lab;
    const r = range(p, P.entry, P.chutes);
    const rc = range(p, P.chutes, P.splash);
    const sl = orb ? sunlit(p) : 0;
    const o = {};

    let v = 0;
    if (asc) v = m <= 160 ? 2200 * Math.pow(m / 160, 1.9) : m < 168 ? 2200 : 2200 + 5410 * Math.pow(clamp((m - 168) / 352, 0, 1), 1.35);
    else if (orb) v = 7612 + 9 * Math.sin(orbitAngle(p));
    else if (ent) v = r < 0.35 ? 7612 + 60 * r : 60 + 7590 * Math.pow(1 - (r - 0.35) / 0.65, 1.7);
    else if (chu) v = lerp(60, 7.2, sstep(rc));

    let a = 1;
    if (asc) {
      if (m < 160) { a = 1.2 + 2.65 * Math.pow(m / 160, 1.6); if (m > 52 && m < 88) a *= 0.86; }
      else if (m < 170) a = 0.003;
      else if (m < 520) a = 0.75 + 2.7 * Math.pow((m - 170) / 350, 1.5);
      else a = 6e-6;
    } else if (orb) a = p < P.deorbit ? (4.6 + 2.4 * j(0.8, 1)) * 1e-6 : 0.11;
    else if (ent) a = r < 0.35 ? 3e-6 + 2e-6 * j(1, 2) : 0.04 + 7.2 * bump(r, 0.62, 0.14);
    else if (chu) a = 1 + 0.7 * bump(rc, 0.05, 0.025) + 1.6 * bump(rc, 0.24, 0.04);
    else if (aft && p < 0.914) a = 1 + 7.6 * bump(p, 0.9045, 0.0018);
    if (a > 0.01) a *= 1 + 0.008 * j(7, 3);

    const rho = h < 120 ? 1.225 * Math.exp(-h / 8.5) : 0;
    const q = asc ? 0.5 * rho * v * v / 1000 : ent ? 17.5 * bump(r, 0.6, 0.12) : chu ? 0.03 * (1 - rc) : 0;
    const mach = asc || ent ? (h < 90 ? v / soundSpeed(h) : NaN) : chu ? v / 330 : 0;
    let presPa = h < 100 ? 101325 * Math.exp(-h / 7.6) : 0.03 * Math.exp(-(h - 100) / 45) * (1 + 0.15 * j(0.4, 4));
    let air = h < 86 ? airTemp(h) : NaN;
    if (pre) { air = 21.4 + 0.2 * j(0.3, 5); presPa = 101640 + 30 * j(0.2, 6); }
    if (aft) { air = lab ? 21.2 + 0.1 * j(0.3, 7) : 19.8 + 0.2 * j(0.3, 7); presPa = lab ? 101320 : 101710; }

    let skin;
    if (pre) skin = 23.8 + 0.2 * j(0.3, 8);
    else if (asc) skin = 24 + 104 * bump(m, 88, 46) - 10 * range(m, 200, 530);
    else if (orb) skin = -58 + 142 * sl + 1.5 * j(0.5, 9);
    else if (ent) skin = 40 + 1610 * bump(r, 0.56, 0.13);
    else if (chu) skin = lerp(160, 34, rc);
    else skin = lab ? 21.4 : lerp(34, 22, range(p, P.splash, P.lab));

    const heat = asc ? 27 * bump(m, 92, 38) : ent ? 1150 * bump(r, 0.55, 0.11) : 0;
    let solar = 0;
    if (asc) solar = 1361 * sstep(range(h, 90, 260));
    else if (orb) solar = 1361 * sl;
    else if (ent) solar = r < 0.5 ? 1361 : lerp(1361, 160, range(r, 0.5, 1));
    else if (chu) solar = 160 + 60 * rc;
    else if (aft && !lab) solar = 230;

    let mag = 45.9;
    if (asc) mag = lerp(45.9, 38, range(m, 0, 530));
    else if (orb) mag = 31 + 13 * Math.sin(orbitAngle(p) + 0.9);
    else if (ent) mag = lerp(38, 45.4, r);
    else if (aft) mag = lab ? 47.1 : 45.2;
    mag += 0.08 * j(1.3, 10);

    let rad = 0.09;
    if (asc) rad = 0.09 + 16 * range(h, 40, 500);
    else if (orb) rad = 15.5 + 3 * j(0.5, 11) + 245 * saa(p);
    else if (ent) rad = lerp(16, 0.12, r);
    else if (aft) rad = lab ? 0.1 : 0.07;
    rad = Math.max(0.04, rad + (rad < 1 ? 0.01 * j(2, 12) : 0));

    let st = 22.0 + 0.09 * j(0.6, 13);
    if (asc) st += 0.32 * range(m, 0, 300);
    else if (orb) st += 0.17 * Math.sin(orbitAngle(p) + 0.4);
    else if (ent) st += 4.6 * bump(r, 0.82, 0.16);
    else if (chu) st += lerp(3.9, 2.0, rc);
    else if (aft) st += lab ? -0.2 : lerp(2.0, 0.6, range(p, P.splash, P.lab));

    const cp = 101.3 + 0.12 * j(0.4, 14) + (ent ? 0.9 * bump(r, 0.8, 0.15) : 0) + (chu ? 0.6 : 0) + (aft && !lab ? 0.5 : 0);
    const rh = 11.8 + 0.25 * j(0.3, 15);

    let vib = 0.002;
    if (asc) vib = m < 170 ? 0.35 + 5.6 * Math.exp(-m / 16) + 1.9 * bump(m, 74, 20) + 3.0 * bump(m, 165, 2.2) : 0.55 + 0.06 * j(4, 16);
    else if (orb) vib = p < P.deorbit ? 0.0004 + 0.00015 * j(3, 17) : 0.05;
    else if (ent) vib = 0.25 + 2.4 * bump(r, 0.6, 0.15);
    else if (chu) vib = 0.6 + 1.3 * bump(rc, 0.24, 0.04);
    else if (aft) vib = lab ? 0.001 : 0.05 + 6.1 * bump(p, 0.9045, 0.0018);

    let link = -58 + 1.5 * j(1, 18);
    if (asc) link = lerp(-60, -86, range(m, 0, 530)) + 2 * j(1, 18);
    else if (orb) link = Math.sin(orbitAngle(p) * 0.5 + 1.0) < -0.55 ? 'No contact' : -84 + 5 * j(0.7, 18);
    else if (ent) link = r > 0.42 && r < 0.74 ? 'Blackout' : -80 + 2 * j(1, 18);
    else if (chu) link = -71 + 2 * j(1, 18);
    else if (aft) link = lab ? 'Wired' : -60 + 1.5 * j(1, 18);

    let batt = 100;
    if (asc) batt = 100 - 0.8 * range(m, 0, 530);
    else if (orb) batt = 90.5 + 6.5 * sl - 2 * range(p, P.orbit, P.deorbit);
    else if (ent) batt = lerp(87, 83, r);
    else if (chu) batt = 82.4;
    else if (aft) batt = lab ? NaN : 81.6;

    o.alt = h; o.vel = v; o.q = q; o.mach = mach; o.pres = presPa; o.air = air; o.skin = skin; o.heat = heat;
    o.sun = solar; o.mag = mag; o.rad = rad; o.acc = a; o.stemp = st; o.cpres = cp; o.rh = rh; o.vib = vib;
    o.link = link; o.batt = batt;
    return o;
  }

  const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  const sci = (x) => {
    const e = Math.floor(Math.log10(x));
    const mnt = x / Math.pow(10, e);
    return mnt.toFixed(1) + ' × 10' + String(e).split('').map((c) => SUP[c] || c).join('');
  };
  const FMT = {
    alt: (v) => (v < 1 ? [(v * 1000).toFixed(0), 'm'] : [v.toFixed(v < 100 ? 2 : 1), 'km']),
    vel: (v) => (v < 1000 ? [v.toFixed(v < 100 ? 1 : 0), 'm/s'] : [(v / 1000).toFixed(3), 'km/s']),
    q: (v) => [v.toFixed(v < 10 ? 2 : 1), 'kPa'],
    mach: (v) => (isFinite(v) ? [v.toFixed(2), ''] : ['—', '']),
    pres: (v) => (v >= 1000 ? [(v / 1000).toFixed(1), 'kPa'] : v >= 0.01 ? [v.toFixed(2), 'Pa'] : [sci(v), 'Pa']),
    air: (v) => (isFinite(v) ? [v.toFixed(1), '°C'] : ['Vacuum', '']),
    skin: (v) => [v.toFixed(v > 999 ? 0 : 1), '°C'],
    heat: (v) => [v.toFixed(v < 10 ? 2 : 0), 'kW/m²'],
    sun: (v) => [v.toFixed(0), 'W/m²'],
    mag: (v) => [v.toFixed(1), 'µT'],
    rad: (v) => [v.toFixed(v < 1 ? 2 : 1), 'µGy/h'],
    acc: (v) => (v < 0.001 ? [(v * 1e6).toFixed(1), 'µg'] : [v.toFixed(2), 'g']),
    stemp: (v) => [v.toFixed(2), '°C'],
    cpres: (v) => [v.toFixed(2), 'kPa'],
    rh: (v) => [v.toFixed(1), '% RH'],
    vib: (v) => [v < 0.01 ? v.toFixed(4) : v.toFixed(2), 'g rms'],
    link: (v) => (typeof v === 'string' ? [v, ''] : [v.toFixed(0), 'dBm']),
    batt: (v) => (isFinite(v) ? [v.toFixed(1), '%'] : ['—', '']),
  };
  const SPARK = {
    acc: (v) => clamp((Math.log10(Math.max(v, 1e-6)) + 6) / 7, 0, 1),
    stemp: (v) => clamp((v - 20) / 8, 0, 1),
    rad: (v) => clamp(Math.log10(v / 0.04) / Math.log10(8000), 0, 1),
  };
  const ROWS = [
    { g: 'Flight', k: 'alt', label: 'Altitude', key: true },
    { g: 'Flight', k: 'vel', label: 'Velocity', key: true },
    { g: 'Flight', k: 'q', label: 'Dynamic pressure' },
    { g: 'Flight', k: 'mach', label: 'Mach', opt: true },
    { g: 'Environment', k: 'pres', label: 'Outside pressure' },
    { g: 'Environment', k: 'air', label: 'Outside air' },
    { g: 'Environment', k: 'skin', label: 'Skin temperature' },
    { g: 'Environment', k: 'heat', label: 'Heat flux' },
    { g: 'Environment', k: 'sun', label: 'Solar flux', opt: true },
    { g: 'Environment', k: 'mag', label: 'Magnetic field', opt: true },
    { g: 'Environment', k: 'rad', label: 'Radiation dose', spark: true },
    { g: 'Your sample', k: 'acc', label: 'Acceleration', key: true, spark: true },
    { g: 'Your sample', k: 'stemp', label: 'Sample temperature', key: true, spark: true },
    { g: 'Your sample', k: 'cpres', label: 'Cartridge pressure' },
    { g: 'Your sample', k: 'rh', label: 'Humidity', opt: true },
    { g: 'Your sample', k: 'vib', label: 'Vibration' },
    { g: 'Link and power', k: 'link', label: 'Downlink' },
    { g: 'Link and power', k: 'batt', label: 'Battery', opt: true },
  ];
  const FOCUS = {
    Integration: ['stemp', 'cpres'], 'On the pad': ['stemp', 'cpres'], Liftoff: ['acc', 'vib'], 'Max-Q': ['q', 'vib'],
    'First stage burn': ['acc', 'vel'], 'Main engine cutoff': ['acc'], 'Stage separation': ['vib', 'acc'],
    'Second stage burn': ['vel', 'alt'], 'Orbit insertion': ['vel', 'alt'], 'Experiment running': ['acc', 'stemp', 'rad'],
    'Deorbit burn': ['acc', 'vel'], Reentry: ['vel', 'link'], 'Peak heating': ['heat', 'skin', 'acc'],
    Descent: ['vel', 'acc'], Parachutes: ['acc', 'vel'], Splashdown: ['acc', 'vib'], Recovery: ['stemp'],
    'Sample to lab': ['stemp', 'cpres'], Comparison: ['stemp'],
  };
  const HOT = { 'Peak heating': ['heat', 'skin'] };

  /* ------------------------------------------------------------------- HUD DOM */
  const telBody = $('telBody');
  let groupEl = null;
  let groupName = '';
  ROWS.forEach((row) => {
    if (row.g !== groupName) {
      groupName = row.g;
      groupEl = document.createElement('div');
      groupEl.className = 'tel-group';
      const h = document.createElement('h4');
      h.textContent = row.g;
      groupEl.appendChild(h);
      telBody.appendChild(groupEl);
    }
    const el = document.createElement('div');
    el.className = 'row' + (row.opt ? ' opt' : '') + (row.key ? ' key' : '');
    el.innerHTML = '<span class="k"></span><span class="v"><span class="vn">—</span><small></small></span>' +
      (row.spark ? '<svg viewBox="0 0 50 14" preserveAspectRatio="none"><polyline points=""/></svg>' : '<span></span>');
    el.querySelector('.k').textContent = row.label;
    groupEl.appendChild(el);
    row.el = el;
    row.vn = el.querySelector('.vn');
    row.vu = el.querySelector('small');
    row.pl = el.querySelector('polyline');
    row.hist = [];
    row.state = '';
  });

  const telPhase = $('telPhase');
  const telMet = $('telMet');
  const telOrbit = $('telOrbit');
  const metBig = $('metBig');
  const phaseBig = $('phaseBig');
  let lastHud = 0;
  let lastSpark = 0;
  let lastPhase = '';

  function updateHud(p, now, t) {
    if (now - lastHud < 80) return;
    lastHud = now;
    const tel = telemetry(p, t);
    const ph = phaseName(p);
    const clk = clockText(p);
    telPhase.textContent = ph;
    phaseBig.textContent = ph;
    telMet.textContent = clk;
    metBig.textContent = clk;
    const inOrbit = p >= P.orbit && p < P.entry;
    telOrbit.textContent = inOrbit ? 'Orbit 493 × 507 km, 28.5° inclination, 94.6 min period' : '';
    const focus = FOCUS[ph] || [];
    const hot = HOT[ph] || [];
    const doSpark = now - lastSpark > 110;
    if (doSpark) lastSpark = now;
    ROWS.forEach((row) => {
      const val = tel[row.k];
      const f = FMT[row.k](val);
      if (row.vn.textContent !== f[0]) row.vn.textContent = f[0];
      if (row.vu.textContent !== f[1]) row.vu.textContent = f[1];
      const state = hot.indexOf(row.k) >= 0 ? 'hot' : focus.indexOf(row.k) >= 0 ? 'focus' : '';
      if (state !== row.state || ph !== lastPhase) {
        row.el.classList.toggle('hot', state === 'hot');
        row.el.classList.toggle('focus', state === 'focus');
        row.state = state;
      }
      if (row.pl && doSpark) {
        row.hist.push(SPARK[row.k](typeof val === 'number' ? val : 0));
        if (row.hist.length > 40) row.hist.shift();
        const n = row.hist.length;
        row.pl.setAttribute('points', row.hist.map((y, i) => ((i / 39) * 50).toFixed(1) + ',' + (13 - y * 12).toFixed(1)).join(' ') + (n === 1 ? ' 0,' + (13 - row.hist[0] * 12) : ''));
      }
    });
    lastPhase = ph;
    updateTrackLabels(p);
    track.setAttribute('aria-valuenow', String(Math.round(p * 100)));
    track.setAttribute('aria-valuetext', ph + ', ' + clk);
  }

  /* -------------------------------------------------------------- mission strip */
  const track = $('track');
  const trackSvg = $('trackSvg');
  const head = $('trackHead');
  const flownRect = $('flownRect');
  const labelsEl = $('trackLabels');
  function stripX(p) {
    if (p < P.launch) return 0.07 * (p / P.launch);
    if (p < P.splash) return 0.07 + 0.87 * ((p - P.launch) / (P.splash - P.launch));
    return 0.94 + 0.06 * ((p - P.splash) / (1 - P.splash));
  }
  function stripY(p) {
    let y = 92 - 70 * Math.pow(clamp(altKm(p) / 507, 0, 1), 0.55);
    if (p > P.orbit && p < P.entry) y += 2.4 * Math.sin(orbitAngle(p));
    return y;
  }
  (function buildStrip() {
    let d = '';
    for (let i = 0; i <= 700; i++) {
      const p = i / 700;
      d += (i ? 'L' : 'M') + (stripX(p) * 1000).toFixed(2) + ' ' + stripY(p).toFixed(2);
    }
    $('trackPlan').setAttribute('d', d);
    $('trackFlown').setAttribute('d', d);
  })();
  const MARKS = [
    [P.launch, 'Liftoff', false], [0.4896, 'Max-Q', true], [0.5185, 'MECO', true],
    [0.632, 'Orbit', false], [0.695, 'Experiment, 14 days', true], [P.deorbit, 'Deorbit', true], [0.8, 'Peak heating', true],
    [P.chutes, 'Chutes', true], [P.splash, 'Splashdown', false], [1, 'Lab', true, 'end'],
  ];
  const ticks = $('trackTicks');
  MARKS.forEach((m) => {
    const x = stripX(m[0]) * 1000;
    if (m[1] !== 'Experiment, 14 days' && m[1] !== 'Lab') {
      const ln = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      ln.setAttribute('x1', x); ln.setAttribute('x2', x); ln.setAttribute('y1', stripY(m[0]) + 3); ln.setAttribute('y2', 92);
      ticks.appendChild(ln);
    }
    const s = document.createElement('span');
    s.textContent = m[1];
    s.className = (m[2] ? 'minor' : '') + (m[3] ? ' ' + m[3] : '');
    s.dataset.p = m[1] === 'Lab' ? P.lab + 0.035 : m[0];
    s.style.left = (stripX(m[0]) * 100).toFixed(2) + '%';
    labelsEl.appendChild(s);
    m.el = s;
  });
  function updateTrackLabels(p) {
    let nowIdx = -1;
    MARKS.forEach((m, i) => { if (p >= (m[1] === 'Lab' ? P.lab : m[0]) - 0.004) nowIdx = i; });
    MARKS.forEach((m, i) => {
      m.el.classList.toggle('now', i === nowIdx);
      m.el.classList.toggle('past', i < nowIdx);
    });
  }
  let svgBox = { left: 0, top: 0, width: 1, height: 1 };
  function layoutStrip() {
    const tr = track.getBoundingClientRect();
    const sr = trackSvg.getBoundingClientRect();
    svgBox = { left: sr.left - tr.left, top: sr.top - tr.top, width: sr.width, height: sr.height };
  }
  function updateStrip(p) {
    const x = stripX(p);
    flownRect.setAttribute('width', (x * 1000).toFixed(1));
    const px = svgBox.left + x * svgBox.width;
    const py = svgBox.top + (stripY(p) / 100) * svgBox.height;
    head.style.transform = 'translate(' + px.toFixed(1) + 'px,' + py.toFixed(1) + 'px)';
  }

  /* scrubbing: the strip is a slider over the whole story */
  function stripP(x) {
    if (x <= 0.07) return (x / 0.07) * P.launch;
    if (x <= 0.94) return P.launch + ((x - 0.07) / 0.87) * (P.splash - P.launch);
    return P.splash + ((x - 0.94) / 0.06) * (1 - P.splash);
  }
  const tip = $('trackTip');
  const tipPhase = $('tipPhase');
  const tipTime = $('tipTime');
  const cursorLine = $('trackCursor');
  const maxScroll = () => Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
  let scrubbing = false;
  let glideId = 0;
  function jumpTo(p) {
    glideId++;
    window.scrollTo({ top: clamp(p, 0, 1) * maxScroll(), behavior: 'instant' });
  }
  function glideTo(p) {
    if (REDUCE) { jumpTo(p); return; }
    const id = ++glideId;
    const from = window.scrollY;
    const to = clamp(p, 0, 1) * maxScroll();
    const t0 = performance.now();
    const dur = clamp((Math.abs(to - from) / maxScroll()) * 2600, 450, 1600);
    const step = (now) => {
      if (id !== glideId) return;
      const k = ease(clamp((now - t0) / dur, 0, 1));
      window.scrollTo({ top: from + (to - from) * k, behavior: 'instant' });
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  const xFromEvent = (e) => clamp((e.clientX - track.getBoundingClientRect().left - svgBox.left) / svgBox.width, 0, 1);
  function showTip(x) {
    const p = stripP(x);
    tipPhase.textContent = phaseName(p);
    tipTime.textContent = clockText(p);
    const px = svgBox.left + x * svgBox.width;
    const tw = tip.offsetWidth || 120;
    const left = clamp(px, tw / 2, track.clientWidth - tw / 2);
    tip.style.transform = 'translateX(' + left.toFixed(1) + 'px)';
    cursorLine.style.transform = 'translateX(' + px.toFixed(1) + 'px)';
    track.classList.add('hovering');
  }
  track.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    track.focus({ preventScroll: true });
    scrubbing = true;
    track.setPointerCapture(e.pointerId);
    track.classList.add('scrubbing');
    const label = e.target.closest ? e.target.closest('.track-labels span') : null;
    const x = xFromEvent(e);
    glideTo(label ? +label.dataset.p : stripP(x));
    showTip(x);
  });
  track.addEventListener('pointermove', (e) => {
    const x = xFromEvent(e);
    showTip(x);
    if (scrubbing && e.pressure !== 0) jumpTo(stripP(x));
  });
  const endScrub = () => { scrubbing = false; track.classList.remove('scrubbing'); };
  track.addEventListener('pointerup', endScrub);
  track.addEventListener('pointercancel', endScrub);
  track.addEventListener('pointerleave', () => { if (!scrubbing) track.classList.remove('hovering'); });
  track.addEventListener('keydown', (e) => {
    const now = scrollPos();
    const steps = { ArrowRight: 0.005, ArrowUp: 0.005, ArrowLeft: -0.005, ArrowDown: -0.005, PageUp: 0.05, PageDown: -0.05 };
    let target = null;
    if (e.key in steps) target = now + steps[e.key];
    else if (e.key === 'Home') target = 0;
    else if (e.key === 'End') target = 1;
    if (target !== null) { e.preventDefault(); glideTo(target); }
  });
  function scrollPos() { return clamp(window.scrollY / maxScroll(), 0, 1); }

  /* ------------------------------------------------------------------ captions */
  const caps = Array.prototype.map.call(document.querySelectorAll('.cap'), (el) => ({ el, a: +el.dataset.a, b: +el.dataset.b, on: false, o: -1 }));
  function updateCaptions(p) {
    const f = 0.012;
    caps.forEach((c) => {
      let o = 0;
      if (p >= c.a - (c.a === 0 ? 1 : f) && p <= c.b + (c.b === 1 ? 1 : f)) {
        const inn = c.a === 0 ? 1 : (p - (c.a - f)) / f;
        const out = c.b === 1 ? 1 : (c.b + f - p) / f;
        o = sstep(clamp(Math.min(inn, out), 0, 1));
      }
      if (Math.abs(o - c.o) > 0.002) {
        c.o = o;
        c.el.style.opacity = o.toFixed(3);
        c.el.style.translate = '0 ' + ((1 - o) * 8).toFixed(1) + 'px';
      }
      const on = o > 0.05;
      if (on !== c.on) { c.on = on; c.el.classList.toggle('on', on); }
    });
  }

  /* ----------------------------------------------------------- page behaviour */
  function placeAnchors() {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    document.querySelectorAll('.anchor').forEach((a) => { a.style.top = Math.round(+a.dataset.p * max) + 'px'; });
  }
  const approveBtn = $('approveBtn');
  approveBtn.addEventListener('click', () => {
    approveBtn.disabled = true;
    approveBtn.textContent = 'Reserved';
    $('approveNote').textContent = 'Slot OA-07 held for March 2027. Demo mode: nothing was booked.';
  });
  $('requestForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const email = e.target.elements.email.value.trim();
    const note = $('formNote');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { note.textContent = 'Enter a work email so we can reply.'; e.target.elements.email.focus(); return; }
    note.textContent = 'Thanks. This demo page does not send requests yet, so nothing was submitted.';
  });

  /* ============================================================ GLOBE SCENE */
  const DPR = Math.min(window.devicePixelRatio || 1, SMALL ? 1.5 : 2);
  const globeCanvas = $('globe');
  const gR = new T.WebGLRenderer({ canvas: globeCanvas, antialias: true, powerPreference: 'high-performance' });
  gR.setPixelRatio(DPR);
  gR.setClearColor(0x03050b, 1);
  gR.outputEncoding = T.sRGBEncoding;
  gR.toneMapping = T.ACESFilmicToneMapping;
  gR.toneMappingExposure = 1.15;
  const gScene = new T.Scene();
  const gCam = new T.PerspectiveCamera(34, 1, 0.002, 160);
  const texLoader = new T.TextureLoader();
  const aniso = gR.capabilities.getMaxAnisotropy();
  const loadTex = (k) => { const t = texLoader.load(window.OA_TEX[k]); t.anisotropy = aniso; return t; };

  const UP = new T.Vector3(0, 1, 0);
  function latLon(lat, lon) {
    const th = (90 - lat) * Math.PI / 180;
    const ph = (lon + 180) * Math.PI / 180;
    return new T.Vector3(-Math.cos(ph) * Math.sin(th), Math.cos(th), Math.sin(ph) * Math.sin(th));
  }
  const L0 = latLon(28.5, -80.6);
  const S0 = latLon(27.4, -85.6);
  const ROT_FACE = -Math.atan2(L0.x, L0.z);
  const rotFace = new T.Matrix4().makeRotationY(ROT_FACE);
  const Lw = L0.clone().applyMatrix4(rotFace).normalize();
  const Sw = S0.clone().applyMatrix4(rotFace).normalize();
  const EAST = new T.Vector3().crossVectors(UP, Lw).normalize();
  const NORTH = new T.Vector3().crossVectors(Lw, EAST).normalize();
  const EAST_S = new T.Vector3().crossVectors(UP, Sw).normalize();
  const NORTH_S = new T.Vector3().crossVectors(Sw, EAST_S).normalize();

  const sun = new T.Vector3(-0.42, 0.34, 0.84).normalize();
  const SUN_DAY = sun.clone();
  const SUN_DUSK = EAST.clone().multiplyScalar(-0.97).addScaledVector(Lw, -0.16).addScaledVector(NORTH, 0.18).normalize();
  const SUN_DAWN = EAST_S.clone().multiplyScalar(0.96).addScaledVector(Sw, -0.1).addScaledVector(NORTH_S, 0.2).normalize();
  const SUN_FINAL = new T.Vector3(0.55, 0.32, 0.78).normalize();
  function sunAt(p) {
    if (p < 0.17) return SUN_DAY;
    if (p < 0.3) return mixDir(SUN_DAY, SUN_DUSK, ease(range(p, 0.17, 0.3)));
    if (p < P.orbit) return SUN_DUSK;
    if (p < P.deorbit) return SUN_DUSK.clone().applyAxisAngle(UP, Math.PI * 2 * 3 * range(p, P.orbit, P.deorbit));
    if (p < 0.93) return mixDir(SUN_DUSK, SUN_DAWN, ease(range(p, P.deorbit, 0.8)));
    return mixDir(SUN_DAWN, SUN_FINAL, ease(range(p, 0.93, 1)));
  }

  const earth = new T.Group();
  gScene.add(earth);
  const NOISE_GLSL = [
    'float hash2(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }',
    'float vn2(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);',
    ' return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x), u.y); }',
  ].join('\n');
  const flatTopo = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  flatTopo.needsUpdate = true;
  const lowClouds = loadTex('clouds');
  const earthMat = new T.ShaderMaterial({
    uniforms: {
      dayMap: { value: loadTex('day') }, nightMap: { value: loadTex('night') }, cloudMap: { value: lowClouds },
      topoMap: { value: flatTopo }, topoTexel: { value: new T.Vector2(1 / 2048, 1 / 1024) }, relief: { value: 0 },
      sunDir: { value: sun }, detail: { value: 0 }, cloudShift: { value: 0 },
    },
    vertexShader: [
      'varying vec2 vUv; varying vec3 vN; varying vec3 vW;',
      'void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal);',
      ' vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    ].join('\n'),
    fragmentShader: [
      'uniform sampler2D dayMap; uniform sampler2D nightMap; uniform sampler2D cloudMap; uniform sampler2D topoMap;',
      'uniform vec2 topoTexel; uniform float relief; uniform vec3 sunDir; uniform float detail; uniform float cloudShift;',
      'varying vec2 vUv; varying vec3 vN; varying vec3 vW;',
      NOISE_GLSL,
      'void main(){',
      ' vec3 n0 = normalize(vN); vec3 s = normalize(sunDir);',
      ' vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), n0) + vec3(1e-5, 0.0, 0.0)); vec3 north = cross(n0, east);',
      ' float hC = texture2D(topoMap, vUv).r; float hE = texture2D(topoMap, vUv + vec2(topoTexel.x, 0.0)).r; float hN = texture2D(topoMap, vUv + vec2(0.0, topoTexel.y)).r;',
      ' vec3 n = normalize(n0 - relief * ((hE - hC) * east + (hN - hC) * north));',
      ' float d0 = dot(n0, s); float d = dot(n, s);',
      ' float dayAmt = smoothstep(-0.12, 0.22, d0);',
      ' vec3 day = texture2D(dayMap, vUv).rgb; vec3 night = texture2D(nightMap, vUv).rgb;',
      ' vec3 v = normalize(cameraPosition - vW);',
      ' float ocean = smoothstep(0.03, 0.12, day.b - max(day.r, day.g) * 0.92);',
      ' vec3 h = normalize(s + v); float fw = pow(1.0 - max(dot(n0, v), 0.0), 5.0);',
      ' float sp = pow(max(dot(n0, h), 0.0), 220.0) * ocean * (0.5 + 1.5 * fw);',
      ' float cosLat = max(length(n0.xz), 0.2);',
      ' vec2 sT = vec2(dot(s, east), dot(s, north)) / max(d0, 0.18);',
      ' vec2 shUv = vUv + sT * 0.006 * vec2(0.159 / cosLat, 0.318) + vec2(cloudShift, 0.0);',
      ' vec4 cs = texture2D(cloudMap, shUv); float cloudShadow = 1.0 - 0.5 * cs.a * dot(cs.rgb, vec3(0.3333)) * dayAmt;',
      ' vec3 lit = day * (0.035 + 1.12 * max(d, 0.0)) * cloudShadow + vec3(1.0, 0.94, 0.84) * sp * dayAmt;',
      ' float lum = dot(night, vec3(0.299, 0.587, 0.114));',
      ' vec3 city = vec3(1.0, 0.76, 0.46) * pow(smoothstep(0.06, 0.85, lum), 1.25) * 2.6 * (1.0 - ocean * 0.8);',
      ' if (detail > 0.0) { float nn = vn2(vUv * vec2(9000.0, 4500.0)) * 0.55 + vn2(vUv * vec2(36000.0, 18000.0)) * 0.45;',
      '  city *= mix(1.0, 0.2 + smoothstep(0.42, 0.92, nn) * 2.6, detail); }',
      ' vec3 col = mix(city + day * 0.018, lit, dayAmt);',
      ' col += vec3(1.0, 0.45, 0.2) * exp(-pow(d0 * 10.0, 2.0)) * 0.08;',
      ' float fres = pow(1.0 - max(dot(n0, v), 0.0), 2.6);',
      ' col = mix(col, vec3(0.42, 0.62, 1.0) * (0.16 + 0.9 * max(d0 + 0.25, 0.0)), fres * 0.6);',
      ' gl_FragColor = vec4(col, 1.0);',
      '}',
    ].join('\n'),
  });
  earth.add(new T.Mesh(new T.SphereGeometry(1, 192, 128), earthMat));

  const cloudMat = new T.ShaderMaterial({
    uniforms: { map: { value: lowClouds }, sunDir: { value: sun }, opacity: { value: 0.88 }, detail: { value: 0 } },
    transparent: true,
    depthWrite: false,
    vertexShader: 'varying vec2 vUv; varying vec3 vN; void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'uniform sampler2D map; uniform vec3 sunDir; uniform float opacity; uniform float detail; varying vec2 vUv; varying vec3 vN;',
      NOISE_GLSL,
      'void main(){ vec4 c = texture2D(map, vUv); float a = c.a * dot(c.rgb, vec3(0.3333));',
      ' float nd = vn2(vUv * vec2(1600.0, 800.0)) * 0.6 + vn2(vUv * vec2(6400.0, 3200.0)) * 0.4;',
      ' a = mix(a, smoothstep(0.06, 0.8, a * (0.7 + 0.6 * nd)), detail);',
      ' float dl = dot(normalize(vN), normalize(sunDir)); float lit = smoothstep(-0.15, 0.35, dl);',
      ' vec3 col = mix(vec3(1.0, 0.62, 0.42), vec3(1.0), smoothstep(0.0, 0.3, dl)) * (0.04 + 0.96 * lit);',
      ' gl_FragColor = vec4(col, a * opacity * (0.2 + 0.8 * lit)); }',
    ].join('\n'),
  });
  const clouds = new T.Mesh(new T.SphereGeometry(1.006, 160, 96), cloudMat);
  earth.add(clouds);

  /* high-resolution layers, loaded after the first frame as plain scripts (works from file:// too) */
  function loadHD() {
    const maxTex = gR.capabilities.maxTextureSize;
    const keys = ['topo', 'clouds'].concat(!SMALL && maxTex >= 8192 ? ['night', 'day'] : []);
    let i = 0;
    const next = () => {
      if (i >= keys.length) return;
      const key = keys[i++];
      const s = document.createElement('script');
      s.src = 'assets/hd/' + key + '.js';
      s.async = true;
      s.onload = () => {
        const src = window.OA_HD && window.OA_HD[key];
        if (!src) { next(); return; }
        const img = new Image();
        img.onload = () => {
          const t = new T.Texture(img);
          t.anisotropy = aniso;
          t.needsUpdate = true;
          if (key === 'topo') { earthMat.uniforms.topoMap.value = t; earthMat.uniforms.relief.value = 7.0; earthMat.uniforms.topoTexel.value.set(1 / img.width, 1 / img.height); }
          else if (key === 'clouds') { earthMat.uniforms.cloudMap.value = t; cloudMat.uniforms.map.value = t; }
          else if (key === 'night') earthMat.uniforms.nightMap.value = t;
          else if (key === 'day') earthMat.uniforms.dayMap.value = t;
          window.OA_HD[key] = null;
          setTimeout(next, 120);
        };
        img.onerror = next;
        img.src = src;
      };
      s.onerror = next;
      document.head.appendChild(s);
    };
    next();
  }

  const atmoMat = new T.ShaderMaterial({
    uniforms: { sunDir: { value: sun }, alpha: { value: 1 } },
    side: T.BackSide,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: 'varying vec3 vNv; varying vec3 vNw; void main(){ vNv = normalize(normalMatrix * normal); vNw = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'uniform vec3 sunDir; uniform float alpha; varying vec3 vNv; varying vec3 vNw;',
      'void main(){ float i = pow(clamp(0.68 - dot(vNv, vec3(0.0, 0.0, 1.0)), 0.0, 1.0), 4.0);',
      ' float side = 0.22 + 0.78 * smoothstep(-0.35, 0.6, dot(vNw, normalize(sunDir)));',
      ' gl_FragColor = vec4(vec3(0.36, 0.6, 1.0) * i * 2.4 * side, alpha); }',
    ].join('\n'),
  });
  const atmo = new T.Mesh(new T.SphereGeometry(1.045, 96, 64), atmoMat);
  gScene.add(atmo);

  (function buildStars() {
    const n = SMALL ? 1600 : 3200;
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1;
      const th = Math.random() * Math.PI * 2;
      const r = 70 + Math.random() * 20;
      const s = Math.sqrt(1 - u * u);
      pos[i * 3] = r * s * Math.cos(th);
      pos[i * 3 + 1] = r * u;
      pos[i * 3 + 2] = r * s * Math.sin(th);
      const b = 0.35 + Math.pow(Math.random(), 3) * 0.9;
      const tint = Math.random();
      col[i * 3] = b * (tint < 0.15 ? 0.8 : 1);
      col[i * 3 + 1] = b * 0.95;
      col[i * 3 + 2] = b * (tint > 0.85 ? 0.8 : 1);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('color', new T.BufferAttribute(col, 3));
    const m = new T.PointsMaterial({ size: 2.1, sizeAttenuation: false, map: DOT_TEX, vertexColors: true, transparent: true, depthWrite: false, toneMapped: false });
    gScene.add(new T.Points(g, m));
  })();

  const sunLight = new T.DirectionalLight(0xfff6ea, 3.2);
  gScene.add(sunLight);
  const earthShine = new T.HemisphereLight(0x05070c, 0x5d7fb5, 0.9);
  gScene.add(earthShine);
  gScene.environment = buildEnv(gR, (sc) => {
    sc.add(new T.Mesh(new T.SphereGeometry(50, 48, 24), new T.ShaderMaterial({
      side: T.BackSide,
      vertexShader: ENV_VS,
      fragmentShader: 'varying vec3 vD; void main(){ float h = vD.y; vec3 c = mix(vec3(0.004, 0.006, 0.012), vec3(0.20, 0.30, 0.48), smoothstep(0.05, -0.65, h)); c += vec3(0.55, 0.68, 0.95) * exp(-pow(h * 9.0, 2.0)) * 0.3; gl_FragColor = vec4(c, 1.0); }',
    })));
    const sunDisk = new T.Mesh(new T.SphereGeometry(4, 16, 8), new T.MeshBasicMaterial({ color: new T.Color(40, 38, 34) }));
    sunDisk.position.set(-20, 26, 30);
    sc.add(sunDisk);
  });

  /* craft and trajectory */
  const RO = 1.085;
  const TH_INS = 0.45;
  const TH_S = Math.atan2(Sw.dot(EAST), Sw.dot(Lw));
  const TH_END = TH_S - 0.78 + Math.PI * 4;
  const tmpA = new T.Vector3();
  const tmpB = new T.Vector3();
  function ascentPoint(s, out) {
    const r = 1.0 + (RO - 1.0) * (1 - Math.pow(1 - s, 2.4));
    const th = TH_INS * Math.pow(s, 1.35);
    return out.copy(Lw).multiplyScalar(Math.cos(th)).addScaledVector(EAST, Math.sin(th)).multiplyScalar(r);
  }
  function ringPoint(th, out) { return out.copy(Lw).multiplyScalar(Math.cos(th)).addScaledVector(EAST, Math.sin(th)).multiplyScalar(RO); }
  const D0 = ringPoint(TH_END, new T.Vector3()).normalize();
  function entryPoint(s, out) {
    slerpDir(D0, Sw, s, out);
    return out.multiplyScalar(1.0 + (RO - 1.0) * (1 - sstep(s)));
  }
  function craftPos(p, out) {
    if (p < P.orbit) return ascentPoint(range(p, 0.548, P.orbit), out);
    if (p < P.entry) return ringPoint(TH_INS + (TH_END - TH_INS) * range(p, P.orbit, P.entry), out);
    return entryPoint(range(p, P.entry, P.chutes + 0.004), out);
  }

  function makeLine(pts, color, opacity) {
    const g = new T.BufferGeometry().setFromPoints(pts);
    return new T.Line(g, new T.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false }));
  }
  const ASC_N = 160;
  const ENT_N = 160;
  const ascLine = makeLine(Array.from({ length: ASC_N }, (_, i) => ascentPoint(i / (ASC_N - 1), new T.Vector3())), 0xa4b8ff, 0.95);
  const ringLine = makeLine(Array.from({ length: 361 }, (_, i) => ringPoint(TH_INS + (i / 360) * Math.PI * 2, new T.Vector3())), 0xa4b8ff, 0.5);
  const entLine = makeLine(Array.from({ length: ENT_N }, (_, i) => entryPoint(i / (ENT_N - 1), new T.Vector3())), 0xa4b8ff, 0.95);
  [ascLine, ringLine, entLine].forEach((l) => { l.visible = false; gScene.add(l); });

  function pointSprite(color, scale) {
    const s = new T.Sprite(new T.SpriteMaterial({ map: DOT_TEX, color, transparent: true, depthWrite: false, sizeAttenuation: false, toneMapped: false }));
    s.scale.set(scale, scale, 1);
    s.visible = false;
    gScene.add(s);
    return s;
  }
  const launchDot = pointSprite(0xa4b8ff, 0.022);
  launchDot.position.copy(Lw).multiplyScalar(1.002);
  const splashDot = pointSprite(0xd6b47c, 0.022);
  splashDot.position.copy(Sw).multiplyScalar(1.002);
  const beacon = pointSprite(0xffffff, 0.024);
  const HALO_TEX = radialTexture([[0, 'rgba(255,255,255,1)'], [0.18, 'rgba(255,255,255,0.55)'], [0.5, 'rgba(255,255,255,0.12)'], [1, 'rgba(255,255,255,0)']], 128);
  const beaconHalo = new T.Sprite(new T.SpriteMaterial({ map: HALO_TEX, color: 0xa4b8ff, blending: T.AdditiveBlending, transparent: true, depthWrite: false, sizeAttenuation: false, toneMapped: false }));
  beaconHalo.scale.set(0.08, 0.08, 1);
  beaconHalo.visible = false;
  gScene.add(beaconHalo);

  /* ---------------------------------------------- spacecraft: capsule + free-flyer bus */
  const TILE_CACHE = {};
  function tileTexture(scorched) {
    const key = scorched ? 's' : 'c';
    if (TILE_CACHE[key]) return TILE_CACHE[key];
    TILE_CACHE[key] = canvasTex(1024, 512, (g, w, h) => {
      g.fillStyle = '#80858d';
      g.fillRect(0, 0, w, h);
      const cols = 56;
      const rows = 16;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const v = 196 + Math.floor(rnd(-12, 12));
          g.fillStyle = 'rgb(' + v + ',' + (v + 2) + ',' + (v + 5) + ')';
          g.fillRect((c * w) / cols + 1.2, (r * h) / rows + 1.2, w / cols - 2.4, h / rows - 2.4);
        }
      }
      g.strokeStyle = 'rgba(46,50,58,0.9)';
      g.lineWidth = 4;
      g.strokeRect(w * 0.18, h * 0.34, w * 0.085, h * 0.26);
      g.fillStyle = 'rgba(28,31,38,0.95)';
      [0.06, 0.31, 0.56, 0.81].forEach((u) => {
        g.beginPath(); g.arc(u * w, h * 0.16, 8, 0, Math.PI * 2); g.fill();
        g.beginPath(); g.arc(u * w + 22, h * 0.16, 6, 0, Math.PI * 2); g.fill();
      });
      g.fillStyle = '#a4b8ff';
      g.fillRect(0, h * 0.53, w, 10);
      g.fillStyle = '#1d2129';
      g.font = '600 36px "Instrument Sans", "Helvetica Neue", Arial, sans-serif';
      g.textAlign = 'center';
      g.fillText('ORBIT ASSAY   OA-07', w * 0.62, h * 0.47);
      if (scorched) {
        const sg = g.createLinearGradient(0, h, 0, 0);
        sg.addColorStop(0, 'rgba(32,22,15,0.92)');
        sg.addColorStop(0.45, 'rgba(56,40,27,0.55)');
        sg.addColorStop(1, 'rgba(70,52,36,0.15)');
        g.fillStyle = sg;
        g.fillRect(0, 0, w, h);
        for (let i = 0; i < 900; i++) {
          g.fillStyle = 'rgba(26,18,12,' + rnd(0.05, 0.24).toFixed(2) + ')';
          const len = rnd(30, h * 0.9);
          g.fillRect(Math.random() * w, h - len, rnd(1, 4), len);
        }
      }
    }, true);
    return TILE_CACHE[key];
  }
  function hexTexture(charred) {
    return canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = charred ? '#1a1410' : '#3b2d22';
      g.fillRect(0, 0, w, h);
      const r = 9;
      const dx = r * Math.sqrt(3);
      const dy = r * 1.5;
      g.strokeStyle = charred ? 'rgba(0,0,0,0.55)' : 'rgba(18,12,8,0.75)';
      g.lineWidth = 1.6;
      for (let y = 0, row = 0; y < h + r; y += dy, row++) {
        for (let x = ((row % 2) * dx) / 2; x < w + dx; x += dx) {
          g.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = Math.PI / 6 + (k * Math.PI) / 3;
            const px = x + r * Math.cos(a);
            const py = y + r * Math.sin(a);
            if (k) g.lineTo(px, py); else g.moveTo(px, py);
          }
          g.closePath();
          g.stroke();
        }
      }
      for (let i = 0; i < 2600; i++) {
        g.fillStyle = charred ? 'rgba(0,0,0,' + rnd(0.05, 0.3).toFixed(2) + ')' : 'rgba(92,68,46,' + rnd(0.05, 0.2).toFixed(2) + ')';
        g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
    }, true);
  }
  function buildCapsule(scorched) {
    const g = new T.Group();
    const shieldM = new T.MeshStandardMaterial({ map: hexTexture(scorched), roughness: 0.95, metalness: 0, side: T.DoubleSide, emissive: new T.Color(0, 0, 0) });
    const shellM = new T.MeshStandardMaterial({ map: tileTexture(scorched), roughness: scorched ? 0.85 : 0.58, metalness: 0.05, side: T.DoubleSide });
    const darkM = new T.MeshStandardMaterial({ color: 0x23262c, roughness: 0.45, metalness: 0.65 });
    const shieldProf = [];
    for (let i = 0; i <= 12; i++) { const r = (1.33 * i) / 12; shieldProf.push(new T.Vector2(r, 0.11 * (r / 1.33) * (r / 1.33))); }
    shieldProf.push(new T.Vector2(1.345, 0.17), new T.Vector2(1.33, 0.27));
    g.add(new T.Mesh(new T.LatheGeometry(shieldProf, 96), shieldM));
    const shellProf = [[1.33, 0.27], [1.3, 0.34], [1.22, 0.55], [1.1, 0.86], [0.97, 1.18], [0.84, 1.48], [0.72, 1.72], [0.64, 1.8], [0.52, 1.84], [0, 1.86]]
      .map(([x, y]) => new T.Vector2(x, y));
    g.add(new T.Mesh(new T.LatheGeometry(shellProf, 96), shellM));
    const lid = new T.Mesh(new T.CylinderGeometry(0.46, 0.5, 0.07, 64), darkM);
    lid.position.y = 1.88;
    g.add(lid);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const pod = new T.Mesh(new T.CylinderGeometry(0.05, 0.08, 0.14, 12), darkM);
      pod.position.set(Math.sin(a) * 0.76, 1.6, Math.cos(a) * 0.76);
      g.add(pod);
    }
    g.userData.shieldMat = shieldM;
    return g;
  }
  const CRINKLE = crinkleNormal(256);
  CRINKLE.repeat.set(3, 2);
  const CELL_TEX = canvasTex(512, 320, (g, w, h) => {
    g.fillStyle = '#d4d8de';
    g.fillRect(0, 0, w, h);
    const cols = 12;
    const rows = 7;
    const m = 8;
    const gap = 3;
    const cw = (w - m * 2 - gap * (cols - 1)) / cols;
    const ch = (h - m * 2 - gap * (rows - 1)) / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = m + c * (cw + gap);
        const y = m + r * (ch + gap);
        const grd = g.createLinearGradient(x, y, x + cw, y + ch);
        grd.addColorStop(0, '#17244c');
        grd.addColorStop(1, '#0c1532');
        g.fillStyle = grd;
        g.fillRect(x, y, cw, ch);
        g.fillStyle = 'rgba(190,200,220,0.35)';
        g.fillRect(x + cw * 0.33, y, 1, ch);
        g.fillRect(x + cw * 0.66, y, 1, ch);
      }
    }
  }, true);
  function buildBus() {
    const g = new T.Group();
    const gold = new T.MeshPhysicalMaterial({ color: 0xd9ac52, metalness: 1, roughness: 0.3, normalMap: CRINKLE, normalScale: new T.Vector2(0.85, 0.85) });
    const white = new T.MeshStandardMaterial({ color: 0xe9ebee, roughness: 0.55 });
    const dark = new T.MeshStandardMaterial({ color: 0x1d2026, roughness: 0.45, metalness: 0.6 });
    const metal = new T.MeshStandardMaterial({ color: 0xb9bdc5, roughness: 0.32, metalness: 0.95 });
    const bus = new T.Mesh(new T.CylinderGeometry(1.12, 1.12, 2.3, 8), gold);
    bus.rotation.x = Math.PI / 2;
    bus.rotation.y = Math.PI / 8;
    bus.position.z = -3.1;
    g.add(bus);
    const ring = new T.Mesh(new T.CylinderGeometry(0.62, 0.92, 0.24, 48), metal);
    ring.rotation.x = Math.PI / 2;
    ring.position.z = -1.98;
    g.add(ring);
    [-1, 1].forEach((sd) => {
      const rad = new T.Mesh(new T.BoxGeometry(1.25, 0.04, 1.85), white);
      rad.position.set(0, sd * 1.06, -3.1);
      g.add(rad);
    });
    const deck = new T.Mesh(new T.CylinderGeometry(1.12, 1.12, 0.06, 8), dark);
    deck.rotation.x = Math.PI / 2;
    deck.rotation.y = Math.PI / 8;
    deck.position.z = -4.28;
    g.add(deck);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const noz = new T.Mesh(new T.ConeGeometry(0.11, 0.26, 16, 1, true), metal);
      noz.rotation.x = -Math.PI / 2;
      noz.position.set(Math.cos(a) * 0.58, Math.sin(a) * 0.58, -4.42);
      g.add(noz);
    }
    const mainNoz = new T.Mesh(new T.ConeGeometry(0.22, 0.5, 24, 1, true), metal);
    mainNoz.rotation.x = -Math.PI / 2;
    mainNoz.position.z = -4.55;
    g.add(mainNoz);
    const dishProf = [];
    for (let i = 0; i <= 12; i++) { const r = (0.42 * i) / 12; dishProf.push(new T.Vector2(r, r * r * 0.9)); }
    const dish = new T.Mesh(new T.LatheGeometry(dishProf, 40), new T.MeshStandardMaterial({ color: 0xf1f2f4, roughness: 0.5, side: T.DoubleSide }));
    dish.position.set(0, 1.42, -3.55);
    dish.rotation.x = -0.65;
    g.add(dish);
    const boom = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 0.42, 8), metal);
    boom.position.set(0, 1.22, -3.55);
    g.add(boom);
    [-0.78, 0.78].forEach((x) => {
      const st = new T.Mesh(new T.BoxGeometry(0.16, 0.16, 0.22), dark);
      st.position.set(x, -0.78, -2.5);
      g.add(st);
    });
    const cellM = new T.MeshPhysicalMaterial({ map: CELL_TEX, metalness: 0.25, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.06 });
    const backM = new T.MeshStandardMaterial({ color: 0xcdd1d7, roughness: 0.7 });
    [-1, 1].forEach((sd) => {
      const yoke = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, 0.9, 8), metal);
      yoke.rotation.z = Math.PI / 2;
      yoke.position.set(sd * 1.55, 0, -3.1);
      g.add(yoke);
      for (let k = 0; k < 3; k++) {
        const panel = new T.Mesh(new T.BoxGeometry(1.66, 0.035, 1.25), [backM, backM, cellM, backM, backM, backM]);
        panel.position.set(sd * (2.15 + k * 1.72), 0, -3.1);
        g.add(panel);
      }
    });
    return g;
  }
  const craft = new T.Group();
  const craftCapsule = buildCapsule(false);
  craftCapsule.rotation.x = -Math.PI / 2;
  craft.add(craftCapsule);
  const craftService = buildBus();
  craft.add(craftService);
  const plasma = new T.Sprite(new T.SpriteMaterial({ map: GLOW_TEX, color: 0xffffff, blending: T.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }));
  plasma.position.set(0, 0, 1.5);
  craft.add(plasma);
  const wakeMat = new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, power: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'uniform float time; uniform float power; varying vec2 vUv;',
      'void main(){ float k = pow(1.0 - vUv.y, 2.6); float fl = 0.75 + 0.25 * sin(time * 40.0 + vUv.y * 24.0);',
      ' vec3 col = mix(vec3(1.0, 0.36, 0.1), vec3(1.0, 0.78, 0.5), k);',
      ' gl_FragColor = vec4(col * k * fl * power * 0.55, k * power * 0.3); }',
    ].join('\n'),
  });
  const wake = new T.Mesh(new T.ConeGeometry(1.25, 9, 28, 1, true), wakeMat);
  wake.rotation.x = -Math.PI / 2;
  wake.position.z = -4.5;
  craft.add(wake);
  const plume = new T.Sprite(new T.SpriteMaterial({ map: GLOW_TEX, color: 0xffd0a0, blending: T.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }));
  plume.position.set(0, 0, -5);
  craft.add(plume);
  craft.scale.setScalar(0.0019);
  craft.visible = false;
  gScene.add(craft);

  const heroTarget = SMALL ? [0, -0.7, 0] : [-0.32, 0.04, 0];
  const heroPos = SMALL ? [0, 0.3, 7.4] : [0, 0.34, 6.3];
  const G_KEYS = [
    [0.0, heroPos, heroTarget, [0, 1, 0]],
    [0.085, SMALL ? [0.05, 0.45, 6.0] : [0.08, 0.5, 4.8], SMALL ? [0, -0.5, 0] : [-0.36, 0.12, 0], [0, 1, 0]],
    [0.17, A(Lw.clone().multiplyScalar(2.45).add(new T.Vector3(0.12, 0.05, 0))), SMALL ? A(Lw.clone().multiplyScalar(0.25)) : A(Lw.clone().multiplyScalar(0.3).add(new T.Vector3(-0.42, 0, 0))), [0, 1, 0]],
    [0.265, A(Lw.clone().multiplyScalar(1.62)), A(Lw.clone().multiplyScalar(0.95).addScaledVector(EAST, SMALL ? 0 : -0.1)), A(UP.clone().lerp(Lw, 0.3).normalize())],
    [0.345, A(Lw.clone().multiplyScalar(1.1).addScaledVector(NORTH, -0.16)), A(Lw.clone().addScaledVector(EAST, SMALL ? 0 : -0.035)), A(Lw)],
  ];
  const nearSplashPos = Sw.clone().addScaledVector(NORTH_S, -0.06).normalize().multiplyScalar(1.07);
  const nearSplashTgt = Sw.clone().addScaledVector(NORTH_S, 0.12).normalize();
  const F_KEYS = [
    [0.915, A(nearSplashPos), A(nearSplashTgt), A(Sw)],
    [0.935, A(Sw.clone().multiplyScalar(1.5).addScaledVector(NORTH_S, -0.1)), A(Sw.clone().multiplyScalar(0.8)), A(UP.clone().lerp(Sw, 0.5).normalize())],
    [1.0, heroPos, heroTarget, [0, 1, 0]],
  ];
  // minimal cut: after liftoff the camera stays wide and the trajectory draws itself;
  // it only comes close again for the landing
  const WIDE_DIR = Lw.clone().multiplyScalar(0.8).addScaledVector(NORTH, 0.5).addScaledVector(EAST, -0.32).normalize();
  const wideRight = new T.Vector3().crossVectors(WIDE_DIR.clone().negate(), UP).normalize();
  const WIDE_POS = WIDE_DIR.clone().multiplyScalar(SMALL ? 6.6 : 5.4);
  const WIDE_TGT = SMALL ? new T.Vector3(0, -0.55, 0) : wideRight.clone().multiplyScalar(-0.42);
  const startPos = Lw.clone().addScaledVector(EAST, -0.32).addScaledVector(NORTH, -0.26).normalize().multiplyScalar(1.42);
  const approachPos = Sw.clone().addScaledVector(EAST_S, -0.5).addScaledVector(NORTH_S, -0.35).normalize().multiplyScalar(2.3);
  const nearLandPos = Sw.clone().addScaledVector(NORTH_S, -0.08).addScaledVector(EAST_S, -0.04).normalize().multiplyScalar(1.12);
  const M_KEYS = [
    [0.548, A(startPos), A(Lw.clone().addScaledVector(EAST, 0.16).normalize()), A(UP.clone().lerp(Lw, 0.6).normalize())],
    [0.6, A(Lw.clone().addScaledVector(NORTH, 0.25).addScaledVector(EAST, 0.05).normalize().multiplyScalar(2.7)), A(Lw.clone().addScaledVector(EAST, 0.35).multiplyScalar(0.55)), A(UP.clone().lerp(Lw, 0.25).normalize())],
    [0.645, A(WIDE_POS), A(WIDE_TGT), [0, 1, 0]],
    [0.745, A(WIDE_POS.clone().applyAxisAngle(UP, 0.45)), A(WIDE_TGT.clone().applyAxisAngle(UP, 0.45)), [0, 1, 0]],
    [0.8, A(approachPos), A(Sw.clone().multiplyScalar(0.55)), A(UP.clone().lerp(Sw, 0.3).normalize())],
    [0.85, A(nearLandPos), A(Sw), A(Sw)],
  ];

  let idleRot = 0;
  const cPos = new T.Vector3();
  const cTan = new T.Vector3();
  const cRad = new T.Vector3();
  const cSide = new T.Vector3();
  const poseA = { pos: new T.Vector3(), tgt: new T.Vector3(), up: new T.Vector3() };
  const poseB = { pos: new T.Vector3(), tgt: new T.Vector3(), up: new T.Vector3() };
  function chase(kind, out) {
    if (kind === 'wideAscent') {
      out.pos.copy(cPos).addScaledVector(cRad, 0.11).addScaledVector(cTan, -0.22).addScaledVector(cSide, 0.16);
      out.tgt.copy(cPos).addScaledVector(cTan, 0.05).addScaledVector(cRad, -0.04);
      out.up.copy(cRad);
    } else if (kind === 'wideOrbit') {
      out.pos.copy(cRad).addScaledVector(NORTH, 0.6).addScaledVector(cTan, -0.45).normalize().multiplyScalar(5.2);
      out.tgt.copy(cRad).multiplyScalar(0.4);
      out.up.copy(NORTH);
    } else if (kind === 'entry') {
      out.pos.copy(cPos).addScaledVector(cTan, -0.018).addScaledVector(cSide, 0.034).addScaledVector(cRad, 0.011);
      out.tgt.copy(cPos).addScaledVector(cTan, 0.006);
      out.up.copy(cRad);
    } else {
      out.pos.copy(cPos).addScaledVector(cRad, 0.0095).addScaledVector(cTan, -0.034).addScaledVector(cSide, 0.017);
      out.tgt.copy(cPos).addScaledVector(cTan, 0.012).addScaledVector(cRad, -0.002);
      out.up.copy(cRad);
    }
    return out;
  }
  function blendPose(a, b, t) {
    gCam.position.copy(a.pos).lerp(b.pos, t);
    tmpA.copy(a.tgt).lerp(b.tgt, t);
    gCam.up.copy(a.up).lerp(b.up, t).normalize();
    gCam.lookAt(tmpA);
  }

  function updateGlobe(p, time, dt) {
    if (!REDUCE && p < 0.02) idleRot = Math.min(0.6, idleRot + dt * 0.012 * (1 - idleRot / 0.6) * 3);
    earth.rotation.y = p < 0.25 ? lerp(ROT_FACE - 0.75 + idleRot, ROT_FACE, ease(range(p, 0, 0.25))) : ROT_FACE;
    clouds.rotation.y = time * 0.004;
    earthMat.uniforms.cloudShift.value = -clouds.rotation.y / (Math.PI * 2);
    sun.copy(sunAt(p));
    sunLight.position.copy(sun).multiplyScalar(10);

    const flight = p >= 0.548 && p < 0.915;
    if (p < 0.548) {
      const k = keyed(G_KEYS, Math.min(p, 0.345));
      gCam.position.set(k[0][0], k[0][1], k[0][2]);
      gCam.up.set(k[2][0], k[2][1], k[2][2]).normalize();
      gCam.lookAt(k[1][0], k[1][1], k[1][2]);
    } else if (flight) {
      craftPos(p, cPos);
      cRad.copy(cPos).normalize();
      const k = keyed(M_KEYS, p);
      gCam.position.set(k[0][0], k[0][1], k[0][2]);
      gCam.up.set(k[2][0], k[2][1], k[2][2]).normalize();
      // during the return, lean the framing toward the capsule so it stays in shot
      const lean = 0.78 * range(p, P.entry, 0.78) * (1 - range(p, 0.836, 0.85));
      tmpA.set(k[1][0], k[1][1], k[1][2]).lerp(cPos, lean);
      gCam.lookAt(tmpA);
    } else {
      const k = keyed(F_KEYS, p);
      gCam.position.set(k[0][0], k[0][1], k[0][2]);
      gCam.up.set(k[2][0], k[2][1], k[2][2]).normalize();
      gCam.lookAt(k[1][0], k[1][1], k[1][2]);
    }

    // spacecraft as a point of light: no close-ups until the landing
    craft.visible = false;
    beacon.visible = flight;
    beaconHalo.visible = flight;
    if (flight) {
      earthShine.position.copy(cRad);
      beacon.position.copy(cPos);
      beaconHalo.position.copy(cPos);
      beacon.material.opacity = 1;
      const heatK = p >= P.entry ? bump(range(p, P.entry, P.chutes), 0.55, 0.16) : 0;
      const burning = p < 0.6295 || (p >= P.deorbit && p < P.entry);
      beaconHalo.material.color.setRGB(lerp(0.64, 1.0, heatK), lerp(0.72, 0.5, heatK), lerp(1.0, 0.22, heatK));
      beaconHalo.scale.setScalar(0.07 + 0.06 * heatK + (burning ? 0.02 : 0) + 0.005 * Math.sin(time * 3));
    }
    // trajectory lines
    const showAll = p >= 0.915;
    ascLine.visible = p >= 0.548;
    ascLine.geometry.setDrawRange(0, showAll || p >= P.orbit ? ASC_N : Math.max(2, Math.floor(range(p, 0.548, P.orbit) * ASC_N)));
    ringLine.visible = p >= P.orbit - 0.004;
    const swept = (TH_END - TH_INS) * range(p, P.orbit, P.entry);
    ringLine.geometry.setDrawRange(0, showAll || swept >= Math.PI * 2 ? 361 : Math.max(2, Math.floor((swept / (Math.PI * 2)) * 360) + 1));
    entLine.visible = p >= P.entry;
    entLine.geometry.setDrawRange(0, showAll ? ENT_N : Math.max(2, Math.floor(range(p, P.entry, P.chutes + 0.004) * ENT_N)));
    const lineFade = showAll ? range(p, 0.93, 0.97) : 1;
    ascLine.material.opacity = 0.95 * lineFade;
    entLine.material.opacity = 0.95 * lineFade;
    ringLine.material.opacity = (showAll ? 0.3 : 0.5) * (showAll ? lineFade : 1);
    launchDot.visible = p >= 0.548;
    splashDot.visible = p >= P.entry || showAll;

    const camR = gCam.position.length();
    atmoMat.uniforms.alpha.value = range(camR, 1.06, 1.3);
    earthMat.uniforms.detail.value = range(1.75 - camR, 0, 0.45);
    cloudMat.uniforms.detail.value = range(2.8 - camR, 0, 1.4);
  }

  /* ============================================================ GROUND SCENE */
  const groundCanvas = $('ground');
  const rR = new T.WebGLRenderer({ canvas: groundCanvas, antialias: true, powerPreference: 'high-performance' });
  rR.setPixelRatio(DPR);
  rR.setClearColor(0x05070d, 1);
  const rScene = new T.Scene();
  const rCam = new T.PerspectiveCamera(42, 1, 0.5, 40000);
  const coast = (z) => 60 * Math.sin(z * 0.0021) + 25 * Math.sin(z * 0.0057 + 1.3) + 12 * Math.sin(z * 0.013);
  const PAD = new T.Vector3(coast(0) - 70, 0, 0);
  const SPLASH = new T.Vector3(3400, 0, 900);
  const CENTERS = [[-1250, -380, 1250], [-330, 1250, 620], [-430, -1800, 680]];
  const MOON = new T.Vector3(0.74, 0.3, -0.6).normalize();

  const skyMat = new T.ShaderMaterial({
    uniforms: { space: { value: 0 }, dawn: { value: 0 } },
    side: T.BackSide,
    depthWrite: false,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'uniform float space; uniform float dawn; varying vec3 vDir;',
      'void main(){ float h = vDir.y; float hp = max(h, 0.0);',
      ' vec3 zen = vec3(0.010, 0.016, 0.036); vec3 hor = vec3(0.07, 0.10, 0.19);',
      ' vec3 col = mix(hor, zen, pow(hp, 0.42));',
      ' vec3 flat_ = normalize(vec3(vDir.x, 0.0001, vDir.z));',
      ' float west = pow(max(dot(flat_, vec3(-1.0, 0.0, 0.0)), 0.0), 2.0) * exp(-hp * 9.0);',
      ' col += vec3(0.30, 0.16, 0.07) * west * 0.55 * (1.0 - dawn * 0.6);',
      ' float east = pow(max(dot(flat_, vec3(1.0, 0.0, 0.0)), 0.0), 3.0) * exp(-hp * 6.0);',
      ' col += (vec3(0.95, 0.55, 0.32) * east * 0.6 + vec3(0.22, 0.36, 0.66) * exp(-hp * 3.0) * 0.4) * dawn;',
      ' col = mix(col, vec3(0.0), space * 0.94);',
      ' gl_FragColor = vec4(col, 1.0); }',
    ].join('\n'),
  });
  rScene.add(new T.Mesh(new T.SphereGeometry(20000, 48, 24), skyMat));

  const groundStarsMat = new T.PointsMaterial({ size: 1.8, sizeAttenuation: false, map: DOT_TEX, color: 0xffffff, transparent: true, depthWrite: false, opacity: 0.4, toneMapped: false });
  (function buildGroundStars() {
    const n = SMALL ? 700 : 1400;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const y = 0.08 + Math.random() * 0.92;
      const th = Math.random() * Math.PI * 2;
      const s = Math.sqrt(1 - y * y);
      pos[i * 3] = 18000 * s * Math.cos(th);
      pos[i * 3 + 1] = 18000 * y;
      pos[i * 3 + 2] = 18000 * s * Math.sin(th);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    rScene.add(new T.Points(g, groundStarsMat));
  })();

  const groundMat = new T.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      moonDir: { value: MOON },
      dawn: { value: 0 },
      centers: { value: CENTERS.map((c) => new T.Vector3(c[0], c[1], c[2])) },
    },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: [
      'uniform float time; uniform vec3 moonDir; uniform float dawn; uniform vec3 centers[3]; varying vec3 vW;',
      'float coast(float z){ return 60.0 * sin(z * 0.0021) + 25.0 * sin(z * 0.0057 + 1.3) + 12.0 * sin(z * 0.013); }',
      'void main(){',
      ' float c = coast(vW.z); vec3 toCam = cameraPosition - vW; float dist = length(toCam); vec3 v = toCam / dist; vec3 col;',
      ' if (vW.x > c) {',
      '  vec2 q = vW.xz * 0.11; float t = time * 0.7;',
      '  float fade = clamp(1.0 - dist / 950.0, 0.0, 1.0);',
      '  float nx = 0.05 * sin(q.x * 1.7 + t) + 0.035 * sin(q.x * 3.1 + q.y * 1.3 - t * 1.3) + 0.025 * sin((q.x + q.y) * 5.3 + t * 2.0) + 0.02 * sin((q.x * 2.0 - q.y) * 9.7 - t * 2.6);',
      '  float nz = 0.05 * sin(q.y * 1.9 - t * 0.8) + 0.035 * sin(q.y * 2.7 - q.x * 1.1 + t) + 0.025 * sin((q.y - q.x) * 4.7 - t * 1.7) + 0.02 * sin((q.y * 2.0 + q.x) * 8.9 + t * 2.2);',
      '  vec3 n = normalize(vec3(nx * fade, 1.0, nz * fade));',
      '  vec3 r = reflect(-v, n);',
      '  float glint = pow(max(dot(r, normalize(moonDir)), 0.0), mix(70.0, 380.0, fade)) * (1.1 + dawn * 0.6) * mix(0.3, 1.0, smoothstep(40.0, 420.0, dist));',
      '  float fres = pow(1.0 - max(v.y, 0.0), 4.0);',
      '  col = mix(vec3(0.018, 0.03, 0.06), vec3(0.06, 0.09, 0.17), fres) + vec3(0.6, 0.38, 0.26) * fres * 0.3 * dawn;',
      '  col += vec3(0.85, 0.9, 1.0) * glint;',
      '  col += vec3(0.06, 0.08, 0.11) * exp(-(vW.x - c) / 7.0);',
      ' } else {',
      '  float glow = 0.0;',
      '  for (int i = 0; i < 3; i++) { vec2 d = vW.xz - centers[i].xy; glow += exp(-dot(d, d) / (centers[i].z * centers[i].z)); }',
      '  col = vec3(0.016, 0.018, 0.022) + vec3(0.12, 0.065, 0.032) * glow * 0.55 + vec3(0.04, 0.05, 0.07) * 0.3 * dawn;',
      ' }',
      ' float haze = 1.0 - exp(-dist * 0.00016);',
      ' col = mix(col, mix(vec3(0.05, 0.075, 0.14), vec3(0.16, 0.16, 0.22), dawn), haze * 0.85);',
      ' gl_FragColor = vec4(col, 1.0);',
      '}',
    ].join('\n'),
  });
  const groundMesh = new T.Mesh(new T.PlaneGeometry(40000, 40000, 1, 1), groundMat);
  groundMesh.rotation.x = -Math.PI / 2;
  rScene.add(groundMesh);

  const pointVS = [
    'attribute float aSize; attribute vec3 aColor; uniform float pxScale; uniform float time; varying vec3 vC; varying float vA;',
    'void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = -mv.z;',
    ' float fl = 0.86 + 0.14 * sin(time * 2.3 + position.x * 0.13 + position.z * 0.07);',
    ' vC = aColor * fl; vA = clamp(1.0 - d / 19000.0, 0.0, 1.0);',
    ' gl_PointSize = clamp(aSize * pxScale / d, 1.2, 9.0); gl_Position = projectionMatrix * mv; }',
  ].join('\n');
  const pointFS = 'varying vec3 vC; varying float vA; void main(){ float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, r) * vA; gl_FragColor = vec4(vC * a, a); }';
  const cityMat = new T.ShaderMaterial({ uniforms: { pxScale: { value: 900 }, time: { value: 0 } }, vertexShader: pointVS, fragmentShader: pointFS, transparent: true, depthWrite: false, blending: T.AdditiveBlending });
  (function buildCity() {
    const N = SMALL ? 16000 : 38000;
    const pos = [];
    const col = [];
    const siz = [];
    const density = (x, z) => {
      let d = 0.03;
      CENTERS.forEach(([cx, cz, r]) => { const dx = x - cx; const dz = z - cz; d += Math.exp(-(dx * dx + dz * dz) / (r * r)); });
      return Math.min(1, d);
    };
    const add = (x, z, c, b, s) => { pos.push(x, 0.6, z); col.push(c[0] * b, c[1] * b, c[2] * b); siz.push(s); };
    const SODIUM = [1.0, 0.7, 0.4];
    const WHITE = [0.95, 0.9, 0.82];
    const BLUE = [0.62, 0.76, 1.0];
    let tries = 0;
    while (siz.length < N && tries < N * 40) {
      tries++;
      let x = -7600 + Math.random() * 7600;
      let z = -7600 + Math.random() * 15200;
      if (Math.random() < 0.5) x = Math.round(x / 42) * 42 + (Math.random() - 0.5) * 3;
      else z = Math.round(z / 42) * 42 + (Math.random() - 0.5) * 3;
      if (x > coast(z) - 22) continue;
      if (Math.random() > density(x, z)) continue;
      const w = Math.random();
      add(x, z, w < 0.72 ? SODIUM : w < 0.95 ? WHITE : BLUE, 0.55 + Math.random() * 0.65, 6 + Math.random() * 6);
    }
    const roads = [[[-1250, -380], [-330, 1250]], [[-1250, -380], [-430, -1800]], [[-430, -1800], [-260, 2600]], [[-1250, -380], [-6500, 900]], [[-1250, -380], [PAD.x - 200, -60]]];
    roads.forEach(([a, b]) => {
      for (let i = 0; i < 260; i++) {
        const t = i / 259;
        const x = lerp(a[0], b[0], t) + (Math.random() - 0.5) * 6;
        const z = lerp(a[1], b[1], t) + (Math.random() - 0.5) * 6;
        if (x > coast(z) - 20) continue;
        add(x, z, WHITE, 0.9 + Math.random() * 0.4, 7);
      }
    });
    for (let i = 0; i < 160; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 40 + Math.random() * 260;
      add(PAD.x + Math.cos(a) * r - 40, Math.sin(a) * r, WHITE, 1.2, 8);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('aColor', new T.BufferAttribute(new Float32Array(col), 3));
    g.setAttribute('aSize', new T.BufferAttribute(new Float32Array(siz), 1));
    const pts = new T.Points(g, cityMat);
    pts.frustumCulled = false;
    rScene.add(pts);
  })();

  rR.outputEncoding = T.sRGBEncoding;
  rR.toneMapping = T.ACESFilmicToneMapping;
  rR.toneMappingExposure = 1.05;
  rR.shadowMap.enabled = true;
  rR.shadowMap.type = T.PCFSoftShadowMap;
  rScene.environment = buildEnv(rR, (sc) => {
    sc.add(new T.Mesh(new T.SphereGeometry(50, 48, 24), new T.ShaderMaterial({
      side: T.BackSide,
      vertexShader: ENV_VS,
      fragmentShader: 'varying vec3 vD; void main(){ float h = vD.y; vec3 c = mix(vec3(0.05, 0.07, 0.13), vec3(0.008, 0.012, 0.03), smoothstep(0.0, 0.7, h)); c = mix(c, vec3(0.025, 0.022, 0.02), smoothstep(0.0, -0.25, h)); c += vec3(0.25, 0.13, 0.05) * pow(max(-vD.x, 0.0), 2.0) * exp(-abs(h) * 7.0); gl_FragColor = vec4(c, 1.0); }',
    })));
    [[-40, 14, 42], [42, 14, -40], [-42, 14, -40], [40, 14, 42], [-62, 26, 66], [56, 22, -62]].forEach(([x, y, z]) => {
      const m = new T.Mesh(new T.SphereGeometry(2.6, 12, 8), new T.MeshBasicMaterial({ color: new T.Color(7, 6, 4.6) }));
      m.position.set(x, y, z);
      sc.add(m);
    });
  });
  rScene.add(new T.HemisphereLight(0x2a3c66, 0x050608, 0.55));
  const moonLight = new T.DirectionalLight(0x8fa3d6, 0.6);
  moonLight.position.copy(MOON).multiplyScalar(1000);
  rScene.add(moonLight);

  const TRUSS_TEX = canvasTex(256, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#6f757e';
    g.lineCap = 'square';
    g.lineWidth = 14;
    g.beginPath(); g.moveTo(7, 0); g.lineTo(7, h); g.moveTo(w - 7, 0); g.lineTo(w - 7, h); g.stroke();
    g.lineWidth = 8;
    for (let y = 0; y <= h; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.lineWidth = 5;
    for (let y = 0; y < h; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + 64); g.moveTo(w, y); g.lineTo(0, y + 64); g.stroke(); }
  }, true);
  TRUSS_TEX.wrapS = TRUSS_TEX.wrapT = T.RepeatWrapping;
  function buildPad() {
    const g = new T.Group();
    const concrete = new T.MeshStandardMaterial({
      map: canvasTex(512, 512, (cg, w, h) => {
        cg.fillStyle = '#7a7d82'; cg.fillRect(0, 0, w, h);
        for (let i = 0; i < 9000; i++) { const v = 100 + Math.floor(Math.random() * 40); cg.fillStyle = 'rgba(' + v + ',' + v + ',' + (v + 3) + ',0.35)'; cg.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
        cg.fillStyle = 'rgba(20,18,16,0.55)'; cg.beginPath(); cg.arc(w / 2, h / 2, w * 0.22, 0, Math.PI * 2); cg.fill();
      }, true),
      roughness: 0.95,
    });
    const steel = new T.MeshStandardMaterial({ color: 0x3a3f47, roughness: 0.6, metalness: 0.55 });
    const truss = new T.MeshStandardMaterial({ map: TRUSS_TEX, alphaTest: 0.5, side: T.DoubleSide, roughness: 0.55, metalness: 0.6 });
    const pad = new T.Mesh(new T.CylinderGeometry(28, 32, 3, 8), concrete);
    pad.position.y = 1.5;
    g.add(pad);
    const trench = new T.Mesh(new T.BoxGeometry(8, 0.2, 44), new T.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 1 }));
    trench.position.set(0, 3.05, 20);
    g.add(trench);
    const tower = new T.Group();
    const lattice = new T.Mesh(new T.BoxGeometry(7, 86, 7), truss);
    lattice.position.y = 43;
    truss.map.repeat.set(1, 1.8);
    tower.add(lattice);
    const core = new T.Mesh(new T.BoxGeometry(2.6, 86, 2.6), steel);
    core.position.y = 43;
    tower.add(core);
    for (let y = 12; y < 86; y += 12) {
      const deck = new T.Mesh(new T.BoxGeometry(8.2, 0.4, 8.2), steel);
      deck.position.y = y;
      tower.add(deck);
    }
    const arm = new T.Mesh(new T.BoxGeometry(9, 2.2, 2.4), truss);
    arm.position.set(5.5, 66, 0);
    tower.add(arm);
    const armDeck = new T.Mesh(new T.BoxGeometry(9, 0.25, 2.2), steel);
    armDeck.position.set(5.5, 65, 0);
    tower.add(armDeck);
    tower.position.set(-12, 3, 0);
    g.add(tower);
    [[-24, -24], [24, -24], [-24, 24], [24, 24]].forEach(([x, z]) => {
      const mast = new T.Mesh(new T.CylinderGeometry(0.35, 0.5, 34, 10), steel);
      mast.position.set(x * 1.6, 17, z * 1.6);
      g.add(mast);
      const lamp = new T.Mesh(new T.BoxGeometry(2.2, 1.2, 0.5), new T.MeshStandardMaterial({ color: 0x222428, emissive: new T.Color(2.4, 2.1, 1.7) }));
      lamp.position.set(x * 1.6, 34.3, z * 1.6);
      lamp.lookAt(0, 30, 0);
      g.add(lamp);
      const glow = new T.Sprite(new T.SpriteMaterial({ map: WARM_TEX, color: 0xffe6c4, blending: T.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }));
      glow.position.set(x * 1.6, 34.5, z * 1.6);
      glow.scale.set(5.5, 5.5, 1);
      g.add(glow);
    });
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g;
  }
  const padGroup = buildPad();
  padGroup.position.copy(PAD);
  rScene.add(padGroup);
  [[-60, 40, 70], [55, 30, -60]].forEach(([x, y, z]) => {
    const s = new T.SpotLight(0xffe2b8, 2.4, 0, 0.42, 0.65);
    s.position.set(PAD.x + x, y, z);
    s.target.position.set(PAD.x, 34, 0);
    s.castShadow = true;
    s.shadow.mapSize.set(SMALL ? 1024 : 2048, SMALL ? 1024 : 2048);
    s.shadow.camera.near = 30;
    s.shadow.camera.far = 260;
    s.shadow.bias = -0.0003;
    s.shadow.normalBias = 0.03;
    rScene.add(s);
    rScene.add(s.target);
  });

  /* launch vehicle: two-stage medium-lift rocket, painted and weathered from canvas textures */
  const CAM_U = 0.89; // texture column that faces the pad cameras
  const STAGE1_MAP = canvasTex(1024, 2048, (g, w, h) => {
    g.fillStyle = '#e8eaed';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? 'rgba(255,255,255,0.05)' : 'rgba(200,205,212,0.07)'; g.fillRect((i * w) / 8, 0, w / 8, h); }
    for (let k = 1; k < 13; k++) {
      const y = Math.round((h * k) / 12.4);
      g.fillStyle = 'rgba(118,126,136,0.38)'; g.fillRect(0, y, w, 2);
      g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(0, y + 2, w, 1);
    }
    [0.125, 0.375, 0.625, 0.875].forEach((u) => { g.fillStyle = 'rgba(118,126,136,0.28)'; g.fillRect(u * w, 0, 2, h); });
    g.fillStyle = '#a4b8ff';
    g.fillRect(0, h * (1 - 30 / 42) - 14, w, 28);
    g.save();
    g.translate(CAM_U * w, h * 0.6);
    g.rotate(-Math.PI / 2);
    g.fillStyle = '#1c2028';
    g.font = '600 122px "Instrument Sans", "Helvetica Neue", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('ORBIT ASSAY', 0, 0);
    g.restore();
    for (let i = 0; i < 16; i++) { g.fillStyle = 'rgba(40,46,56,0.5)'; g.fillRect(rnd(0, w), rnd(h * 0.05, h * 0.5), rnd(8, 26), rnd(6, 16)); }
    const sg = g.createLinearGradient(0, h, 0, h * 0.5);
    sg.addColorStop(0, 'rgba(36,28,22,0.9)');
    sg.addColorStop(0.35, 'rgba(46,36,28,0.5)');
    sg.addColorStop(1, 'rgba(60,48,38,0)');
    g.fillStyle = sg;
    g.fillRect(0, h * 0.5, w, h * 0.5);
    for (let i = 0; i < 560; i++) {
      const len = rnd(40, 560);
      g.fillStyle = 'rgba(38,30,24,' + rnd(0.03, 0.12).toFixed(2) + ')';
      g.fillRect(Math.random() * w, h - rnd(0, 120) - len, rnd(1, 5), len);
    }
  }, true);
  const STAGE1_ROUGH = canvasTex(256, 512, (g, w, h) => {
    g.fillStyle = 'rgb(100,100,100)';
    g.fillRect(0, 0, w, h);
    const sg = g.createLinearGradient(0, h, 0, h * 0.5);
    sg.addColorStop(0, 'rgb(220,220,220)');
    sg.addColorStop(1, 'rgb(100,100,100)');
    g.fillStyle = sg;
    g.fillRect(0, h * 0.5, w, h * 0.5);
  }, false);
  const STAGE1_BUMP = canvasTex(512, 1024, (g, w, h) => {
    g.fillStyle = 'rgb(128,128,128)';
    g.fillRect(0, 0, w, h);
    for (let k = 1; k < 13; k++) { g.fillStyle = 'rgb(70,70,70)'; g.fillRect(0, Math.round((h * k) / 12.4), w, 2); }
    [0.125, 0.375, 0.625, 0.875].forEach((u) => { g.fillStyle = 'rgb(84,84,84)'; g.fillRect(u * w, 0, 2, h); });
    for (let i = 0; i < 4000; i++) { const c = 118 + Math.floor(Math.random() * 20); g.fillStyle = 'rgb(' + c + ',' + c + ',' + c + ')'; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  }, false);
  const STAGE2_MAP = canvasTex(1024, 512, (g, w, h) => {
    g.fillStyle = '#eceef1';
    g.fillRect(0, 0, w, h);
    for (let k = 1; k < 4; k++) { g.fillStyle = 'rgba(118,126,136,0.32)'; g.fillRect(0, Math.round((h * k) / 3.2), w, 2); }
    g.fillStyle = '#1c2028';
    g.font = '600 62px "Instrument Sans", "Helvetica Neue", Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('OA-07', CAM_U * w, h * 0.55);
  }, true);
  const FAIRING_MAP = canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#eef0f2';
    g.fillRect(0, 0, w, h);
    [0.25, 0.75].forEach((u) => { g.fillStyle = 'rgba(68,74,84,0.65)'; g.fillRect(u * w - 1, 0, 3, h); });
    g.fillStyle = 'rgba(28,32,40,0.88)';
    g.fillRect(0, h - 34, w, 20);
    g.save();
    g.translate(CAM_U * w, h * 0.8);
    g.strokeStyle = '#1c2028';
    g.lineWidth = 7;
    g.beginPath(); g.ellipse(0, 0, 70, 30, -0.49, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#a4b8ff'; g.beginPath(); g.arc(0, 0, 22, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#d6b47c'; g.beginPath(); g.arc(60, -27, 9, 0, Math.PI * 2); g.fill();
    g.restore();
  }, true);
  const CARBON_MAP = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#16181c';
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) {
      for (let x = 0; x < w; x += 8) { g.fillStyle = ((x + y) / 8) % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.14)'; g.fillRect(x, y, 8, 8); }
    }
  }, true);
  CARBON_MAP.wrapS = CARBON_MAP.wrapT = T.RepeatWrapping;
  CARBON_MAP.repeat.set(5, 2);
  const GRID_MAP = canvasTex(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#8e939c';
    g.lineWidth = 9;
    g.strokeRect(5, 5, w - 10, h - 10);
    g.lineWidth = 4;
    for (let i = -w; i < w * 2; i += 24) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + h, h); g.stroke();
      g.beginPath(); g.moveTo(i, h); g.lineTo(i + h, 0); g.stroke();
    }
  }, true);
  function buildRocket() {
    const g = new T.Group();
    const R = 1.85;
    const paint = (map, extra) => new T.MeshPhysicalMaterial(Object.assign({ map, roughness: 0.42, metalness: 0, clearcoat: 0.55, clearcoatRoughness: 0.32 }, extra || {}));
    const s1M = paint(STAGE1_MAP, { roughnessMap: STAGE1_ROUGH, bumpMap: STAGE1_BUMP, bumpScale: 0.03 });
    const plainM = paint(null, { color: 0xe6e8eb });
    const carbonM = new T.MeshStandardMaterial({ map: CARBON_MAP, roughness: 0.36, metalness: 0.25 });
    const darkM = new T.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.55, metalness: 0.5 });
    const metalM = new T.MeshStandardMaterial({ color: 0x9aa0a8, roughness: 0.3, metalness: 0.95 });
    const engM = new T.MeshStandardMaterial({ color: 0x3c3d42, roughness: 0.28, metalness: 0.92, side: T.DoubleSide });
    const gridM = new T.MeshStandardMaterial({ map: GRID_MAP, alphaTest: 0.5, side: T.DoubleSide, roughness: 0.4, metalness: 0.85 });

    const s1 = new T.Mesh(new T.CylinderGeometry(R, R, 42, 112, 1, true), s1M);
    s1.position.y = 21;
    g.add(s1);
    const skirt = new T.Mesh(new T.CylinderGeometry(R, R * 1.025, 1.6, 112), darkM);
    skirt.position.y = 0.8;
    g.add(skirt);
    const raceA = Math.PI * 2 * 0.8;
    const race = new T.Mesh(new T.BoxGeometry(0.36, 38.5, 0.24), plainM);
    race.position.set(Math.sin(raceA) * (R + 0.1), 21.8, Math.cos(raceA) * (R + 0.1));
    race.rotation.y = raceA;
    g.add(race);
    const inter = new T.Mesh(new T.CylinderGeometry(R, R, 5, 112, 1, true), carbonM);
    inter.position.y = 44.5;
    g.add(inter);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const fin = new T.Mesh(new T.BoxGeometry(1.55, 1.3, 0.16), gridM);
      fin.position.set(Math.cos(a) * (R + 0.14), 46.0, Math.sin(a) * (R + 0.14));
      fin.rotation.y = Math.PI / 2 - a;
      g.add(fin);
      const hinge = new T.Mesh(new T.BoxGeometry(0.3, 0.3, 0.3), darkM);
      hinge.position.set(Math.cos(a) * (R + 0.08), 46.8, Math.sin(a) * (R + 0.08));
      g.add(hinge);
      const legA = a + Math.PI / 4;
      const leg = new T.Mesh(new T.BoxGeometry(0.66, 11.5, 0.34), carbonM);
      leg.position.set(Math.cos(legA) * (R + 0.2), 6.9, Math.sin(legA) * (R + 0.2));
      leg.rotation.y = Math.PI / 2 - legA;
      g.add(leg);
      const foot = new T.Mesh(new T.BoxGeometry(1.15, 0.34, 0.72), darkM);
      foot.position.set(Math.cos(legA) * (R + 0.42), 1.25, Math.sin(legA) * (R + 0.42));
      foot.rotation.y = Math.PI / 2 - legA;
      g.add(foot);
      const strut = new T.Mesh(new T.CylinderGeometry(0.09, 0.09, 7, 10), metalM);
      strut.position.set(Math.cos(legA) * (R + 0.06), 9.2, Math.sin(legA) * (R + 0.06));
      g.add(strut);
    }
    const bell = [];
    for (let i = 0; i <= 16; i++) { const t = i / 16; bell.push(new T.Vector2(0.2 + 0.43 * Math.pow(t, 0.62), -1.95 * t)); }
    const bellGeo = new T.LatheGeometry(bell, 40);
    const ring = [[0, 0]];
    for (let i = 0; i < 8; i++) ring.push([Math.cos((i / 8) * Math.PI * 2) * 1.22, Math.sin((i / 8) * Math.PI * 2) * 1.22]);
    ring.forEach(([x, z], i) => {
      const b = new T.Mesh(bellGeo, engM);
      b.position.set(x, 0, z);
      g.add(b);
      const chamber = new T.Mesh(new T.CylinderGeometry(0.24, 0.2, 0.5, 24), metalM);
      chamber.position.set(x, 0.18, z);
      g.add(chamber);
      if (i) {
        const shroud = new T.Mesh(new T.CylinderGeometry(0.45, 0.45, 0.36, 28, 1, true), darkM);
        shroud.position.set(x, -0.05, z);
        g.add(shroud);
      }
    });
    const ventA = Math.PI * 2 * CAM_U;
    [41.8, 57.4].forEach((y) => {
      const v = new T.Mesh(new T.CylinderGeometry(0.16, 0.16, 0.3, 16), metalM);
      v.rotation.z = Math.PI / 2;
      v.position.set(Math.sin(ventA) * (R + 0.08), y, Math.cos(ventA) * (R + 0.08));
      v.rotation.y = ventA;
      g.add(v);
    });
    const s2 = new T.Mesh(new T.CylinderGeometry(R, R, 11, 112, 1, true), paint(STAGE2_MAP));
    s2.position.y = 52.5;
    g.add(s2);
    const Rf = 2.6;
    const fp = [new T.Vector2(R, 0), new T.Vector2(Rf * 0.97, 0.8), new T.Vector2(Rf, 1.6), new T.Vector2(Rf, 7.0)];
    for (let i = 1; i <= 20; i++) { const t = i / 20; fp.push(new T.Vector2(Math.max(0.0001, Rf * Math.pow(Math.cos((t * Math.PI) / 2), 0.78)), 7.0 + 7.4 * t)); }
    const fairing = new T.Mesh(new T.LatheGeometry(fp, 112), paint(FAIRING_MAP));
    fairing.position.y = 58;
    g.add(fairing);
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return g;
  }
  const rocket = buildRocket();
  rocket.position.set(PAD.x, 3, 0);
  rScene.add(rocket);

  const flameMat = new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, power: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'uniform float time; uniform float power; varying vec2 vUv;',
      'void main(){ float k = pow(1.0 - vUv.y, 1.25); float fl = 0.8 + 0.2 * sin(time * 55.0 + vUv.y * 30.0);',
      ' vec3 col = mix(vec3(1.0, 0.5, 0.16), vec3(1.0, 0.95, 0.82), pow(k, 2.0));',
      ' gl_FragColor = vec4(col * k * fl * power, k * power); }',
    ].join('\n'),
  });
  const flame = new T.Mesh(new T.ConeGeometry(2.1, 34, 28, 1, true), flameMat);
  flame.rotation.x = Math.PI;
  flame.position.y = -19;
  flame.visible = false;
  rocket.add(flame);
  const flameLight = new T.PointLight(0xff9a4a, 0, 520, 2);
  flameLight.position.y = -8;
  rocket.add(flameLight);
  const engineGlow = new T.Sprite(new T.SpriteMaterial({ map: GLOW_TEX, color: 0xffd6a8, blending: T.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, toneMapped: false }));
  engineGlow.position.y = -8;
  engineGlow.scale.set(34, 34, 1);
  rocket.add(engineGlow);

  // rocket ground track: climbs and pitches east over the ocean
  const rocketPath = (u, out) => out.set(PAD.x + 650 * u * u * u, 3 + 900 * u * u, 0);
  const TRAIL_SEG = 140;
  const trailPts = [];
  for (let i = 0; i <= TRAIL_SEG; i++) trailPts.push(rocketPath(i / TRAIL_SEG, new T.Vector3()));
  // the tube is spaced by arc length, the rocket moves by time: map one to the other
  const ARC_N = 400;
  const arcLen = new Float32Array(ARC_N + 1);
  (function () {
    const a = rocketPath(0, new T.Vector3());
    const b = new T.Vector3();
    for (let i = 1; i <= ARC_N; i++) { rocketPath(i / ARC_N, b); arcLen[i] = arcLen[i - 1] + a.distanceTo(b); a.copy(b); }
  })();
  const arcFrac = (u) => {
    const f = clamp(u, 0, 1) * ARC_N;
    const i = Math.min(ARC_N - 1, Math.floor(f));
    return lerp(arcLen[i], arcLen[i + 1], f - i) / arcLen[ARC_N];
  };
  const trailGeo = new T.TubeGeometry(new T.CatmullRomCurve3(trailPts), TRAIL_SEG, 1.5, 6, false);
  const trailMat = new T.ShaderMaterial({
    uniforms: { head: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: 'varying float vS; void main(){ vS = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'uniform float head; varying float vS;',
      'void main(){ float k = smoothstep(head - 0.45, head, vS);',
      ' vec3 col = mix(vec3(0.9, 0.38, 0.14), vec3(1.0, 0.9, 0.7), pow(k, 3.0));',
      ' gl_FragColor = vec4(col * k * 0.85, k); }',
    ].join('\n'),
  });
  const trail = new T.Mesh(trailGeo, trailMat);
  trail.frustumCulled = false;
  trailGeo.setDrawRange(0, 0);
  rScene.add(trail);

  function particleSystem(n, frag, blending) {
    const geo = new T.BufferGeometry();
    const pos = new Float32Array(n * 3);
    const life = new Float32Array(n).fill(1);
    const size = new Float32Array(n);
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('aLife', new T.BufferAttribute(life, 1));
    geo.setAttribute('aSize', new T.BufferAttribute(size, 1));
    const mat = new T.ShaderMaterial({
      uniforms: { pxScale: { value: 900 } },
      transparent: true,
      depthWrite: false,
      blending,
      vertexShader: [
        'attribute float aLife; attribute float aSize; uniform float pxScale; varying float vLife;',
        'void main(){ vLife = aLife; vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        ' gl_PointSize = aLife >= 1.0 ? 0.0 : clamp(aSize * (1.0 + aLife * 3.0) * pxScale / -mv.z, 0.0, 220.0);',
        ' gl_Position = projectionMatrix * mv; }',
      ].join('\n'),
      fragmentShader: frag,
    });
    const pts = new T.Points(geo, mat);
    pts.frustumCulled = false;
    rScene.add(pts);
    return { n, pos, life, size, vel: new Float32Array(n * 3), geo, mat, pts, maxLife: new Float32Array(n).fill(1) };
  }
  const exhaust = particleSystem(SMALL || REDUCE ? 700 : 1800, [
    'varying float vLife;',
    'void main(){ if (vLife >= 1.0) discard; float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, r) * (1.0 - vLife);',
    ' vec3 hot = vec3(1.0, 0.96, 0.85); vec3 mid = vec3(1.0, 0.6, 0.24); vec3 cool = vec3(0.55, 0.2, 0.08);',
    ' vec3 col = vLife < 0.25 ? mix(hot, mid, vLife / 0.25) : mix(mid, cool, (vLife - 0.25) / 0.75);',
    ' gl_FragColor = vec4(col * a, a); }',
  ].join('\n'), T.AdditiveBlending);
  const smoke = particleSystem(SMALL || REDUCE ? 220 : 520, [
    'varying float vLife;',
    'void main(){ if (vLife >= 1.0) discard; float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.05, r) * (1.0 - vLife) * 0.5;',
    ' vec3 col = mix(vec3(0.62, 0.5, 0.42), vec3(0.15, 0.16, 0.19), smoothstep(0.0, 0.45, vLife));',
    ' gl_FragColor = vec4(col, a); }',
  ].join('\n'), T.NormalBlending);
  const spray = particleSystem(SMALL || REDUCE ? 160 : 360, [
    'varying float vLife;',
    'void main(){ if (vLife >= 1.0) discard; float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, r) * (1.0 - vLife) * 0.8;',
    ' gl_FragColor = vec4(vec3(0.82, 0.88, 0.95), a); }',
  ].join('\n'), T.NormalBlending);

  function stepParticles(ps, dt, opts) {
    let spawn = opts.rate * dt;
    const damp = Math.pow(opts.damp, dt * 60);
    for (let i = 0; i < ps.n; i++) {
      const i3 = i * 3;
      if (ps.life[i] < 1) {
        ps.life[i] = Math.min(1, ps.life[i] + dt / ps.maxLife[i]);
        ps.vel[i3 + 1] += opts.gravity * dt;
        ps.pos[i3] += ps.vel[i3] * dt;
        ps.pos[i3 + 1] += ps.vel[i3 + 1] * dt;
        ps.pos[i3 + 2] += ps.vel[i3 + 2] * dt;
        ps.vel[i3] *= damp;
        ps.vel[i3 + 1] *= damp;
        ps.vel[i3 + 2] *= damp;
        if (ps.pos[i3 + 1] < opts.floor) {
          ps.pos[i3 + 1] = opts.floor;
          if (opts.kill) ps.life[i] = 1;
          else { ps.vel[i3 + 1] = Math.abs(ps.vel[i3 + 1]) * 0.05; ps.vel[i3] *= 1.6; ps.vel[i3 + 2] *= 1.6; }
        }
      } else if (spawn > 0 && (spawn >= 1 || Math.random() < spawn)) {
        spawn -= 1;
        opts.emit(ps, i, i3);
      }
    }
    ps.geo.attributes.position.needsUpdate = true;
    ps.geo.attributes.aLife.needsUpdate = true;
    ps.geo.attributes.aSize.needsUpdate = true;
  }
  const engineWorld = new T.Vector3();
  const downWorld = new T.Vector3();
  const exOpts = {
    rate: 0, damp: 0.985, gravity: 0, floor: 3.5, kill: false,
    emit(ps, i, i3) {
      ps.life[i] = Math.random() * 0.08;
      ps.maxLife[i] = 0.75 + Math.random() * 0.35;
      const speed = 115 + Math.random() * 60;
      ps.vel[i3] = (downWorld.x + (Math.random() - 0.5) * 0.24) * speed;
      ps.vel[i3 + 1] = downWorld.y * speed;
      ps.vel[i3 + 2] = (downWorld.z + (Math.random() - 0.5) * 0.24) * speed;
      ps.pos[i3] = engineWorld.x + (Math.random() - 0.5) * 2.6;
      ps.pos[i3 + 1] = engineWorld.y;
      ps.pos[i3 + 2] = engineWorld.z + (Math.random() - 0.5) * 2.6;
      ps.size[i3 / 3] = 3.0 + Math.random() * 2.6;
    },
  };
  const smOpts = {
    rate: 0, damp: 0.992, gravity: 1.6, floor: 2, kill: false,
    emit(ps, i, i3) {
      ps.life[i] = 0;
      ps.maxLife[i] = 4.5 + Math.random() * 3;
      const a = Math.random() * Math.PI * 2;
      const sp = 14 + Math.random() * 26;
      ps.vel[i3] = Math.cos(a) * sp;
      ps.vel[i3 + 1] = 2 + Math.random() * 6;
      ps.vel[i3 + 2] = Math.sin(a) * sp + 8;
      ps.pos[i3] = PAD.x + (Math.random() - 0.5) * 10;
      ps.pos[i3 + 1] = 4;
      ps.pos[i3 + 2] = 14 + (Math.random() - 0.5) * 10;
      ps.size[i] = 12 + Math.random() * 14;
    },
  };
  const spOpts = {
    rate: 0, damp: 0.995, gravity: -9.8, floor: 0, kill: true,
    emit(ps, i, i3) {
      ps.life[i] = 0;
      ps.maxLife[i] = 1.6 + Math.random() * 0.8;
      const a = Math.random() * Math.PI * 2;
      const sp = 4 + Math.random() * 9;
      ps.vel[i3] = Math.cos(a) * sp;
      ps.vel[i3 + 1] = 10 + Math.random() * 18;
      ps.vel[i3 + 2] = Math.sin(a) * sp;
      ps.pos[i3] = SPLASH.x + Math.cos(a) * 2.5;
      ps.pos[i3 + 1] = 1;
      ps.pos[i3 + 2] = SPLASH.z + Math.sin(a) * 2.5;
      ps.size[i] = 1.4 + Math.random() * 1.6;
    },
  };

  const vapor = particleSystem(SMALL || REDUCE ? 120 : 300, [
    'varying float vLife;',
    'void main(){ if (vLife >= 1.0) discard; float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.05, r) * (1.0 - vLife) * 0.34;',
    ' gl_FragColor = vec4(vec3(0.86, 0.89, 0.94), a); }',
  ].join('\n'), T.NormalBlending);
  const VENT_A = Math.PI * 2 * CAM_U;
  const ventLocal = [41.8, 57.4].map((y) => new T.Vector3(Math.sin(VENT_A) * 2.05, y, Math.cos(VENT_A) * 2.05));
  const ventWorld = new T.Vector3();
  const ventOut = new T.Vector3(Math.sin(VENT_A), 0, Math.cos(VENT_A));
  const vpOpts = {
    rate: 0, damp: 0.985, gravity: -1.4, floor: 3.5, kill: true,
    emit(ps, i, i3) {
      ps.life[i] = 0;
      ps.maxLife[i] = 2.4 + Math.random() * 1.8;
      ventWorld.copy(ventLocal[Math.random() < 0.6 ? 0 : 1]);
      rocket.localToWorld(ventWorld);
      const out = rnd(1.8, 4.2);
      ps.vel[i3] = ventOut.x * out + rnd(-0.5, 0.5);
      ps.vel[i3 + 1] = rnd(-1.2, 0.4);
      ps.vel[i3 + 2] = ventOut.z * out + rnd(-0.5, 0.5);
      ps.pos[i3] = ventWorld.x;
      ps.pos[i3 + 1] = ventWorld.y;
      ps.pos[i3 + 2] = ventWorld.z;
      ps.size[i] = rnd(1.4, 2.6);
    },
  };

  const padRing = new T.Mesh(new T.RingGeometry(46, 49, 72), new T.MeshBasicMaterial({ color: 0xa4b8ff, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, toneMapped: false }));
  padRing.rotation.x = -Math.PI / 2;
  padRing.position.set(PAD.x, 3.4, 0);
  rScene.add(padRing);

  /* landing set */
  function canopyTexture() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 64;
    const g = c.getContext('2d');
    for (let i = 0; i < 16; i++) { g.fillStyle = i % 2 ? '#d6b47c' : '#f2efe7'; g.fillRect(i * 32, 0, 32, 64); }
    const t = new T.CanvasTexture(c);
    t.encoding = T.sRGBEncoding;
    return t;
  }
  const landing = new T.Group();
  landing.position.copy(SPLASH);
  rScene.add(landing);
  const landCapsule = buildCapsule(true);
  landCapsule.scale.setScalar(2.2);
  landing.add(landCapsule);
  const chuteMat = new T.MeshStandardMaterial({ map: canopyTexture(), side: T.DoubleSide, roughness: 0.85, emissive: 0x1a1612 });
  const chuteGeo = new T.SphereGeometry(15, 40, 12, 0, Math.PI * 2, 0, 1.05);
  const CHUTE_BASE = [0, 1, 2].map((i) => ({ a: (i * Math.PI * 2) / 3 + 0.3 }));
  const chutes = CHUTE_BASE.map((cb) => {
    const m = new T.Mesh(chuteGeo, chuteMat);
    landing.add(m);
    cb.mesh = m;
    return m;
  });
  const lineGeo = new T.BufferGeometry();
  const linePos = new Float32Array(3 * 12 * 2 * 3);
  lineGeo.setAttribute('position', new T.BufferAttribute(linePos, 3));
  const chuteLines = new T.LineSegments(lineGeo, new T.LineBasicMaterial({ color: 0xbfc5cf, transparent: true, opacity: 0.55, toneMapped: false }));
  chuteLines.frustumCulled = false;
  landing.add(chuteLines);
  const ripple = new T.Mesh(new T.RingGeometry(1, 1.25, 64), new T.MeshBasicMaterial({ color: 0xcfd8e6, transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide, toneMapped: false }));
  ripple.rotation.x = -Math.PI / 2;
  ripple.position.set(SPLASH.x, 0.3, SPLASH.z);
  rScene.add(ripple);
  const ship = new T.Group();
  const hull = new T.Mesh(new T.BoxGeometry(46, 6, 12), new T.MeshStandardMaterial({ color: 0x24282f, roughness: 0.8 }));
  hull.position.y = 2;
  ship.add(hull);
  const cabin = new T.Mesh(new T.BoxGeometry(12, 9, 9), new T.MeshStandardMaterial({ color: 0xc9cdd3, roughness: 0.7 }));
  cabin.position.set(-10, 9, 0);
  ship.add(cabin);
  [[-10, 14.5, 0, 0xfff1d8, 16], [12, 7, 0, 0xfff1d8, 10], [22, 6, 5, 0x5dff8a, 4], [22, 6, -5, 0xff5a4a, 4]].forEach(([x, y, z, c, s]) => {
    const l = new T.Sprite(new T.SpriteMaterial({ map: WARM_TEX, color: c, blending: T.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }));
    l.position.set(x, y, z);
    l.scale.set(s, s, 1);
    ship.add(l);
  });
  ship.rotation.y = -0.5;
  rScene.add(ship);

  const cyl = (a, r, y) => [PAD.x + Math.cos(a) * r, y, Math.sin(a) * r];
  const R_KEYS = [
    [0.336, [-700, 2900, 2300], [-900, 0, -300]],
    [0.372, [-380, 900, 1000], [-220, 0, 0]],
    [0.402, cyl(2.09, 320, 140), [PAD.x, 34, 0]],
    [0.428, cyl(2.5, 150, 46), [PAD.x, 40, 0]],
    [0.452, cyl(2.32, 134, 18), [PAD.x, 40, 0]],
    [P.launch, cyl(2.25, 150, 8), [PAD.x, 42, 0]],
  ];
  const LIFT_NEAR = new T.Vector3().fromArray(cyl(2.25, 150, 8));
  const LIFT_FAR = new T.Vector3(PAD.x - 470, 70, 930);
  const rocketTop = new T.Vector3();
  let prevP = -1;

  function updateGround(p, time, dt) {
    groundMat.uniforms.time.value = time;
    cityMat.uniforms.time.value = time;
    const landingPhase = p > 0.8;
    const dawn = landingPhase ? 1 : 0;
    groundMat.uniforms.dawn.value = dawn;
    skyMat.uniforms.dawn.value = dawn;

    // rocket flight
    const u = range(p, P.launch, 0.556);
    rocketPath(u, rocket.position);
    rocket.rotation.z = -Math.atan2(1950 * u * u, 1800 * u + 1e-6);
    rocket.visible = p < 0.6;
    const arcS = arcFrac(u);
    trailGeo.setDrawRange(0, Math.floor(arcS * TRAIL_SEG) * 36);
    trailMat.uniforms.head.value = arcS;
    trail.visible = u > 0.002;
    const ignite = p >= 0.458 && p < 0.58;
    const thrust = ignite ? (p < P.launch ? range(p, 0.458, P.launch) * 0.8 : 1) : 0;
    flame.visible = thrust > 0;
    flameMat.uniforms.power.value = thrust;
    flameMat.uniforms.time.value = time;
    flame.scale.set(1, 0.9 + 0.12 * Math.sin(time * 37) + 0.25 * u, 1);
    flameLight.intensity = thrust * 3.2;
    engineGlow.material.opacity = thrust * range(u, 0.04, 0.25);

    engineWorld.set(0, -1.5, 0);
    rocket.localToWorld(engineWorld);
    downWorld.set(0, -1, 0).applyQuaternion(rocket.quaternion);
    exOpts.rate = thrust * (SMALL || REDUCE ? 700 : 1700);
    smOpts.rate = thrust > 0 && rocket.position.y < 170 ? 95 : 0;
    stepParticles(exhaust, dt, exOpts);
    stepParticles(smoke, dt, smOpts);
    vpOpts.rate = p > 0.395 && p < 0.47 ? 70 : 0;
    stepParticles(vapor, dt, vpOpts);

    // splashdown spray: fire once when crossing the splash moment
    spOpts.rate = p >= P.splash && p < P.splash + 0.004 && prevP < p ? 900 : 0;
    stepParticles(spray, dt, spOpts);
    prevP = p;

    // landing capsule and parachutes
    const lp = range(p, 0.852, P.splash);
    const inflate = sstep(range(p, 0.853, 0.868));
    const settled = sstep(range(p, P.splash, P.splash + 0.006));
    landing.position.y = p < P.splash ? lerp(260, 0, 1 - Math.pow(1 - lp, 1.4)) : -0.6 + 0.3 * Math.sin(time * 1.4);
    landing.rotation.z = p < P.splash ? 0.05 * Math.sin(time * 0.9) : 0.08 * Math.sin(time * 1.1);
    let li = 0;
    CHUTE_BASE.forEach((cb) => {
      const spread = lerp(9, 34, settled);
      const cx = Math.cos(cb.a) * spread;
      const cz = Math.sin(cb.a) * spread;
      const cy = lerp(58, 0.8, settled);
      cb.mesh.position.set(cx, cy, cz);
      const s = lerp(0.14, 1, inflate);
      cb.mesh.scale.set(s, s * lerp(1, 0.1, settled), s);
      cb.mesh.rotation.set(-Math.sin(cb.a) * 0.26 * (1 - settled), 0, Math.cos(cb.a) * 0.26 * (1 - settled));
      cb.mesh.updateMatrix();
      for (let k = 0; k < 12; k++) {
        const ang = (k / 12) * Math.PI * 2;
        tmpA.set(Math.cos(ang) * 15 * Math.sin(1.05), 15 * Math.cos(1.05), Math.sin(ang) * 15 * Math.sin(1.05)).applyMatrix4(cb.mesh.matrix);
        linePos[li++] = tmpA.x; linePos[li++] = tmpA.y; linePos[li++] = tmpA.z;
        linePos[li++] = 0; linePos[li++] = 4.2; linePos[li++] = 0;
      }
    });
    lineGeo.attributes.position.needsUpdate = true;
    chuteLines.visible = settled < 0.5;
    const rk = range(p, P.splash, P.splash + 0.016);
    ripple.scale.setScalar(1 + rk * 34);
    ripple.material.opacity = rk > 0 && rk < 1 ? (1 - rk) * 0.6 : 0;
    ship.position.set(lerp(SPLASH.x - 460, SPLASH.x - 78, ease(range(p, P.splash, 0.926))), 0, SPLASH.z + lerp(140, 34, ease(range(p, P.splash, 0.926))));

    padRing.material.opacity = (range(p, 0.355, 0.37) - range(p, 0.398, 0.41)) * (0.55 + 0.25 * Math.sin(time * 3));

    // camera
    if (!landingPhase) {
      if (p <= P.launch) {
        const k = keyed(R_KEYS, p);
        rCam.position.set(k[0][0], k[0][1], k[0][2]);
        rCam.lookAt(k[1][0], k[1][1], k[1][2]);
      } else {
        rocketTop.copy(rocket.position);
        const k = ease(range(u, 0.18, 0.62));
        rCam.position.copy(LIFT_NEAR).lerp(LIFT_FAR, k);
        tmpA.copy(rocketTop);
        tmpA.y = lerp(rocketTop.y + 40, rocketTop.y * 0.6 + 30, k);
        rCam.lookAt(tmpA);
      }
    } else {
      const cap = tmpB.copy(landing.position);
      const k = ease(range(p, 0.85, P.splash));
      const camPos = new T.Vector3(SPLASH.x - lerp(330, 150, k), lerp(26, 10, k), SPLASH.z + lerp(380, 190, k));
      if (p > P.splash) camPos.lerp(new T.Vector3(SPLASH.x - 95, 8, SPLASH.z + 128), ease(range(p, P.splash, 0.93)));
      rCam.position.copy(camPos);
      tmpA.copy(cap);
      tmpA.y = p < P.splash ? cap.y * 0.55 + 4 : 2;
      rCam.lookAt(tmpA);
    }
    const space = landingPhase ? 0 : 0.35 * range(rocket.position.y, 250, 900);
    skyMat.uniforms.space.value = space;
    groundStarsMat.opacity = landingPhase ? 0.18 : 0.35 + 0.6 * space;
  }

  /* ------------------------------------------------------------ markers + mix */
  const siteMarker = $('siteMarker');
  const padMarker = $('padMarker');
  const projV = new T.Vector3();
  function placeMarker(el, world, cam, opacity) {
    if (opacity <= 0.01) { if (el.style.opacity !== '0') el.style.opacity = '0'; return; }
    projV.copy(world).project(cam);
    if (projV.z > 1) { el.style.opacity = '0'; return; }
    const x = (projV.x * 0.5 + 0.5) * window.innerWidth;
    const y = (-projV.y * 0.5 + 0.5) * window.innerHeight;
    el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
    el.style.opacity = opacity.toFixed(3);
  }
  const siteWorld = new T.Vector3();
  const padWorld = new T.Vector3(PAD.x, 82, 0);
  function updateMarkers(p, gm) {
    siteWorld.copy(L0).applyMatrix4(new T.Matrix4().makeRotationY(earth.rotation.y));
    const facing = siteWorld.clone().normalize().dot(tmpB.copy(gCam.position).sub(siteWorld).normalize());
    const so = (range(p, 0.19, 0.205) - range(p, 0.325, 0.34)) * clamp(facing * 4, 0, 1) * (1 - gm);
    placeMarker(siteMarker, siteWorld, gCam, so);
    const po = (range(p, 0.372, 0.385) - range(p, 0.41, 0.42)) * gm;
    placeMarker(padMarker, padWorld, rCam, po);
  }
  function groundMix(p) {
    const a = range(p, 0.336, 0.362) * (1 - range(p, 0.552, 0.575));
    const b = range(p, 0.842, 0.858) * (1 - range(p, 0.914, 0.93));
    return Math.max(a, b);
  }

  /* --------------------------------------------------------------- run loop */
  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    gR.setSize(w, h, false);
    rR.setSize(w, h, false);
    gCam.aspect = w / h;
    rCam.aspect = w / h;
    gCam.fov = w < 760 ? 46 : 34;
    rCam.fov = w < 760 ? 54 : 42;
    gCam.updateProjectionMatrix();
    rCam.updateProjectionMatrix();
    const scale = h * DPR * 0.9;
    cityMat.uniforms.pxScale.value = scale;
    [exhaust, smoke, spray, vapor].forEach((ps) => { ps.mat.uniforms.pxScale.value = scale; });
    placeAnchors();
    layoutStrip();
  }
  window.addEventListener('resize', resize);
  resize();
  if (location.hash && FORCED === null) {
    const target = document.querySelector(location.hash);
    if (target && target.classList.contains('anchor')) window.scrollTo(0, target.offsetTop);
  }

  const scrollP = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    return max > 0 ? clamp(window.scrollY / max, 0, 1) : 0;
  };
  let cur = FORCED !== null ? FORCED : scrollP();
  let last = performance.now();
  let time = 0;
  function frame(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    time += dt;
    const target = FORCED !== null ? FORCED : scrollP();
    cur = REDUCE || FORCED !== null ? target : cur + (target - cur) * (1 - Math.pow(0.0025, dt));
    if (Math.abs(target - cur) < 0.00002) cur = target;
    const p = cur;
    updateCaptions(p);
    updateHud(p, now, time);
    updateStrip(p);
    const gm = groundMix(p);
    groundCanvas.style.opacity = gm.toFixed(3);
    if (gm < 0.999) { updateGlobe(p, time, dt); gR.render(gScene, gCam); }
    if (gm > 0.001) { updateGround(p, time, dt); rR.render(rScene, rCam); }
    updateMarkers(p, gm);
    if (!hdStarted) { hdStarted = true; setTimeout(loadHD, 250); }
    requestAnimationFrame(frame);
  }
  let hdStarted = false;
  requestAnimationFrame(frame);
})();
