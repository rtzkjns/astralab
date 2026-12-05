/* Orbit Assay Planner: trip render for one chosen flight option.
   Story (time based, scrubbable): zoomed-out Earth -> zoom to the real launch site -> launch city and pad ->
   countdown and liftoff -> a minimal globe that pulls back to show the whole trajectory.
   Positions, inclination, altitude, window time and timeline come from the option (or the built-in demo).
   Day and night use the real subsolar point at the launch window. Altitude and velocity in the readout
   are modelled for the render from the option's profile. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  function showMsg(title, text) {
    $('msgTitle').textContent = title;
    $('msgText').textContent = text;
    $('msg').hidden = false;
  }
  const T = window.THREE;
  const OM = window.OAModels;
  if (!T || !window.OA_TEX || !OM) { showMsg('This trip could not load', 'The 3D engine or textures did not load. Reload the page, or open it from the planner server.'); return; }
  if (T.ColorManagement) T.ColorManagement.legacyMode = false;

  /* ------------------------------------------------------------------ helpers */
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const sstep = (t) => t * t * (3 - 2 * t);
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const range = (v, a, b) => clamp((v - a) / (b - a), 0, 1);
  const bump = (x, c, w) => Math.exp(-((x - c) / w) * ((x - c) / w));
  const DEG = Math.PI / 180;
  const RE = 6371;
  const MU = 398600.4418;
  const DAY = 86400;
  const params = new URLSearchParams(location.search);
  const REDUCE = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const SMALL0 = window.matchMedia('(max-width: 760px)').matches;
  const isNum = (v) => typeof v === 'number' && isFinite(v);
  const num = (v, d) => (isNum(v) ? v : d);
  const UP = new T.Vector3(0, 1, 0);
  function slerpDir(a, b, t, out) {
    const d = clamp(a.dot(b), -1, 1);
    const th = Math.acos(d);
    if (th < 1e-6) return out.copy(a);
    const s = Math.sin(th);
    return out.copy(a).multiplyScalar(Math.sin((1 - t) * th) / s).addScaledVector(b, Math.sin(t * th) / s);
  }
  function latLon(lat, lon) {
    const th = (90 - lat) * DEG;
    const ph = (lon + 180) * DEG;
    return new T.Vector3(-Math.cos(ph) * Math.sin(th), Math.cos(th), Math.sin(ph) * Math.sin(th));
  }
  function frameAt(L) {
    const east = new T.Vector3().crossVectors(UP, L);
    if (east.lengthSq() < 1e-8) east.set(1, 0, 0);
    east.normalize();
    const north = new T.Vector3().crossVectors(L, east).normalize();
    return { east, north };
  }
  function angDist(lat1, lon1, lat2, lon2) {
    return Math.acos(clamp(latLon(lat1, lon1).dot(latLon(lat2, lon2)), -1, 1));
  }

  /* real Sun: subsolar point for a UTC instant (low-precision solar ephemeris, about 0.01 degree) */
  function subsolar(ms) {
    const d = ms / 86400000 + 2440587.5 - 2451545.0;
    const g = (357.529 + 0.98560028 * d) * DEG;
    const q = 280.459 + 0.98564736 * d;
    const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * DEG;
    const e = (23.439 - 0.00000036 * d) * DEG;
    const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
    const dec = Math.asin(Math.sin(e) * Math.sin(L));
    const gmst = (((18.697374558 + 24.06570982441908 * d) % 24) + 24) % 24;
    let lon = ra / DEG - gmst * 15;
    lon = ((((lon + 180) % 360) + 360) % 360) - 180;
    return { lat: dec / DEG, lon };
  }

  /* ------------------------------------------------------------- demo options */
  function demoOption(kind) {
    const W = (v, s) => ({ mode: 'climatology', go_probability: v, worst_factor: s, values: {}, window_hours: 6, fetched_at: null, source_id: 'demo' });
    if (kind === 'suborbital') {
      return {
        id: 'demo_suborbital', rank: 1, platform: { id: 'suborbital', name: 'Suborbital capsule flight', kind: 'suborbital', providers: [] },
        launch: { site_id: 'ls1', site_name: 'Launch Site One', city: 'Van Horn, Texas', country: 'US', lat: 31.4229, lon: -104.757, vehicle: 'New Shepard', mission: null, window_start: '2027-03-18T14:30:00Z', window_end: null, date_source: 'cadence-estimate' },
        landing: { name: 'Capsule landing zone, Launch Site One', lat: 31.44, lon: -104.745, kind: 'same-site' },
        profile: { kind: 'suborbital', altitude_km: 106, inclination_deg: null, period_min: null, microgravity_s: 180, residual_g: 1e-3, mission_duration_s: 640, time_to_lab_h: 6 },
        timeline: [
          { t_s: -86400, phase: 'integration', label: 'Payload locker installed' }, { t_s: -1800, phase: 'closeout', label: 'Capsule closed' },
          { t_s: 0, phase: 'liftoff', label: 'Liftoff' }, { t_s: 142, phase: 'separation', label: 'Booster separation' },
          { t_s: 160, phase: 'microgravity', label: 'Microgravity starts' }, { t_s: 250, phase: 'apogee', label: 'Apogee' },
          { t_s: 340, phase: 'microgravity-end', label: 'Microgravity ends' }, { t_s: 470, phase: 'parachutes', label: 'Parachutes' },
          { t_s: 640, phase: 'landing', label: 'Capsule touchdown' }, { t_s: 640 + 6 * 3600, phase: 'lab', label: 'Sample at the lab' },
        ],
        conditions: { launch_weather: W(0.86, 'surface wind gusts'), space_weather: { mode: 'solar-cycle-forecast', kp_expected: 2.3, risk: 'low' }, orbital_env: null },
        metrics: { peak_launch_g: 5.5, peak_reentry_g: 5.5 },
      };
    }
    if (kind === 'sounding') {
      return {
        id: 'demo_sounding', rank: 1, platform: { id: 'sounding-rocket', name: 'Sounding rocket', kind: 'sounding-rocket', providers: [] },
        launch: { site_id: 'esrange', site_name: 'Esrange Space Center', city: 'Kiruna, Sweden', country: 'SE', lat: 67.893, lon: 21.107, vehicle: 'Two-stage sounding rocket', mission: null, window_start: '2027-04-20T07:00:00Z', window_end: null, date_source: 'cadence-estimate' },
        landing: { name: 'Esrange impact area', lat: 68.42, lon: 21.3, kind: 'land' },
        profile: { kind: 'suborbital', altitude_km: 260, microgravity_s: 360, residual_g: 1e-4, mission_duration_s: 900, time_to_lab_h: 3 },
        timeline: [
          { t_s: -7200, phase: 'integration', label: 'Payload armed' }, { t_s: 0, phase: 'liftoff', label: 'Liftoff' },
          { t_s: 60, phase: 'microgravity', label: 'Microgravity starts' }, { t_s: 240, phase: 'apogee', label: 'Apogee' },
          { t_s: 420, phase: 'microgravity-end', label: 'Microgravity ends' }, { t_s: 900, phase: 'landing', label: 'Payload lands' },
          { t_s: 900 + 3 * 3600, phase: 'lab', label: 'Sample at the lab' },
        ],
        conditions: { launch_weather: W(0.72, 'surface wind'), space_weather: { mode: 'solar-cycle-forecast', kp_expected: 2.7, risk: 'low' }, orbital_env: null },
        metrics: {},
      };
    }
    if (kind === 'parabolic') {
      return {
        id: 'demo_parabolic', rank: 1, platform: { id: 'parabolic-flight', name: 'Parabolic flight campaign', kind: 'parabolic-flight', providers: [] },
        launch: { site_id: 'bod', site_name: 'Bordeaux-Mérignac airport', city: 'Bordeaux, France', country: 'FR', lat: 44.828, lon: -0.715, vehicle: 'Parabolic aircraft', mission: null, window_start: '2027-03-09T08:30:00Z', window_end: null, date_source: 'cadence-estimate' },
        landing: { name: 'Bordeaux-Mérignac airport', lat: 44.828, lon: -0.715, kind: 'airfield' },
        profile: { kind: 'parabolic', altitude_km: 8.5, microgravity_s: 682, residual_g: 0.01, mission_duration_s: 11400, time_to_lab_h: 2 },
        timeline: [
          { t_s: -7200, phase: 'integration', label: 'Rack loaded' }, { t_s: 0, phase: 'takeoff', label: 'Takeoff' },
          { t_s: 1800, phase: 'parabolas', label: 'First parabola' }, { t_s: 5400, phase: 'parabolas', label: 'Parabola 16' },
          { t_s: 9000, phase: 'parabolas-end', label: 'Last parabola' }, { t_s: 11400, phase: 'landing', label: 'Landing' },
          { t_s: 11400 + 7200, phase: 'lab', label: 'Sample at the lab' },
        ],
        conditions: { launch_weather: W(0.9, 'low cloud'), space_weather: { mode: 'not-applicable', kp_expected: null, risk: 'low' }, orbital_env: null },
        metrics: {},
      };
    }
    if (kind === 'drop') {
      return {
        id: 'demo_drop', rank: 1, platform: { id: 'drop-tower', name: 'Drop tower', kind: 'drop-tower', providers: [] },
        launch: { site_id: 'zarm', site_name: 'Bremen drop tower', city: 'Bremen, Germany', country: 'DE', lat: 53.1103, lon: 8.8586, vehicle: 'Drop capsule', mission: null, window_start: '2027-02-02T10:00:00Z', window_end: null, date_source: 'on-demand' },
        landing: { name: 'Deceleration chamber', lat: 53.1103, lon: 8.8586, kind: 'same-site' },
        profile: { kind: 'drop', altitude_km: 0.11, microgravity_s: 4.74, residual_g: 1e-6, mission_duration_s: 10, time_to_lab_h: 1 },
        timeline: [
          { t_s: -10800, phase: 'integration', label: 'Capsule integrated' }, { t_s: -6300, phase: 'vacuum', label: 'Tube evacuated' },
          { t_s: 0, phase: 'release', label: 'Release' }, { t_s: 4.74, phase: 'deceleration', label: 'Deceleration' },
          { t_s: 2400, phase: 'recovery', label: 'Capsule recovered' }, { t_s: 2400 + 3600, phase: 'lab', label: 'Sample at the lab' },
        ],
        conditions: { launch_weather: { mode: 'not-applicable', go_probability: null, worst_factor: null }, space_weather: { mode: 'not-applicable', kp_expected: null }, orbital_env: null },
        metrics: {},
      };
    }
    const dur = 15 * DAY;
    return {
      id: 'demo_orbit', rank: 1, platform: { id: 'orbital-return', name: 'Free-flyer with return capsule', kind: 'orbital-return', providers: [] },
      launch: { site_id: 'vsfb-slc4e', site_name: 'Space Launch Complex 4E, Vandenberg', city: 'Lompoc, California', country: 'US', lat: 34.632, lon: -120.611, vehicle: 'Falcon 9', mission: null, window_start: '2027-03-12T05:40:00Z', window_end: null, date_source: 'cadence-estimate' },
      landing: { name: 'Utah Test and Training Range', lat: 40.5, lon: -113.3, kind: 'land' },
      profile: { kind: 'orbit', altitude_km: 520, inclination_deg: 97.5, period_min: 95.1, microgravity_s: 14 * DAY, residual_g: 1e-6, mission_duration_s: dur, time_to_lab_h: 48 },
      timeline: [
        { t_s: -5 * DAY, phase: 'integration', label: 'Cartridge handed over' }, { t_s: -2 * DAY, phase: 'integration', label: 'Free-flyer encapsulated' },
        { t_s: -2100, phase: 'propellant', label: 'Propellant loading' }, { t_s: 0, phase: 'liftoff', label: 'Liftoff' },
        { t_s: 72, phase: 'max-q', label: 'Max-Q' }, { t_s: 155, phase: 'separation', label: 'Stage separation' },
        { t_s: 540, phase: 'orbit', label: 'Orbit insertion' }, { t_s: 3 * 3600, phase: 'experiment', label: 'Experiment starts' },
        { t_s: 14 * DAY + 3 * 3600, phase: 'experiment-end', label: 'Experiment ends' }, { t_s: dur - 2400, phase: 'deorbit', label: 'Deorbit burn' },
        { t_s: dur - 1500, phase: 'reentry', label: 'Reentry' }, { t_s: dur, phase: 'landing', label: 'Landing' },
        { t_s: dur + 48 * 3600, phase: 'lab', label: 'Sample at the lab' },
      ],
      conditions: {
        launch_weather: W(0.81, 'upper-level winds'),
        space_weather: { mode: 'solar-cycle-forecast', kp_expected: 2.3, ap_expected: 9, f107: 128, risk: 'low' },
        orbital_env: { dose_mgy_per_day: 0.42, orbits_per_day: 15.1, eclipse_fraction: 0.35 },
      },
      metrics: { dose_total_mgy: 6.3, peak_launch_g: 5.5, peak_reentry_g: 8 },
    };
  }

  /* --------------------------------------------------------------- data load */
  const planId = params.get('plan');
  const optionId = params.get('option');
  const isDemo = params.get('demo') === '1' || params.get('demo') === 'true';
  (function setBackLinks() {
    // ?back=<same-site page> returns there (booking, ride, matches); otherwise back to the rides schedule.
    let href = 'rides.html';
    let label = 'Back to rides';
    const raw = params.get('back');
    if (raw && location.protocol !== 'file:') {
      try {
        const u = new URL(raw, location.href);
        if (u.origin === location.origin && /^\/[a-z0-9-]+\.html$/i.test(u.pathname)) {
          href = u.pathname + u.search;
          const page = u.pathname.slice(1).toLowerCase();
          label = ({ 'booking.html': 'Back to booking', 'ride.html': 'Back to ride', 'request.html': 'Back to matches',
            'report.html': 'Back to report', 'lab.html': 'Back to lab', 'rides.html': 'Back to rides', 'match.html': 'Back to matches', 'index.html': 'Back to the form' })[page] || 'Back';
        } else if (u.origin === location.origin && u.pathname === '/app/') {
          // the lab app (Trips tab) opens the trip with back=/app/
          href = '/app/' + u.search; label = 'Back to the lab app';
        }
      } catch (e) { /* malformed back: keep the default */ }
    }
    $('backLink').href = href; $('backLink').textContent = label;
    $('msgBack').href = href; $('msgBack').textContent = label;
  })();
  async function loadOption() {
    if (isDemo || !planId) {
      if (!isDemo) throw new Error('No option was chosen. Open this page from the planner, or watch the demo trip.');
      const o = demoOption((params.get('kind') || 'orbit').toLowerCase());
      if (params.get('vehicle')) o.launch.vehicle = params.get('vehicle').slice(0, 60); // preview other vehicle presets
      return { option: o, demo: true };
    }
    const url = '/api/plan/' + encodeURIComponent(planId);
    for (let attempt = 0; attempt < 240; attempt++) {
      let res;
      try { res = await fetch(url, { headers: { accept: 'application/json' } }); } catch (e) {
        throw new Error('The planner server is not reachable. Start it with node server.js and open this page from it.');
      }
      let body = null;
      try { body = await res.json(); } catch (e) { body = null; }
      if (!res.ok) throw new Error((body && body.error) || 'The plan ' + planId + ' could not be loaded.');
      if (body.status === 'error') throw new Error(body.error || 'This plan failed to run.');
      if (body.status === 'done' && body.result) {
        const opts = body.result.options || [];
        const want = optionId || (body.result.recommendation && body.result.recommendation.option_id);
        const opt = opts.find((o) => o.id === want) || opts[0];
        if (!opt) throw new Error('This plan has no flight options to show.');
        return { option: opt, demo: false, plan: body.result };
      }
      $('tripSub').textContent = 'Waiting for the plan to finish';
      await new Promise((r) => setTimeout(r, 700));
    }
    throw new Error('The plan is still running. Try again in a minute.');
  }

  /* ------------------------------------------------------------ geography
     The Earth textures double as coarse real geography: the specular map is a water mask and the night
     map is NASA Black Marble city lights. They place the coast and the city glow around the pad. */
  function loadImage(src) {
    return new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = reject; img.src = src; });
  }
  async function sampleGeo(lat, lon) {
    const out = { coastal: false, oceanBearing: Math.PI / 2, coastDist: 2000, centers: [], ok: false };
    try {
      const [spec, night] = await Promise.all([loadImage(window.OA_TEX.spec), loadImage(window.OA_TEX.night)]);
      const sc = document.createElement('canvas');
      sc.width = spec.width; sc.height = spec.height;
      const sg = sc.getContext('2d', { willReadFrequently: true });
      sg.drawImage(spec, 0, 0);
      const sd = sg.getImageData(0, 0, sc.width, sc.height).data;
      const water = (la, lo) => {
        lo = ((((lo + 180) % 360) + 360) % 360) - 180;
        const x = ((lo + 180) / 360) * sc.width - 0.5;
        const y = ((90 - la) / 180) * sc.height - 0.5;
        const x0 = Math.floor(x); const y0 = Math.floor(y); const fx = x - x0; const fy = y - y0;
        const px = (xx, yy) => sd[(clamp(yy, 0, sc.height - 1) * sc.width + ((xx % sc.width) + sc.width) % sc.width) * 4] / 255;
        return lerp(lerp(px(x0, y0), px(x0 + 1, y0), fx), lerp(px(x0, y0 + 1), px(x0 + 1, y0 + 1), fx), fy);
      };
      const cosl = Math.max(0.2, Math.cos(lat * DEG));
      const radii = [0.12, 0.25, 0.4, 0.6, 0.85];
      let rmin = Infinity;
      const nb = 32;
      const hits = [];
      let vx = 0;
      let vy = 0;
      for (let i = 0; i < nb; i++) {
        const b = (i / nb) * Math.PI * 2;
        let score = 0;
        for (let k = 0; k < radii.length; k++) {
          const r = radii[k];
          const w = water(lat + r * Math.cos(b), lon + (r * Math.sin(b)) / cosl);
          score += w;
          if (w > 0.5 && r < rmin) rmin = r;
          if (w > 0.5) hits.push({ b, r });
        }
        // open water in a direction at every radius counts more than a lagoon next to the pad
        vx += Math.sin(b) * score;
        vy += Math.cos(b) * score;
      }
      const atSite = water(lat, lon);
      if (atSite > 0.5) rmin = Math.min(rmin, 0.05);
      if (isFinite(rmin) && Math.hypot(vx, vy) > nb * 0.08) {
        out.coastal = true;
        out.oceanBearing = Math.atan2(vx, vy);
        out.coastDist = rmin <= 0.12 ? 650 : rmin <= 0.25 ? 1400 : rmin <= 0.4 ? 2600 : rmin <= 0.6 ? 4200 : 6500;
      }
      // city glow centres from the night lights around the site
      const span = 0.9;
      const NW = night.width;
      const NH = night.height;
      const cx = ((lon + 180) / 360) * NW;
      const cy = ((90 - lat) / 180) * NH;
      const hw = Math.ceil(((span / cosl) / 360) * NW) + 1;
      const hh = Math.ceil((span / 180) * NH) + 1;
      const nc = document.createElement('canvas');
      nc.width = hw * 2 + 1; nc.height = hh * 2 + 1;
      const ng = nc.getContext('2d', { willReadFrequently: true });
      ng.drawImage(night, Math.floor(cx) - hw, Math.floor(cy) - hh, nc.width, nc.height, 0, 0, nc.width, nc.height);
      const nd = ng.getImageData(0, 0, nc.width, nc.height).data;
      const lum = (x, y) => { const i = (y * nc.width + x) * 4; return (nd[i] * 0.299 + nd[i + 1] * 0.587 + nd[i + 2] * 0.114) / 255; };
      const peaks = [];
      for (let y = 1; y < nc.height - 1; y++) {
        for (let x = 1; x < nc.width - 1; x++) {
          const v = lum(x, y);
          if (v < 0.16) continue;
          let isMax = true;
          for (let dy = -1; dy <= 1 && isMax; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && lum(x + dx, y + dy) > v) { isMax = false; break; }
          if (isMax) peaks.push({ x, y, v });
        }
      }
      peaks.sort((a, b) => b.v - a.v);
      const chosen = [];
      peaks.forEach((p) => { if (chosen.length < 4 && chosen.every((c) => Math.hypot(c.x - p.x, c.y - p.y) > 2.2)) chosen.push(p); });
      chosen.forEach((p) => {
        const plon = lon + ((p.x + Math.floor(cx) - hw + 0.5 - cx) / NW) * 360;
        const plat = lat - ((p.y + Math.floor(cy) - hh + 0.5 - cy) / NH) * 180;
        const eKm = (plon - lon) * 111.32 * cosl;
        const nKm = (plat - lat) * 110.57;
        const dKm = Math.hypot(eKm, nKm);
        const dS = Math.min(9000, 1300 + dKm * 1000 * 0.1);
        const ux = dKm > 0.01 ? eKm / dKm : -1;
        const un = dKm > 0.01 ? nKm / dKm : 0;
        out.centers.push({ x: ux * dS, z: -un * dS, r: 500 + p.v * 1300, v: p.v });
      });
      out.ok = true;
    } catch (e) { out.err = String(e); }
    return out;
  }

  /* ------------------------------------------------------------ mission model */
  function profileKind(opt) {
    const pk = opt.profile && opt.profile.kind;
    if (['orbit', 'suborbital', 'parabolic', 'drop'].includes(pk)) return pk;
    const k = opt.platform && opt.platform.kind;
    if (k === 'suborbital' || k === 'sounding-rocket') return 'suborbital';
    if (k === 'parabolic-flight') return 'parabolic';
    if (k === 'drop-tower') return 'drop';
    return 'orbit';
  }
  function findT(tl, re, lo, hi) {
    const e = tl.find((x) => re.test((x.phase || '') + ' ' + (x.label || '')) && x.t_s > lo && x.t_s < hi);
    return e ? e.t_s : null;
  }
  function buildMission(opt) {
    const kind = profileKind(opt);
    const P = opt.profile || {};
    const tl = (opt.timeline || []).filter((e) => e && isNum(e.t_s)).slice().sort((a, b) => a.t_s - b.t_s);
    const M = { kind, tl, P, keys: [], segs: [], stages: [] };
    const first = tl.length ? tl[0].t_s : 0;
    const lastEv = tl.length ? tl[tl.length - 1].t_s : 0;
    if (kind === 'orbit') {
      const dur = num(P.mission_duration_s, 14 * DAY);
      // no-return rideshare: the payload stays in orbit, so there is no deorbit, reentry or landing to draw
      M.noReturn = (opt.landing && opt.landing.kind === 'none') || (opt.platform && opt.platform.kind === 'orbital-no-return');
      M.T_land = (M.noReturn ? null : findT(tl, /land|splash|touchdown/i, 600, Infinity)) || dur;
      // the visual ascent ends at orbit; later events such as a rideshare deployment keep their own timeline marks
      const ti = findT(tl, /orbit insertion|orbit-insertion|insertion|seco|in orbit/i, 60, M.T_land);
      M.T_ins = clamp(ti && ti <= 1200 ? ti : 540, 120, Math.max(130, M.T_land * 0.5));
      M.T_deorb = findT(tl, /deorbit/i, M.T_ins, M.T_land) || M.T_land - 2400;
      if (M.T_deorb <= M.T_ins + 60) M.T_deorb = M.T_ins + (M.T_land - M.T_ins) * 0.9;
      if (M.noReturn) M.T_deorb = M.T_land;
      M.T_lab = M.noReturn ? M.T_land : Math.max(findT(tl, /lab/i, M.T_land, Infinity) || 0, M.T_land + num(P.time_to_lab_h, 6) * 3600, lastEv);
      const tmin = Math.min(-3600, first);
      const days = (M.T_deorb - M.T_ins) / DAY;
      const L = clamp(10 + days * 1.2, 12, 30);
      const s = { intro: 4, zoom: 13, cross: 11, pad: 21, lift: 31, out: 37.5, asc: 49 };
      s.orbit = s.asc + L;
      s.entry = s.orbit + (M.noReturn ? 4 : 11);
      s.end = s.entry + (M.noReturn ? 5 : 7);
      M.S = s;
      M.keys = M.noReturn
        ? [[0, tmin], [s.zoom, Math.max(tmin + 1, -900)], [s.pad, -10], [s.lift, 0], [s.lift + 8, 24], [s.asc, M.T_ins], [s.orbit, M.T_land], [s.entry, M.T_land + 1], [s.end, M.T_land + 2]]
        : [[0, tmin], [s.zoom, Math.max(tmin + 1, -900)], [s.pad, -10], [s.lift, 0], [s.lift + 8, 24], [s.asc, M.T_ins], [s.orbit, M.T_deorb], [s.entry, M.T_land], [s.end, M.T_lab]];
      M.segs = [['globe', 0, s.cross], ['ground', s.cross, s.out + 1], ['flight', s.out + 1, s.end]];
      M.stages = [[0, 'Overview'], [s.intro, 'Approach'], [s.cross, 'Launch site'], [s.pad, 'Countdown'], [s.lift, 'Liftoff'], [s.out, 'Ascent'], [s.asc, 'In orbit']]
        .concat(M.noReturn ? [[s.orbit, 'Mission ends, payload stays in orbit']] : [[s.orbit, 'Reentry'], [s.entry, 'Landed']]);
    } else if (kind === 'suborbital') {
      const dur = num(P.mission_duration_s, 640);
      M.T_land = findT(tl, /land|touchdown|splash/i, 30, Infinity) || dur;
      M.T_apo = findT(tl, /apogee/i, 10, M.T_land) || M.T_land * 0.38;
      M.T_lab = Math.max(findT(tl, /lab/i, M.T_land, Infinity) || 0, M.T_land + num(P.time_to_lab_h, 4) * 3600, lastEv);
      const tmin = Math.min(-3600, first);
      const s = { intro: 4, zoom: 13, cross: 11, pad: 21, lift: 31, out: 37.5 };
      s.arc = s.lift + 8 + 16;
      s.end = s.arc + 7;
      M.S = s;
      const tg = Math.min(24, M.T_land * 0.08);
      M.keys = [[0, tmin], [s.zoom, Math.max(tmin + 1, -900)], [s.pad, -10], [s.lift, 0], [s.lift + 8, tg], [s.arc, M.T_land], [s.end, M.T_lab]];
      M.segs = [['globe', 0, s.cross], ['ground', s.cross, s.out + 1], ['flight', s.out + 1, s.end]];
      M.stages = [[0, 'Overview'], [s.intro, 'Approach'], [s.cross, 'Launch site'], [s.pad, 'Countdown'], [s.lift, 'Liftoff'], [s.out, 'Flight'], [s.arc, 'Landed']];
    } else if (kind === 'parabolic') {
      const dur = num(P.mission_duration_s, 3 * 3600);
      M.T_land = findT(tl, /landing|touchdown/i, 60, Infinity) || dur;
      M.T_p1 = findT(tl, /first parabola|parabola/i, 0, M.T_land) || M.T_land * 0.16;
      M.T_p2 = (tl.filter((e) => /parabola/i.test(e.phase + ' ' + e.label) && e.t_s < M.T_land).pop() || {}).t_s || M.T_land * 0.79;
      if (M.T_p2 <= M.T_p1 + 600) M.T_p2 = M.T_p1 + Math.max(600, M.T_land * 0.6);
      M.nPar = clamp(Math.round(num(P.microgravity_s, 682) / 22), 1, 120);
      M.T_lab = Math.max(findT(tl, /lab/i, M.T_land, Infinity) || 0, M.T_land + num(P.time_to_lab_h, 2) * 3600, lastEv);
      const tmin = Math.min(-3600, first);
      const s = { intro: 4, zoom: 11, flight: 41 };
      s.end = s.flight + 6;
      M.S = s;
      M.keys = [[0, tmin], [s.zoom, 0], [s.flight, M.T_land], [s.end, M.T_lab]];
      M.segs = [['globe', 0, s.zoom], ['flight', s.zoom, s.end]];
      M.stages = [[0, 'Overview'], [s.intro, 'Approach'], [s.zoom, 'Flight'], [s.flight, 'Landed']];
    } else {
      M.mg = clamp(num(P.microgravity_s, 4.7), 0.5, 30);
      const h = num(P.altitude_km, 0.11) * 1000;
      M.H = h > 15 && h < 2000 ? h : 110;
      M.catapult = M.mg > 6;
      M.T_end = M.mg + 6;
      M.T_lab = Math.max(findT(tl, /lab/i, 0, Infinity) || 0, M.mg + num(P.time_to_lab_h, 1) * 3600, lastEv);
      const tmin = Math.min(-3600, first);
      const s = { intro: 3, zoom: 9, drop: 21 };
      s.end = s.drop + 6;
      M.S = s;
      M.keys = [[0, tmin], [s.zoom, -5], [s.drop, M.T_end], [s.end, M.T_lab]];
      M.segs = [['globe', 0, s.zoom], ['flight', s.zoom, s.end]];
      M.stages = [[0, 'Overview'], [s.intro, 'Approach'], [s.zoom, 'Drop'], [s.drop, 'Recovery']];
    }
    M.end = M.S.end;
    return M;
  }
  function metAt(M, t) {
    const k = M.keys;
    if (t <= k[0][0]) return k[0][1];
    for (let i = 0; i < k.length - 1; i++) if (t <= k[i + 1][0]) return lerp(k[i][1], k[i + 1][1], (t - k[i][0]) / (k[i + 1][0] - k[i][0]));
    return k[k.length - 1][1];
  }
  function storyAt(M, met) {
    const k = M.keys;
    if (met <= k[0][1]) return k[0][0];
    for (let i = 0; i < k.length - 1; i++) if (met <= k[i + 1][1]) return lerp(k[i][0], k[i + 1][0], (met - k[i][1]) / Math.max(1e-9, k[i + 1][1] - k[i][1]));
    return k[k.length - 1][0];
  }
  function phaseAt(M, t, met) {
    let label = null;
    for (let i = 0; i < M.tl.length; i++) if (M.tl[i].t_s <= met + 1e-6) label = M.tl[i].label || M.tl[i].phase;
    if (label) return label;
    let st = M.stages[0][1];
    M.stages.forEach(([a, n]) => { if (t >= a) st = n; });
    return st;
  }

  /* modelled altitude (km) along the profile */
  function ascentAlt(M, m) {
    const k = M.T_ins / 520;
    const s = m / k;
    const A = num(M.P.altitude_km, 400);
    if (s <= 160) return 68 * Math.pow(s / 160, 2.1);
    if (s <= 168) return 68 + (s - 160) * 1.1;
    const u = clamp((s - 168) / 352, 0, 1);
    return 76.8 + (A - 76.8) * (1 - Math.pow(1 - u, 2.2));
  }
  function altAt(M, m) {
    if (m <= 0) return M.kind === 'drop' ? M.H / 1000 * (M.catapult ? 0 : 1) : 0;
    const A = num(M.P.altitude_km, 400);
    if (M.kind === 'orbit') {
      if (m < M.T_ins) return ascentAlt(M, m);
      if (M.noReturn || m < M.T_deorb) return A;
      if (m >= M.T_land) return 0;
      const r = range(m, M.T_deorb, M.T_land);
      if (r < 0.35) return A - (A - 120) * sstep(r / 0.35);
      if (r < 0.75) return 120 - 112 * sstep((r - 0.35) / 0.4);
      return 8 * (1 - (r - 0.75) / 0.25);
    }
    if (M.kind === 'suborbital') {
      const ta = M.T_apo;
      const tc = Math.min(ta * 2 - ta * 0.12, M.T_land * 0.86);
      if (m >= M.T_land) return 0;
      if (m < ta) return A * sstep(m / ta);
      if (m < tc) return 3 + (A - 3) * (1 - Math.pow((m - ta) / (tc - ta), 2));
      return 3 * (1 - (m - tc) / (M.T_land - tc));
    }
    if (M.kind === 'parabolic') {
      const top = clamp(A, 6.5, 12);
      const base = top - 2.5;
      if (m >= M.T_land) return 0;
      if (m < M.T_p1 - 120) return base * sstep(clamp(m / (M.T_p1 - 120), 0, 1));
      if (m > M.T_p2 + 120) return base * (1 - sstep(range(m, M.T_p2 + 120, M.T_land)));
      const n = M.nPar;
      const span = M.T_p2 - M.T_p1;
      const step = n > 1 ? span / (n - 1) : span;
      const i = n > 1 ? Math.round((m - M.T_p1) / step) : 0;
      const c = M.T_p1 + clamp(i, 0, n - 1) * step;
      const x = m - c;
      // pull-up 20 s, 22 s of free fall over the top, pull-out 20 s
      if (Math.abs(x) > 31) return base;
      if (Math.abs(x) <= 11) return top - (top - (base + 1.6)) * Math.pow(x / 11, 2) * 1.0 + 0;
      return base + 1.6 * (1 - sstep((Math.abs(x) - 11) / 20));
    }
    // drop tower: height of the capsule above the deceleration unit, km
    const g = 9.81e-3;
    if (M.catapult) {
      if (m < M.mg) { const v0 = (9.81 * M.mg) / 2; return Math.max(0, (v0 * m - 0.5 * 9.81 * m * m) / 1000); }
      return 0;
    }
    if (m < M.mg) return Math.max(0, M.H / 1000 - 0.5 * g * m * m);
    return 0;
  }
  function velAt(M, m) {
    const A = num(M.P.altitude_km, 400);
    if (M.kind === 'orbit') {
      if (M.noReturn && m >= M.T_ins) return Math.sqrt(MU / (RE + A));
      if (m <= 0 || m >= M.T_land) return 0;
      if (m < M.T_ins) {
        const k = M.T_ins / 520;
        const s = m / k;
        const vo = Math.sqrt(MU / (RE + A));
        return s <= 160 ? 2.2 * Math.pow(s / 160, 1.9) : s < 168 ? 2.2 : 2.2 + (vo - 2.2) * Math.pow(clamp((s - 168) / 352, 0, 1), 1.35);
      }
      if (m < M.T_deorb) return Math.sqrt(MU / (RE + A));
      const r = range(m, M.T_deorb, M.T_land);
      const vo = Math.sqrt(MU / (RE + A));
      if (r < 0.35) return vo + 0.06 * r;
      if (r < 0.75) return 0.06 + (vo - 0.06) * Math.pow(1 - (r - 0.35) / 0.4, 1.7);
      return 0.007;
    }
    const d = M.kind === 'drop' ? 0.02 : 0.5;
    const vz = Math.abs(altAt(M, m + d) - altAt(M, m - d)) / (2 * d);
    if (M.kind === 'parabolic') {
      if (m <= 0 || m >= M.T_land) return 0;
      const vh = 0.22 * sstep(clamp(m / 120, 0, 1)) * (1 - sstep(range(m, M.T_land - 120, M.T_land)));
      return Math.hypot(vh, vz);
    }
    if (M.kind === 'suborbital' && m > 0 && m < M.T_land) {
      const vh = 0.03 * (1 - range(m, M.T_apo * 2, M.T_land));
      return Math.hypot(vh, vz);
    }
    return vz;
  }

  /* ------------------------------------------------------------- formatting */
  const pad2 = (n) => String(Math.floor(n)).padStart(2, '0');
  const hms = (s) => { s = Math.max(0, s); return pad2(s / 3600) + ':' + pad2((s % 3600) / 60) + ':' + pad2(s % 60); };
  function metText(M, m) {
    if (M.kind === 'drop' && Math.abs(m) < 60) return (m < 0 ? 'T−' : 'T+') + Math.abs(m).toFixed(1) + ' s';
    const sign = m < 0 ? 'T−' : 'T+';
    const a = Math.abs(m);
    if (a >= DAY) return sign + Math.floor(a / DAY) + ' d ' + hms(a % DAY).slice(0, 5);
    return sign + hms(a);
  }
  function altText(km) {
    if (km >= 100) return Math.round(km) + ' km';
    if (km >= 1) return km.toFixed(1) + ' km';
    return Math.round(km * 1000) + ' m';
  }
  function velText(kms) {
    if (kms >= 1) return kms.toFixed(2) + ' km/s';
    return Math.round(kms * 1000) + ' m/s';
  }
  function utcText(ms) {
    const d = new Date(ms);
    const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()];
    return d.getUTCDate() + ' ' + mon + ' ' + d.getUTCFullYear() + ', ' + pad2(d.getUTCHours()) + ':' + pad2(d.getUTCMinutes()) + ' UTC';
  }

  /* ================================================================== START */
  loadOption().then(async (data) => {
    const opt = data.option;
    if (!opt.launch || !isNum(opt.launch.lat) || !isNum(opt.launch.lon)) throw new Error('This option has no launch coordinates to show.');
    const geo = await sampleGeo(opt.launch.lat, opt.launch.lon);
    start(opt, data, geo);
  }).catch((err) => {
    $('tripSub').textContent = '';
    showMsg(planId || isDemo ? 'This trip could not load' : 'Pick an option first', err && err.message ? err.message : String(err));
    document.querySelector('.timeline').hidden = true;
    $('hud').hidden = true;
  });

  function start(opt, data, geo) {
    const M = buildMission(opt);
    window.__trip = { M, geo, opt };
    const launch = opt.launch;
    const landing = opt.landing && isNum(opt.landing.lat) && isNum(opt.landing.lon) ? opt.landing : { name: launch.site_name, lat: launch.lat, lon: launch.lon, kind: 'same-site' };
    const t0ms = (() => { const v = Date.parse(launch.window_start); return isFinite(v) ? v : Date.now(); })();
    const P = M.P;
    const KIND = M.kind;
    const ROCKET = KIND === 'orbit' || KIND === 'suborbital';
    const pkind = (opt.platform && opt.platform.kind) || '';

    /* ---------- text ---------- */
    $('tripTitle').textContent = (opt.platform && opt.platform.name) || 'Flight option';
    // Drop words the city repeats from the site name ("..., Cape Canaveral" + "Cape Canaveral, Florida").
    const cityParts = String(launch.city || '').split(',').map((x) => x.trim()).filter(Boolean);
    const siteName = String(launch.site_name || '').split(',').map((x) => x.trim()).filter((x) => x && !cityParts.includes(x)).join(', ');
    const where = [siteName, cityParts.join(', ')].filter(Boolean).join(', ');
    const prec = launch.net_precision && !/second|minute|hour/i.test(launch.net_precision) ? String(launch.net_precision).toLowerCase().replace(/^quarter \d$/, 'quarter').replace(/^year half \d$/, 'half year') : null;
    const est = launch.date_source === 'cadence-estimate' ? ' (estimated date)' : launch.date_source === 'on-demand' ? ' (on demand)'
      : launch.date_source === 'launch-library-2' ? ' (Launch Library 2' + (prec ? ', date known to the ' + prec : '') + ')' : '';
    const verb = KIND === 'drop' ? 'Drop at ' : KIND === 'parabolic' ? 'Flight from ' : (launch.vehicle ? launch.vehicle + ' from ' : 'Launch from ');
    $('tripSub').textContent = verb + where + (launch.mission ? ', on ' + launch.mission : '') + '. Window opens ' + utcText(t0ms) + est + '.' + (data.demo ? ' Demo option with sample values, not a computed plan.' : '');
    document.title = $('tripTitle').textContent + ', trip render';
    // Title line for the matches flow: provider, vehicle and mission.
    if (planId && !data.demo) {
      fetch('/api/plan/' + encodeURIComponent(planId) + '/matches', { headers: { accept: 'application/json' } })
        .then((r) => (r.ok ? r.json() : null)).catch(() => null).then((mm) => {
          const m = mm && (mm.matches || []).find((x) => x.option_id === opt.id);
          const first = opt.platform && Array.isArray(opt.platform.providers) && opt.platform.providers[0];
          const provider = (m && m.ride && m.ride.provider && m.ride.provider.name) || (first ? String(first).replace(/\s*\(.*\)\s*$/, '') : '');
          const parts = [provider, launch.vehicle, launch.mission].filter(Boolean);
          if (parts.length) { $('tripTitle').textContent = parts.join(', '); document.title = parts.join(', ') + ', trip'; }
        });
    }
    $('siteCity').textContent = launch.city || launch.site_name || 'Launch site';
    $('siteName').textContent = launch.city ? launch.site_name || '' : '';
    $('landTitle').textContent = KIND === 'parabolic' || landing.kind === 'airfield' ? 'Landing' : landing.kind === 'ocean' ? 'Splashdown' : 'Landing';
    $('landName').textContent = landing.name || '';

    /* ---------- conditions readout ---------- */
    const C = opt.conditions || {};
    const lw = C.launch_weather || {};
    if (lw.mode === 'not-applicable' || !isNum(lw.go_probability)) { $('hWx').textContent = 'Not applicable'; }
    else { $('hWx').textContent = Math.round(lw.go_probability * 100) + '% go' + (lw.mode ? ', ' + lw.mode : ''); if (lw.go_probability < 0.6) $('hWx').classList.add('warn'); }
    $('hWorst').textContent = lw.worst_factor || (lw.mode === 'not-applicable' ? 'Not applicable' : 'None flagged');
    const sw = C.space_weather || {};
    $('hKp').textContent = isNum(sw.kp_expected) ? sw.kp_expected.toFixed(1) + (sw.risk ? ', ' + sw.risk + ' risk' : '') : 'Not applicable';
    if (sw.risk === 'high') $('hKp').classList.add('warn');
    const oe = C.orbital_env;
    $('hDose').textContent = oe && isNum(oe.dose_mgy_per_day) ? oe.dose_mgy_per_day.toFixed(2) + ' mGy' : 'Not applicable';
    $('hFoot').textContent = data.demo ? 'Demo values. Altitude and velocity are modelled for the render.' : 'Conditions from the plan. Altitude and velocity are modelled for the render.';

    /* ---------- full conditions panel: every environment variable we have ---------- */
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
    const sci = (g) => {
      if (!isNum(g)) return null;
      if (g >= 0.01) return g.toFixed(2).replace(/\.?0+$/, '') + ' g';
      const e = Math.floor(Math.log10(g));
      const m = g / Math.pow(10, e);
      const sup = String(e).replace('-', '⁻').replace(/\d/g, (d) => SUP[d]);
      return (Math.abs(m - 1) < 0.05 ? '' : m.toFixed(1).replace(/\.0$/, '') + '×') + '10' + sup + ' g';
    };
    const fmtDur = (s) => (s >= DAY ? (s / DAY).toFixed(s >= 10 * DAY ? 0 : 1).replace(/\.0$/, '') + ' days' : s >= 3600 ? (s / 3600).toFixed(1).replace(/\.0$/, '') + ' h' : s >= 60 ? Math.round(s / 60) + ' min' : Math.round(s) + ' s');
    const n1 = (v, u, d = 1) => (isNum(v) ? (+v).toFixed(d).replace(/\.0+$/, '') + (u ? ' ' + u : '') : null);
    const row = (k, v) => (v === null || v === undefined || v === '' ? '' : '<div><dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd></div>');
    const sect = (title, rows, src, open) => (rows.join('') ? '<details' + (open ? ' open' : '') + '><summary>' + esc(title) + '</summary><dl>' + rows.join('') + '</dl>' + (src ? '<p class="src">' + esc(src) + '</p>' : '') + '</details>' : '');
    const PRO = opt.profile || {};
    const MET = opt.metrics || {};
    const lwv = lw.values || {};
    const panel = [];
    if (lw.mode && lw.mode !== 'not-applicable') {
      panel.push(sect('Launch site weather', [
        row('Go probability', isNum(lw.go_probability) ? Math.round(lw.go_probability * 100) + '%' : null),
        row('Main risk', lw.worst_factor || 'None flagged'),
        row('Temperature', n1(lwv.temp_c, '°C')),
        row('Wind', n1(lwv.wind_speed_kt, 'kt', 0)),
        row('Gusts', n1(lwv.wind_gust_kt, 'kt', 0)),
        row('Upper winds, 250 hPa', n1(lwv.upper_wind_kt, 'kt', 0)),
        row('Cloud cover', n1(lwv.cloud_mean_pct, '%', 0)),
        row('Low cloud', n1(lwv.cloud_low_pct, '%', 0)),
        row('Rain chance', n1(lwv.precip_prob_pct, '%', 0)),
        row('Rain', n1(lwv.precip_mm, 'mm')),
        row('Storm energy (CAPE)', n1(lwv.cape_jkg, 'J/kg', 0)),
        row('Based on', lw.mode === 'forecast' ? 'Forecast for the window' : lw.mode === 'climatology' ? 'Climatology' + (lw.days_evaluated ? ', ' + lw.days_evaluated + ' days' : '') : lw.mode),
      ], (lw.source_name || 'Open-Meteo') + (lw.sample ? ', saved sample' : ''), true));
    }
    panel.push(sect('Space weather at launch', [
      row('Kp expected', n1(sw.kp_expected, '', 1)),
      row('Ap expected', n1(sw.ap_expected, '', 0)),
      row('Solar flux F10.7', n1(sw.f107, 'sfu', 0)),
      row('Risk', sw.risk),
      row('Based on', sw.mode ? String(sw.mode).replace(/-/g, ' ') : null),
    ], 'NOAA SWPC', true));
    panel.push('<div id="swNow"></div>');
    if (oe) {
      panel.push(sect('Orbit environment', [
        row('Altitude', n1(PRO.altitude_km, 'km', 0)),
        row('Inclination', n1(PRO.inclination_deg, '°', 1)),
        row('One orbit', n1(PRO.period_min, 'min', 1)),
        row('Orbits per day', n1(oe.orbits_per_day, '', 1)),
        row('Microgravity', PRO.residual_range || sci(PRO.residual_g)),
        row('Air density', isNum(oe.density_kg_m3) ? oe.density_kg_m3.toExponential(1) + ' kg/m³' : null),
        row('Drag on the craft', sci(oe.drag_residual_g)),
        row('Radiation dose', n1(oe.dose_mgy_per_day, 'mGy/day', 2)),
        row('South Atlantic Anomaly passes', n1(oe.saa_crossings_per_day, 'per day', 0)),
        row('Time in shadow', isNum(oe.eclipse_fraction) ? Math.round(oe.eclipse_fraction * 100) + '% of each orbit' : null),
        row('Sunlight per orbit', n1(oe.sunlit_min_per_orbit, 'min', 0)),
        row('Outside temperature', isNum(oe.thermal_min_c) && isNum(oe.thermal_max_c) ? oe.thermal_min_c + ' to ' + oe.thermal_max_c + ' °C' : null),
      ], 'Physics model (DATA_SOURCES.md) with solar activity from NOAA', false));
    }
    panel.push(sect('Loads at the sample', [
      row('Peak launch load', n1(MET.peak_launch_g, 'g', 1)),
      row('Peak reentry load', n1(MET.peak_reentry_g, 'g', 1)),
      row('Vibration', n1(MET.vibration_grms, 'grms', 1)),
      row('Total radiation dose', n1(MET.dose_total_mgy, 'mGy', 1)),
      row('Thermal cycles', n1(MET.thermal_cycles, '', 0)),
      row('Microgravity time', isNum(PRO.microgravity_s) ? fmtDur(PRO.microgravity_s) : null),
      row('Time to your lab', n1(PRO.time_to_lab_h, 'h after landing', 0)),
    ], 'Estimates from the planning engine', false));
    const checks = Array.isArray(opt.checks) ? opt.checks : [];
    if (checks.length) {
      const rq = checks.map((c) => '<div class="req"><dt><span class="dot ' + esc(c.status) + '"></span>' + esc(c.label) + '</dt><dd>' + esc(c.value) + '<small>need ' + esc(c.limit) + '</small></dd></div>').join('');
      panel.push('<details><summary>Your requirements, ' + checks.filter((c) => c.status === 'pass').length + ' of ' + checks.length + ' met</summary><dl>' + rq + '</dl></details>');
    }
    $('hudMore').innerHTML = panel.join('');
    fetch('/api/conditions/now', { headers: { accept: 'application/json' } }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((d) => {
      const el = document.getElementById('swNow');
      if (!d || !el) return;
      el.outerHTML = sect('Space weather now', [
        row('Kp now', n1(d.kp_now, '', 1)), row('Kp max, last 24 h', n1(d.kp_max_24h, '', 1)),
        row('Solar wind', n1(d.solar_wind_kms, 'km/s', 0)), row('Magnetic field Bz', n1(d.bz_nt, 'nT', 0)),
        row('Protons ≥10 MeV', n1(d.proton_10mev_pfu, 'pfu', 2)), row('X-ray class', d.xray_class),
        row('Solar flux F10.7', n1(d.f107_now, 'sfu', 0)),
      ], 'NOAA SWPC, ' + (d.sample ? 'saved sample' : 'live') + (d.fetched_at ? ', ' + new Date(d.fetched_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''), false);
    });

    /* ---------- live readout and story captions ---------- */
    const hudNow = $('hudNow');
    const peakL = num(MET.peak_launch_g, 4);
    const peakR = num(MET.peak_reentry_g, 6);
    const resid = num(PRO.residual_g, 1e-4);
    const doseDay = oe && isNum(oe.dose_mgy_per_day) ? oe.dose_mgy_per_day : null;
    const periodMin = num(PRO.period_min, 92);
    const sunFrac = oe && isNum(oe.eclipse_fraction) ? 1 - oe.eclipse_fraction : 0.62;
    let lastNow = '';
    function updateNow(t, met) {
      const rows = [];
      if (KIND === 'orbit') {
        const land = M.T_land || M.T_deorb + 2400;
        let acc;
        if (met < 0) acc = '1 g, on the ground';
        else if (met < M.T_ins) { const x = met / M.T_ins; acc = (1 + (peakL - 1) * Math.sin(Math.min(1, x * 1.15) * Math.PI / 2) * (x > 0.86 ? 0.35 : 1)).toFixed(1) + ' g'; }
        else if (met < M.T_deorb) acc = sci(resid) + ', microgravity';
        else if (met < land) { const x = (met - M.T_deorb) / Math.max(1, land - M.T_deorb); acc = Math.max(0.01, peakR * Math.exp(-Math.pow((x - 0.55) / 0.12, 2))).toFixed(1) + ' g'; }
        else acc = '1 g, back on Earth';
        rows.push(['Acceleration', acc]);
        if (met >= M.T_ins && met < M.T_deorb) {
          const ph = (((met - M.T_ins) / 60) % periodMin) / periodMin;
          rows.push(['Sunlight', ph < sunFrac ? 'In sunlight' : "In Earth's shadow"]);
          if (oe && isNum(oe.thermal_min_c)) rows.push(['Outside', (ph < sunFrac ? oe.thermal_max_c : oe.thermal_min_c) + ' °C']);
          if (doseDay !== null) rows.push(['Dose so far', (doseDay * (met - M.T_ins) / DAY).toFixed(1) + ' mGy']);
        } else if (met >= M.T_deorb && doseDay !== null) {
          rows.push(['Dose so far', (doseDay * (M.T_deorb - M.T_ins) / DAY).toFixed(1) + ' mGy']);
        }
      } else if (met < 0) rows.push(['Acceleration', '1 g, on the ground']);
      const html = rows.map(([k, v]) => '<div><dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd></div>').join('');
      if (html !== lastNow) { lastNow = html; hudNow.innerHTML = html; hudNow.hidden = !html; }
    }
    const capBox = $('storyCap');
    const siteTxt = launch.city || launch.site_name || 'the launch site';
    const landTxt = landing.name || 'the landing site';
    const g1 = (v) => (isNum(v) ? (+v).toFixed(1).replace(/\.0$/, '') : '?');
    const TL = M.tl.slice().sort((a, b) => a.t_s - b.t_s);
    function capFor(e) {
      if (!e) return { t: 'Your experiment, start to finish', p: 'From ' + siteTxt + ' to ' + landTxt + '. Scroll to follow each stage and the conditions your sample sees.' };
      const s = (e.phase + ' ' + e.label).toLowerCase();
      if (/integrat|handover|cartridge/.test(s)) return { t: e.label, p: 'The sample is sealed in its cartridge and handed over at ' + siteTxt + '.' };
      if (/liftoff|takeoff|release/.test(s)) return { t: 'Liftoff', p: (launch.vehicle ? launch.vehicle + ' leaves ' : 'Launch from ') + siteTxt + '. Launch weather ' + (isNum(lw.go_probability) ? Math.round(lw.go_probability * 100) + '% go' : 'not applicable') + (lw.worst_factor ? ', main risk ' + lw.worst_factor : '') + '. Peak load at the sample about ' + g1(MET.peak_launch_g) + ' g.' };
      if (/max-q|max q/.test(s)) return { t: 'Max-Q', p: 'Highest aerodynamic pressure. Vibration at the sample about ' + g1(MET.vibration_grms) + ' grms.' };
      if (/meco|separation/.test(s)) return { t: e.label, p: 'The first stage separates and the upper stage keeps climbing.' };
      if (/insertion|in orbit|seco|deploy/.test(s)) return { t: e.label, p: 'In orbit at ' + g1(PRO.altitude_km) + ' km and ' + g1(PRO.inclination_deg) + '°, one orbit every ' + g1(PRO.period_min) + ' minutes.' };
      if (/experiment.?start|starts/.test(s)) return { t: e.label, p: 'Microgravity about ' + (sci(resid) || 'n/a') + '. Radiation about ' + (doseDay !== null ? doseDay.toFixed(2) + ' mGy a day' : 'n/a') + (oe && isNum(oe.saa_crossings_per_day) ? ', with ' + oe.saa_crossings_per_day + ' South Atlantic Anomaly passes a day.' : '.') };
      if (/experiment.?end|ends/.test(s)) return { t: e.label, p: 'The run is over. Total dose about ' + g1(MET.dose_total_mgy) + ' mGy.' };
      if (/deorbit/.test(s)) return { t: 'Deorbit burn', p: 'The capsule slows down and starts its fall back to Earth.' };
      if (/entry|heating/.test(s)) return { t: e.label, p: 'Reentry. Peak deceleration at the sample about ' + g1(MET.peak_reentry_g) + ' g.' };
      if (/parachute|chute/.test(s)) return { t: e.label, p: 'Parachutes open over ' + landTxt + '.' };
      if (/lab/.test(s)) return { t: e.label, p: 'The sample is back in your lab about ' + g1(PRO.time_to_lab_h) + ' hours after landing, with its full flight record.' };
      if (/land|splash|touchdown|runway/.test(s)) return { t: e.label, p: 'Down at ' + landTxt + '.' };
      return { t: e.label || e.phase, p: '' };
    }
    let lastCap = null;
    let capTimer = 0;
    function updateCaption(t, met) {
      let e = null;
      if (t >= num(M.S && M.S.zoom, 0)) for (const x of TL) { if (x.t_s <= met + 0.5) e = x; else break; }
      const key = e ? e.t_s + '|' + e.label : 'intro';
      if (key === lastCap) return;
      lastCap = key;
      const c = capFor(e);
      capBox.classList.add('fade');
      clearTimeout(capTimer);
      capTimer = setTimeout(() => {
        $('capK').textContent = e ? metText(M, e.t_s) : '';
        $('capT').textContent = c.t;
        $('capP').textContent = c.p;
        capBox.classList.remove('fade');
      }, 160);
    }

    /* ---------- geometry on the globe ---------- */
    const Ls = latLon(launch.lat, launch.lon);
    const { east: EAST, north: NORTH } = frameAt(Ls);
    let Ld = latLon(landing.lat, landing.lon);
    const sameSite = angDist(launch.lat, launch.lon, landing.lat, landing.lon) < 0.0006;
    // launch azimuth from the inclination; when inclination < |lat| the lowest reachable is |lat|
    const absLat = Math.abs(launch.lat);
    let incl = num(P.inclination_deg, KIND === 'orbit' ? Math.max(51.6, absLat) : absLat);
    if (incl < absLat) incl = absLat;
    const sinAz = clamp(Math.cos(incl * DEG) / Math.max(1e-6, Math.cos(launch.lat * DEG)), -1, 1);
    const az1 = Math.asin(sinAz);
    const az2 = Math.PI - az1;
    const angDiff = (a, b) => Math.abs(((((a - b) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI);
    let AZ;
    if (KIND === 'orbit') {
      if (geo.coastal) AZ = angDiff(az1, geo.oceanBearing) <= angDiff(az2, geo.oceanBearing) + 0.17 ? az1 : az2;
      else AZ = incl < 90 ? az1 : az2;
    } else if (!sameSite) {
      // suborbital: fly toward the landing point
      const toL = Ld.clone().sub(Ls.clone().multiplyScalar(Ld.dot(Ls)));
      AZ = Math.atan2(toL.dot(EAST), toL.dot(NORTH));
    } else AZ = geo.coastal ? geo.oceanBearing : Math.PI / 2;
    const DIRT = EAST.clone().multiplyScalar(Math.sin(AZ)).addScaledVector(NORTH, Math.cos(AZ)).normalize();
    const RN = new T.Vector3().crossVectors(Ls, DIRT).normalize(); // orbit normal

    const altKm = num(P.altitude_km, KIND === 'orbit' ? 400 : 100);
    let EXAG = 1;
    if (KIND === 'orbit') EXAG = Math.max(1, Math.min(3, 0.085 / (altKm / RE)));
    else if (KIND === 'suborbital') EXAG = Math.max(1, Math.min(8, 0.055 / (altKm / RE)));
    const RO = 1 + (altKm / RE) * EXAG;
    const radiusAt = (km) => 1 + (km / RE) * EXAG;

    /* ============================================================ GLOBE SCENE */
    let DPR = Math.min(window.devicePixelRatio || 1, SMALL0 ? 1.5 : 2);
    const gR = new T.WebGLRenderer({ canvas: $('globe'), antialias: true, powerPreference: 'high-performance' });
    gR.setPixelRatio(DPR);
    gR.setClearColor(0x03050b, 1);
    gR.outputEncoding = T.sRGBEncoding;
    gR.toneMapping = T.ACESFilmicToneMapping;
    gR.toneMappingExposure = 1.15;
    gR.autoClear = false;
    const gScene = new T.Scene();
    const gCam = new T.PerspectiveCamera(34, 1, 0.002, 160);
    const aniso = gR.capabilities.getMaxAnisotropy();
    const texLoader = new T.TextureLoader();
    const loadTex = (k) => { const t = texLoader.load(window.OA_TEX[k]); t.anisotropy = aniso; return t; };

    const sun = subsolarVec(0);
    function subsolarVec(met) { const s = subsolar(t0ms + met * 1000); return latLon(s.lat, s.lon); }

    const NOISE_GLSL = [
      'float hash2(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }',
      'float vn2(vec2 p){ vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);',
      ' return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x), mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x), u.y); }',
    ].join('\n');
    const cloudTex = loadTex('clouds');
    const earthMat = new T.ShaderMaterial({
      uniforms: {
        dayMap: { value: loadTex('day') }, nightMap: { value: loadTex('night') }, cloudMap: { value: cloudTex },
        sunDir: { value: sun }, detail: { value: 0 }, cloudShift: { value: 0 }, minimal: { value: 0 }, cloudAmt: { value: 1 },
      },
      extensions: { derivatives: true },
      vertexShader: [
        'varying vec2 vUv; varying vec3 vN; varying vec3 vW;',
        'void main(){ vUv = uv; vN = normalize(mat3(modelMatrix) * normal);',
        ' vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      ].join('\n'),
      fragmentShader: [
        'uniform sampler2D dayMap; uniform sampler2D nightMap; uniform sampler2D cloudMap;',
        'uniform vec3 sunDir; uniform float detail; uniform float cloudShift; uniform float minimal; uniform float cloudAmt;',
        'varying vec2 vUv; varying vec3 vN; varying vec3 vW;',
        NOISE_GLSL,
        'void main(){',
        ' vec3 n0 = normalize(vN); vec3 s = normalize(sunDir);',
        ' vec3 east = normalize(cross(vec3(0.0, 1.0, 0.0), n0) + vec3(1e-5, 0.0, 0.0)); vec3 north = cross(n0, east);',
        ' float d0 = dot(n0, s);',
        ' float dayAmt = smoothstep(-0.12, 0.22, d0);',
        ' vec3 day = texture2D(dayMap, vUv).rgb; vec3 night = texture2D(nightMap, vUv).rgb;',
        ' vec3 v = normalize(cameraPosition - vW);',
        ' float ocean = smoothstep(0.03, 0.12, day.b - max(day.r, day.g) * 0.92);',
        ' vec3 h = normalize(s + v); float fw = pow(1.0 - max(dot(n0, v), 0.0), 5.0);',
        ' float sp = pow(max(dot(n0, h), 0.0), 220.0) * ocean * (0.5 + 1.5 * fw);',
        ' float cosLat = max(length(n0.xz), 0.2);',
        ' vec2 sT = vec2(dot(s, east), dot(s, north)) / max(d0, 0.18);',
        ' vec2 shUv = vUv + sT * 0.006 * vec2(0.159 / cosLat, 0.318) + vec2(cloudShift, 0.0);',
        ' vec4 cs = texture2D(cloudMap, shUv); float cloudShadow = 1.0 - 0.5 * cs.a * dot(cs.rgb, vec3(0.3333)) * dayAmt * cloudAmt;',
        ' vec3 lit = day * (0.035 + 1.12 * max(d0, 0.0)) * cloudShadow + vec3(1.0, 0.94, 0.84) * sp * dayAmt;',
        ' float lum = dot(night, vec3(0.299, 0.587, 0.114));',
        ' vec3 city = vec3(1.0, 0.76, 0.46) * pow(smoothstep(0.06, 0.85, lum), 1.25) * 2.6 * (1.0 - ocean * 0.8);',
        ' if (detail > 0.0) { float nn = vn2(vUv * vec2(9000.0, 4500.0)) * 0.55 + vn2(vUv * vec2(36000.0, 18000.0)) * 0.45;',
        '  city *= mix(1.0, 0.2 + smoothstep(0.42, 0.92, nn) * 2.6, detail); }',
        ' vec3 col = mix(city + day * 0.018, lit, dayAmt);',
        ' col += vec3(1.0, 0.45, 0.2) * exp(-pow(d0 * 16.0, 2.0)) * 0.035;',
        ' float fres = pow(1.0 - max(dot(n0, v), 0.0), 2.6);',
        ' col = mix(col, vec3(0.42, 0.62, 1.0) * (0.16 + 0.9 * max(d0 + 0.25, 0.0)), fres * 0.6);',
        ' if (minimal > 0.0) {',
        '  float g = dot(day, vec3(0.299, 0.587, 0.114));',
        '  vec3 dayMin = mix(vec3(g), day, 0.25) * vec3(0.66, 0.72, 0.86) * (0.08 + 0.62 * sqrt(max(d0, 0.0)));',
        '  vec3 nightMin = vec3(0.012, 0.016, 0.03) + vec3(0.03, 0.035, 0.05) * (1.0 - ocean) + vec3(1.0, 0.8, 0.55) * pow(smoothstep(0.06, 0.9, lum), 1.2) * 1.1 * (1.0 - ocean * 0.8);',
        '  vec3 cm = mix(nightMin, dayMin, dayAmt);',
        '  float lat = (vUv.y - 0.5) * 180.0; float lon = vUv.x * 360.0;',
        '  float dLat = abs(fract(lat / 15.0 + 0.5) - 0.5) * 15.0; float dLon = abs(fract(lon / 15.0 + 0.5) - 0.5) * 15.0;',
        '  float wLat = fwidth(lat) * 1.1; float wLon = fwidth(lon) * 1.1;',
        '  float grid = max(1.0 - smoothstep(0.0, wLat, dLat), (1.0 - smoothstep(0.0, wLon, dLon)) * step(abs(lat), 75.1));',
        '  cm += vec3(0.55, 0.65, 1.0) * grid * 0.12;',
        '  cm = mix(cm, vec3(0.2, 0.28, 0.5) * 0.35, fres * 0.55);',
        '  col = mix(col, cm, minimal);',
        ' }',
        ' gl_FragColor = vec4(col, 1.0);',
        '}',
      ].join('\n'),
    });
    const earthMesh = new T.Mesh(new T.SphereGeometry(1, 192, 128), earthMat);
    gScene.add(earthMesh);
    const cloudMat = new T.ShaderMaterial({
      uniforms: { map: { value: cloudTex }, sunDir: { value: sun }, opacity: { value: 0.88 }, detail: { value: 0 } },
      transparent: true, depthWrite: false,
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
    gScene.add(clouds);
    const atmoMat = new T.ShaderMaterial({
      uniforms: { sunDir: { value: sun }, alpha: { value: 1 } },
      side: T.BackSide, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      vertexShader: 'varying vec3 vNv; varying vec3 vNw; void main(){ vNv = normalize(normalMatrix * normal); vNw = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: [
        'uniform vec3 sunDir; uniform float alpha; varying vec3 vNv; varying vec3 vNw;',
        'void main(){ float i = pow(clamp(0.68 - dot(vNv, vec3(0.0, 0.0, 1.0)), 0.0, 1.0), 4.0);',
        ' float side = 0.22 + 0.78 * smoothstep(-0.35, 0.6, dot(vNw, normalize(sunDir)));',
        ' gl_FragColor = vec4(vec3(0.36, 0.6, 1.0) * i * 2.4 * side * alpha, 1.0); }',
      ].join('\n'),
    });
    const atmo = new T.Mesh(new T.SphereGeometry(1.045, 96, 64), atmoMat);
    gScene.add(atmo);
    (function buildStars() {
      const n = SMALL0 ? 1600 : 3200;
      const pos = new Float32Array(n * 3);
      const col = new Float32Array(n * 3);
      let sd = 99;
      const r = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
      for (let i = 0; i < n; i++) {
        const u = r() * 2 - 1;
        const th = r() * Math.PI * 2;
        const rr = 70 + r() * 20;
        const s = Math.sqrt(1 - u * u);
        pos[i * 3] = rr * s * Math.cos(th); pos[i * 3 + 1] = rr * u; pos[i * 3 + 2] = rr * s * Math.sin(th);
        const b = 0.35 + Math.pow(r(), 3) * 0.9;
        const tint = r();
        col[i * 3] = b * (tint < 0.15 ? 0.8 : 1); col[i * 3 + 1] = b * 0.95; col[i * 3 + 2] = b * (tint > 0.85 ? 0.8 : 1);
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.BufferAttribute(pos, 3));
      g.setAttribute('color', new T.BufferAttribute(col, 3));
      gScene.add(new T.Points(g, new T.PointsMaterial({ size: 2.1, sizeAttenuation: false, map: OM.DOT_TEX, vertexColors: true, transparent: true, depthWrite: false, toneMapped: false })));
    })();

    /* ---------- trajectory (minimal mode) ---------- */
    const FLIGHT = 0xa4b8ff;
    const GROUND = 0xd6b47c;
    function makeLine(pts, color, opacity) {
      const g = new T.BufferGeometry().setFromPoints(pts);
      const l = new T.Line(g, new T.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false }));
      l.userData.n = pts.length;
      l.userData.base = opacity;
      l.visible = false;
      l.renderOrder = 2;
      gScene.add(l);
      return l;
    }
    function sprite(color, scale) {
      const s = new T.Sprite(new T.SpriteMaterial({ map: OM.DOT_TEX, color, transparent: true, depthWrite: false, depthTest: true, sizeAttenuation: false, toneMapped: false }));
      s.scale.set(scale, scale, 1);
      s.visible = false;
      s.renderOrder = 3;
      gScene.add(s);
      return s;
    }
    const tA = new T.Vector3();
    const tB = new T.Vector3();
    const tC = new T.Vector3();
    const ringDir = (th, out) => out.copy(Ls).multiplyScalar(Math.cos(th)).addScaledVector(DIRT, Math.sin(th));
    const TH_INS = 0.3;
    let pathPos = null; // (met, out) -> globe position of the craft
    let lines = [];
    let thDeorb = 0;
    let craftVisTheta = null;
    let entryStart = null;
    let D0 = null;
    if (KIND === 'orbit') {
      const thL = Math.atan2(Ld.dot(DIRT), Ld.dot(Ls));
      thDeorb = thL - 1.15;
      while (thDeorb < TH_INS + 0.4) thDeorb += Math.PI * 2;
      const ascentPoint = (s, out) => {
        const r = 1.0 + (RO - 1.0) * (1 - Math.pow(1 - s, 2.4));
        return ringDir(TH_INS * Math.pow(s, 1.35), out).multiplyScalar(r);
      };
      const ringPoint = (th, out) => ringDir(th, out).multiplyScalar(RO);
      D0 = ringDir(thDeorb, new T.Vector3());
      const span = thL - thDeorb + (thL < thDeorb ? Math.PI * 2 : 0);
      const entryPoint = (s, out) => {
        ringDir(thDeorb + s * span, tC);
        slerpDir(tC, Ld, Math.pow(s, 1.6), out);
        const h = s < 0.55 ? 1 - 0.85 * sstep(s / 0.55) : 0.15 * (1 - sstep((s - 0.55) / 0.45));
        return out.multiplyScalar(1 + (RO - 1) * h);
      };
      // craft angle on the ring is a smooth time-lapse; the counter shows the real orbit count
      const sOrbA = M.S.asc;
      const sOrbB = M.S.orbit;
      const revs = Math.max(1, Math.round((sOrbB - sOrbA) / 4.5));
      const omega = (thDeorb + revs * Math.PI * 2 - TH_INS) / (sOrbB - sOrbA);
      craftVisTheta = (t) => TH_INS + omega * (t - sOrbA);
      pathPos = (met, t, out) => {
        if (met < M.T_ins) return ascentPoint(clamp(met / M.T_ins, 0, 1), out);
        if (M.noReturn || met < M.T_deorb) return ringPoint(craftVisTheta(t), out);
        return entryPoint(clamp((met - M.T_deorb) / (M.T_land - M.T_deorb), 0, 1), out);
      };
      const N = 200;
      lines = {
        asc: makeLine(Array.from({ length: N }, (_, i) => ascentPoint(i / (N - 1), new T.Vector3())), FLIGHT, 0.95),
        ring: makeLine(Array.from({ length: 361 }, (_, i) => ringPoint((i / 360) * Math.PI * 2, new T.Vector3())), FLIGHT, 0.4),
        ent: makeLine(Array.from({ length: N }, (_, i) => entryPoint(i / (N - 1), new T.Vector3())), FLIGHT, 0.95),
      };
      entryStart = ringPoint(thDeorb, new T.Vector3());
    } else if (KIND === 'suborbital') {
      const Lend = sameSite ? slerpDir(Ls, Ls.clone().addScaledVector(DIRT, 0.01).normalize(), 1, new T.Vector3()) : Ld.clone();
      if (sameSite) Ld = Lend.clone();
      const arc = (met, out) => {
        const u = clamp(met / M.T_land, 0, 1);
        slerpDir(Ls, Lend, Math.pow(u, 0.85), out);
        return out.multiplyScalar(radiusAt(altAt(M, met)));
      };
      pathPos = (met, t, out) => arc(met, out);
      const N = 220;
      lines = { arc: makeLine(Array.from({ length: N }, (_, i) => arc((i / (N - 1)) * M.T_land, new T.Vector3())), FLIGHT, 0.95) };
    } else if (KIND === 'parabolic') {
      // schematic racetrack over the sea or open country near the airfield
      const bearing = geo.coastal ? geo.oceanBearing : -2.2;
      const fwd = EAST.clone().multiplyScalar(Math.sin(bearing)).addScaledVector(NORTH, Math.cos(bearing)).normalize();
      const side = new T.Vector3().crossVectors(Ls, fwd).normalize();
      const at = (a, b, out) => out.copy(Ls).addScaledVector(fwd, a).addScaledVector(side, b).normalize().multiplyScalar(1.0016);
      const outLen = 0.028;
      const legLen = 0.03;
      const w = 0.006;
      const pts = [];
      const route = [];
      for (let i = 0; i <= 30; i++) route.push([outLen * (i / 30), 0]);
      for (let i = 0; i <= 120; i++) {
        const th = (i / 120) * Math.PI * 2;
        route.push([outLen + legLen / 2 + Math.cos(th + Math.PI) * legLen / 2 * 1.0 + 0, Math.sin(th) * w]);
      }
      for (let i = 0; i <= 30; i++) route.push([outLen * (1 - i / 30), -0.002 * Math.sin((i / 30) * Math.PI)]);
      route.forEach(([a, b]) => pts.push(at(a, b, new T.Vector3())));
      const segLen = [0];
      for (let i = 1; i < pts.length; i++) segLen.push(segLen[i - 1] + pts[i].distanceTo(pts[i - 1]));
      const total = segLen[segLen.length - 1];
      const at1 = segLen[30] / total;
      const at2 = segLen[151] / total;
      const pathFrac = (met) => {
        if (met <= M.T_p1 - 300) return at1 * range(met, 0, M.T_p1 - 300);
        if (met <= M.T_p2 + 300) { const k = range(met, M.T_p1 - 300, M.T_p2 + 300); return at1 + (at2 - at1) * ((k * 3) % 1) * (k >= 1 ? 0 : 1) + (k >= 1 ? at2 - at1 : 0); }
        return at2 + (1 - at2) * range(met, M.T_p2 + 300, M.T_land);
      };
      pathPos = (met, t, out) => {
        const f = clamp(pathFrac(met), 0, 1) * total;
        let i = 1;
        while (i < segLen.length - 1 && segLen[i] < f) i++;
        const k = (f - segLen[i - 1]) / Math.max(1e-9, segLen[i] - segLen[i - 1]);
        return out.copy(pts[i - 1]).lerp(pts[i], clamp(k, 0, 1));
      };
      lines = { track: makeLine(pts, FLIGHT, 0.9) };
      M.trackCenter = at(outLen * 0.75, 0, new T.Vector3()).normalize();
    } else {
      pathPos = (met, t, out) => out.copy(Ls).multiplyScalar(1.0005);
      lines = {};
    }
    const launchDot = sprite(FLIGHT, 0.016);
    launchDot.position.copy(Ls).multiplyScalar(1.0015);
    const landDot = sprite(GROUND, 0.016);
    landDot.position.copy(Ld).multiplyScalar(1.0015);
    const craftDot = sprite(0xffffff, 0.013);
    const craftHalo = sprite(FLIGHT, 0.04);
    craftHalo.material.opacity = 0.35;

    /* ---------- spacecraft inset (rendered into a corner of the globe canvas) ---------- */
    const insetScene = new T.Scene();
    const insetCam = new T.PerspectiveCamera(30, 240 / 170, 0.1, 200);
    let craftModel = null;
    if (KIND === 'orbit') {
      craftModel = OM.buildSpacecraft(pkind === 'iss' ? 'iss' : pkind === 'orbital-no-return' ? 'orbital-no-return' : 'orbital-return');
      insetScene.add(craftModel);
      insetScene.environment = OM.buildEnv(gR, 'space');
      const key = new T.DirectionalLight(0xfff6ea, 3.0);
      key.position.set(-6, 5, 7);
      insetScene.add(key);
      insetScene.add(new T.HemisphereLight(0x0a0d14, 0x4d6fa5, 0.9));
      insetCam.position.set(9.5, 4.2, 9.5);
      insetCam.lookAt(0, 0, -1.2);
    }

    /* ============================================================ GROUND SCENE */
    let ground = null;
    if (ROCKET) ground = buildGround();

    function buildGround() {
      const canvas = $('ground');
      const rR = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
      rR.setPixelRatio(DPR);
      rR.setClearColor(0x05070d, 1);
      rR.outputEncoding = T.sRGBEncoding;
      rR.toneMapping = T.ACESFilmicToneMapping;
      rR.toneMappingExposure = 1.05;
      rR.shadowMap.enabled = true;
      rR.shadowMap.type = T.PCFSoftShadowMap;
      const sc = new T.Scene();
      const cam = new T.PerspectiveCamera(42, 1, 0.5, 40000);

      // local frame at the pad: x east, y up, z south
      const toLocal = (v, out) => out.set(v.dot(EAST), v.dot(Ls), -v.dot(NORTH));
      const sunL = toLocal(subsolarVec(0), new T.Vector3()).normalize();
      const daylight0 = sstep(range(sunL.y, -0.1, 0.12));
      const DAYMODE = daylight0 > 0.5;
      const dir = new T.Vector3(Math.sin(AZ), 0, -Math.cos(AZ));
      const side = new T.Vector3(-dir.z, 0, dir.x);
      const rot = (x, y, z) => new T.Vector3().addScaledVector(dir, x).addScaledVector(UP, y).addScaledVector(side, z);
      const oceanDir = new T.Vector2(Math.sin(geo.oceanBearing), -Math.cos(geo.oceanBearing));
      const hasOcean = geo.coastal ? 1 : 0;
      const coastFn = (x, z) => {
        if (!hasOcean) return -1e9;
        const along = -oceanDir.y * x + oceanDir.x * z;
        return x * oceanDir.x + z * oceanDir.y - (geo.coastDist + 60 * Math.sin(along * 0.0021) + 25 * Math.sin(along * 0.0057 + 1.3) + 12 * Math.sin(along * 0.013));
      };
      const centers = geo.centers.filter((c) => coastFn(c.x, c.z) < -150).slice(0, 4);
      // launch facilities: a dim cluster on the landward side of the pad
      const landward = hasOcean ? new T.Vector2(-oceanDir.x, -oceanDir.y) : new T.Vector2(-dir.x, -dir.z);
      centers.push({ x: landward.x * 1500 + side.x * 400, z: landward.y * 1500 + side.z * 400, r: 420, v: 0.25, facility: true });
      while (centers.length < 5) centers.push({ x: 1e6, z: 1e6, r: 1, v: 0 });

      const skyMat = new T.ShaderMaterial({
        uniforms: { space: { value: 0 }, daylight: { value: daylight0 }, sunDir: { value: sunL } },
        side: T.BackSide, depthWrite: false,
        vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: [
          'uniform float space; uniform float daylight; uniform vec3 sunDir; varying vec3 vDir;',
          'void main(){ float h = vDir.y; float hp = max(h, 0.0);',
          ' vec3 nz = vec3(0.010, 0.016, 0.036); vec3 nh = vec3(0.07, 0.10, 0.19);',
          ' vec3 night = mix(nh, nz, pow(hp, 0.42));',
          ' vec3 dz = vec3(0.16, 0.32, 0.62); vec3 dh = vec3(0.62, 0.72, 0.84);',
          ' vec3 dayc = mix(dh, dz, pow(hp, 0.5));',
          ' vec3 flat_ = normalize(vec3(vDir.x, 0.0001, vDir.z)); vec3 sflat = normalize(vec3(sunDir.x, 0.0001, sunDir.z));',
          ' float toward = pow(max(dot(flat_, sflat), 0.0), 2.5) * exp(-hp * 6.0);',
          ' float twi = (1.0 - abs(sunDir.y) * 4.0); twi = clamp(twi, 0.0, 1.0);',
          ' vec3 col = mix(night, dayc, daylight);',
          ' col += vec3(0.9, 0.48, 0.24) * toward * twi * 0.7;',
          ' float sd = max(dot(vDir, normalize(sunDir)), 0.0); col += vec3(1.0, 0.95, 0.85) * (pow(sd, 900.0) * 3.0 + pow(sd, 18.0) * 0.25) * daylight;',
          ' col = mix(col, vec3(0.0), space * 0.94);',
          ' gl_FragColor = vec4(col, 1.0); }',
        ].join('\n'),
      });
      sc.add(new T.Mesh(new T.SphereGeometry(20000, 48, 24), skyMat));
      const starsMat = new T.PointsMaterial({ size: 1.8, sizeAttenuation: false, map: OM.DOT_TEX, color: 0xffffff, transparent: true, depthWrite: false, opacity: 0.4, toneMapped: false });
      (function () {
        const n = SMALL0 ? 700 : 1400;
        const pos = new Float32Array(n * 3);
        let sd = 7;
        const r = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
        for (let i = 0; i < n; i++) {
          const y = 0.08 + r() * 0.92;
          const th = r() * Math.PI * 2;
          const s = Math.sqrt(1 - y * y);
          pos[i * 3] = 18000 * s * Math.cos(th); pos[i * 3 + 1] = 18000 * y; pos[i * 3 + 2] = 18000 * s * Math.sin(th);
        }
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.BufferAttribute(pos, 3));
        sc.add(new T.Points(g, starsMat));
      })();

      const MOON = new T.Vector3(-0.6, 0.3, 0.74).normalize();
      const groundMat = new T.ShaderMaterial({
        uniforms: {
          time: { value: 0 }, lightDir: { value: DAYMODE ? sunL : MOON }, daylight: { value: daylight0 },
          oceanDir: { value: oceanDir }, coastDist: { value: geo.coastDist }, hasOcean: { value: hasOcean },
          centers: { value: centers.map((c) => new T.Vector3(c.x, c.z, c.r)) },
        },
        vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: [
          'uniform float time; uniform vec3 lightDir; uniform float daylight; uniform vec2 oceanDir; uniform float coastDist; uniform float hasOcean; uniform vec3 centers[5]; varying vec3 vW;',
          NOISE_GLSL,
          'void main(){',
          ' vec2 p = vW.xz; float along = -oceanDir.y * p.x + oceanDir.x * p.y;',
          ' float s = hasOcean > 0.5 ? dot(p, oceanDir) - (coastDist + 60.0 * sin(along * 0.0021) + 25.0 * sin(along * 0.0057 + 1.3) + 12.0 * sin(along * 0.013)) : -1e9;',
          ' vec3 toCam = cameraPosition - vW; float dist = length(toCam); vec3 v = toCam / dist; vec3 col;',
          ' vec3 L = normalize(lightDir);',
          ' if (s > 0.0) {',
          '  vec2 q = p * 0.11; float t = time * 0.7; float fade = clamp(1.0 - dist / 950.0, 0.0, 1.0);',
          '  float nx = 0.05 * sin(q.x * 1.7 + t) + 0.035 * sin(q.x * 3.1 + q.y * 1.3 - t * 1.3) + 0.025 * sin((q.x + q.y) * 5.3 + t * 2.0) + 0.02 * sin((q.x * 2.0 - q.y) * 9.7 - t * 2.6);',
          '  float nz = 0.05 * sin(q.y * 1.9 - t * 0.8) + 0.035 * sin(q.y * 2.7 - q.x * 1.1 + t) + 0.025 * sin((q.y - q.x) * 4.7 - t * 1.7) + 0.02 * sin((q.y * 2.0 + q.x) * 8.9 + t * 2.2);',
          '  vec3 n = normalize(vec3(nx * fade, 1.0, nz * fade)); vec3 r = reflect(-v, n);',
          '  float glint = pow(max(dot(r, L), 0.0), mix(70.0, 380.0, fade)) * mix(0.3, 1.0, smoothstep(40.0, 420.0, dist));',
          '  float fres = pow(1.0 - max(v.y, 0.0), 4.0);',
          '  vec3 nightC = mix(vec3(0.018, 0.03, 0.06), vec3(0.06, 0.09, 0.17), fres) + vec3(0.85, 0.9, 1.0) * glint * 1.1;',
          '  vec3 dayC = mix(vec3(0.05, 0.13, 0.22), vec3(0.42, 0.55, 0.72), fres) + vec3(1.0, 0.95, 0.85) * glint * 2.2;',
          '  col = mix(nightC, dayC, daylight) + vec3(0.06, 0.08, 0.11) * exp(-s / 7.0) * (1.0 + daylight * 3.0);',
          ' } else {',
          '  float glow = 0.0;',
          '  for (int i = 0; i < 5; i++) { vec2 d = p - centers[i].xy; glow += exp(-dot(d, d) / (centers[i].z * centers[i].z)); }',
          '  float n1 = vn2(p * 0.0035) * 0.6 + vn2(p * 0.018) * 0.3 + vn2(p * 0.09) * 0.1;',
          '  vec3 nightC = vec3(0.016, 0.018, 0.022) + vec3(0.12, 0.065, 0.032) * glow * 0.55;',
          '  vec3 dayC = mix(vec3(0.17, 0.16, 0.12), vec3(0.13, 0.16, 0.10), smoothstep(0.35, 0.7, n1)) * (0.45 + 0.75 * max(L.y, 0.0));',
          '  dayC = mix(dayC, vec3(0.30, 0.29, 0.26), clamp(glow, 0.0, 1.0) * 0.5);',
          '  if (s > -40.0) dayC = mix(dayC, vec3(0.42, 0.38, 0.30), 0.7);',
          '  col = mix(nightC, dayC, daylight);',
          ' }',
          ' float haze = 1.0 - exp(-dist * 0.00016);',
          ' col = mix(col, mix(vec3(0.05, 0.075, 0.14), vec3(0.62, 0.70, 0.82), daylight), haze * 0.85);',
          ' gl_FragColor = vec4(col, 1.0);',
          '}',
        ].join('\n'),
      });
      const gm = new T.Mesh(new T.PlaneGeometry(40000, 40000, 1, 1), groundMat);
      gm.rotation.x = -Math.PI / 2;
      sc.add(gm);

      // city lights: points scattered on a street grid around the real glow centres
      const pointVS = [
        'attribute float aSize; attribute vec3 aColor; uniform float pxScale; uniform float time; uniform float fade; varying vec3 vC; varying float vA;',
        'void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = -mv.z;',
        ' float fl = 0.86 + 0.14 * sin(time * 2.3 + position.x * 0.13 + position.z * 0.07);',
        ' vC = aColor * fl; vA = clamp(1.0 - d / 19000.0, 0.0, 1.0) * fade;',
        ' gl_PointSize = clamp(aSize * pxScale / d, 1.2, 9.0); gl_Position = projectionMatrix * mv; }',
      ].join('\n');
      const pointFS = 'varying vec3 vC; varying float vA; void main(){ float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, r) * vA; gl_FragColor = vec4(vC * a, a); }';
      const cityMat = new T.ShaderMaterial({ uniforms: { pxScale: { value: 900 }, time: { value: 0 }, fade: { value: 1 - 0.85 * daylight0 } }, vertexShader: pointVS, fragmentShader: pointFS, transparent: true, depthWrite: false, blending: T.AdditiveBlending });
      (function buildCity() {
        let sd = 4242;
        const r = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
        const N = SMALL0 ? 16000 : 34000;
        const pos = [];
        const col = [];
        const siz = [];
        const real = centers.filter((c) => c.v > 0);
        const density = (x, z) => { let d = 0.012; real.forEach((c) => { const dx = x - c.x; const dz = z - c.z; d += Math.min(1, c.v * 2.4) * Math.exp(-(dx * dx + dz * dz) / (c.r * c.r)); }); return Math.min(1, d); };
        const add = (x, z, c, b, s) => { pos.push(x, 0.6, z); col.push(c[0] * b, c[1] * b, c[2] * b); siz.push(s); };
        const SODIUM = [1.0, 0.7, 0.4];
        const WHITE = [0.95, 0.9, 0.82];
        const BLUE = [0.62, 0.76, 1.0];
        let tries = 0;
        const ext = 11000;
        while (siz.length < N && tries < N * 30) {
          tries++;
          let x = (r() * 2 - 1) * ext;
          let z = (r() * 2 - 1) * ext;
          if (r() < 0.5) x = Math.round(x / 42) * 42 + (r() - 0.5) * 3; else z = Math.round(z / 42) * 42 + (r() - 0.5) * 3;
          if (coastFn(x, z) > -22) continue;
          if (Math.hypot(x, z) < 160) continue;
          if (r() > density(x, z)) continue;
          const w = r();
          add(x, z, w < 0.72 ? SODIUM : w < 0.95 ? WHITE : BLUE, 0.55 + r() * 0.65, 6 + r() * 6);
        }
        const nodes = real.map((c) => [c.x, c.z]);
        const roads = nodes.map((n) => [[0, 0], n]);
        for (let i = 1; i < nodes.length; i++) roads.push([nodes[i - 1], nodes[i]]);
        roads.forEach(([a, b]) => {
          for (let i = 0; i < 260; i++) {
            const t = i / 259;
            const x = lerp(a[0], b[0], t) + (r() - 0.5) * 6;
            const z = lerp(a[1], b[1], t) + (r() - 0.5) * 6;
            if (coastFn(x, z) > -20 || Math.hypot(x, z) < 120) continue;
            add(x, z, WHITE, 0.9 + r() * 0.4, 7);
          }
        });
        for (let i = 0; i < 160; i++) {
          const a = r() * Math.PI * 2;
          const rr = 80 + r() * 260;
          const x = Math.cos(a) * rr;
          const z = Math.sin(a) * rr;
          if (coastFn(x, z) > -10) continue;
          add(x, z, WHITE, 1.2, 8);
        }
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3));
        g.setAttribute('aColor', new T.BufferAttribute(new Float32Array(col), 3));
        g.setAttribute('aSize', new T.BufferAttribute(new Float32Array(siz), 1));
        const pts = new T.Points(g, cityMat);
        pts.frustumCulled = false;
        sc.add(pts);
      })();

      sc.environment = OM.buildEnv(rR, DAYMODE ? 'day' : 'night');
      const hemi = DAYMODE ? new T.HemisphereLight(0xa9c2e6, 0x5b5242, 0.9) : new T.HemisphereLight(0x2a3c66, 0x050608, 0.55);
      sc.add(hemi);
      const keyLight = new T.DirectionalLight(DAYMODE ? 0xfff2e0 : 0x8fa3d6, DAYMODE ? 2.6 * clamp(sunL.y * 3 + 0.3, 0.35, 1) : 0.6);
      keyLight.position.copy(DAYMODE ? sunL : MOON).multiplyScalar(400);
      sc.add(keyLight);
      sc.add(keyLight.target);

      // pad, rocket
      const preset = OM.presetFor(launch.vehicle, pkind);
      const rocket = OM.buildRocket(preset);
      const RI = rocket.userData;
      const H = RI.height;
      const k = clamp(H / 70, 0.3, 1);
      const padGroup = OM.buildPad(RI);
      sc.add(padGroup);
      const mastSpread = padGroup.userData.spread;
      if (DAYMODE) {
        keyLight.castShadow = true;
        keyLight.shadow.mapSize.set(2048, 2048);
        const ext2 = Math.max(60, H * 1.3);
        Object.assign(keyLight.shadow.camera, { left: -ext2, right: ext2, top: ext2, bottom: -ext2, near: 10, far: 1000 });
        keyLight.shadow.bias = -0.0004;
        keyLight.shadow.normalBias = 0.03;
        padGroup.userData.glows.forEach((gl) => { gl.material.opacity = 0.25; });
        padGroup.userData.lampMat.emissive.multiplyScalar(0.3);
      }
      [[-60, 40, 70], [55, 30, -60]].forEach(([x, y, z]) => {
        const s = new T.SpotLight(0xffe2b8, DAYMODE ? 0.6 : 2.4, 0, 0.42, 0.65);
        s.position.set(x * k * 1.3, y * Math.max(0.5, k), z * k * 1.3);
        s.target.position.set(0, H * 0.5, 0);
        if (!DAYMODE) {
          s.castShadow = true;
          s.shadow.mapSize.set(SMALL0 ? 1024 : 2048, SMALL0 ? 1024 : 2048);
          s.shadow.camera.near = 10 * k;
          s.shadow.camera.far = 300;
          s.shadow.bias = -0.0003;
          s.shadow.normalBias = 0.03;
        }
        sc.add(s);
        sc.add(s.target);
      });

      // camera: keyed shots generalised from the landing page, rotated so the rocket climbs across the frame
      const a0 = Math.atan2(dir.z, dir.x);
      const cyl = (a, r, y) => new T.Vector3(Math.cos(a0 + a) * r, y, Math.sin(a0 + a) * r);
      const kd = (H * 2.1 + 10) / 150; // camera distance scale from the vehicle height
      const camNearA = 2.25;
      const cn = cyl(camNearA, 1, 0).normalize();
      rocket.rotation.y = Math.atan2(cn.x, cn.z);
      // turn the pad so the floodlight masts stand at 45 degrees either side of the camera line, tower to one side
      padGroup.rotation.y = rocket.rotation.y;
      const yaw = rocket.quaternion.clone();
      const PADY = 3;
      rocket.position.set(0, PADY, 0);
      sc.add(rocket);
      const S = M.S;
      const R_KEYS = [
        [S.cross, rot(-630, 2900, 2300), rot(-830, 0, -300)],
        [S.cross + 5, rot(-310, 900, 1000), rot(-150, 0, 0)],
        [S.pad, cyl(2.09, 320 * kd + 40, 140 * kd + 12), new T.Vector3(0, PADY + H * 0.45, 0)],
        [S.pad + 4, cyl(2.5, 150 * kd, 46 * kd + 4), new T.Vector3(0, PADY + H * 0.54, 0)],
        [S.pad + 7.5, cyl(2.32, 134 * kd, 18 * kd + 4), new T.Vector3(0, PADY + H * 0.54, 0)],
        [S.lift, cyl(camNearA, 150 * kd, 8 * kd + 4.5), new T.Vector3(0, PADY + H * 0.57, 0)],
      ];
      const LIFT_NEAR = R_KEYS[R_KEYS.length - 1][1].clone();
      const LIFT_FAR = rot(-420, 70, 930);

      // flight path in the local frame: climbs and pitches downrange
      const vertical = KIND === 'suborbital';
      const sounding = preset === 'sounding';
      const T_G = Math.max(1, metAt(M, S.lift + 8));
      const rocketPath = (u, out) => {
        const up = 1300 * u * u;
        const down = vertical ? (sounding ? up * 0.09 : 25 * u * u * u) : 700 * u * u * u;
        return out.set(0, PADY + up, 0).addScaledVector(dir, down);
      };
      const TRAIL_SEG = 140;
      const trailPts = [];
      for (let i = 0; i <= TRAIL_SEG; i++) trailPts.push(rocketPath(i / TRAIL_SEG, new T.Vector3()));
      const ARC_N = 400;
      const arcLen = new Float32Array(ARC_N + 1);
      (function () { const a = rocketPath(0, new T.Vector3()); const b = new T.Vector3(); for (let i = 1; i <= ARC_N; i++) { rocketPath(i / ARC_N, b); arcLen[i] = arcLen[i - 1] + a.distanceTo(b); a.copy(b); } })();
      const arcFrac = (u) => { const f = clamp(u, 0, 1) * ARC_N; const i = Math.min(ARC_N - 1, Math.floor(f)); return lerp(arcLen[i], arcLen[i + 1], f - i) / arcLen[ARC_N]; };
      const plumeR = RI.plume;
      const trailGeo = new T.TubeGeometry(new T.CatmullRomCurve3(trailPts), TRAIL_SEG, Math.max(0.5, plumeR * 0.7), 6, false);
      const trailMat = new T.ShaderMaterial({
        uniforms: { head: { value: 0 }, daylight: { value: daylight0 } }, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
        vertexShader: 'varying float vS; void main(){ vS = uv.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: [
          'uniform float head; uniform float daylight; varying float vS;',
          'void main(){ float k = smoothstep(head - 0.45, head, vS);',
          ' vec3 col = mix(vec3(0.9, 0.38, 0.14), vec3(1.0, 0.9, 0.7), pow(k, 3.0));',
          ' gl_FragColor = vec4(col * k * mix(0.85, 0.5, daylight), k); }',
        ].join('\n'),
      });
      const trail = new T.Mesh(trailGeo, trailMat);
      trail.frustumCulled = false;
      trailGeo.setDrawRange(0, 0);
      sc.add(trail);

      const flameMat = new T.ShaderMaterial({
        uniforms: { time: { value: 0 }, power: { value: 0 } }, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: [
          'uniform float time; uniform float power; varying vec2 vUv;',
          'void main(){ float k = pow(1.0 - vUv.y, 1.25); float fl = 0.8 + 0.2 * sin(time * 55.0 + vUv.y * 30.0);',
          ' vec3 col = mix(vec3(1.0, 0.5, 0.16), vec3(1.0, 0.95, 0.82), pow(k, 2.0));',
          ' gl_FragColor = vec4(col * k * fl * power, k * power); }',
        ].join('\n'),
      });
      const fs = plumeR / 2.1;
      const flame = new T.Mesh(new T.ConeGeometry(2.1 * fs, 34 * fs, 28, 1, true), flameMat);
      flame.rotation.x = Math.PI;
      flame.position.y = RI.nozzleY - 17 * fs;
      flame.visible = false;
      rocket.add(flame);
      const flameLight = new T.PointLight(0xff9a4a, 0, 160 * Math.max(0.4, k), 2);
      flameLight.position.y = RI.nozzleY - 6 * fs;
      rocket.add(flameLight);
      const engineGlow = new T.Sprite(new T.SpriteMaterial({ map: OM.GLOW_TEX, color: 0xffd6a8, blending: T.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, toneMapped: false }));
      engineGlow.position.y = RI.nozzleY - 6 * fs;
      engineGlow.scale.set(34 * fs, 34 * fs, 1);
      rocket.add(engineGlow);

      function particleSystem(n, frag, blending) {
        const geo2 = new T.BufferGeometry();
        const pos = new Float32Array(n * 3);
        const life = new Float32Array(n).fill(1);
        const size = new Float32Array(n);
        geo2.setAttribute('position', new T.BufferAttribute(pos, 3));
        geo2.setAttribute('aLife', new T.BufferAttribute(life, 1));
        geo2.setAttribute('aSize', new T.BufferAttribute(size, 1));
        const mat = new T.ShaderMaterial({
          uniforms: { pxScale: { value: 900 } }, transparent: true, depthWrite: false, blending,
          vertexShader: [
            'attribute float aLife; attribute float aSize; uniform float pxScale; varying float vLife;',
            'void main(){ vLife = aLife; vec4 mv = modelViewMatrix * vec4(position, 1.0);',
            ' gl_PointSize = aLife >= 1.0 ? 0.0 : clamp(aSize * (1.0 + aLife * 3.0) * pxScale / -mv.z, 0.0, 220.0);',
            ' gl_Position = projectionMatrix * mv; }',
          ].join('\n'),
          fragmentShader: frag,
        });
        const pts = new T.Points(geo2, mat);
        pts.frustumCulled = false;
        sc.add(pts);
        return { n, pos, life, size, vel: new Float32Array(n * 3), geo: geo2, mat, pts, maxLife: new Float32Array(n).fill(1) };
      }
      const LOW = SMALL0 || REDUCE;
      const exhaust = particleSystem(LOW ? 700 : 1800, [
        'varying float vLife;',
        'void main(){ if (vLife >= 1.0) discard; float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, r) * (1.0 - vLife);',
        ' vec3 hot = vec3(1.0, 0.96, 0.85); vec3 mid = vec3(1.0, 0.6, 0.24); vec3 cool = vec3(0.55, 0.2, 0.08);',
        ' vec3 col = vLife < 0.25 ? mix(hot, mid, vLife / 0.25) : mix(mid, cool, (vLife - 0.25) / 0.75);',
        ' gl_FragColor = vec4(col * a, a); }',
      ].join('\n'), T.AdditiveBlending);
      const smoke = particleSystem(LOW ? 220 : 520, [
        'uniform float daylight; varying float vLife;',
        'void main(){ if (vLife >= 1.0) discard; float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.05, r) * (1.0 - vLife) * 0.5;',
        ' vec3 col = mix(vec3(0.62, 0.5, 0.42), vec3(0.15, 0.16, 0.19), smoothstep(0.0, 0.45, vLife));',
        ' gl_FragColor = vec4(col, a); }',
      ].join('\n'), T.NormalBlending);
      const vapor = particleSystem(LOW ? 120 : 300, [
        'varying float vLife;',
        'void main(){ if (vLife >= 1.0) discard; float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.05, r) * (1.0 - vLife) * 0.34;',
        ' gl_FragColor = vec4(vec3(0.86, 0.89, 0.94), a); }',
      ].join('\n'), T.NormalBlending);
      if (DAYMODE) {
        // daylight smoke reads lighter
        smoke.mat.fragmentShader = smoke.mat.fragmentShader.replace('vec3(0.15, 0.16, 0.19)', 'vec3(0.62, 0.62, 0.6)').replace('vec3(0.62, 0.5, 0.42)', 'vec3(0.9, 0.82, 0.72)');
      }
      let seedP = 1;
      const pr = () => { seedP = (seedP * 16807) % 2147483647; return (seedP - 1) / 2147483646; };
      function stepParticles(ps, dt, o) {
        let spawn = o.rate * dt;
        const damp = Math.pow(o.damp, dt * 60);
        for (let i = 0; i < ps.n; i++) {
          const i3 = i * 3;
          if (ps.life[i] < 1) {
            ps.life[i] = Math.min(1, ps.life[i] + dt / ps.maxLife[i]);
            ps.vel[i3 + 1] += o.gravity * dt;
            ps.pos[i3] += ps.vel[i3] * dt; ps.pos[i3 + 1] += ps.vel[i3 + 1] * dt; ps.pos[i3 + 2] += ps.vel[i3 + 2] * dt;
            ps.vel[i3] *= damp; ps.vel[i3 + 1] *= damp; ps.vel[i3 + 2] *= damp;
            if (ps.pos[i3 + 1] < o.floor) {
              ps.pos[i3 + 1] = o.floor;
              if (o.kill) ps.life[i] = 1; else { ps.vel[i3 + 1] = Math.abs(ps.vel[i3 + 1]) * 0.05; ps.vel[i3] *= 1.6; ps.vel[i3 + 2] *= 1.6; }
            }
          } else if (spawn > 0 && (spawn >= 1 || pr() < spawn)) {
            spawn -= 1;
            o.emit(ps, i, i3);
          }
        }
        ps.geo.attributes.position.needsUpdate = true;
        ps.geo.attributes.aLife.needsUpdate = true;
        ps.geo.attributes.aSize.needsUpdate = true;
      }
      function clearParticles(ps) { ps.life.fill(1); ps.geo.attributes.aLife.needsUpdate = true; }
      const engineWorld = new T.Vector3();
      const downWorld = new T.Vector3();
      const exOpts = {
        rate: 0, damp: 0.985, gravity: 0, floor: PADY + 0.5, kill: false,
        emit(ps, i, i3) {
          ps.life[i] = pr() * 0.08;
          ps.maxLife[i] = 0.75 + pr() * 0.35;
          const speed = (115 + pr() * 60) * Math.max(0.45, fs);
          ps.vel[i3] = (downWorld.x + (pr() - 0.5) * 0.24) * speed;
          ps.vel[i3 + 1] = downWorld.y * speed;
          ps.vel[i3 + 2] = (downWorld.z + (pr() - 0.5) * 0.24) * speed;
          ps.pos[i3] = engineWorld.x + (pr() - 0.5) * 2.6 * fs; ps.pos[i3 + 1] = engineWorld.y; ps.pos[i3 + 2] = engineWorld.z + (pr() - 0.5) * 2.6 * fs;
          ps.size[i] = (3.0 + pr() * 2.6) * Math.max(0.4, fs);
        },
      };
      const smOpts = {
        rate: 0, damp: 0.992, gravity: 1.6, floor: 2, kill: false,
        emit(ps, i, i3) {
          ps.life[i] = 0;
          ps.maxLife[i] = 4.5 + pr() * 3;
          const a = pr() * Math.PI * 2;
          const sp = (14 + pr() * 26) * Math.max(0.5, k);
          ps.vel[i3] = Math.cos(a) * sp; ps.vel[i3 + 1] = 2 + pr() * 6; ps.vel[i3 + 2] = Math.sin(a) * sp;
          ps.pos[i3] = (pr() - 0.5) * 10 * k; ps.pos[i3 + 1] = 4; ps.pos[i3 + 2] = (pr() - 0.5) * 10 * k;
          ps.size[i] = (12 + pr() * 14) * Math.max(0.45, k);
        },
      };
      const ventWorld = new T.Vector3();
      const vents = RI.vents || [];
      const vpOpts = {
        rate: 0, damp: 0.985, gravity: -1.4, floor: PADY + 0.5, kill: true,
        emit(ps, i, i3) {
          if (!vents.length) { ps.life[i] = 1; return; }
          ps.life[i] = 0;
          ps.maxLife[i] = 2.4 + pr() * 1.8;
          const v = vents[pr() < 0.6 ? 0 : vents.length - 1];
          ventWorld.copy(v);
          rocket.localToWorld(ventWorld);
          const outDir = tA.set(v.x, 0, v.z).normalize().applyQuaternion(rocket.quaternion);
          const o = (1.8 + pr() * 2.4) * Math.max(0.4, k);
          ps.vel[i3] = outDir.x * o + (pr() - 0.5); ps.vel[i3 + 1] = -1.2 + pr() * 1.6; ps.vel[i3 + 2] = outDir.z * o + (pr() - 0.5);
          ps.pos[i3] = ventWorld.x; ps.pos[i3 + 1] = ventWorld.y; ps.pos[i3 + 2] = ventWorld.z;
          ps.size[i] = (1.4 + pr() * 1.2) * Math.max(0.5, k);
        },
      };
      const padRing = new T.Mesh(new T.RingGeometry(mastSpread * 1.2, mastSpread * 1.28, 72), new T.MeshBasicMaterial({ color: FLIGHT, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, toneMapped: false }));
      padRing.rotation.x = -Math.PI / 2;
      padRing.position.set(0, PADY + 0.4, 0);
      sc.add(padRing);
      const qTilt = new T.Quaternion();
      const tiltAxis = new T.Vector3().crossVectors(UP, dir).normalize();
      const rocketTop = new T.Vector3();
      let lastU = -1;

      function update(t, met, dt, time) {
        groundMat.uniforms.time.value = time;
        cityMat.uniforms.time.value = time;
        const sl = toLocal(subsolarVec(Math.max(0, met)), tB).normalize();
        const dl = sstep(range(sl.y, -0.1, 0.12));
        skyMat.uniforms.sunDir.value.copy(sl);
        skyMat.uniforms.daylight.value = dl;
        groundMat.uniforms.daylight.value = dl;
        trailMat.uniforms.daylight.value = dl;
        cityMat.uniforms.fade.value = 1 - 0.85 * dl;

        const u = clamp(met / T_G, 0, 1);
        rocketPath(u, rocket.position);
        const pitch = Math.atan2(vertical ? (sounding ? 0.09 : 0.02) : 2100 * u * u, 2600 * u + 1e-6);
        qTilt.setFromAxisAngle(tiltAxis, met > 0 ? pitch : 0);
        rocket.quaternion.copy(qTilt).multiply(yaw);
        const arcS = arcFrac(u);
        trailGeo.setDrawRange(0, Math.floor(arcS * TRAIL_SEG) * 36);
        trailMat.uniforms.head.value = arcS;
        trail.visible = u > 0.002;
        const ign = met >= -3 && met < T_G * 1.5;
        const thrust = ign ? (met < 0 ? range(met, -3, 0) * 0.8 : 1) : 0;
        flame.visible = thrust > 0;
        flameMat.uniforms.power.value = thrust;
        flameMat.uniforms.time.value = time;
        flame.scale.set(1, 0.9 + 0.12 * Math.sin(time * 37) + 0.25 * u, 1);
        flameLight.intensity = thrust * 3.2;
        engineGlow.material.opacity = thrust * range(u, 0.02, 0.25);
        engineWorld.set(0, RI.nozzleY + 0.4, 0);
        rocket.localToWorld(engineWorld);
        downWorld.set(0, -1, 0).applyQuaternion(rocket.quaternion);
        if (Math.abs(u - lastU) > 0.2) { clearParticles(exhaust); clearParticles(smoke); }
        lastU = u;
        exOpts.rate = thrust * (LOW ? 700 : 1700);
        smOpts.rate = thrust > 0 && rocket.position.y < 170 ? 95 : 0;
        stepParticles(exhaust, dt, exOpts);
        stepParticles(smoke, dt, smOpts);
        vpOpts.rate = met < 0 && t > S.cross + 4 ? 70 : 0;
        stepParticles(vapor, dt, vpOpts);
        padRing.material.opacity = (range(t, S.cross + 3, S.cross + 4) - range(t, S.pad - 1, S.pad)) * (0.55 + 0.25 * Math.sin(time * 3));

        if (t <= S.lift) {
          let i = 0;
          while (i < R_KEYS.length - 2 && t > R_KEYS[i + 1][0]) i++;
          const a = R_KEYS[i];
          const b = R_KEYS[i + 1];
          const e = ease(range(t, a[0], b[0]));
          cam.position.copy(a[1]).lerp(b[1], e);
          tA.copy(a[2]).lerp(b[2], e);
          cam.lookAt(tA);
        } else {
          rocketTop.copy(rocket.position);
          const kk = ease(range(u, 0.18, 0.62));
          cam.position.copy(LIFT_NEAR).lerp(LIFT_FAR, kk);
          tA.copy(rocketTop);
          tA.y = lerp(rocketTop.y + 40 * k, rocketTop.y * 0.6 + 30 * k, kk);
          cam.lookAt(tA);
        }
        const space = 0.35 * range(rocket.position.y, 250, 1300);
        skyMat.uniforms.space.value = space * (1 - dl * 0.6);
        starsMat.opacity = (0.35 + 0.6 * space) * (1 - dl);
      }
      function resize(w, h, dpr) {
        rR.setPixelRatio(dpr);
        rR.setSize(w, h, false);
        cam.aspect = w / h;
        cam.fov = w < 760 ? 54 : 42;
        cam.updateProjectionMatrix();
        const scale = h * dpr * 0.9;
        cityMat.uniforms.pxScale.value = scale;
        [exhaust, smoke, vapor].forEach((ps) => { ps.mat.uniforms.pxScale.value = scale; });
      }
      return { rR, sc, cam, update, resize, canvas, daylight0, preset };
    }

    /* ============================================================ DIRECTOR */
    const S = M.S;
    function camFrom(pos, tgt, up) { gCam.position.copy(pos); gCam.up.copy(up).normalize(); gCam.lookAt(tgt); }
    // fit a sphere of radius r around a point: distance for the current aspect and fov
    let usableH = 1;
    function fitDist(r) {
      const vf = 2 * Math.atan(Math.tan((gCam.fov * DEG) / 2) * usableH);
      const hf = 2 * Math.atan(Math.tan(vf / 2) * gCam.aspect);
      return r / Math.sin(Math.min(vf, hf) / 2);
    }
    const dirO = (() => {
      // start a little toward the Sun so the terminator is in view, then swing to the site
      const ss = subsolar(t0ms);
      let dl = ss.lon - launch.lon;
      dl = ((((dl + 180) % 360) + 360) % 360) - 180;
      const o = latLon(launch.lat * 0.5, launch.lon + clamp(dl, -50, 50));
      return o.normalize();
    })();
    const poseA = { pos: new T.Vector3(), tgt: new T.Vector3(), up: new T.Vector3() };
    const poseB = { pos: new T.Vector3(), tgt: new T.Vector3(), up: new T.Vector3() };
    function pose(out, pos, tgt, up) { out.pos.copy(pos); out.tgt.copy(tgt); out.up.copy(up); return out; }
    function blend(a, b, e, tgtPow) {
      // interpolate position on a sphere-ish path: direction slerp, distance lerp in log space
      const ra = a.pos.length();
      const rb = b.pos.length();
      slerpDir(tA.copy(a.pos).normalize(), tB.copy(b.pos).normalize(), e, tC);
      gCam.position.copy(tC).multiplyScalar(Math.exp(lerp(Math.log(ra), Math.log(rb), e)));
      tA.copy(a.tgt).lerp(b.tgt, tgtPow ? Math.pow(e, tgtPow) : e);
      gCam.up.copy(a.up).lerp(b.up, e).normalize();
      gCam.lookAt(tA);
    }
    // zoom keys from overview to the pad
    function zoomPose(i, out) {
      const far = fitDist(1.16);
      if (i === 0) return pose(out, tC.copy(dirO).multiplyScalar(far), new T.Vector3(0, 0, 0), UP);
      if (i === 1) return pose(out, slerpDir(dirO, Ls, 0.82, new T.Vector3()).multiplyScalar(2.6), Ls.clone().multiplyScalar(0.35), UP);
      if (i === 2) return pose(out, Ls.clone().multiplyScalar(1.62).addScaledVector(NORTH, -0.04), Ls.clone().multiplyScalar(0.95), UP.clone().lerp(Ls, 0.3));
      return pose(out, Ls.clone().multiplyScalar(1.1).addScaledVector(NORTH, -0.16), Ls, Ls);
    }
    const zKeys = KIND === 'drop' ? [S.intro, S.intro + 3, S.zoom] : KIND === 'parabolic' ? [S.intro, S.intro + 3.5, S.zoom] : [S.intro, S.intro + 3.5, S.cross, S.zoom];
    const sideV = new T.Vector3().crossVectors(DIRT, Ls).normalize();
    // ring normal on the side that faces the launch site and the Sun at launch
    const sun0 = subsolarVec(0);
    const RNs = RN.clone().multiplyScalar(RN.dot(sun0.clone().multiplyScalar(0.6).add(Ls)) >= 0 ? 1 : -1);
    function minimalWide(out) {
      // whole orbit ring, seen about 40 degrees above its plane, leaning toward the launch side and the Sun
      const r = RO * 1.22;
      const d = fitDist(r);
      const mid = ringDir(TH_INS + 0.5, new T.Vector3()).multiplyScalar(0.7).addScaledVector(sun0, 0.5);
      const inPlane = mid.addScaledVector(RNs, -mid.dot(RNs));
      if (inPlane.lengthSq() < 1e-6) inPlane.copy(Ls);
      inPlane.normalize();
      const dirW = RNs.clone().multiplyScalar(Math.sin(40 * DEG)).addScaledVector(inPlane, Math.cos(40 * DEG)).normalize();
      const up = UP.clone().addScaledVector(dirW, -UP.dot(dirW));
      if (up.lengthSq() < 1e-4) up.copy(NORTH);
      return pose(out, dirW.multiplyScalar(d), new T.Vector3(0, 0, 0), up.normalize());
    }
    function finalPose(out, k) {
      const mid = Ls.clone().add(Ld).normalize();
      if (KIND === 'orbit') {
        const d = fitDist(RO * 1.22) * (k || 1);
        const dirF = mid.multiplyScalar(0.9).addScaledVector(RN, 0.5).addScaledVector(subsolarVec(M.T_land), 0.3).normalize();
        return pose(out, dirF.multiplyScalar(d), new T.Vector3(0, 0, 0), UP);
      }
      const d = k || 1.6;
      return pose(out, mid.clone().multiplyScalar(d).addScaledVector(NORTH, -(d - 1) * 0.4), mid.clone(), UP);
    }
    function suborbView(out, close) {
      const mid = slerpDir(Ls, Ld, 0.5, new T.Vector3());
      const h = (radiusAt(altKm) - 1);
      const center = mid.clone().multiplyScalar(1 + h * 0.5);
      const span = Math.max(h, Ls.angleTo(Ld)) * (close ? 0.7 : 1.0);
      const d = Math.max(0.12, fitDist(span));
      const pos = center.clone().addScaledVector(sideV, d * 0.92).addScaledVector(mid, d * 0.35).addScaledVector(DIRT, -d * 0.15);
      return pose(out, pos, center, mid);
    }
    function parabolicView(out, far) {
      const c = M.trackCenter;
      const { north } = frameAt(c);
      const d = far ? 1.9 : 1.3;
      return pose(out, c.clone().multiplyScalar(d).addScaledVector(north, far ? -0.2 : -0.09), c.clone().multiplyScalar(far ? 0.6 : 0.985), far ? UP : c);
    }
    function dropView(out, k) {
      return pose(out, Ls.clone().multiplyScalar(1.7 + (k || 0)).addScaledVector(NORTH, -0.1), Ls.clone().multiplyScalar(0.9), UP.clone().lerp(Ls, 0.3));
    }
    const craftNow = new T.Vector3();
    const craftAhead = new T.Vector3();

    function updateGlobe(t, met, time) {
      // before liftoff the Sun stays at the launch window; after it, it moves with mission time
      sun.copy(subsolarVec(Math.max(0, met)));
      clouds.rotation.y = time * 0.004;
      earthMat.uniforms.cloudShift.value = -clouds.rotation.y / (Math.PI * 2);
      let minimal = 0;
      if (ROCKET) minimal = range(t, S.out - 0.5, S.out + 1.5);
      else if (KIND === 'parabolic') minimal = range(t, S.zoom - 1.5, S.zoom + 0.5);
      earthMat.uniforms.minimal.value = minimal;
      earthMat.uniforms.cloudAmt.value = 1 - minimal;
      cloudMat.uniforms.opacity.value = 0.88 * (1 - minimal);
      clouds.visible = minimal < 0.999;

      // camera
      if (t < S.intro) {
        zoomPose(0, poseA);
        const drift = (t / S.intro) * 0.06;
        poseA.pos.applyAxisAngle(UP, -drift);
        camFrom(poseA.pos, poseA.tgt, poseA.up);
      } else if (t < zKeys[zKeys.length - 1]) {
        let i = 0;
        while (i < zKeys.length - 2 && t > zKeys[i + 1]) i++;
        zoomPose(i, poseA);
        if (i === 0) poseA.pos.applyAxisAngle(UP, -0.06);
        zoomPose(i + 1, poseB);
        blend(poseA, poseB, ease(range(t, zKeys[i], zKeys[i + 1])));
      } else if (ROCKET && t < S.out) {
        zoomPose(3, poseA);
        camFrom(poseA.pos, poseA.tgt, poseA.up);
      } else if (KIND === 'orbit') {
        pathPos(met, t, craftNow);
        if (t < S.asc) {
          // close behind the ascending craft, then pull back to the whole ring
          const s = range(t, S.out, S.asc);
          pathPos(Math.min(met + 20, M.T_ins), t, craftAhead);
          const rad = tB.copy(craftNow).normalize();
          // downrange direction along the ground (the early ascent tangent is nearly vertical)
          const tan = tA.copy(craftAhead).sub(craftNow);
          tan.addScaledVector(rad, -tan.dot(rad));
          if (tan.lengthSq() < 1e-12) tan.copy(DIRT).addScaledVector(rad, -DIRT.dot(rad));
          tan.normalize();
          const near = pose(poseA, craftNow.clone().addScaledVector(rad, 0.12).addScaledVector(tan, -0.3).addScaledVector(sideV, 0.16), craftNow.clone().addScaledVector(tan, 0.1).addScaledVector(rad, -0.03), rad);
          minimalWide(poseB);
          blend(near, poseB, ease(range(s, 0.25, 1)), 2.2);
        } else if (t < S.orbit) {
          minimalWide(poseA);
          poseA.pos.applyAxisAngle(RN, ((t - S.asc) / (S.orbit - S.asc)) * 0.35);
          camFrom(poseA.pos, poseA.tgt, poseA.up);
        } else if (M.noReturn) {
          // nothing comes back: keep the orbit in view and pull back to the whole trajectory
          minimalWide(poseA);
          poseA.pos.applyAxisAngle(RN, 0.35);
          finalPose(poseB, 1.05);
          blend(poseA, poseB, ease(range(t, S.orbit, S.end)));
        } else if (t < S.entry) {
          minimalWide(poseA);
          poseA.pos.applyAxisAngle(RN, 0.35);
          const mid = D0.clone().add(Ld).normalize();
          const d = Math.max(2.0, fitDist(0.5 + D0.angleTo(Ld) * 0.45));
          pose(poseB, mid.clone().addScaledVector(RN, 0.45).normalize().multiplyScalar(d), mid.clone().multiplyScalar(0.7), UP.clone().lerp(mid, 0.25));
          blend(poseA, poseB, ease(range(t, S.orbit, S.orbit + 3.5)));
        } else {
          const mid = D0.clone().add(Ld).normalize();
          const d = Math.max(2.0, fitDist(0.5 + D0.angleTo(Ld) * 0.45));
          pose(poseA, mid.clone().addScaledVector(RN, 0.45).normalize().multiplyScalar(d), mid.clone().multiplyScalar(0.7), UP.clone().lerp(mid, 0.25));
          finalPose(poseB, 1.05);
          blend(poseA, poseB, ease(range(t, S.entry, S.entry + 4.5)));
        }
      } else if (KIND === 'suborbital') {
        pathPos(met, t, craftNow);
        zoomPose(3, poseA);
        if (t < S.arc) {
          suborbView(poseB, true);
          blend(poseA, poseB, ease(range(t, S.out, S.out + 4)));
        } else {
          suborbView(poseA, true);
          finalPose(poseB, 1.5);
          blend(poseA, poseB, ease(range(t, S.arc, S.arc + 5)));
        }
      } else if (KIND === 'parabolic') {
        pathPos(met, t, craftNow);
        zoomPose(2, poseA);
        if (t < S.flight) {
          parabolicView(poseB, false);
          blend(poseA, poseB, ease(range(t, S.zoom, S.zoom + 4)));
        } else {
          parabolicView(poseA, false);
          parabolicView(poseB, true);
          blend(poseA, poseB, ease(range(t, S.flight, S.flight + 5)));
        }
      } else {
        craftNow.copy(Ls);
        zoomPose(2, poseA);
        dropView(poseB, 0);
        if (t < S.drop) blend(poseA, poseB, ease(range(t, S.zoom, S.zoom + 3)));
        else { dropView(poseA, 0); dropView(poseB, 0.9); blend(poseA, poseB, ease(range(t, S.drop, S.end))); }
      }

      // trajectory lines and markers
      const flying = minimal > 0.01;
      const showAll = t >= S.end - 7 + 0.5 && (KIND === 'orbit' ? t >= S.entry : true);
      if (KIND === 'orbit') {
        lines.asc.visible = flying;
        lines.asc.geometry.setDrawRange(0, met >= M.T_ins ? lines.asc.userData.n : Math.max(2, Math.floor(clamp(met / M.T_ins, 0, 1) * lines.asc.userData.n)));
        lines.ring.visible = flying && met >= M.T_ins * 0.98;
        lines.ring.material.opacity = 0.42 * range(met, M.T_ins * 0.98, M.T_ins * 1.6) * (t >= S.entry ? 0.6 : 1);
        lines.ent.visible = flying && met >= M.T_deorb && !M.noReturn;
        lines.ent.geometry.setDrawRange(0, t >= S.entry ? lines.ent.userData.n : Math.max(2, Math.floor(range(met, M.T_deorb, M.T_land) * lines.ent.userData.n)));
        lines.asc.material.opacity = 0.95 * minimal;
        lines.ent.material.opacity = 0.95 * minimal;
      } else if (KIND === 'suborbital') {
        lines.arc.visible = flying;
        lines.arc.geometry.setDrawRange(0, t >= S.arc ? lines.arc.userData.n : Math.max(2, Math.floor(range(met, 0, M.T_land) * lines.arc.userData.n)));
        lines.arc.material.opacity = 0.95 * minimal;
      } else if (KIND === 'parabolic') {
        lines.track.visible = flying;
        lines.track.material.opacity = 0.85 * minimal;
      }
      const landed = KIND === 'orbit' ? !M.noReturn && met >= M.T_land - 1 : KIND === 'suborbital' ? met >= M.T_land - 1 : KIND === 'parabolic' ? t >= S.flight : false;
      launchDot.visible = flying;
      landDot.visible = flying && !M.noReturn && (landed || (KIND === 'orbit' && met >= M.T_deorb)) && (!sameSite || KIND === 'suborbital') && KIND !== 'drop';
      const craftOn = flying && !landed && KIND !== 'drop';
      craftDot.visible = craftOn;
      craftHalo.visible = craftOn;
      if (craftOn) {
        craftDot.position.copy(craftNow);
        craftHalo.position.copy(craftNow);
        craftHalo.material.opacity = 0.28 + 0.12 * Math.sin(time * 3);
      }
      const camR = gCam.position.length();
      atmoMat.uniforms.alpha.value = range(camR, 1.06, 1.3) * (1 - minimal * 0.55);
      earthMat.uniforms.detail.value = range(1.75 - camR, 0, 0.45) * (1 - minimal);
      cloudMat.uniforms.detail.value = range(2.8 - camR, 0, 1.4);
      return { minimal, showAll, landed };
    }

    /* ---------------------------------------------------------- DOM markers */
    const projV = new T.Vector3();
    function project(world, cam) {
      projV.copy(world).project(cam);
      if (projV.z > 1) return null;
      return { x: (projV.x * 0.5 + 0.5) * window.innerWidth, y: (-projV.y * 0.5 + 0.5) * window.innerHeight };
    }
    function facing(world) {
      tA.copy(world).normalize();
      tB.copy(gCam.position).sub(world).normalize();
      return tA.dot(tB);
    }
    // true when the Earth sits between the camera and a point
    function hiddenByEarth(p) {
      const c = gCam.position;
      const d = tA.copy(p).sub(c);
      const len = d.length();
      d.divideScalar(len);
      const tc = -c.dot(d);
      if (tc <= 0 || tc >= len) return false;
      return tB.copy(c).addScaledVector(d, tc).length() < 0.999;
    }
    function placeEl(el, p, o) {
      if (!p || o <= 0.01) { if (el.style.opacity !== '0') el.style.opacity = '0'; return; }
      el.style.transform = 'translate(' + p.x.toFixed(1) + 'px,' + p.y.toFixed(1) + 'px)';
      el.style.opacity = o.toFixed(3);
    }
    const siteEl = $('siteMarker');
    const landEl = $('landMarker');
    const tagEl = $('craftTag');
    function updateMarkers(t, met, gm, st) {
      let so = 0;
      if (t > S.intro + 1.5 && t < (ROCKET ? S.cross + 1 : S.zoom + 1.5)) so = range(t, S.intro + 1.5, S.intro + 2.5) * (1 - range(t, ROCKET ? S.cross : S.zoom + 0.5, ROCKET ? S.cross + 1 : S.zoom + 1.5));
      if (st.showAll || (st.minimal > 0.5 && KIND === 'parabolic')) so = Math.max(so, st.minimal);
      if (KIND === 'drop' && t >= S.zoom - 1) so = Math.max(so, range(t, S.zoom - 1, S.zoom));
      if (st.minimal > 0.5 && t < (ROCKET ? S.out + 3 : S.zoom + 3)) so = Math.max(so, 1 - range(t, ROCKET ? S.out + 2 : S.zoom + 2, ROCKET ? S.out + 3 : S.zoom + 3));
      const siteW = tC.copy(Ls).multiplyScalar(1.002);
      const fs = facing(siteW);
      so *= clamp(fs * 5, 0, 1) * (1 - gm);
      const ps = project(siteW, gCam);
      let lo = 0;
      if ((!sameSite || KIND === 'suborbital') && KIND !== 'drop' && st.minimal > 0.5 && st.landed) lo = 1;
      if (KIND === 'orbit' && met >= M.T_deorb && st.minimal > 0.5) lo = Math.max(lo, range(met, M.T_deorb, M.T_deorb + (M.T_land - M.T_deorb) * 0.4));
      if (M.noReturn) lo = 0;
      const landW = new T.Vector3().copy(Ld).multiplyScalar(1.002);
      lo *= clamp(facing(landW) * 5, 0, 1) * (1 - gm);
      const pl = project(landW, gCam);
      // keep the two labels apart: the left one puts its label on the left
      siteEl.classList.remove('flip');
      landEl.classList.remove('flip');
      if (ps && pl && so > 0.01 && lo > 0.01) {
        if (Math.abs(ps.y - pl.y) < 48 && Math.abs(ps.x - pl.x) < 320) {
          if (ps.x < pl.x) siteEl.classList.add('flip'); else landEl.classList.add('flip');
        }
      }
      placeEl(siteEl, ps, so);
      placeEl(landEl, pl, lo);
      // never let a label run under the profile or spacecraft inset
      [[siteEl, so], [landEl, lo]].forEach(([el, o]) => {
        if (o <= 0.01 || el.classList.contains('flip')) return;
        const lr = el.querySelector('.marker-label').getBoundingClientRect();
        const boxes = [inset, craftFrame].filter((b) => !b.hidden).map((b) => b.getBoundingClientRect());
        if (boxes.some((r) => lr.right > r.left && lr.left < r.right && lr.bottom > r.top && lr.top < r.bottom)) el.classList.add('flip');
      });
      // craft tag: altitude next to the marker while flying
      let to = 0;
      if (craftDot.visible && st.minimal > 0.9 && !st.landed) to = 1;
      if (to && hiddenByEarth(craftDot.position)) to = 0;
      if (to) tagEl.textContent = altText(altAt(M, met));
      placeEl(tagEl, craftDot.visible ? project(craftDot.position, gCam) : null, to * 0.9);
    }

    /* ---------------------------------------------------------- 2D profile inset */
    const inset = $('inset');
    const insetCv = $('insetChart');
    const insetCtx = insetCv.getContext('2d');
    const craftFrame = $('craftFrame');
    let insetMode = null;
    if (KIND === 'parabolic') { insetMode = 'parabolic'; $('insetCap').textContent = 'Altitude over the flight. Highlighted: about ' + Math.round(num(P.microgravity_s, 682)) + ' s of microgravity in ' + M.nPar + ' parabolas.'; }
    else if (KIND === 'drop') { insetMode = 'drop'; inset.classList.add('tall'); $('insetCap').textContent = (M.catapult ? 'Catapult launch and fall: ' : 'Free fall: ') + M.mg.toFixed(1) + ' s of microgravity over ' + Math.round(M.catapult ? (9.81 * M.mg * M.mg) / 8 : M.H) + ' m.'; }
    else if (KIND === 'suborbital') { insetMode = 'suborbital'; $('insetCap').textContent = 'Altitude over the flight, apogee ' + Math.round(altKm) + ' km. Highlighted: microgravity.'; }
    function sizeInset() {
      const r = insetCv.getBoundingClientRect();
      const d = Math.min(2, window.devicePixelRatio || 1);
      insetCv.width = Math.max(10, Math.round(r.width * d));
      insetCv.height = Math.max(10, Math.round(r.height * d));
    }
    const mgWindow = (() => {
      if (KIND !== 'suborbital') return null;
      const a = findT(M.tl, /microgravity( starts)?$|microgravity starts|microgravity/i, 0, M.T_land);
      const b = findT(M.tl, /microgravity ends|microgravity-end/i, 0, M.T_land);
      const mg = num(P.microgravity_s, 180);
      const s = a != null && !/end/i.test(String(a)) ? a : M.T_apo - mg / 2;
      return [s, b != null && b > s ? b : s + mg];
    })();
    let insetShown = null;
    function drawInset(met, t) {
      if (!insetMode) return;
      const show = KIND === 'suborbital' ? t >= S.lift - 1 : t >= S.zoom - 0.5;
      if (show !== insetShown) { insetShown = show; inset.hidden = !show; if (show) sizeInset(); }
      if (!show) return;
      const g = insetCtx;
      const W = insetCv.width;
      const Hh = insetCv.height;
      const d = W / insetCv.getBoundingClientRect().width || 1;
      g.clearRect(0, 0, W, Hh);
      g.font = 500 * 0 + 11 * d + 'px "Instrument Sans", system-ui, sans-serif';
      const padL = 46 * d;
      const padB = 16 * d;
      const padT = 8 * d;
      const padR = 6 * d;
      if (insetMode === 'drop') {
        const top = padT + 6 * d;
        const bot = Hh - padB - 4 * d;
        const x = W * 0.36;
        const Hm = M.catapult ? (9.81 * M.mg * M.mg) / 8 : M.H;
        g.strokeStyle = 'rgba(238,240,243,0.22)';
        g.lineWidth = 1 * d;
        g.strokeRect(x - 12 * d, top, 24 * d, bot - top);
        g.fillStyle = 'rgba(214,180,124,0.35)';
        g.fillRect(x - 12 * d, bot - 10 * d, 24 * d, 10 * d);
        g.fillStyle = '#959cab';
        g.textAlign = 'right';
        g.fillText(Math.round(Hm) + ' m', x - 18 * d, top + 8 * d);
        g.fillText('0 m', x - 18 * d, bot);
        g.textAlign = 'left';
        const zKm = altAt(M, Math.max(0, met));
        let z = met <= 0 ? (M.catapult ? 0 : Hm) : met < M.mg ? zKm * 1000 : 0;
        if (met > M.mg) z = 0;
        const y = bot - 10 * d - (z / Hm) * (bot - top - 16 * d);
        const inMg = met > 0 && met < M.mg;
        g.fillStyle = inMg ? '#a4b8ff' : '#eef0f3';
        g.fillRect(x - 6 * d, y - 12 * d, 12 * d, 12 * d);
        g.fillStyle = inMg ? '#a4b8ff' : '#959cab';
        const label = met <= 0 ? [M.catapult ? 'Ready to' : 'Ready to', M.catapult ? 'launch' : 'release'] : inMg ? ['Microgravity', Math.min(met, M.mg).toFixed(1) + ' s'] : met < M.mg + 3 ? ['Deceleration', ''] : ['Recovered', ''];
        const ly = Math.max(top + 10 * d, Math.min(bot - 14 * d, y - 2 * d));
        g.fillText(label[0], x + 18 * d, ly);
        if (label[1]) g.fillText(label[1], x + 18 * d, ly + 14 * d);
        return;
      }
      // altitude-time chart
      const t0 = insetMode === 'parabolic' ? 0 : 0;
      const t1 = M.T_land;
      const amax = insetMode === 'parabolic' ? clamp(altKm, 6.5, 12) * 1.08 : altKm * 1.1;
      const X = (tt) => padL + ((tt - t0) / (t1 - t0)) * (W - padL - padR);
      const Y = (a) => Hh - padB - (a / amax) * (Hh - padB - padT);
      g.strokeStyle = 'rgba(238,240,243,0.14)';
      g.lineWidth = 1 * d;
      g.beginPath(); g.moveTo(padL, Y(0)); g.lineTo(W - padR, Y(0)); g.stroke();
      g.fillStyle = '#959cab';
      g.textAlign = 'right';
      const topLabel = insetMode === 'parabolic' ? Math.round(amax / 1.08 * 10) / 10 + ' km' : Math.round(altKm) + ' km';
      g.fillText(topLabel, padL - 5 * d, Y(amax / 1.1) + 4 * d);
      g.fillText('0', padL - 5 * d, Y(0) + 4 * d);
      g.textAlign = 'left';
      const N = 900;
      const isMg = (tt) => {
        if (insetMode === 'suborbital') return mgWindow && tt >= mgWindow[0] && tt <= mgWindow[1];
        if (tt < M.T_p1 - 40 || tt > M.T_p2 + 40) return false;
        const n = M.nPar;
        const step = n > 1 ? (M.T_p2 - M.T_p1) / (n - 1) : 1;
        const i = Math.round((tt - M.T_p1) / step);
        return i >= 0 && i < n && Math.abs(tt - (M.T_p1 + i * step)) <= 11;
      };
      const drawPart = (upto, past) => {
        g.lineWidth = 1.5 * d;
        let prevMg = null;
        g.beginPath();
        for (let i = 0; i <= N; i++) {
          const tt = t0 + ((t1 - t0) * i) / N;
          if ((past && tt > upto) || (!past && tt < upto)) continue;
          const mg = isMg(tt);
          const px = X(tt);
          const py = Y(altAt(M, tt));
          if (mg !== prevMg) {
            if (prevMg !== null) { g.lineTo(px, py); g.stroke(); g.beginPath(); }
            g.strokeStyle = mg ? (past ? '#a4b8ff' : 'rgba(164,184,255,0.45)') : past ? 'rgba(211,216,223,0.55)' : 'rgba(238,240,243,0.18)';
            g.lineWidth = (mg ? 2.6 : 1.4) * d;
            g.moveTo(px, py);
            prevMg = mg;
          } else g.lineTo(px, py);
        }
        g.stroke();
      };
      const cur = clamp(met, t0, t1);
      drawPart(cur, true);
      drawPart(cur, false);
      if (met >= t0 && met <= t1) {
        g.fillStyle = '#eef0f3';
        g.beginPath(); g.arc(X(cur), Y(altAt(M, cur)), 3 * d, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = '#959cab';
      g.fillText('T+0', padL, Hh - 3 * d);
      g.textAlign = 'right';
      g.fillText(t1 > 3600 ? (t1 / 3600).toFixed(1) + ' h' : Math.round(t1 / 60) + ' min', W - padR, Hh - 3 * d);
      g.textAlign = 'left';
    }

    /* ---------------------------------------------------------- HUD + timeline */
    const hPhase = $('hPhase');
    const hMet = $('hMet');
    const hAlt = $('hAlt');
    const hVel = $('hVel');
    const counter = $('counter');
    const countdown = $('countdown');
    const note = $('note');
    const clockEl = $('clock');
    let lastHud = '';
    const orbitsTotal = KIND === 'orbit' ? (M.T_deorb - M.T_ins) / (num(P.period_min, 2 * Math.PI * Math.sqrt(Math.pow(RE + altKm, 3) / MU) / 60) * 60) : 0;
    const periodS = num(P.period_min, 2 * Math.PI * Math.sqrt(Math.pow(RE + altKm, 3) / MU) / 60) * 60;
    const expNote = EXAG > 1.05 ? 'Altitude drawn ×' + EXAG.toFixed(1) + ' for visibility. ' : '';
    const notes = {
      globe: 'Day and night use the real Sun position for ' + utcText(t0ms) + '.' + (prec || launch.date_source === 'cadence-estimate' ? ' That time is a placeholder until the launch time is set.' : ''),
      orbit: expNote + 'Orbit drawn at ' + Math.round(incl * 10) / 10 + '° inclination in the plane through the launch site at liftoff; the moving terminator shows real day and night.' + (M.noReturn ? ' Nothing comes back: the payload stays in orbit after the mission.' : ''),
      suborbital: expNote + 'The arc runs from the pad to ' + (sameSite ? 'a landing zone next to it.' : (landing.name || 'the landing point') + '.'),
      parabolic: 'The track is schematic: air traffic control sets the real route. Each parabola gives about 22 s of microgravity.',
      drop: 'Drop profile from the platform height and free-fall time.',
    };
    function updateHud(t, met, st) {
      const ph = phaseAt(M, t, met);
      const a = altAt(M, met);
      const v = velAt(M, met);
      const metStr = metText(M, met);
      const key = ph + metStr;
      if (key !== lastHud) {
        lastHud = key;
        hPhase.textContent = ph;
        hMet.textContent = metStr;
        hAlt.textContent = met <= 0 && KIND !== 'drop' ? 'On the ground' : altText(a);
        hVel.textContent = velText(v);
        clockEl.textContent = metStr;
      }
      // countdown digits for the last ten seconds
      let cd = '';
      let co = 0;
      if (ROCKET && met < 0 && met >= -10 && t >= S.pad) { cd = String(Math.ceil(-met - 1e-6)); co = 1; }
      else if (KIND === 'drop' && met < 0 && met >= -5) { cd = String(Math.ceil(-met - 1e-6)); co = 1; }
      if (countdown.textContent !== cd) countdown.textContent = cd;
      countdown.style.opacity = co ? '0.92' : '0';
      // day and orbit counter during the orbit time-lapse
      let ctext = '';
      if (KIND === 'orbit' && met >= M.T_ins && met < M.T_land && st.minimal > 0.5) {
        const dayN = Math.floor(met / DAY) + 1;
        const days = Math.max(1, Math.ceil(M.T_land / DAY));
        const orbTotal = Math.max(1, Math.round(orbitsTotal));
        const orb = Math.min(orbTotal, Math.max(1, Math.floor((met - M.T_ins) / periodS) + 1));
        ctext = 'Day <b>' + Math.min(dayN, days) + '</b> of ' + days + ', orbit <b>' + orb + '</b> of ' + orbTotal;
      }
      if (counter.innerHTML !== ctext) counter.innerHTML = ctext;
      counter.style.opacity = ctext ? '1' : '0';
      const nk = st.minimal > 0.5 || (KIND === 'drop' && t >= S.zoom) ? KIND : t < (ROCKET ? S.cross : S.zoom) ? 'globe' : '';
      const nt = nk ? notes[nk === 'orbit' || nk === 'suborbital' || nk === 'parabolic' || nk === 'drop' ? nk : 'globe'] : '';
      if (note.textContent !== nt) { note.textContent = nt; stackSmall(); }
      updateNow(t, met);
      updateCaption(t, met);
    }
    // small screens: the readout sits above the timeline, the note above it, the counter above the note
    function stackSmall() {
      const w = window.innerWidth;
      const tlEl = document.querySelector('.timeline');
      const hud = $('hud');
      if (w > 860) { note.style.bottom = ''; counter.style.bottom = ''; return; }
      const base = (tlEl ? tlEl.offsetHeight : 104) + (hud.hidden ? 0 : hud.offsetHeight + 10);
      note.style.bottom = base + 8 + 'px';
      counter.style.bottom = base + 8 + (note.textContent ? note.offsetHeight + 8 : 0) + 'px';
    }

    const track = $('track');
    const fill = $('fill');
    const head = $('head');
    const tip = $('tip');
    const ticksEl = $('ticks');
    const segsEl = $('segs');
    M.segs.forEach(([cls, a, b]) => {
      const sp = document.createElement('span');
      sp.className = cls;
      sp.style.left = (a / M.end) * 100 + '%';
      sp.style.width = ((b - a) / M.end) * 100 + '%';
      segsEl.appendChild(sp);
    });
    const KEYPH = /liftoff|takeoff|release|orbit.insertion|landing|touchdown|splash/i;
    const ticks = M.tl.map((e) => {
      const s = storyAt(M, e.t_s);
      const tk = document.createElement('div');
      tk.className = 'tick' + (KEYPH.test(e.phase + ' ' + e.label) ? ' key' : '');
      tk.style.left = (s / M.end) * 100 + '%';
      ticksEl.appendChild(tk);
      const lb = document.createElement('div');
      lb.className = 'tick-label';
      lb.textContent = e.label || e.phase;
      lb.style.left = (s / M.end) * 100 + '%';
      ticksEl.appendChild(lb);
      return { e, s, tk, lb };
    });
    function layoutTicks() {
      const w = track.clientWidth;
      const small = w < 520;
      const rows = [[-1e9], [-1e9]];
      // key events claim space first
      const order = ticks.slice().sort((a, b) => (KEYPH.test(b.e.label + b.e.phase) ? 1 : 0) - (KEYPH.test(a.e.label + a.e.phase) ? 1 : 0));
      const placed = [[], []];
      order.forEach((tk) => {
        tk.lb.style.display = '';
        tk.lb.classList.remove('row2');
        const x = (tk.s / M.end) * w;
        const half = tk.lb.offsetWidth / 2 + 6;
        let left = x - half;
        let right = x + half;
        if (left < 0) { right -= left; left = 0; tk.lb.style.left = '0'; tk.lb.style.right = 'auto'; tk.lb.style.transform = 'none'; }
        else if (right > w) { left -= right - w; right = w; tk.lb.style.left = 'auto'; tk.lb.style.right = '0'; tk.lb.style.transform = 'none'; }
        else { tk.lb.style.left = (tk.s / M.end) * 100 + '%'; tk.lb.style.right = 'auto'; tk.lb.style.transform = ''; }
        let row = -1;
        for (let r = 0; r < (small ? 1 : 2); r++) {
          if (placed[r].every(([a, b]) => right < a || left > b)) { row = r; break; }
        }
        if (row < 0) { tk.lb.style.display = 'none'; return; }
        placed[row].push([left, right]);
        if (row === 1) tk.lb.classList.add('row2');
      });
      void rows;
    }

    let story = 0;
    const scrollEl = document.getElementById('scrollStory');
    const SCROLL = !!scrollEl && !params.has('play');
    let target = 0;
    const maxScroll = () => Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const scrollToStory = (s) => window.scrollTo(0, (clamp(s, 0, M.end) / M.end) * maxScroll());
    let playing = false;
    let speed = 1;
    let wasPlaying = false;
    const playBtn = $('playBtn');
    function setPlaying(p) {
      playing = p;
      playBtn.textContent = p ? 'Pause' : 'Play';
      playBtn.setAttribute('aria-label', p ? 'Pause' : 'Play');
    }
    playBtn.addEventListener('click', () => {
      if (!playing && story >= M.end - 0.01) story = 0;
      setPlaying(!playing);
    });
    document.querySelectorAll('.speed button').forEach((b) => {
      b.addEventListener('click', () => {
        speed = +b.dataset.speed;
        document.querySelectorAll('.speed button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      });
    });
    const storyFromX = (clientX) => { const r = track.getBoundingClientRect(); return clamp((clientX - r.left) / r.width, 0, 1) * M.end; };
    let dragging = false;
    track.addEventListener('pointerdown', (e) => {
      dragging = true;
      wasPlaying = playing;
      setPlaying(false);
      track.setPointerCapture(e.pointerId);
      if (SCROLL) scrollToStory(storyFromX(e.clientX)); else story = storyFromX(e.clientX);
      track.focus({ preventScroll: true });
    });
    track.addEventListener('pointermove', (e) => {
      const s = storyFromX(e.clientX);
      if (dragging) { if (SCROLL) scrollToStory(s); else story = s; }
      const r = track.getBoundingClientRect();
      const m = metAt(M, s);
      $('tipPhase').textContent = phaseAt(M, s, m);
      $('tipMet').textContent = metText(M, m);
      const x = clamp(e.clientX - r.left, 70, r.width - 70);
      tip.style.left = x + 'px';
      track.classList.add('hovering');
    });
    const endDrag = () => { if (dragging) { dragging = false; if (wasPlaying && story < M.end) setPlaying(true); } };
    track.addEventListener('pointerup', endDrag);
    track.addEventListener('pointercancel', endDrag);
    track.addEventListener('pointerleave', () => { if (!dragging) track.classList.remove('hovering'); });
    track.addEventListener('keydown', (e) => {
      const stepK = e.shiftKey ? 5 : 1;
      let s = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') s = story + stepK;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') s = story - stepK;
      else if (e.key === 'PageUp') s = story + 10;
      else if (e.key === 'PageDown') s = story - 10;
      else if (e.key === 'Home') s = 0;
      else if (e.key === 'End') s = M.end;
      else if (e.key === ' ' || e.key === 'k') { e.preventDefault(); playBtn.click(); return; }
      if (s !== null) { e.preventDefault(); if (SCROLL) scrollToStory(s); else story = clamp(s, 0, M.end); }
    });
    function updateTimeline(t, met) {
      const pct = (t / M.end) * 100;
      fill.style.width = pct + '%';
      head.style.left = pct + '%';
      track.setAttribute('aria-valuenow', String(Math.round(pct)));
      track.setAttribute('aria-valuetext', phaseAt(M, t, met) + ', ' + metText(M, met));
      ticks.forEach((tk) => tk.lb.classList.toggle('past', tk.s <= t + 0.01));
    }

    /* ---------------------------------------------------------- resize + loop */
    function resize() {
      const w = window.innerWidth;
      const h = window.innerHeight;
      DPR = Math.min(window.devicePixelRatio || 1, w < 760 ? 1.5 : 2);
      gR.setPixelRatio(DPR);
      gR.setSize(w, h, false);
      gCam.aspect = w / h;
      gCam.fov = w < 760 ? 46 : 34;
      // keep the globe centred in the space above the timeline (and the readout on small screens)
      const tl = document.querySelector('.timeline');
      const hud = $('hud');
      let reserved = tl ? tl.offsetHeight : 92;
      if (w <= 860 && hud && !hud.hidden) reserved += hud.offsetHeight + 10;
      usableH = clamp((h - reserved - 24) / h, 0.4, 1);
      gCam.setViewOffset(w, h, 0, Math.round(reserved * 0.45), w, h);
      gCam.updateProjectionMatrix();
      if (ground) ground.resize(w, h, DPR);
      layoutTicks();
      if (insetMode) sizeInset();
      stackSmall();
    }
    window.addEventListener('resize', resize);
    resize();

    function renderCraftInset(t, met, time) {
      const on = KIND === 'orbit' && met >= M.T_ins && met < M.T_deorb && t > S.asc - 2;
      craftFrame.hidden = !on;
      if (!on) return;
      const r = craftFrame.getBoundingClientRect();
      const x = r.left;
      const y = window.innerHeight - r.bottom;
      gR.setScissorTest(true);
      gR.setScissor(x + 1, y + 1, r.width - 2, r.height - 2);
      gR.setViewport(x + 1, y + 1, r.width - 2, r.height - 2);
      gR.setClearColor(0x060912, 1);
      gR.clear();
      insetCam.aspect = r.width / r.height;
      insetCam.updateProjectionMatrix();
      craftModel.rotation.y = 0.6 + time * 0.12;
      craftModel.rotation.x = 0.15;
      gR.render(insetScene, insetCam);
      gR.setScissorTest(false);
      gR.setViewport(0, 0, window.innerWidth, window.innerHeight);
      gR.setClearColor(0x03050b, 1);
    }

    // start: ?t=<story seconds> or ?met=<mission seconds> jumps there paused; reduced motion starts paused at the end
    // Scroll story: the page scroll sets the trip time, like the landing page. ?play=1 keeps the old player.
    if (params.has('t')) story = clamp(parseFloat(params.get('t')) || 0, 0, M.end);
    else if (params.has('met')) story = storyAt(M, parseFloat(params.get('met')) || 0);
    else if (REDUCE && !SCROLL) story = M.end;
    if (SCROLL) {
      document.documentElement.classList.add('scroll-mode');
      setPlaying(false);
      target = story;
      const hint = $('scrollHint');
      window.addEventListener('scroll', () => {
        target = clamp(window.scrollY / maxScroll(), 0, 1) * M.end;
        if (window.scrollY > 30) hint.classList.add('gone');
      }, { passive: true });
      if (story > 0) requestAnimationFrame(() => scrollToStory(story));
    } else {
      $('scrollHint').hidden = true;
      if (scrollEl) scrollEl.hidden = true;
      setPlaying(!params.has('t') && !params.has('met') && !REDUCE);
    }
    window.__trip.seek = (s) => { story = clamp(s, 0, M.end); };
    window.__trip.end = M.end;

    let last = performance.now();
    let time = 0;
    function frame(now) {
      const raw = Math.max(0.001, (now - last) / 1000);
      const dt = Math.min(0.05, raw);
      last = now;
      time += dt;
      if (SCROLL) story += (target - story) * (1 - Math.exp(-Math.min(0.5, raw) * 6));
      if (playing && !dragging) {
        story += Math.min(0.25, raw) * speed;
        if (story >= M.end) { story = M.end; setPlaying(false); }
      }
      const t = story;
      const met = metAt(M, t);
      let gm = 0;
      if (ROCKET) gm = range(t, S.cross, S.zoom) * (1 - range(t, S.out - 0.5, S.out + 1.5));
      if (ground) ground.canvas.style.opacity = gm.toFixed(3);
      let st = { minimal: 0, showAll: false, landed: false };
      if (gm < 0.999) {
        st = updateGlobe(t, met, time);
        gR.clear();
        gR.render(gScene, gCam);
        renderCraftInset(t, met, time);
      } else {
        craftFrame.hidden = true;
        st.minimal = 0;
      }
      if (ground && gm > 0.001) { ground.update(t, met, dt, time); ground.rR.render(ground.sc, ground.cam); }
      updateMarkers(t, met, gm, st);
      updateHud(t, met, st);
      updateTimeline(t, met);
      drawInset(met, t);
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
    // fonts change label widths once they load
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => layoutTicks());
    console.log('[trip] ready', JSON.stringify({ kind: KIND, end: M.end, coastal: geo.coastal, oceanBearingDeg: Math.round(geo.oceanBearing / DEG), coastDist: geo.coastDist, centers: geo.centers.length, geoError: geo.err || null, az: Math.round(AZ / DEG), incl, exag: EXAG, day: ground ? ground.daylight0 : null, preset: ground ? ground.preset : null }));
  }
})();
