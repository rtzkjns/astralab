/* Orbit Assay mission view: the page a client watches after ordering an experiment.
   One WebGL renderer draws four views into the page: the globe, two onboard cameras and the furnace camera.
   The mission plays on its own; scrolling, dragging the strip or the arrow keys move through it.
   Every value here is simulated. */
(function () {
  'use strict';
  const T = window.THREE;
  if (!T || !window.OA_TEX) return;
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
  const SMALL = mq('(max-width: 900px)');
  const TOUCH = mq('(pointer: coarse)');
  const params = new URLSearchParams(location.search);
  const FORCED = params.has('p') ? clamp(parseFloat(params.get('p')) || 0, 0, 1) : null;
  const $ = (id) => document.getElementById(id);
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
  const DOT_TEX = radialTexture([[0, 'rgba(255,255,255,1)'], [0.35, 'rgba(255,255,255,0.75)'], [1, 'rgba(255,255,255,0)']], 64);
  const HALO_TEX = radialTexture([[0, 'rgba(255,255,255,1)'], [0.18, 'rgba(255,255,255,0.55)'], [0.5, 'rgba(255,255,255,0.12)'], [1, 'rgba(255,255,255,0)']], 128);
  function buildEnv(renderer, fill) {
    const pm = new T.PMREMGenerator(renderer);
    const sc = new T.Scene();
    fill(sc);
    const tex = pm.fromScene(sc, 0.035).texture;
    pm.dispose();
    return tex;
  }
  const ENV_VS = 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  // CSS noise for camera feeds without signal
  (function makeNoise() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const img = g.createImageData(128, 128);
    for (let i = 0; i < img.data.length; i += 4) { const v = 10 + Math.random() * 58; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
    g.putImageData(img, 0, 0);
    document.documentElement.style.setProperty('--noise', 'url(' + c.toDataURL() + ')');
  })();

  const DURATION = 80; // seconds for the whole mission at 1x

  /* --------------------------------------------- mission config (mission.config.js) */
  const DEF = {
    id: 'OA-0417', sampleId: 'OA-0417', craftId: 'OA-07', client: 'Helios Materials', provider: 'Kite Orbital',
    experiment: 'Al–4.5Cu directional solidification', platform: 'Free-flyer, capsule return',
    launch: { name: 'Space Coast, Florida', lat: 28.5, lon: -80.6 },
    landing: { name: 'Gulf of Mexico', lat: 27.4, lon: -85.6, kind: 'ocean' },
    durationDays: 14, launchUtc: '2027-03-14T23:42:00Z', altitudeKm: 500,
    resultsNote: 'Illustrative data. Mission, telemetry and camera feeds on this page are simulated.',
    process: {
      camera: 'Furnace, inside the cartridge', heating: 'Furnace heating', active: 'Solidifying', cooling: 'Cooling',
      ready: 'Furnace at temperature', complete: 'Solidification complete', zoneTempC: 655, rateLabel: 'Growth', rate: 3.0, rateUnit: 'µm/s',
    },
    results: [
      { name: 'Porosity', flight: 0.6, ground: 2.8, unit: '%', note: '4.7× lower in flight' },
      { name: 'Mean grain size', flight: 290, ground: 410, unit: 'µm', note: '29% finer in flight' },
      { name: 'Copper segregation index', flight: 0.12, ground: 0.31, unit: '', note: '61% lower in flight' },
    ],
    accent: null,
  };
  const CFG = window.MISSION || {};
  const M = Object.assign({}, DEF, CFG);
  M.launch = Object.assign({}, DEF.launch, CFG.launch || {});
  M.landing = Object.assign({}, DEF.landing, CFG.landing || {});
  M.process = Object.assign({}, DEF.process, CFG.process || {});
  M.durationDays = clamp(Number(M.durationDays) || 14, 1, 400);
  M.altitudeKm = clamp(Number(M.altitudeKm) || 500, 150, 2000);
  M.title = 'Experiment ' + M.id;
  M.subtitle = M.experiment + ' for ' + M.client;
  M.resultsTitle = 'Results for sample ' + M.sampleId;
  (function bindMission() {
    const get = (o, path) => path.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
    document.querySelectorAll('[data-m]').forEach((el) => { const v = get(M, el.dataset.m); if (v != null) el.textContent = String(v); });
    document.title = M.id + ' Mission';
    if (M.accent) document.documentElement.style.setProperty('--flight', M.accent);
    const list = document.getElementById('resultsList');
    if (list && Array.isArray(M.results)) {
      list.innerHTML = '';
      M.results.forEach((r) => {
        const max = Math.max(Math.abs(r.flight), Math.abs(r.ground)) || 1;
        const fmt = (v) => String(v) + (r.unit ? (r.unit === '%' ? ' %' : ' ' + r.unit) : '');
        const div = document.createElement('div');
        div.className = 'metric';
        div.innerHTML = '<p class="metric-name"><span class="mn"></span><span class="mnote"></span></p>' +
          '<div class="mbar"><i class="mbar-flight"></i><b class="vf"></b></div>' +
          '<div class="mbar"><i class="mbar-ground"></i><b class="vg"></b></div>';
        div.querySelector('.mn').textContent = r.name;
        div.querySelector('.mnote').textContent = r.note || '';
        div.querySelector('.mbar-flight').style.setProperty('--w', ((Math.abs(r.flight) / max) * 100).toFixed(0) + '%');
        div.querySelector('.mbar-ground').style.setProperty('--w', ((Math.abs(r.ground) / max) * 100).toFixed(0) + '%');
        div.querySelector('.vf').textContent = fmt(r.flight);
        div.querySelector('.vg').textContent = fmt(r.ground);
        list.appendChild(div);
      });
    }
  })();

  /* ------------------------------------------------------------ mission model */
  const P = { launch: 0.06, orbit: 0.15, deorbit: 0.77, entry: 0.78, chutes: 0.86, splash: 0.9, lab: 0.95 };
  const DAY = 86400;
  const ORBIT_S = M.durationDays * DAY;
  const SPLASH_MET = ORBIT_S + 3060;
  const ALT = M.altitudeKm;
  const PERIOD_S = 2 * Math.PI * Math.sqrt(Math.pow(6371 + ALT, 3) / 398600.4418);
  const ORBITS = Math.max(1, Math.floor(ORBIT_S / PERIOD_S));
  const LAND_EVT = M.landing.kind === 'land' ? 'Touchdown' : 'Splashdown';
  const LANDED = M.landing.kind === 'land' ? 'Landed' : 'Splashed down';
  const COUNT_S = 1800;
  const ascP = (s) => P.launch + (s / 530) * (P.orbit - P.launch);
  const PROC0 = P.orbit + 0.035;
  const PROC1 = P.deorbit - 0.035;
  const LAUNCH_UTC = Date.parse(M.launchUtc) || Date.UTC(2027, 2, 14, 23, 42, 0);

  function met(p) {
    if (p < P.launch) return -COUNT_S * (1 - p / P.launch);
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
    if (m < 0) return 'T−' + hms(-m);
    if (p >= P.splash) {
      const s = m - SPLASH_MET;
      return s < 6 * 3600 ? LAND_EVT + ' +' + hms(s) : LAND_EVT + ' +' + Math.floor(s / 3600) + ' h';
    }
    if (m < DAY) return 'T+' + hms(m);
    return 'T+' + Math.floor(m / DAY) + ' d ' + hms(m % DAY).slice(0, 5);
  }
  function utcText(p) {
    const d = new Date(LAUNCH_UTC + met(p) * 1000);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate()) + ' ' + pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes()) + ':' + pad2(d.getUTCSeconds()) + ' UTC';
  }
  const PHASES = [
    [0, 'Countdown'], [P.launch, 'Liftoff'], [ascP(52), 'Max-Q'], [ascP(94), 'First stage burn'],
    [ascP(160), 'Main engine cutoff'], [ascP(165), 'Stage separation'], [ascP(170), 'Second stage burn'],
    [ascP(500), 'Orbit insertion'], [P.orbit + 0.004, M.process.heating], [PROC0, M.process.active], [PROC1, M.process.cooling],
    [P.deorbit, 'Deorbit burn'], [P.entry, 'Reentry'], [P.entry + 0.032, 'Peak heating'], [P.entry + 0.056, 'Descent'],
    [P.chutes, 'Parachutes'], [P.splash, LAND_EVT], [P.splash + 0.012, 'Recovery'], [P.lab, 'Sample to lab'], [0.985, 'Results ready'],
  ];
  function phaseName(p) {
    let n = PHASES[0][1];
    for (let i = 0; i < PHASES.length; i++) if (p >= PHASES[i][0]) n = PHASES[i][1];
    return n;
  }
  const EVENTS = [
    [P.launch, 'Liftoff'], [ascP(165), 'Stage separation'], [P.orbit, 'Orbit insertion'], [PROC0, M.process.ready],
    [PROC1, M.process.complete], [P.deorbit, 'Deorbit burn'], [P.entry, 'Reentry'], [P.chutes, 'Parachutes'],
    [P.splash, LAND_EVT], [P.lab, 'Sample at your lab'], [0.985, 'Results report'],
  ];
  function durText(s) {
    s = Math.max(0, s);
    const d = Math.floor(s / DAY);
    const h = Math.floor((s % DAY) / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = Math.floor(s % 60);
    if (d > 0) return d + ' d ' + h + ' h';
    if (h > 0) return h + ' h ' + pad2(m) + ' min';
    if (m > 0) return m + ' min ' + pad2(sec) + ' s';
    return sec + ' s';
  }
  function nextEvent(p) {
    for (let i = 0; i < EVENTS.length; i++) if (EVENTS[i][0] > p + 1e-6) return EVENTS[i][1] + ' in ' + durText(met(EVENTS[i][0]) - met(p));
    return 'Mission complete';
  }
  function statusOf(p) {
    if (p < P.launch) return ['Ready for launch', ''];
    if (p < P.orbit) return ['Launching', 'flight'];
    if (p < P.deorbit) return ['In orbit, experiment running', 'flight'];
    if (p < P.chutes) return ['Returning to Earth', 'heat'];
    if (p < P.splash) return ['Landing', 'heat'];
    if (p < 0.985) return ['Recovered, sample in transit', 'ground'];
    return ['Results ready', 'ground'];
  }

  function ascentAlt(s) {
    if (s <= 160) return 68 * Math.pow(s / 160, 2.1);
    if (s <= 168) return 68 + (s - 160) * 1.1;
    const u = clamp((s - 168) / 352, 0, 1);
    return 76.8 + (ALT - 76.8) * (1 - Math.pow(1 - u, 2.2));
  }
  const orbitAngle = (p) => range(p, P.orbit, P.entry) * Math.PI * 2 * 9;
  function altKm(p) {
    if (p < P.launch) return 0.003;
    if (p < P.orbit) return ascentAlt(met(p));
    if (p < P.entry) return ALT + 7 * Math.sin(orbitAngle(p));
    if (p < P.chutes) {
      const r = range(p, P.entry, P.chutes);
      return r < 0.35 ? ALT - (ALT - 120) * sstep(r / 0.35) : 8 + 112 * Math.pow(1 - (r - 0.35) / 0.65, 1.6);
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
  const SPL = P.splash + 0.0015;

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
    else if (aft && p < P.splash + 0.012) a = 1 + 7.6 * bump(p, SPL, 0.0022);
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
    if (asc) rad = 0.09 + 16 * range(h, 40, ALT);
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
    else if (aft) vib = lab ? 0.001 : 0.05 + 6.1 * bump(p, SPL, 0.0022);
    let link = -58 + 1.5 * j(1, 18);
    if (asc) link = lerp(-60, -86, range(m, 0, 530)) + 2 * j(1, 18);
    else if (orb) link = -84 + 5 * j(0.7, 18);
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
    o.link = link; o.batt = batt; o.sunlit = sl;
    return o;
  }
  const blackout = (p) => { const r = range(p, P.entry, P.chutes); return p >= P.entry && p < P.chutes && r > 0.42 && r < 0.74; };

  function furnace(p, t) {
    const heat = p < P.orbit ? 0 : p < PROC0 ? sstep(range(p, P.orbit, PROC0)) : p < PROC1 ? 1 : p < P.deorbit ? 1 - sstep(range(p, PROC1, P.deorbit)) : 0;
    const k = range(p, PROC0, PROC1);
    const zone = lerp(0.14, 0.88, k);
    const front = p < PROC0 ? 0.1 : p < PROC1 ? zone - 0.035 : 0.9;
    let temp = 22 + (M.process.zoneTempC - 22) * heat + (heat > 0.98 ? 0.4 * vnoise(t * 0.7 + 3) : 0);
    if (p >= P.deorbit && p < P.lab) temp += 18 * (1 - range(p, P.deorbit, P.splash));
    const growth = p >= PROC0 && p < PROC1 ? M.process.rate * (1 + 0.02 * vnoise(t * 0.9 + 7)) : 0;
    let label = 'Standby';
    if (p >= P.launch && p < P.orbit) label = 'Launch loads';
    else if (p >= P.orbit && p < PROC0) label = 'Heating';
    else if (p >= PROC0 && p < PROC1) label = M.process.active + ' ' + Math.round(k * 100) + '%';
    else if (p >= PROC1 && p < P.deorbit) label = 'Cooling';
    else if (p >= P.deorbit && p < P.splash) label = 'Sample secured';
    else if (p >= P.splash) label = 'Recovered';
    return { heat, zone, front, temp, growth, label, k };
  }

  const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  const sci = (x) => {
    const e = Math.floor(Math.log10(x));
    return (x / Math.pow(10, e)).toFixed(1) + ' × 10' + String(e).split('').map((c) => SUP[c] || c).join('');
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
    { g: 'Flight', k: 'alt', label: 'Altitude' },
    { g: 'Flight', k: 'vel', label: 'Velocity' },
    { g: 'Flight', k: 'q', label: 'Dynamic pressure' },
    { g: 'Flight', k: 'mach', label: 'Mach', opt: true },
    { g: 'Environment', k: 'pres', label: 'Outside pressure' },
    { g: 'Environment', k: 'air', label: 'Outside air' },
    { g: 'Environment', k: 'skin', label: 'Skin temperature' },
    { g: 'Environment', k: 'heat', label: 'Heat flux' },
    { g: 'Environment', k: 'sun', label: 'Solar flux', opt: true },
    { g: 'Environment', k: 'mag', label: 'Magnetic field', opt: true },
    { g: 'Environment', k: 'rad', label: 'Radiation dose', spark: true },
    { g: 'Your sample', k: 'acc', label: 'Acceleration', spark: true },
    { g: 'Your sample', k: 'stemp', label: 'Cartridge temperature', spark: true },
    { g: 'Your sample', k: 'cpres', label: 'Cartridge pressure' },
    { g: 'Your sample', k: 'rh', label: 'Humidity', opt: true },
    { g: 'Your sample', k: 'vib', label: 'Vibration' },
    { g: 'Link and power', k: 'link', label: 'Downlink' },
    { g: 'Link and power', k: 'batt', label: 'Battery', opt: true },
  ];
  const FOCUS = {
    Countdown: ['stemp', 'cpres'], Liftoff: ['acc', 'vib'], 'Max-Q': ['q', 'vib'], 'First stage burn': ['acc', 'vel'],
    'Main engine cutoff': ['acc'], 'Stage separation': ['vib', 'acc'], 'Second stage burn': ['vel', 'alt'], 'Orbit insertion': ['vel', 'alt'],
    [M.process.heating]: ['stemp', 'acc'], [M.process.active]: ['acc', 'stemp', 'rad'], [M.process.cooling]: ['stemp'], 'Deorbit burn': ['acc', 'vel'],
    Reentry: ['vel', 'link'], 'Peak heating': ['heat', 'skin', 'acc'], Descent: ['vel', 'acc'], Parachutes: ['acc', 'vel'],
    [LAND_EVT]: ['acc', 'vib'], Recovery: ['stemp'], 'Sample to lab': ['stemp', 'cpres'], 'Results ready': ['stemp'],
  };
  const HOT = { 'Peak heating': ['heat', 'skin'] };

  /* ---------------------------------------------------------------- telemetry */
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
    el.className = 'row' + (row.opt ? ' opt' : '');
    el.innerHTML = '<span class="k"></span><span class="v"><span class="vn">—</span><small></small></span>' +
      (row.spark ? '<svg viewBox="0 0 46 13" preserveAspectRatio="none"><polyline points=""/></svg>' : '<span></span>');
    el.querySelector('.k').textContent = row.label;
    groupEl.appendChild(el);
    row.el = el;
    row.vn = el.querySelector('.vn');
    row.vu = el.querySelector('small');
    row.pl = el.querySelector('polyline');
    row.hist = [];
    row.state = '';
  });

  const ui = {
    status: $('status'), statusText: $('statusText'), metBig: $('metBig'), phaseText: $('phaseText'), phaseBig: $('phaseBig'),
    nextEvent: $('nextEvent'), expText: $('expText'), expBar: $('expBar'), expBarWrap: $('expBarWrap'), orbitText: $('orbitText'),
    reportBtn: $('reportBtn'),
    feeds: [1, 2, 3].map((i) => ({
      fig: $('feed' + i), live: $('live' + i), off: $('offText' + i), hudA: $('hud' + i + 'a'), hudB: $('hud' + i + 'b'), time: $('time' + i), state: '',
    })),
  };
  const setText = (el, s) => { if (el.textContent !== s) el.textContent = s; };
  let lastHud = 0;
  let lastSpark = 0;
  let lastPhase = '';
  const subPoint = { lat: 0, lon: 0 };
  function latLonText(lat, lon) {
    return Math.abs(lat).toFixed(2) + '° ' + (lat >= 0 ? 'N' : 'S') + '  ' + Math.abs(lon).toFixed(2) + '° ' + (lon >= 0 ? 'E' : 'W');
  }
  function setFeed(f, state, offText) {
    if (f.state === state) return;
    f.state = state;
    f.fig.classList.toggle('is-off', state !== 'live');
    f.live.dataset.state = state;
    f.live.textContent = state === 'live' ? 'Simulated' : state === 'lost' ? 'No signal' : state === 'ended' ? 'Off' : 'Standby';
    if (offText) setText(f.off, offText);
  }
  function updateHud(p, now, tel, fur) {
    // feed states every frame (cheap, keeps overlays in sync with the renders)
    const lost = blackout(p);
    const ext = p >= P.launch && p < P.splash;
    setFeed(ui.feeds[0], lost ? 'lost' : ext ? 'live' : p < P.launch ? 'standby' : 'ended', lost ? 'Signal lost, plasma blackout' : p < P.launch ? 'Feed starts at liftoff' : 'Feed ended at ' + LAND_EVT.toLowerCase());
    setFeed(ui.feeds[1], lost ? 'lost' : ext ? 'live' : p < P.launch ? 'standby' : 'ended', lost ? 'Signal lost, plasma blackout' : p < P.launch ? 'Feed starts at liftoff' : 'Feed ended at ' + LAND_EVT.toLowerCase());
    setFeed(ui.feeds[2], lost ? 'lost' : 'live', 'Signal lost, plasma blackout');
    if (now - lastHud < 80) return;
    lastHud = now;
    const ph = phaseName(p);
    const clk = clockText(p);
    const st = statusOf(p);
    setText(ui.statusText, st[0]);
    if (ui.status.dataset.tone !== st[1]) ui.status.dataset.tone = st[1];
    setText(ui.metBig, clk);
    setText(ui.phaseText, ph);
    setText(ui.phaseBig, ph);
    setText(ui.nextEvent, nextEvent(p));
    const expPct = Math.round(fur.k * 100);
    setText(ui.expText, p < P.orbit ? 'Not started' : p < PROC0 ? M.process.heating : p < PROC1 ? M.process.active + ', ' + expPct + '%' : p < 0.985 ? 'Complete, analysis pending' : 'Complete, results ready');
    ui.expBar.style.width = (p < PROC0 ? 0 : p < PROC1 ? expPct : 100) + '%';
    ui.expBarWrap.setAttribute('aria-valuenow', String(p < PROC0 ? 0 : p < PROC1 ? expPct : 100));
    let orbitText = 'On the pad';
    if (p >= P.launch && p < P.orbit) orbitText = 'Climbing, ' + tel.alt.toFixed(0) + ' km';
    else if (p >= P.orbit && p < P.entry) orbitText = 'Orbit ' + (Math.floor(range(p, P.orbit, P.deorbit) * (ORBITS - 1)) + 1) + ' of ' + ORBITS + ', ' + Math.round(ALT) + ' km';
    else if (p >= P.entry && p < P.chutes) orbitText = 'Reentry, ' + tel.alt.toFixed(0) + ' km';
    else if (p >= P.chutes && p < P.splash) orbitText = 'Under parachutes';
    else if (p >= P.splash) orbitText = LANDED + ', ' + latLonText(M.landing.lat, M.landing.lon);
    setText(ui.orbitText, orbitText);
    ui.reportBtn.disabled = p < 0.985;
    // feed overlays
    const utc = utcText(p);
    ui.feeds.forEach((f) => setText(f.time, utc));
    setText(ui.feeds[0].hudA, 'Alt ' + tel.alt.toFixed(tel.alt < 100 ? 1 : 0) + ' km');
    setText(ui.feeds[0].hudB, latLonText(subPoint.lat, subPoint.lon));
    setText(ui.feeds[1].hudA, (tel.vel >= 1000 ? (tel.vel / 1000).toFixed(2) + ' km/s' : tel.vel.toFixed(0) + ' m/s'));
    setText(ui.feeds[1].hudB, p >= P.orbit && p < P.entry ? (tel.sunlit > 0.5 ? 'Daylight' : 'Night side') : '');
    setText(ui.feeds[2].hudA, 'Zone ' + fur.temp.toFixed(1) + ' °C');
    setText(ui.feeds[2].hudB, fur.growth > 0 ? M.process.rateLabel + ' ' + fur.growth.toFixed(2) + ' ' + M.process.rateUnit : fur.label);
    // telemetry rows
    const focus = FOCUS[ph] || [];
    const hot = HOT[ph] || [];
    const doSpark = now - lastSpark > 110;
    if (doSpark) lastSpark = now;
    ROWS.forEach((row) => {
      const val = tel[row.k];
      const f = FMT[row.k](val);
      setText(row.vn, f[0]);
      setText(row.vu, f[1]);
      const state = hot.indexOf(row.k) >= 0 ? 'hot' : focus.indexOf(row.k) >= 0 ? 'focus' : '';
      if (state !== row.state || ph !== lastPhase) {
        row.el.classList.toggle('hot', state === 'hot');
        row.el.classList.toggle('focus', state === 'focus');
        row.state = state;
      }
      if (row.pl && doSpark) {
        row.hist.push(SPARK[row.k](typeof val === 'number' ? val : 0));
        if (row.hist.length > 40) row.hist.shift();
        row.pl.setAttribute('points', row.hist.map((y, i) => ((i / 39) * 46).toFixed(1) + ',' + (12 - y * 11).toFixed(1)).join(' '));
      }
    });
    lastPhase = ph;
    updateTrackLabels(p);
    track.setAttribute('aria-valuenow', String(Math.round(p * 100)));
    track.setAttribute('aria-valuetext', ph + ', ' + clk);
  }

  /* ------------------------------------------------------------ mission strip */
  const track = $('track');
  const trackSvg = $('trackSvg');
  const head = $('trackHead');
  const flownRect = $('flownRect');
  const labelsEl = $('trackLabels');
  const SX = [[0, 0], [P.launch, 0.05], [P.orbit, 0.22], [P.deorbit, 0.68], [P.splash, 0.9], [1, 1]];
  function stripX(p) {
    for (let i = 0; i < SX.length - 1; i++) if (p <= SX[i + 1][0]) return lerp(SX[i][1], SX[i + 1][1], range(p, SX[i][0], SX[i + 1][0]));
    return 1;
  }
  function stripP(x) {
    for (let i = 0; i < SX.length - 1; i++) if (x <= SX[i + 1][1]) return lerp(SX[i][0], SX[i + 1][0], range(x, SX[i][1], SX[i + 1][1]));
    return 1;
  }
  function stripY(p) {
    let y = 92 - 70 * Math.pow(clamp(altKm(p) / 507, 0, 1), 0.55);
    if (p > P.orbit && p < P.entry) y += 2.4 * Math.sin(orbitAngle(p) * 0.5);
    return y;
  }
  (function buildStrip() {
    let d = '';
    for (let i = 0; i <= 900; i++) {
      const p = i / 900;
      d += (i ? 'L' : 'M') + (stripX(p) * 1000).toFixed(2) + ' ' + stripY(p).toFixed(2);
    }
    $('trackPlan').setAttribute('d', d);
    $('trackFlown').setAttribute('d', d);
  })();
  const EXP_MARK = 'Experiment, ' + Math.round(M.durationDays) + (Math.round(M.durationDays) === 1 ? ' day' : ' days');
  const MARKS = [
    [P.launch, 'Liftoff', false], [ascP(160), 'MECO', true], [P.orbit, 'Orbit', false], [(P.orbit + P.deorbit) / 2, EXP_MARK, false],
    [P.deorbit, 'Deorbit', true], [P.entry + 0.044, 'Peak heating', true], [P.chutes, 'Chutes', true], [P.splash, LAND_EVT, false], [1, 'Lab', true, 'end'],
  ];
  const ticks = $('trackTicks');
  MARKS.forEach((m) => {
    const x = stripX(m[0]) * 1000;
    if (m[1] !== EXP_MARK && m[1] !== 'Lab') {
      const ln = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      ln.setAttribute('x1', x); ln.setAttribute('x2', x); ln.setAttribute('y1', stripY(m[0]) + 3); ln.setAttribute('y2', 92);
      ticks.appendChild(ln);
    }
    const s = document.createElement('span');
    s.textContent = m[1];
    s.className = (m[2] ? 'minor' : '') + (m[3] ? ' ' + m[3] : '');
    s.dataset.p = m[1] === 'Lab' ? P.lab + 0.03 : m[0];
    s.style.left = (stripX(m[0]) * 100).toFixed(2) + '%';
    labelsEl.appendChild(s);
    m.el = s;
  });
  function updateTrackLabels(p) {
    let nowIdx = -1;
    MARKS.forEach((m, i) => { if (p >= (m[1] === 'Lab' ? P.lab : m[0]) - 0.004) nowIdx = i; });
    MARKS.forEach((m, i) => { m.el.classList.toggle('now', i === nowIdx); m.el.classList.toggle('past', i < nowIdx); });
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
    head.style.transform = 'translate(' + (svgBox.left + x * svgBox.width).toFixed(1) + 'px,' + (svgBox.top + (stripY(p) / 100) * svgBox.height).toFixed(1) + 'px)';
  }

  /* -------------------------------------------------------- playback controls */
  let targetP = FORCED !== null ? FORCED : 0;
  let cur = targetP;
  let playing = FORCED === null && !REDUCE;
  let speed = 1;
  let glide = null;
  const playBtn = $('playBtn');
  const speedBtn = $('speedBtn');
  function syncPlayBtn() {
    const ended = cur >= 0.9995;
    const mode = playing ? 'playing' : ended ? 'ended' : 'paused';
    if (playBtn.dataset.mode !== mode) {
      playBtn.dataset.mode = mode;
      playBtn.setAttribute('aria-label', playing ? 'Pause playback' : ended ? 'Replay the mission' : 'Play');
    }
  }
  function setPlaying(v) {
    if (v) { glide = null; targetP = cur; }
    playing = v;
    syncPlayBtn();
  }
  playBtn.addEventListener('click', () => {
    if (!playing && cur >= 0.9995) { targetP = 0; cur = 0; }
    setPlaying(!playing);
  });
  speedBtn.addEventListener('click', () => {
    speed = speed === 1 ? 2 : speed === 2 ? 4 : 1;
    speedBtn.textContent = speed + '×';
    speedBtn.setAttribute('aria-label', 'Playback speed ' + speed + ' times');
  });
  function jumpTo(p) { glide = null; if (playing) setPlaying(false); targetP = clamp(p, 0, 1); }
  function glideTo(p) {
    if (playing) setPlaying(false);
    const to = clamp(p, 0, 1);
    glide = { from: cur, to, t0: performance.now(), dur: clamp(Math.abs(to - cur) * 2400, 400, 1500) };
  }
  if (!TOUCH) {
    window.addEventListener('wheel', (e) => {
      if (!$('report').hidden) return;
      if (e.target.closest && e.target.closest('#telBody')) return;
      e.preventDefault();
      glide = null;
      if (playing) setPlaying(false);
      const d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      targetP = clamp(targetP + d * 0.00016, 0, 1);
    }, { passive: false });
  }
  const tip = $('trackTip');
  const tipPhase = $('tipPhase');
  const tipTime = $('tipTime');
  const cursorLine = $('trackCursor');
  let scrubbing = false;
  const xFromEvent = (e) => clamp((e.clientX - track.getBoundingClientRect().left - svgBox.left) / svgBox.width, 0, 1);
  function showTip(x) {
    const p = stripP(x);
    tipPhase.textContent = phaseName(p);
    tipTime.textContent = clockText(p);
    const px = svgBox.left + x * svgBox.width;
    const tw = tip.offsetWidth || 120;
    tip.style.transform = 'translateX(' + clamp(px, tw / 2, track.clientWidth - tw / 2).toFixed(1) + 'px)';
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
  document.addEventListener('keydown', (e) => {
    if (!$('report').hidden) { if (e.key === 'Escape') closeReport(); return; }
    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea') return;
    if (e.key === ' ' && tag !== 'button') { e.preventDefault(); playBtn.click(); return; }
    const steps = { ArrowRight: 0.005, ArrowUp: 0.005, ArrowLeft: -0.005, ArrowDown: -0.005, PageUp: 0.05, PageDown: -0.05 };
    let t = null;
    if (e.key in steps) t = targetP + steps[e.key];
    else if (e.key === 'Home') t = 0;
    else if (e.key === 'End') t = 1;
    if (t !== null) { e.preventDefault(); glideTo(t); }
  });
  const report = $('report');
  function openReport() { report.hidden = false; $('reportClose').focus(); }
  function closeReport() { report.hidden = true; ui.reportBtn.focus(); }
  ui.reportBtn.addEventListener('click', openReport);
  $('reportClose').addEventListener('click', closeReport);
  report.addEventListener('click', (e) => { if (e.target === report) closeReport(); });

  /* ================================================================ RENDERER */
  const DPR = Math.min(window.devicePixelRatio || 1, 2);
  const canvas = $('view');
  const R = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  R.setPixelRatio(DPR);
  R.setClearColor(0x03050b, 1);
  R.outputEncoding = T.sRGBEncoding;
  R.toneMapping = T.ACESFilmicToneMapping;
  R.toneMappingExposure = 1.12;
  const aniso = R.capabilities.getMaxAnisotropy();
  const texLoader = new T.TextureLoader();
  const loadTex = (k) => { const t = texLoader.load(window.OA_TEX[k]); t.anisotropy = aniso; return t; };

  /* ------------------------------------------------------------- globe scene */
  const gScene = new T.Scene();
  const mainCam = new T.PerspectiveCamera(34, 1, 0.002, 160);
  const nadirCam = new T.PerspectiveCamera(36, 2, 0.0004, 60);
  const horizonCam = new T.PerspectiveCamera(48, 2, 0.0004, 160);
  const UP = new T.Vector3(0, 1, 0);
  function latLon(lat, lon) {
    const th = (90 - lat) * Math.PI / 180;
    const ph = (lon + 180) * Math.PI / 180;
    return new T.Vector3(-Math.cos(ph) * Math.sin(th), Math.cos(th), Math.sin(ph) * Math.sin(th));
  }
  const L0 = latLon(M.launch.lat, M.launch.lon);
  const S0 = latLon(M.landing.lat, M.landing.lon);
  const ROT_FACE = -Math.atan2(L0.x, L0.z);
  const rotFace = new T.Matrix4().makeRotationY(ROT_FACE);
  const unrot = new T.Matrix4().makeRotationY(-ROT_FACE);
  const Lw = L0.clone().applyMatrix4(rotFace).normalize();
  const Sw = S0.clone().applyMatrix4(rotFace).normalize();
  const EAST = new T.Vector3().crossVectors(UP, Lw).normalize();
  const NORTH = new T.Vector3().crossVectors(Lw, EAST).normalize();
  const AZ = ((M.launch.azimuthDeg == null ? 90 : Number(M.launch.azimuthDeg)) * Math.PI) / 180;
  const DIR = EAST.clone().multiplyScalar(Math.sin(AZ)).addScaledVector(NORTH, Math.cos(AZ)).normalize();
  const PERP = new T.Vector3().crossVectors(Lw, DIR).normalize();
  const EAST_S = new T.Vector3().crossVectors(UP, Sw).normalize();
  const NORTH_S = new T.Vector3().crossVectors(Sw, EAST_S).normalize();

  const sun = new T.Vector3(-0.42, 0.34, 0.84).normalize();
  const SUN_DAY = sun.clone();
  const SUN_DUSK = EAST.clone().multiplyScalar(-0.97).addScaledVector(Lw, -0.16).addScaledVector(NORTH, 0.18).normalize();
  const SUN_DAWN = EAST_S.clone().multiplyScalar(0.96).addScaledVector(Sw, -0.1).addScaledVector(NORTH_S, 0.2).normalize();
  const SUN_FINAL = new T.Vector3(-0.2, 0.32, 0.92).normalize();
  function sunAt(p) {
    if (p < 0.015) return SUN_DAY;
    if (p < P.launch) return mixDir(SUN_DAY, SUN_DUSK, ease(range(p, 0.015, P.launch)));
    if (p < P.orbit) return SUN_DUSK;
    if (p < P.deorbit) return SUN_DUSK.clone().applyAxisAngle(UP, Math.PI * 2 * 4 * range(p, P.orbit, P.deorbit));
    if (p < P.splash + 0.03) return mixDir(SUN_DUSK, SUN_DAWN, ease(range(p, P.deorbit, P.entry + 0.04)));
    return mixDir(SUN_DAWN, SUN_FINAL, ease(range(p, P.splash + 0.03, 1)));
  }

  const earth = new T.Group();
  earth.rotation.y = ROT_FACE;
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
  gScene.add(new T.Mesh(new T.SphereGeometry(1.045, 96, 64), atmoMat));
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
      col[i * 3] = b; col[i * 3 + 1] = b * 0.96; col[i * 3 + 2] = b;
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3));
    g.setAttribute('color', new T.BufferAttribute(col, 3));
    gScene.add(new T.Points(g, new T.PointsMaterial({ size: 2.0, sizeAttenuation: false, map: DOT_TEX, vertexColors: true, transparent: true, depthWrite: false, toneMapped: false })));
  })();

  function loadHD() {
    const maxTex = R.capabilities.maxTextureSize;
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
          setTimeout(next, 150);
        };
        img.onerror = next;
        img.src = src;
      };
      s.onerror = next;
      document.head.appendChild(s);
    };
    next();
  }

  /* trajectory */
  const RO = 1.085;
  const TH_INS = 0.45;
  const TH_S = Math.atan2(Sw.dot(DIR), Sw.dot(Lw));
  const TH_END = TH_S - 0.78 + Math.PI * 2 * 7;
  const tmpA = new T.Vector3();
  const tmpB = new T.Vector3();
  function ascentPoint(s, out) {
    const r = 1.0 + (RO - 1.0) * (1 - Math.pow(1 - s, 2.4));
    const th = TH_INS * Math.pow(s, 1.35);
    return out.copy(Lw).multiplyScalar(Math.cos(th)).addScaledVector(DIR, Math.sin(th)).multiplyScalar(r);
  }
  function ringPoint(th, out) { return out.copy(Lw).multiplyScalar(Math.cos(th)).addScaledVector(DIR, Math.sin(th)).multiplyScalar(RO); }
  const D0 = ringPoint(TH_END, new T.Vector3()).normalize();
  function entryPoint(s, out) {
    slerpDir(D0, Sw, s, out);
    return out.multiplyScalar(1.0 + (RO - 1.0) * (1 - sstep(s)));
  }
  function craftPos(p, out) {
    if (p < P.orbit) return ascentPoint(range(p, P.launch, P.orbit), out);
    if (p < P.entry) return ringPoint(TH_INS + (TH_END - TH_INS) * range(p, P.orbit, P.entry), out);
    return entryPoint(range(p, P.entry, P.chutes), out);
  }
  function makeLine(pts, color, opacity) {
    return new T.Line(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false }));
  }
  const ASC_N = 160;
  const ENT_N = 160;
  const ascLine = makeLine(Array.from({ length: ASC_N }, (_, i) => ascentPoint(i / (ASC_N - 1), new T.Vector3())), 0xa4b8ff, 0.95);
  const ringLine = makeLine(Array.from({ length: 361 }, (_, i) => ringPoint(TH_INS + (i / 360) * Math.PI * 2, new T.Vector3())), 0xa4b8ff, 0.5);
  const entLine = makeLine(Array.from({ length: ENT_N }, (_, i) => entryPoint(i / (ENT_N - 1), new T.Vector3())), 0xa4b8ff, 0.95);
  [ascLine, ringLine, entLine].forEach((l) => { l.visible = false; gScene.add(l); });
  function pointSprite(map, color, scale) {
    const s = new T.Sprite(new T.SpriteMaterial({ map, color, transparent: true, depthWrite: false, sizeAttenuation: false, toneMapped: false, blending: map === HALO_TEX ? T.AdditiveBlending : T.NormalBlending }));
    s.scale.set(scale, scale, 1);
    s.visible = false;
    gScene.add(s);
    return s;
  }
  const launchDot = pointSprite(DOT_TEX, 0xa4b8ff, 0.02);
  launchDot.position.copy(Lw).multiplyScalar(1.002);
  const splashDot = pointSprite(DOT_TEX, 0xd6b47c, 0.02);
  splashDot.position.copy(Sw).multiplyScalar(1.002);
  const beacon = pointSprite(DOT_TEX, 0xffffff, 0.022);
  const beaconHalo = pointSprite(HALO_TEX, 0xa4b8ff, 0.075);
  const MAIN_ONLY = [ascLine, ringLine, entLine, launchDot, splashDot, beacon, beaconHalo];

  gScene.add(new T.DirectionalLight(0xfff6ea, 2.0));

  /* main camera path: quick look at the launch site, wide during the trip, regional view for the landing */
  const WIDE_DIR = Lw.clone().multiplyScalar(0.8).addScaledVector(PERP, 0.5).addScaledVector(DIR, -0.32).normalize();
  const WIDE_D = SMALL ? 5.6 : 5.0;
  const O = [0, 0, 0];
  const upTo = (v, k) => A(UP.clone().lerp(v, k).normalize());
  const MAIN_KEYS = [
    [0.0, A(Lw.clone().multiplyScalar(0.55).addScaledVector(UP, 0.32).normalize().multiplyScalar(4.4)), [0, 0.05, 0], [0, 1, 0]],
    [0.03, A(Lw.clone().multiplyScalar(2.3)), A(Lw.clone().multiplyScalar(0.6)), upTo(Lw, 0.25)],
    [0.055, A(Lw.clone().multiplyScalar(1.5).addScaledVector(NORTH, -0.12)), A(Lw.clone().multiplyScalar(0.98)), upTo(Lw, 0.5)],
    [0.09, A(Lw.clone().addScaledVector(DIR, -0.15).addScaledVector(PERP, -0.2).normalize().multiplyScalar(1.85)), A(Lw.clone().addScaledVector(DIR, 0.25).multiplyScalar(0.8)), upTo(Lw, 0.45)],
    [0.13, A(Lw.clone().addScaledVector(PERP, 0.3).addScaledVector(DIR, 0.05).normalize().multiplyScalar(3.2)), A(Lw.clone().addScaledVector(DIR, 0.4).multiplyScalar(0.35)), upTo(Lw, 0.15)],
  ];
  for (let i = 0; i <= 6; i++) {
    MAIN_KEYS.push([P.orbit + 0.02 + (i * (P.deorbit - P.orbit - 0.02)) / 6, A(WIDE_DIR.clone().applyAxisAngle(UP, i * 0.13).multiplyScalar(WIDE_D)), O, [0, 1, 0]]);
  }
  MAIN_KEYS.push(
    [P.entry + 0.04, A(Sw.clone().addScaledVector(EAST_S, -0.5).addScaledVector(NORTH_S, -0.3).normalize().multiplyScalar(2.6)), A(Sw.clone().multiplyScalar(0.5)), upTo(Sw, 0.3)],
    [P.chutes, A(Sw.clone().addScaledVector(NORTH_S, -0.14).normalize().multiplyScalar(1.45)), A(Sw.clone().multiplyScalar(0.98)), upTo(Sw, 0.55)],
    [P.splash + 0.01, A(Sw.clone().addScaledVector(NORTH_S, -0.1).normalize().multiplyScalar(1.38)), A(Sw), upTo(Sw, 0.6)],
    [P.lab, A(Sw.clone().multiplyScalar(0.7).addScaledVector(Lw, 0.3).addScaledVector(NORTH, 0.3).normalize().multiplyScalar(2.7)), A(Sw.clone().add(Lw).multiplyScalar(0.3)), upTo(Sw, 0.2)],
    [1.0, A(WIDE_DIR.clone().applyAxisAngle(UP, 0.95).multiplyScalar(WIDE_D)), O, [0, 1, 0]],
  );
  // Catmull-Rom through the keys: continuous velocity, no stops between shots
  function cr(a0, a1, a2, a3, t) {
    const t2 = t * t;
    const t3 = t2 * t;
    return a1.map((_, i) => 0.5 * (2 * a1[i] + (-a0[i] + a2[i]) * t + (2 * a0[i] - 5 * a1[i] + 4 * a2[i] - a3[i]) * t2 + (-a0[i] + 3 * a1[i] - 3 * a2[i] + a3[i]) * t3));
  }
  function spline(keys, p) {
    const n = keys.length;
    if (p <= keys[0][0]) return keys[0].slice(1);
    if (p >= keys[n - 1][0]) return keys[n - 1].slice(1);
    let i = 0;
    while (i < n - 2 && p > keys[i + 1][0]) i++;
    const k0 = keys[Math.max(0, i - 1)];
    const k1 = keys[i];
    const k2 = keys[i + 1];
    const k3 = keys[Math.min(n - 1, i + 2)];
    const t = (p - k1[0]) / (k2[0] - k1[0]);
    return [1, 2, 3].map((j) => cr(k0[j], k1[j], k2[j], k3[j], t));
  }

  const cPos = new T.Vector3();
  const cTan = new T.Vector3();
  const cRad = new T.Vector3();
  function updateGlobe(p, t, tel) {
    clouds.rotation.y = t * 0.004;
    earthMat.uniforms.cloudShift.value = -clouds.rotation.y / (Math.PI * 2);
    sun.copy(sunAt(p));
    gScene.children.forEach((c) => { if (c.isDirectionalLight) c.position.copy(sun).multiplyScalar(10); });

    const k = spline(MAIN_KEYS, p);
    mainCam.position.set(k[0][0], k[0][1], k[0][2]);
    mainCam.up.set(k[2][0], k[2][1], k[2][2]).normalize();
    mainCam.lookAt(k[1][0], k[1][1], k[1][2]);

    // spacecraft frame (for the onboard cameras)
    craftPos(p, cPos);
    craftPos(Math.min(p + 0.0006, 1), tmpB);
    cRad.copy(cPos).normalize();
    cTan.copy(tmpB).sub(cPos);
    if (cTan.lengthSq() < 1e-14) cTan.copy(DIR);
    cTan.addScaledVector(cRad, -cTan.dot(cRad)).normalize();
    nadirCam.position.copy(cPos).addScaledVector(cRad, 0.0004);
    nadirCam.up.copy(cTan);
    // during the climb Cam 1 looks back down at the coast it just left
    const back = 0.75 * (1 - range(p, ascP(380), P.orbit + 0.01));
    tmpA.copy(cPos).addScaledVector(cRad, -0.08).lerp(Lw, p >= P.launch ? back : 0);
    nadirCam.lookAt(tmpA);
    const alt = cPos.length() - 1;
    horizonCam.position.copy(cPos).addScaledVector(cRad, 0.0004);
    horizonCam.up.copy(cRad);
    horizonCam.lookAt(tmpA.copy(cPos).addScaledVector(cTan, 1).addScaledVector(cRad, -lerp(0.14, 0.62, clamp(alt / 0.085, 0, 1))));
    tmpA.copy(cPos).applyMatrix4(unrot).normalize();
    subPoint.lat = 90 - (Math.acos(clamp(tmpA.y, -1, 1)) * 180) / Math.PI;
    let lon = (Math.atan2(tmpA.z, -tmpA.x) * 180) / Math.PI - 180;
    if (lon < -180) lon += 360;
    subPoint.lon = lon;

    const flight = p >= P.launch && p < P.splash;
    beacon.visible = flight;
    beaconHalo.visible = flight;
    if (flight) {
      beacon.position.copy(cPos);
      beaconHalo.position.copy(cPos);
      const heatK = p >= P.entry ? bump(range(p, P.entry, P.chutes), 0.55, 0.16) : 0;
      const burning = p < ascP(530) || (p >= P.deorbit && p < P.entry);
      beaconHalo.material.color.setRGB(lerp(0.64, 1.0, heatK), lerp(0.72, 0.5, heatK), lerp(1.0, 0.22, heatK));
      beaconHalo.scale.setScalar(0.065 + 0.06 * heatK + (burning ? 0.02 : 0) + 0.005 * Math.sin(t * 3));
    }
    const done = p >= P.splash;
    ascLine.visible = p >= P.launch;
    ascLine.geometry.setDrawRange(0, done || p >= P.orbit ? ASC_N : Math.max(2, Math.floor(range(p, P.launch, P.orbit) * ASC_N)));
    ringLine.visible = p >= P.orbit - 0.002;
    const swept = (TH_END - TH_INS) * range(p, P.orbit, P.entry);
    ringLine.geometry.setDrawRange(0, done || swept >= Math.PI * 2 ? 361 : Math.max(2, Math.floor((swept / (Math.PI * 2)) * 360) + 1));
    ringLine.material.opacity = done ? 0.3 : 0.5;
    entLine.visible = p >= P.entry;
    entLine.geometry.setDrawRange(0, done ? ENT_N : Math.max(2, Math.floor(range(p, P.entry, P.chutes) * ENT_N)));
    launchDot.visible = p >= 0.02;
    splashDot.visible = p >= P.deorbit;
    splashDot.scale.setScalar(done ? 0.026 : 0.02);
  }

  /* ------------------------------------------------------------ furnace scene */
  const fScene = new T.Scene();
  fScene.background = new T.Color(0x06070a);
  const fCam = new T.PerspectiveCamera(30, 2, 0.05, 60);
  const F_CAM = new T.Vector3(-1.1, 1.05, 4.6);
  const F_LOOK = new T.Vector3(0.25, -0.05, 0);
  fScene.environment = buildEnv(R, (sc) => {
    sc.add(new T.Mesh(new T.SphereGeometry(20, 32, 16), new T.ShaderMaterial({
      side: T.BackSide,
      vertexShader: ENV_VS,
      fragmentShader: 'varying vec3 vD; void main(){ vec3 c = mix(vec3(0.02, 0.022, 0.028), vec3(0.09, 0.1, 0.12), smoothstep(-0.2, 0.9, vD.y)); gl_FragColor = vec4(c, 1.0); }',
    })));
    const panel = new T.Mesh(new T.PlaneGeometry(10, 4), new T.MeshBasicMaterial({ color: new T.Color(1.6, 1.6, 1.7), side: T.DoubleSide }));
    panel.position.set(0, 9, 4);
    panel.lookAt(0, 0, 0);
    sc.add(panel);
  });
  const rodMat = new T.ShaderMaterial({
    uniforms: { front: { value: 0.1 }, zone: { value: 0.14 }, heat: { value: 0 }, time: { value: 0 } },
    vertexShader: 'varying float vS; varying vec3 vN; varying vec3 vP; void main(){ vS = 0.5 - position.y / 5.4; vP = position; vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: [
      'uniform float front; uniform float zone; uniform float heat; uniform float time;',
      'varying float vS; varying vec3 vN; varying vec3 vP;',
      'float h1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
      'void main(){',
      ' vec3 n = normalize(vN); vec3 ld = normalize(vec3(-0.3, 0.8, 0.5));',
      ' float l = 0.26 + 0.74 * max(dot(n, ld), 0.0);',
      ' float spec = pow(max(dot(reflect(-ld, n), vec3(0.0, 0.0, 1.0)), 0.0), 28.0) * 0.4;',
      ' float ang = atan(vP.x, vP.z);',
      ' float row = floor(vS * 10.0 + 0.35 * sin(ang * 3.0));',
      ' float gid = h1(vec2(floor(ang * 5.0 + 0.6 * h1(vec2(row, 3.0))), row));',
      ' vec3 solid = mix(vec3(0.44, 0.46, 0.5), vec3(0.72, 0.74, 0.77), gid);',
      ' vec3 feed = vec3(0.55, 0.56, 0.59) * (0.93 + 0.07 * h1(floor(vec2(ang * 40.0, vS * 220.0))));',
      ' float isSolid = 1.0 - smoothstep(front - 0.004, front + 0.004, vS);',
      ' vec3 col = mix(feed, solid, isSolid) * l + spec;',
      ' float dz = vS - zone;',
      ' float glow = exp(-pow(dz / 0.07, 2.0)) * heat;',
      ' float molten = smoothstep(0.045, 0.0, abs(dz - 0.01)) * heat;',
      ' col = mix(col, vec3(1.0, 0.42, 0.12) * 1.3, clamp(glow, 0.0, 1.0) * 0.85);',
      ' col += vec3(1.0, 0.8, 0.5) * molten * (0.9 + 0.1 * sin(time * 6.0 + vS * 90.0));',
      ' gl_FragColor = vec4(col, 1.0);',
      '}',
    ].join('\n'),
  });
  const rod = new T.Mesh(new T.CylinderGeometry(0.2, 0.2, 5.4, 96, 1), rodMat);
  rod.rotation.z = Math.PI / 2;
  fScene.add(rod);
  const glassMat = new T.MeshPhysicalMaterial({ color: 0xdfe9ff, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.16, clearcoat: 1, clearcoatRoughness: 0.03, side: T.DoubleSide, depthWrite: false });
  const ampoule = new T.Mesh(new T.CylinderGeometry(0.34, 0.34, 6.2, 64, 1, true), glassMat);
  ampoule.rotation.z = Math.PI / 2;
  fScene.add(ampoule);
  [-3.1, 3.1].forEach((x) => {
    const cap = new T.Mesh(new T.SphereGeometry(0.34, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), glassMat);
    cap.rotation.z = x < 0 ? Math.PI / 2 : -Math.PI / 2;
    cap.position.x = x;
    fScene.add(cap);
  });
  const coilMat = new T.MeshStandardMaterial({ color: 0x5a4a3c, roughness: 0.45, metalness: 0.7, emissive: new T.Color(0, 0, 0) });
  const heater = new T.Group();
  for (let i = 0; i < 7; i++) {
    const turn = new T.Mesh(new T.TorusGeometry(0.5, 0.032, 12, 72), coilMat);
    turn.rotation.y = Math.PI / 2;
    turn.position.x = (i - 3) * 0.085;
    heater.add(turn);
  }
  const housing = new T.Mesh(new T.CylinderGeometry(0.62, 0.62, 0.72, 64, 1, true), new T.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.5, metalness: 0.8, side: T.DoubleSide, transparent: true, opacity: 0.5 }));
  housing.rotation.z = Math.PI / 2;
  heater.add(housing);
  const heatLight = new T.PointLight(0xff8a3a, 0, 5, 2);
  heater.add(heatLight);
  fScene.add(heater);
  const metalM = new T.MeshStandardMaterial({ color: 0x3a3e45, roughness: 0.4, metalness: 0.85 });
  [-3.0, 3.0].forEach((x) => {
    const holder = new T.Mesh(new T.BoxGeometry(0.26, 0.9, 0.9), metalM);
    holder.position.x = x;
    fScene.add(holder);
  });
  const rail = new T.Mesh(new T.BoxGeometry(6.6, 0.08, 0.3), metalM);
  rail.position.set(0, -0.66, 0);
  fScene.add(rail);
  const wall = new T.Mesh(new T.PlaneGeometry(9, 4), new T.MeshStandardMaterial({ color: 0x15171b, roughness: 0.9, metalness: 0.2 }));
  wall.position.set(0, 0.2, -1.3);
  fScene.add(wall);
  fScene.add(new T.AmbientLight(0x8090a0, 0.25));
  const fKey = new T.DirectionalLight(0xdfe6ff, 0.9);
  fKey.position.set(-2, 4, 3);
  fScene.add(fKey);
  function updateFurnace(f, t, vib) {
    rodMat.uniforms.front.value = f.front;
    rodMat.uniforms.zone.value = f.zone;
    rodMat.uniforms.heat.value = f.heat;
    rodMat.uniforms.time.value = t;
    heater.position.x = -2.7 + f.zone * 5.4;
    coilMat.emissive.setRGB(1.6 * f.heat, 0.55 * f.heat, 0.16 * f.heat);
    heatLight.intensity = 2.4 * f.heat;
    const shake = REDUCE ? 0 : clamp(vib * 0.006, 0, 0.05);
    fCam.position.set(F_CAM.x + (Math.random() - 0.5) * shake + Math.sin(t * 0.21) * 0.05, F_CAM.y + (Math.random() - 0.5) * shake, F_CAM.z);
    fCam.lookAt(F_LOOK);
  }

  /* ------------------------------------------------------------- page markers */
  const globePanel = $('globePanel');
  const views = [$('view1'), $('view2'), $('view3')];
  const siteMarker = $('siteMarker');
  const landMarker = $('landMarker');
  const craftTag = $('craftTag');
  const projV = new T.Vector3();
  function placeMarker(el, world, rect, opacity, surfaceNormal) {
    if (opacity > 0.01 && surfaceNormal) {
      const facing = surfaceNormal.dot(tmpB.copy(mainCam.position).sub(world).normalize());
      opacity *= clamp(facing * 4, 0, 1);
    }
    if (opacity <= 0.01) { if (el.style.opacity !== '0') el.style.opacity = '0'; return; }
    projV.copy(world).project(mainCam);
    if (projV.z > 1) { el.style.opacity = '0'; return; }
    const x = (projV.x * 0.5 + 0.5) * rect.width;
    const y = (-projV.y * 0.5 + 0.5) * rect.height;
    el.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
    el.style.opacity = opacity.toFixed(3);
  }
  function occluded(point) {
    const o = mainCam.position;
    const d = tmpB.copy(point).sub(o);
    const a = d.dot(d);
    const b = 2 * o.dot(d);
    const c = o.dot(o) - 1;
    const disc = b * b - 4 * a * c;
    if (disc < 0) return false;
    const t1 = (-b - Math.sqrt(disc)) / (2 * a);
    return t1 > 0 && t1 < 1;
  }
  const lwSurf = Lw.clone();
  const swSurf = Sw.clone();
  function updateMarkers(p, rect) {
    placeMarker(siteMarker, lwSurf, rect, range(p, 0.012, 0.025) * (1 - range(p, 0.1, 0.12)), Lw);
    placeMarker(landMarker, swSurf, rect, range(p, P.entry + 0.01, P.entry + 0.03), Sw);
    const tagOn = p >= P.launch + 0.004 && p < P.chutes && !occluded(cPos) ? 1 : 0;
    placeMarker(craftTag, cPos, rect, tagOn, null);
  }

  /* ---------------------------------------------------------------- run loop */
  function rectOf(el) { return el.getBoundingClientRect(); }
  function renderView(r, scene, cam, kind) {
    const W = window.innerWidth;
    const H = window.innerHeight;
    if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.top > H || r.right < 0 || r.left > W) return;
    const x = Math.round(r.left);
    const y = Math.round(H - r.bottom);
    const w = Math.round(r.width);
    const h = Math.round(r.height);
    R.setViewport(x, y, w, h);
    R.setScissor(x, y, w, h);
    const a = w / h;
    if (Math.abs(cam.aspect - a) > 1e-3) { cam.aspect = a; cam.updateProjectionMatrix(); }
    if (kind !== 'furnace') {
      const d = cam.position.length();
      earthMat.uniforms.detail.value = range(1.75 - d, 0, 0.45);
      cloudMat.uniforms.detail.value = range(2.8 - d, 0, 1.4);
      atmoMat.uniforms.alpha.value = kind === 'main' ? range(d, 1.06, 1.3) : d < 1.05 ? 0.5 : 1;
    }
    R.render(scene, cam);
  }
  function setMainOnly(show, flags) {
    MAIN_ONLY.forEach((o, i) => { o.visible = show ? flags[i] : false; });
  }
  function resize() {
    R.setSize(window.innerWidth, window.innerHeight, false);
    layoutStrip();
  }
  window.addEventListener('resize', resize);
  resize();

  let last = performance.now();
  let time = 0;
  let hdStarted = false;
  function frame(now) {
    const dt = clamp((now - last) / 1000, 0.001, 0.05);
    last = now;
    time += dt;
    if (FORCED === null) {
      if (glide) {
        const k = ease(clamp((now - glide.t0) / glide.dur, 0, 1));
        targetP = lerp(glide.from, glide.to, k);
        if (k >= 1) glide = null;
      }
      if (playing) {
        targetP = Math.min(1, targetP + (dt * speed) / DURATION);
        cur = targetP;
        if (targetP >= 1) setPlaying(false);
      } else {
        cur += (targetP - cur) * (1 - Math.pow(0.003, dt));
        if (Math.abs(targetP - cur) < 1e-5) cur = targetP;
      }
      syncPlayBtn();
    }
    const p = cur;
    const tel = telemetry(p, time);
    const fur = furnace(p, time);
    updateGlobe(p, time, tel);
    updateHud(p, now, tel, fur);
    updateStrip(p);

    R.setScissorTest(false);
    R.setViewport(0, 0, window.innerWidth, window.innerHeight);
    R.clear();
    R.setScissorTest(true);
    const gRect = rectOf(globePanel);
    renderView(gRect, gScene, mainCam, 'main');
    updateMarkers(p, gRect);
    const flags = MAIN_ONLY.map((o) => o.visible);
    const lost = blackout(p);
    if (p >= P.launch && p < P.splash && !lost) {
      setMainOnly(false, flags);
      renderView(rectOf(views[0]), gScene, nadirCam, 'feed');
      renderView(rectOf(views[1]), gScene, horizonCam, 'feed');
      setMainOnly(true, flags);
    }
    if (!lost) {
      updateFurnace(fur, time, tel.vib);
      renderView(rectOf(views[2]), fScene, fCam, 'furnace');
    }
    if (!hdStarted) { hdStarted = true; setTimeout(loadHD, 300); }
    requestAnimationFrame(frame);
  }
  syncPlayBtn();
  requestAnimationFrame(frame);
})();
