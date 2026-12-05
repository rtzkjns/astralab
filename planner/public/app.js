/* Orbit Assay mission planner: form, progress polling and results. Plain JS, no build step. */
(() => {
  'use strict';

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const params = new URLSearchParams(location.search);
  const MOCK = params.get('mock') === '1';
  const DEMO = params.get('demo') === '1';
  const POLL_MS = 700;
  const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------------- formatting ---------------- */
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  const sup = (n) => String(n).split('').map((c) => SUP[c] || c).join('');
  const round = (v, d = 0) => { const f = 10 ** d; return Math.round(v * f) / f; };
  const fmtNum = (v, d = 0) => isNum(v) ? round(v, d).toLocaleString('en-US', { maximumFractionDigits: d }) : '–';
  const sig = (v, n = 2) => isNum(v) ? Number(v.toPrecision(n)).toLocaleString('en-US', { maximumFractionDigits: 6 }) : '–';

  function fmtG(g) {
    if (!isNum(g) || g <= 0) return '–';
    if (g >= 0.1) return `${sig(g, 2)} g`;
    const e = Math.floor(Math.log10(g) + 1e-9);
    const m = round(g / 10 ** e, 1);
    return `${m === 10 ? 1 : m}×10${sup(m === 10 ? e + 1 : e)} g`;
  }
  const prettyE = (s) => String(s == null ? '' : s).replace(/\b(\d+(?:\.\d+)?)e-(\d+)\b/g, (m, b, e) => `${b}×10${sup('-' + Number(e))}`);
  function fmtSci(v, unit) {
    if (!isNum(v)) return '–';
    if (v === 0) return `0 ${unit}`;
    const e = Math.floor(Math.log10(Math.abs(v)) + 1e-9);
    if (e >= -2 && e < 5) return `${sig(v, 3)} ${unit}`;
    const m = round(v / 10 ** e, 1);
    return `${m}×10${sup(e)} ${unit}`;
  }
  function fmtDuration(s) {
    if (!isNum(s)) return '–';
    if (s < 120) return `${fmtNum(s, s < 10 ? 1 : 0)} s`;
    if (s < 7200) { const m = s / 60; return `${fmtNum(m, m < 10 ? 1 : 0)} min`; }
    if (s < 172800) { const h = s / 3600; return `${fmtNum(h, h < 10 ? 1 : 0)} h`; }
    return `${fmtNum(s / 86400, 0)} d`;
  }
  function fmtUSD(v) {
    if (!isNum(v)) return '–';
    const a = Math.abs(v);
    if (a >= 1e6) return `$${sig(v / 1e6, 3)}M`;
    if (a >= 1e3) return `$${sig(v / 1e3, 3)}k`;
    return `$${fmtNum(v, a < 10 ? 2 : 0)}`;
  }
  const fmtRange = (lo, hi) => isNum(lo) && isNum(hi) ? `${fmtUSD(lo)} to ${fmtUSD(hi)}` : fmtUSD(isNum(lo) ? lo : hi);
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function parseDate(iso) { if (!iso) return null; const d = new Date(iso); return Number.isNaN(d.getTime()) ? null : d; }
  function fmtDay(d) { return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; }
  function fmtWhen(iso, precision) {
    const d = parseDate(iso);
    if (!d) return 'Date not set';
    const p = String(precision || '').toLowerCase();
    if (p === 'month') return `${MONTHS_LONG[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
    if (p.startsWith('quarter')) return `Q${Math.floor(d.getUTCMonth() / 3) + 1} ${d.getUTCFullYear()}`;
    if (p.startsWith('year half') || p.startsWith('half')) return `H${Math.floor(d.getUTCMonth() / 6) + 1} ${d.getUTCFullYear()}`;
    if (p === 'year' || p === 'fiscal year') return String(d.getUTCFullYear());
    if (p === 'day' || p === 'week') return fmtDay(d);
    return `${fmtDay(d)}, ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')} UTC`;
  }
  // Launch Library 2 precision names ("Quarter 1", "Year Half 1") in plain words
  const precisionWords = (p) => String(p || '').toLowerCase().replace(/^quarter \d$/, 'quarter').replace(/^year half \d$/, 'half year');
  function fmtFetched(iso) {
    const d = parseDate(iso);
    if (!d) return 'time unknown';
    return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' });
  }
  const pct = (v) => isNum(v) ? `${Math.round(v * 100)} %` : '–';
  const KIND = {
    'orbital-return': 'Orbital, with return', iss: 'Space station', suborbital: 'Suborbital capsule',
    'sounding-rocket': 'Sounding rocket', 'parabolic-flight': 'Parabolic flight', 'drop-tower': 'Drop tower', 'orbital-no-return': 'Orbital, no return',
  };
  const LANDING = { land: 'land recovery', ocean: 'ocean splashdown', airfield: 'airfield landing', 'same-site': 'same site' };

  /* ---------------- form ---------------- */
  const form = $('#planForm');
  const F = (id) => document.getElementById(id);
  const RESG_HELP = {
    '': 'The planner will pick a level from your process and list it as an assumption.',
    '0.01': 'Coarse. Stops large-scale settling for a few seconds. Parabolic flights reach this.',
    '0.001': 'Moderate. Suppresses most buoyant flow in liquids. Suborbital capsules reach this.',
    '0.0001': 'Fine. The usual need for solidification and crystal growth. Sounding rockets and the space station reach this.',
    '0.00001': 'Very fine. Growth is limited by diffusion, with little residual flow. Quiet periods on the space station.',
    '0.000001': 'Near ideal. Uncrewed free-flyers in orbit, or a drop tower for a few seconds.',
  };

  const EXAMPLE = {
    experiment: {
      title: 'Al-4.5Cu directional solidification in sustained microgravity',
      context: 'We cast Al-4.5Cu turbine bracket blanks. On the ground, buoyancy-driven convection in the mushy zone causes copper macrosegregation and porosity. We want to know whether solidifying the same alloy without convection gives a measurably finer, more uniform microstructure, to decide whether a process change on the ground is worth funding.',
      process: 'Directional solidification in a sealed gradient furnace cartridge',
      measurement: 'Porosity at least 1 point lower and copper segregation index at least 30 percent lower than a matched ground control',
    },
    materials: {
      description: 'Al-4.5Cu alloy rod, 8 mm diameter, in a boron nitride crucible inside a sealed stainless steel cartridge',
      mass_g: 250, volume_cm3: 120, dimensions_mm: '40 x 40 x 80', hazard: 'encapsulated',
      temp_min_c: -20, temp_max_c: 40, radiation_limit_mgy: 50, max_g_load: 15,
    },
    needs: {
      microgravity_min_s: 600, max_residual_g: 0.0001, return_required: true, max_time_to_lab_h: 72,
      vibration_limit_grms: 8, power_w: 10, budget_usd: 150000, earliest_date: '2027-01-15', deadline_date: '2027-06-30',
      preferred_region: 'any', notes: '',
    },
  };

  const NUM_FIELDS = {
    f_mass: ['materials', 'mass_g'], f_volume: ['materials', 'volume_cm3'], f_tmin: ['materials', 'temp_min_c'], f_tmax: ['materials', 'temp_max_c'],
    f_rad: ['materials', 'radiation_limit_mgy'], f_gload: ['materials', 'max_g_load'], f_ttl: ['needs', 'max_time_to_lab_h'],
    f_vib: ['needs', 'vibration_limit_grms'], f_power: ['needs', 'power_w'], f_budget: ['needs', 'budget_usd'],
  };
  const TEXT_FIELDS = {
    f_title: ['experiment', 'title'], f_context: ['experiment', 'context'], f_process: ['experiment', 'process'], f_measurement: ['experiment', 'measurement'],
    f_mdesc: ['materials', 'description'], f_dims: ['materials', 'dimensions_mm'], f_hazard: ['materials', 'hazard'],
    f_earliest: ['needs', 'earliest_date'], f_deadline: ['needs', 'deadline_date'], f_region: ['needs', 'preferred_region'], f_notes: ['needs', 'notes'],
  };

  function updateResgHelp() { F('h_resg').textContent = RESG_HELP[F('f_resg').value] ?? ''; }
  function updateMgSeconds() {
    const v = parseFloat(F('f_mg').value);
    const s = Number.isFinite(v) ? v * Number(F('f_mgunit').value) : null;
    F('mgSeconds').textContent = s != null && s > 0 ? `That is ${fmtNum(s, 0)} s.` : '';
  }

  function fillForm(raw) {
    const req = { experiment: {}, materials: {}, needs: {}, ...raw };
    for (const g of ['experiment', 'materials', 'needs']) req[g] = req[g] || {};
    for (const [id, [g, k]] of Object.entries(TEXT_FIELDS)) F(id).value = req[g][k] ?? '';
    for (const [id, [g, k]] of Object.entries(NUM_FIELDS)) F(id).value = req[g][k] ?? '';
    const s = req.needs.microgravity_min_s;
    if (isNum(s)) {
      const unit = s >= 86400 && s % 86400 === 0 ? 86400 : s >= 60 && s % 60 === 0 ? 60 : 1;
      F('f_mgunit').value = String(unit);
      F('f_mg').value = s / unit;
    } else F('f_mg').value = '';
    const rg = req.needs.max_residual_g;
    F('f_resg').value = isNum(rg) ? String(rg).replace(/^1e-(\d)$/, (m, e) => (10 ** -e).toFixed(e)) : '';
    if (F('f_resg').selectedIndex < 0) F('f_resg').value = '';
    F('f_return').checked = req.needs.return_required !== false;
    updateResgHelp(); updateMgSeconds();
    $$('[aria-invalid]', form).forEach((el) => el.removeAttribute('aria-invalid'));
    $$('.err', form).forEach((el) => { el.textContent = ''; });
    F('formMsg').textContent = '';
  }

  function numOrNull(id) {
    const el = F(id);
    if (el.value.trim() === '') return null;
    const v = Number(el.value);
    return Number.isFinite(v) ? v : null;
  }

  function readForm() {
    const req = { experiment: {}, materials: {}, needs: {} };
    for (const [id, [g, k]] of Object.entries(TEXT_FIELDS)) {
      const v = F(id).value.trim();
      req[g][k] = v === '' ? null : v;
    }
    for (const [id, [g, k]] of Object.entries(NUM_FIELDS)) req[g][k] = numOrNull(id);
    const mg = numOrNull('f_mg');
    req.needs.microgravity_min_s = mg == null ? null : round(mg * Number(F('f_mgunit').value), 3);
    req.needs.max_residual_g = F('f_resg').value === '' ? null : Number(F('f_resg').value);
    req.needs.return_required = F('f_return').checked;
    if (!req.needs.preferred_region) req.needs.preferred_region = 'any';
    if (!req.materials.hazard) req.materials.hazard = 'none';
    return req;
  }

  const touched = new Set();
  function setErr(id, msg) {
    const input = F(id);
    const err = F('e_' + id.slice(2));
    if (msg) { input.setAttribute('aria-invalid', 'true'); if (err) err.textContent = msg; }
    else { input.removeAttribute('aria-invalid'); if (err) err.textContent = ''; }
    return !msg;
  }
  function fieldError(id) {
    const el = F(id);
    const v = el.value.trim();
    if (el.type === 'number' && el.validity && el.validity.badInput) return 'Enter a number.';
    switch (id) {
      case 'f_title': return v.length === 0 ? 'Give the experiment a title.' : v.length < 3 ? 'Use at least 3 characters.' : '';
      case 'f_context': return v.length === 0 ? 'Describe the goal and why gravity might matter.' : v.length < 20 ? 'Add a sentence or two so the planner understands the goal.' : '';
      case 'f_mdesc': return v.length === 0 ? 'List the materials that will fly.' : '';
      case 'f_mass': case 'f_volume': return v !== '' && !(Number(v) > 0) ? 'Must be more than 0.' : '';
      case 'f_rad': case 'f_vib': case 'f_power': case 'f_budget': case 'f_ttl':
        return v !== '' && !(Number(v) >= 0) ? 'Cannot be negative.' : '';
      case 'f_gload': return v !== '' && !(Number(v) >= 1) ? 'Use 1 g or more; everything on Earth already feels 1 g.' : '';
      case 'f_tmin': return '';
      case 'f_tmax': {
        const lo = numOrNull('f_tmin'); const hi = numOrNull('f_tmax');
        return lo != null && hi != null && hi <= lo ? 'Must be higher than the lowest safe temperature.' : '';
      }
      case 'f_mg': return v !== '' && !(Number(v) > 0) ? 'Must be more than 0.' : '';
      case 'f_earliest': return '';
      case 'f_deadline': {
        const a = F('f_earliest').value; const b = F('f_deadline').value;
        return a && b && b < a ? 'The deadline is before the earliest date.' : '';
      }
      default: return '';
    }
  }
  const VALIDATED = ['f_title', 'f_context', 'f_mdesc', 'f_mass', 'f_volume', 'f_tmin', 'f_tmax', 'f_rad', 'f_gload', 'f_mg', 'f_ttl', 'f_vib', 'f_power', 'f_budget', 'f_earliest', 'f_deadline'];
  function validate() {
    let first = null; let n = 0;
    for (const id of VALIDATED) {
      if (!setErr(id, fieldError(id))) { n++; if (!first) first = F(id); }
    }
    return { ok: n === 0, first, n };
  }

  form.addEventListener('focusout', (e) => {
    const id = e.target.id;
    if (!VALIDATED.includes(id)) return;
    touched.add(id);
    setErr(id, fieldError(id));
    if (id === 'f_tmin' && touched.has('f_tmax')) setErr('f_tmax', fieldError('f_tmax'));
    if (id === 'f_earliest' && touched.has('f_deadline')) setErr('f_deadline', fieldError('f_deadline'));
  });
  form.addEventListener('input', (e) => {
    const id = e.target.id;
    if (id === 'f_mg' || id === 'f_mgunit') updateMgSeconds();
    if (id === 'f_resg') updateResgHelp();
    if (touched.has(id) || e.target.getAttribute('aria-invalid') === 'true') setErr(id, fieldError(id));
  });
  form.addEventListener('change', (e) => {
    if (e.target.id === 'f_mgunit') updateMgSeconds();
    if (e.target.id === 'f_resg') updateResgHelp();
  });
  F('exampleBtn').addEventListener('click', () => { fillForm(EXAMPLE); F('f_title').focus(); });
  F('clearBtn').addEventListener('click', () => { form.reset(); touched.clear(); fillForm(readForm()); updateResgHelp(); updateMgSeconds(); F('f_title').focus(); });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = validate();
    if (!v.ok) {
      F('formMsg').textContent = v.n === 1 ? 'Fix the highlighted field to continue.' : `Fix the ${v.n} highlighted fields to continue.`;
      v.first.focus();
      return;
    }
    F('formMsg').textContent = '';
    run(readForm());
  });

  /* ---------------- health ---------------- */
  async function loadHealth() {
    const note = F('healthNote');
    if (MOCK) { note.innerHTML = '<span class="dot off"></span>Mock mode: no server calls'; return; }
    try {
      const r = await fetch('/api/health');
      if (!r.ok) throw new Error();
      const h = await r.json();
      const parts = [h.ai ? `AI explanations on${h.model ? ` (${esc(h.model)})` : ''}` : 'AI explanations off, numbers still computed'];
      if (h.offline) parts.push('offline sample data');
      note.innerHTML = `<span class="dot ${h.ai && !h.offline ? 'on' : 'off'}"></span>${parts.join(', ')}`;
    } catch { note.innerHTML = '<span class="dot"></span>Planner server not reachable'; }
  }

  /* ---------------- progress ---------------- */
  const progress = F('progress');
  const stepsEl = F('steps');
  let runToken = 0;
  let lastRequest = null;
  let stepTimes = {};
  let lastStatus = {};
  let runStart = 0;
  let clockTimer = null;
  const DEFAULT_STEPS = [
    ['parse', 'Reading your experiment'], ['space-weather', 'Reading space weather (NOAA SWPC)'],
    ['launches', 'Matching upcoming launches (Launch Library 2)'], ['weather', 'Checking launch weather at candidate sites (Open-Meteo)'],
    ['physics', 'Computing orbit, dose, loads and lifetime'], ['rank', 'Scoring compatibility, durability and cost'], ['explain', 'Writing the decision package'],
  ].map(([id, label]) => ({ id, label, status: 'pending', detail: null }));
  const STATE_WORD = { pending: 'Waiting', running: 'Running', done: 'Done', skipped: 'Skipped', error: 'Failed' };

  function secs(ms) { return `${(ms / 1000).toFixed(1)} s`; }
  function trackTimes(steps) {
    const now = performance.now();
    let prevEnd = runStart;
    for (const s of steps) {
      const t = stepTimes[s.id] || (stepTimes[s.id] = {});
      if (s.status === 'running' && t.start == null) { t.start = now; t.seen = true; }
      if (['done', 'skipped', 'error'].includes(s.status)) {
        if (t.start == null) t.start = Math.min(prevEnd, now);
        if (t.end == null) t.end = now;
      }
      if (t.end != null) prevEnd = t.end;
      if (lastStatus[s.id] && lastStatus[s.id] !== s.status && s.status !== 'pending') {
        F('liveStep').textContent = `${s.label}: ${STATE_WORD[s.status] || s.status}${s.detail ? `. ${s.detail}` : ''}`;
      }
      lastStatus[s.id] = s.status;
    }
  }
  function stepState(s) {
    const t = stepTimes[s.id] || {};
    if (s.status === 'running' && t.start != null) return `${secs(performance.now() - t.start)}`;
    if (t.seen && t.start != null && t.end != null && s.status !== 'pending') return `${STATE_WORD[s.status]}, ${secs(t.end - t.start)}`;
    return STATE_WORD[s.status] || s.status;
  }
  function renderSteps(steps) {
    trackTimes(steps);
    stepsEl.innerHTML = steps.map((s) => `
      <li class="step ${esc(s.status)}" data-id="${esc(s.id)}">
        <span class="step-icon" aria-hidden="true"></span>
        <span class="step-label">${esc(s.label)}${s.detail ? `<span class="step-detail">${esc(s.detail)}</span>` : ''}</span>
        <span class="step-state">${esc(stepState(s))}</span>
      </li>`).join('');
    stepsEl._steps = steps;
  }
  function tickClock() {
    F('progressClock').textContent = secs(performance.now() - runStart);
    const steps = stepsEl._steps || [];
    for (const s of steps) {
      if (s.status !== 'running') continue;
      const li = stepsEl.querySelector(`[data-id="${CSS.escape(s.id)}"] .step-state`);
      if (li) li.textContent = stepState(s);
    }
  }
  function stopClock() { clearInterval(clockTimer); clockTimer = null; tickClock(); }

  function startRun() {
    const token = ++runToken;
    stepTimes = {}; lastStatus = {};
    runStart = performance.now();
    progress.hidden = false;
    F('progressError').hidden = true;
    F('progressTitle').textContent = 'Planning your flight';
    F('results').hidden = true;
    F('results').innerHTML = '';
    F('submitBtn').disabled = true;
    F('submitBtn').textContent = 'Finding flight options';
    renderSteps(DEFAULT_STEPS);
    clearInterval(clockTimer);
    clockTimer = setInterval(tickClock, 100);
    progress.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
    return token;
  }
  function endRun() {
    stopClock();
    F('submitBtn').disabled = false;
    F('submitBtn').textContent = 'Find flight options';
  }
  function fail(token, msg) {
    if (token !== runToken) return;
    endRun();
    F('progressTitle').textContent = 'The plan did not finish';
    F('progressErrorText').textContent = msg;
    F('progressError').hidden = false;
    F('retryBtn').focus({ preventScroll: true });
  }
  F('retryBtn').addEventListener('click', () => { if (lastRequest) run(lastRequest); });

  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  async function run(req) {
    lastRequest = req;
    const token = startRun();
    if (MOCK) return runMock(token);
    let res; let body = {};
    try {
      res = await fetch('/api/plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req) });
      body = await res.json().catch(() => ({}));
    } catch {
      return fail(token, 'Could not reach the planner server. Check that it is running, then try again.');
    }
    if (token !== runToken) return;
    if (!res.ok || !body.plan_id) {
      const msg = body.error || `The planner answered with an error (${res.status}).`;
      if (res.status === 400) F('formMsg').textContent = msg;
      return fail(token, msg);
    }
    const id = body.plan_id;
    let misses = 0;
    for (;;) {
      await wait(POLL_MS);
      if (token !== runToken) return;
      let data;
      try {
        const r = await fetch(`/api/plan/${encodeURIComponent(id)}`, { cache: 'no-store' });
        data = await r.json().catch(() => ({}));
        if (!r.ok) {
          if (r.status === 404) return fail(token, 'The planner no longer has this plan, probably because the server restarted. Try again.');
          throw new Error(data.error || String(r.status));
        }
        misses = 0;
      } catch {
        if (++misses >= 6) return fail(token, 'Lost contact with the planner while it was working. Check the server, then try again.');
        continue;
      }
      if (Array.isArray(data.steps) && data.steps.length) renderSteps(data.steps);
      if (data.status === 'done' && data.result) { endRun(); return showResult(data.result, false); }
      if (data.status === 'error') return fail(token, data.error || 'The plan run stopped with an error.');
    }
  }

  async function runMock(token) {
    try {
      const s = await fetch('mock/plan-steps.json', { cache: 'no-store' }).then((r) => r.json());
      for (const frame of s.frames) {
        await wait(POLL_MS);
        if (token !== runToken) return;
        renderSteps(frame.steps);
      }
      const result = await fetch('mock/plan-result.json', { cache: 'no-store' }).then((r) => r.json());
      if (token !== runToken) return;
      endRun();
      showResult(result, true);
    } catch {
      fail(token, 'Could not load the mock files in /mock. Serve the public folder over HTTP, then try again.');
    }
  }

  /* ---------------- results ---------------- */
  let current = null;

  function showResult(result, isMock) {
    current = { result, isMock };
    F('progressTitle').textContent = 'Plan ready';
    const el = F('results');
    try {
      el.innerHTML = renderResult(result, isMock);
    } catch (err) {
      console.error(err);
      el.innerHTML = `<div class="notes"><p class="note">The plan finished, but this page could not display it (${esc(err.message)}). The raw plan is at <a href="/api/plan/${esc(result.plan_id)}">/api/plan/${esc(result.plan_id)}</a>.</p></div>`;
    }
    el.hidden = false;
    wireResult(el);
    el.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
    el.focus({ preventScroll: true });
  }

  function tripHref(result, opt, isMock) {
    if (isMock) {
      const k = opt.profile && opt.profile.kind;
      return `trip.html?demo=1${k && k !== 'orbit' ? `&kind=${encodeURIComponent(k)}` : ''}`;
    }
    return `trip.html?plan=${encodeURIComponent(result.plan_id)}&option=${encodeURIComponent(opt.id)}&back=${encodeURIComponent('report.html?plan=' + result.plan_id)}`;
  }

  function renderResult(r, isMock) {
    const options = Array.isArray(r.options) ? r.options.slice().sort((a, b) => (a.rank || 99) - (b.rank || 99)) : [];
    const recId = r.recommendation && r.recommendation.option_id;
    const top = options.find((o) => o.id === recId) || options[0];
    const out = [];

    // warnings
    const warnings = (r.warnings || []).slice();
    const ai = r.ai || {};
    const aiMentioned = warnings.some((w) => /openai|ai explanation|api key/i.test(w));
    if (!ai.enabled && !aiMentioned) warnings.unshift('AI explanations are off because no OpenAI key is set on the server. Every number is still computed by the planning engine; the text is a plain template.');
    if (ai.enabled && ai.error && !aiMentioned) warnings.unshift(`The AI explanation step failed (${ai.error}), so template text is shown. The numbers are unaffected.`);
    if (isMock && !warnings.some((w) => /mock/i.test(w))) warnings.unshift('Mock data: this page is showing public/mock/plan-result.json, not a real plan run.');
    const uniq = [...new Set(warnings)];
    if (uniq.length) out.push(`<div class="notes" role="status">${uniq.map((w, i) => `<p class="note${/mock/i.test(w) ? ' mock' : ''}">${esc(w)}</p>`).join('')}</div>`);

    // recommendation
    if (top) {
      const L = top.launch || {}; const P = top.profile || {};
      out.push(`
      <section class="panel reco" aria-labelledby="recoTitle">
        <p class="reco-kicker">${top.shown_despite_failures ? 'Closest option' : 'Recommended option'}, ranked 1 of ${options.length}${ai.enabled && ai.model ? `, explained by ${esc(ai.model)}` : ''}</p>
        <h2 id="recoTitle">${esc((top.platform || {}).name || 'Flight option')}${L.mission ? ` on ${esc(L.mission)}` : ''}</h2>
        ${hardFailText(top) ? `<p class="summary" style="color:var(--heat)">${esc(hardFailText(top))}</p>` : ''}
        <p class="summary">${esc((r.recommendation && r.recommendation.summary) || (top.ai && top.ai.why) || '')}</p>
        <div class="reco-facts">
          ${fact('Launch', `${esc(L.city || L.site_name || '–')}`)}
          ${fact('When', esc(windowText(L)))}
          ${fact('Microgravity', esc(fmtDuration(P.microgravity_s)))}
          ${fact('Residual', esc(fmtG(P.residual_g)))}
          ${fact('Estimated cost', esc(fmtRange((top.cost || {}).low_usd, (top.cost || {}).high_usd)))}
        </div>
        <div class="reco-actions">
          <a class="btn btn-primary" href="${esc(tripHref(r, top, isMock))}">Visualize trip</a>
          <a class="btn btn-quiet" href="#${esc(top.id)}" data-goto="${esc(top.id)}">See the full assessment</a>
          <button class="btn btn-text" type="button" data-edit>Change inputs</button>
        </div>
      </section>`);
    } else {
      out.push(`<section class="panel reco"><h2>No flight fits these needs yet.</h2><p class="summary">${esc((r.recommendation && r.recommendation.summary) || 'Every platform failed a hard requirement. See the rejected platforms below for the reasons, then relax a requirement and try again.')}</p><div class="reco-actions"><button class="btn btn-primary" type="button" data-edit>Change inputs</button></div></section>`);
    }

    // spec review + conditions now
    out.push(`<div class="two">${renderSpec(r.spec || {})}${renderConditions(r.space_weather_now, r.sources || [])}</div>`);

    // chart
    if (options.length) out.push(renderChart(options, r.spec || {}, (r.input && r.input.needs) || {}, top));

    // ranked list
    if (options.length) {
      out.push(`<section aria-labelledby="optsTitle">
        <h2 class="sec-title" id="optsTitle">Flight options, ranked</h2>
        <p class="sec-sub">Ranked by how well each option meets your needs, how much margin your sample keeps, and cost. Open an option for the 14 checks, launch weather, space weather and the orbital environment.</p>
        <ol class="ranked">${options.map((o) => renderOption(r, o, o === top, isMock)).join('')}</ol>
      </section>`);
    }

    // rejected
    if ((r.rejected || []).length) {
      out.push(`<section class="panel" aria-labelledby="rejTitle">
        <div class="panel-head"><h2 id="rejTitle">Platforms ruled out</h2><span class="meta">${r.rejected.length} failed a hard requirement</span></div>
        <ul class="rej-list">${r.rejected.map((x) => `<li><b>${esc(x.platform_name || x.platform_id)}</b><span>${esc(x.reason)}</span></li>`).join('')}</ul>
      </section>`);
    }

    // sources
    if ((r.sources || []).length) {
      out.push(`<section class="panel" aria-labelledby="srcTitle">
        <div class="panel-head"><h2 id="srcTitle">Where the numbers come from</h2><span class="meta">Plan ${esc(r.plan_id || '')}, created ${esc(fmtFetched(r.created_at))}</span></div>
        <ul class="src-list">${r.sources.map((s) => `<li>
          <span>${s.url ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.name || s.id)}</a>` : esc(s.name || s.id)}${s.sample ? '<span class="flag">Sample data</span>' : '<span class="flag live">Live</span>'}</span>
          <span class="src-time">Fetched ${esc(fmtFetched(s.fetched_at))}</span>
          ${s.note ? `<span class="src-note">${esc(s.note)}</span>` : ''}
        </li>`).join('')}</ul>
        <p class="cond-foot">Costs and platform constants are estimates, explained in each option's cost note. The full method for every number is in DATA_SOURCES.md in the project repository.</p>
      </section>`);
    }
    return out.join('');
  }

  const fact = (k, v) => `<div class="fact"><span>${k}</span><b>${v}</b></div>`;

  function renderSpec(spec) {
    const as = Array.isArray(spec.assumptions) ? spec.assumptions : [];
    return `<section class="panel" aria-labelledby="specTitle">
      <div class="panel-head"><h2 id="specTitle">Confirm what was assumed</h2><span class="meta" id="specCount">${as.length ? `0 of ${as.length} confirmed` : ''}</span></div>
      ${as.length ? `<p class="blk-sub" style="margin:8px 0 4px">These values were not in your form, so the planner filled them in. Tick each one you agree with; change the form for any that are wrong.</p>
      <ul class="spec-list">${as.map((a, i) => `<li><label class="spec-item"><input type="checkbox" data-assume="${i}"> <span>${esc(a)}</span></label></li>`).join('')}</ul>`
        : '<p class="blk-sub" style="margin-top:10px">Nothing was assumed. Every value came from your form.</p>'}
      <p class="spec-meta">
        ${spec.material_class ? `Material class: <b>${esc(spec.material_class.replace(/-/g, ' '))}</b>. ` : ''}
        ${spec.duration_rationale ? `Why this much microgravity: ${esc(spec.duration_rationale)}` : ''}
      </p>
    </section>`;
  }

  function renderConditions(sw, sources) {
    if (!sw) return '<section class="panel"><div class="panel-head"><h2>Conditions now</h2></div><p class="blk-sub" style="margin-top:10px">Space weather was not available for this plan.</p></section>';
    const srcNames = (sw.sources || []).map((id) => (sources.find((s) => s.id === id) || {}).name || id);
    const sc = sw.scales || {};
    const scaleHot = (sc.R || 0) + (sc.S || 0) + (sc.G || 0) > 0;
    const xc = String(sw.xray_class || '');
    const rows = [
      ['Kp index now', fmtNum(sw.kp_now, 2), '', 'Geomagnetic activity from 0 to 9. 5 or more is a storm, which heats the upper atmosphere and raises drag.', sw.kp_now >= 5],
      ['Kp, highest in 24 h', fmtNum(sw.kp_max_24h, 2), '', 'The peak over the last day, a better guide to how unsettled the field is than one reading.', sw.kp_max_24h >= 5],
      ['Solar wind speed', fmtNum(sw.solar_wind_kms), 'km/s', 'Measured upstream of Earth. 300 to 500 is typical; above 600 often drives storms.', sw.solar_wind_kms >= 600],
      ['Magnetic field Bz', fmtNum(sw.bz_nt, 1), `nT${isNum(sw.bt_nt) ? `, Bt ${fmtNum(sw.bt_nt, 1)}` : ''}`, 'North-south part of the solar wind field. Strongly negative, below -10 nT, lets energy into the magnetosphere.', sw.bz_nt <= -10],
      ['Protons above 10 MeV', sig(sw.proton_10mev_pfu, 2), 'pfu', 'Energetic particle flux. 10 pfu or more is a radiation storm that adds dose in polar and high orbits.', sw.proton_10mev_pfu >= 10],
      ['Solar X-rays', esc(xc || '–'), isNum(sw.xray_flux_wm2) ? fmtSci(sw.xray_flux_wm2, 'W/m²') : '', 'Flare class from A (quiet) through B, C, M to X. M and X flares can black out radio and often come before proton events.', /^[MX]/.test(xc)],
      ['Solar radio flux F10.7', fmtNum(sw.f107_now), `sfu${isNum(sw.f107_90d_mean) ? `, 90-day mean ${fmtNum(sw.f107_90d_mean)}` : ''}`, 'A stand-in for extreme ultraviolet heating. Higher values thicken the upper atmosphere and shorten orbital lifetime.', sw.f107_now >= 200],
      ['NOAA scales', `R${sc.R ?? '–'} S${sc.S ?? '–'} G${sc.G ?? '–'}`, '', 'Radio blackout, radiation storm and geomagnetic storm, each from 0 to 5. 0 means none.', scaleHot],
    ];
    return `<section class="panel" aria-labelledby="condTitle">
      <div class="panel-head"><h2 id="condTitle">Conditions now</h2><span class="meta">Space weather${sw.sample ? '<span class="flag">Sample data</span>' : ''}</span></div>
      <ul class="cond-list">${rows.map(([k, v, u, e, hot]) => `<li class="cond${hot ? ' hot' : ''}"><span class="cond-k">${esc(k)}</span><span class="cond-v">${v}${u ? `<small>${u}</small>` : ''}</span><span class="cond-e">${esc(e)}</span></li>`).join('')}</ul>
      ${kpBars(sw.kp_forecast)}
      <p class="cond-foot">Source: ${esc(srcNames.join(', ') || 'NOAA Space Weather Prediction Center')}. Fetched ${esc(fmtFetched(sw.fetched_at))}${sw.sample ? '. These are saved sample values, not a live reading' : ''}.</p>
    </section>`;
  }

  function kpBars(fc) {
    const pts = (Array.isArray(fc) ? fc : []).filter((p) => isNum(p.kp)).slice(0, 24);
    if (pts.length < 3) return '';
    const W = 300; const H = 46; const bw = W / pts.length;
    const y = (k) => H - (Math.min(k, 9) / 9) * (H - 2);
    const first = parseDate(pts[0].time_tag);
    const lastP = parseDate(pts[pts.length - 1].time_tag);
    return `<svg class="kp-bars" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="NOAA Kp forecast for the next ${pts.length * 3} hours, highest ${fmtNum(Math.max(...pts.map((p) => p.kp)), 2)}">
      <line x1="0" x2="${W}" y1="${y(5)}" y2="${y(5)}" vector-effect="non-scaling-stroke"/>
      ${pts.map((p, i) => `<rect x="${(i * bw + 1).toFixed(1)}" y="${y(p.kp).toFixed(1)}" width="${(bw - 2).toFixed(1)}" height="${(H - y(p.kp)).toFixed(1)}" class="${p.kp >= 5 ? 'hot' : ''}"/>`).join('')}
    </svg>
    <p class="kp-legend"><span>NOAA Kp forecast${first ? `, ${fmtDay(first)}` : ''} to ${lastP ? fmtDay(lastP) : ''}</span><span>Dashed line: storm level, Kp 5</span></p>`;
  }

  /* chart: cost vs usable microgravity, both log */
  const QUALITY = [[1e-2, '#ff8a52'], [1e-3, '#e9a46a'], [1e-4, '#d6b47c'], [1e-5, '#8fd3a8'], [1e-6, '#a4b8ff']];
  function qualityColor(g) {
    if (!isNum(g) || g <= 0) return '#959cab';
    for (let i = QUALITY.length - 1; i >= 0; i--) if (g <= QUALITY[i][0] * 1.0001) return QUALITY[i][1];
    return QUALITY[0][1];
  }
  function renderChart(options, spec, needs, top) {
    const pts = options.map((o) => {
      const c = o.cost || {}; const p = o.profile || {};
      const est = isNum(c.estimate_usd) ? c.estimate_usd : (isNum(c.low_usd) && isNum(c.high_usd) ? Math.sqrt(c.low_usd * c.high_usd) : null);
      return { o, est, lo: isNum(c.low_usd) ? c.low_usd : est, hi: isNum(c.high_usd) ? c.high_usd : est, mg: p.microgravity_s, g: p.residual_g };
    }).filter((p) => isNum(p.est) && p.est > 0 && isNum(p.mg) && p.mg > 0);
    if (!pts.length) return '';
    const budget = isNum(spec.budget_usd) ? spec.budget_usd : needs.budget_usd;
    const need = isNum((spec.needs || {}).microgravity_min_s) ? spec.needs.microgravity_min_s : needs.microgravity_min_s;
    const W = Math.round(Math.max(340, Math.min(920, window.innerWidth - 90))); const H = W < 640 ? 300 : 360; const m = { l: W < 640 ? 58 : 70, r: W < 640 ? 14 : 24, t: 18, b: 50 };
    const xs = pts.flatMap((p) => [p.lo, p.hi]).concat(isNum(budget) && budget > 0 ? [budget] : []);
    const ys = pts.map((p) => p.mg).concat(isNum(need) && need > 0 ? [need] : []);
    const x0 = Math.log10(Math.min(...xs) / 1.6); const x1 = Math.log10(Math.max(...xs) * 1.6);
    const y0 = Math.log10(Math.min(...ys) / 3); const y1 = Math.log10(Math.max(...ys) * 3);
    const X = (v) => m.l + ((Math.log10(v) - x0) / (x1 - x0 || 1)) * (W - m.l - m.r);
    const Y = (v) => H - m.b - ((Math.log10(v) - y0) / (y1 - y0 || 1)) * (H - m.t - m.b);
    const xt = [];
    for (let e = Math.floor(x0); e <= Math.ceil(x1); e++) for (const k of [1, 2, 5]) { const v = k * 10 ** e; const lv = Math.log10(v); if (lv >= x0 && lv <= x1) xt.push(v); }
    const xTicks = xt.length > (W < 640 ? 5 : 8) ? xt.filter((v) => /^1|^5/.test(String(v))) : xt;
    const YT = [[1, '1 s'], [10, '10 s'], [60, '1 min'], [600, '10 min'], [3600, '1 h'], [86400, '1 d'], [604800, '1 week'], [2592000, '30 d'], [31536000, '1 year']];
    const yTicks = YT.filter(([v]) => Math.log10(v) >= y0 && Math.log10(v) <= y1);
    // Pareto frontier: cheaper and longer is better
    const sorted = pts.slice().sort((a, b) => a.est - b.est || b.mg - a.mg);
    const front = []; let best = -Infinity;
    for (const p of sorted) if (p.mg > best) { front.push(p); best = p.mg; }
    const plotR = W - m.r; const plotB = H - m.b;
    // staircase: up from the axis at the cheapest point, step to each better point, then flat to the right edge
    let frontPath = '';
    front.forEach((p, i) => {
      const px = X(p.est).toFixed(1); const py = Y(p.mg).toFixed(1);
      frontPath += i === 0 ? `M${px},${plotB} V${py}` : ` H${px} V${py}`;
    });
    frontPath += ` H${plotR}`;
    return `<section class="panel chart-panel" aria-labelledby="chartTitle">
      <div class="panel-head"><h2 id="chartTitle">Cost against usable microgravity</h2><span class="meta">Both axes logarithmic. Costs are estimates.</span></div>
      <div class="chart-wrap">
      <svg class="chart" viewBox="0 0 ${W} ${H}" role="group" aria-label="Chart of estimated cost against usable microgravity for ${pts.length} options. Select a point to jump to that option.">
        <g class="grid">
          ${xTicks.map((v) => `<line x1="${X(v).toFixed(1)}" x2="${X(v).toFixed(1)}" y1="${m.t}" y2="${plotB}"/>`).join('')}
          ${yTicks.map(([v]) => `<line x1="${m.l}" x2="${plotR}" y1="${Y(v).toFixed(1)}" y2="${Y(v).toFixed(1)}"/>`).join('')}
        </g>
        <g class="axis">
          <path d="M${m.l},${m.t} V${plotB} H${plotR}" fill="none"/>
          ${xTicks.map((v) => `<text x="${X(v).toFixed(1)}" y="${plotB + 18}" text-anchor="middle">${fmtUSD(v)}</text>`).join('')}
          ${yTicks.map(([v, l]) => `<text x="${m.l - 8}" y="${(Y(v) + 4).toFixed(1)}" text-anchor="end">${l}</text>`).join('')}
          <text class="axis-title" x="${(m.l + plotR) / 2}" y="${H - 8}" text-anchor="middle">Estimated cost, bar shows low to high</text>
          <text class="axis-title" transform="translate(14 ${(m.t + plotB) / 2}) rotate(-90)" text-anchor="middle">Usable microgravity</text>
        </g>
        ${isNum(need) && need > 0 ? `<line class="need" x1="${m.l}" x2="${plotR}" y1="${Y(need).toFixed(1)}" y2="${Y(need).toFixed(1)}"/><text class="need-label" x="${plotR - 4}" y="${(Y(need) - 6).toFixed(1)}" text-anchor="end">Your minimum, ${fmtDuration(need)}</text>` : ''}
        ${isNum(budget) && budget > 0 ? `<line class="need" x1="${X(budget).toFixed(1)}" x2="${X(budget).toFixed(1)}" y1="${m.t}" y2="${plotB}"/><text class="need-label" x="${(X(budget) + 6).toFixed(1)}" y="${m.t + 12}">Your budget, ${fmtUSD(budget)}</text>` : ''}
        <path class="frontier" d="${frontPath}"/>
        ${pts.map((p) => `<line class="range" x1="${X(p.lo).toFixed(1)}" x2="${X(p.hi).toFixed(1)}" y1="${Y(p.mg).toFixed(1)}" y2="${Y(p.mg).toFixed(1)}" stroke="${qualityColor(p.g)}"/>`).join('')}
        ${(() => { // group points that sit on top of each other so their rank labels stay readable
          const groups = [];
          pts.slice().sort((a, b) => a.o.rank - b.o.rank).forEach((p) => { const g = groups.find((q) => Math.hypot(X(q[0].est) - X(p.est), Y(q[0].mg) - Y(p.mg)) < 16); if (g) g.push(p); else groups.push([p]); });
          pts.forEach((p) => { const g = groups.find((q) => q.includes(p)); p.label = g[0] === p ? g.map((q) => q.o.rank).join(', ') : ''; });
          groups.forEach((g) => { const p = g[0]; p.left = groups.some((q) => q !== g && Math.abs(Y(q[0].mg) - Y(p.mg)) < 16 && X(q[0].est) - X(p.est) > 0 && X(q[0].est) - X(p.est) < 70); });
        })() || ''}
        ${pts.slice().reverse().map((p) => {
          const cx = X(p.est).toFixed(1); const cy = Y(p.mg).toFixed(1); const isTop = p.o === top; const r = isTop ? 10 : 8;
          const label = `Option ${p.o.rank}: ${(p.o.platform || {}).name || ''}. Estimated ${fmtUSD(p.est)}, ${fmtDuration(p.mg)} of microgravity at ${fmtG(p.g)}.`;
          return `<g class="pt${isTop ? ' top' : ''}" tabindex="0" role="button" data-goto="${esc(p.o.id)}" aria-label="${esc(label)}">
            <title>${esc(label)}</title>
            <circle class="ring" cx="${cx}" cy="${cy}" r="${r + 5}"/>
            <circle class="dotc" cx="${cx}" cy="${cy}" r="${r}" fill="${qualityColor(p.g)}"/>
            ${p.label ? `<text x="${(p.left ? +cx - r - 4 : +cx + r + 4).toFixed(1)}" y="${(+cy - r + 2).toFixed(1)}"${p.left ? ' text-anchor="end"' : ''}>${esc(p.label)}</text>` : ''}
          </g>`;
        }).join('')}
      </svg>
      </div>
      <div class="chart-legend">
        <span class="lg-q">Residual acceleration, at or below: ${QUALITY.map(([g, c]) => `<b><i class="lg-dot" style="background:${c}"></i>${fmtG(g)}</b>`).join('')}</span>
        <span><i class="lg-bar"></i>Cost range</span>
        <span><i class="lg-line"></i>Best trade-off line: no option is both cheaper and longer than a point on it</span>
      </div>
    </section>`;
  }

  function checkMap(o) { const m = {}; (o.checks || []).forEach((c) => { m[c.id] = c; }); return m; }
  // options the engine kept only because too few platforms passed the hard requirements
  const HARD_CHECKS = ['duration', 'return', 'mass_volume', 'hazard', 'schedule'];
  function hardFailText(o) {
    if (!o || !o.shown_despite_failures) return '';
    const f = (o.checks || []).filter((c) => c.status === 'fail' && HARD_CHECKS.includes(c.id)).map((c) => c.label.toLowerCase());
    return `Shown although it fails a hard requirement${f.length ? ` (${f.join(', ')})` : ''}, because too few options pass.`;
  }
  function tally(checks) {
    const t = { pass: 0, warn: 0, fail: 0 };
    (checks || []).forEach((c) => { if (t[c.status] != null) t[c.status]++; });
    return `<span class="tally"><span class="mark pass">${t.pass} pass</span>${t.warn ? `<span class="mark warn">${t.warn} warn</span>` : ''}${t.fail ? `<span class="mark fail">${t.fail} fail</span>` : ''}</span>`;
  }
  const STATUS_WORD = { pass: 'Pass', warn: 'Warning', fail: 'Fail' };

  function dateSource(L) {
    if (L.date_source === 'launch-library-2') return `<span class="flag live">Real launch</span> ${esc(L.mission || 'Listed launch')} on ${esc(L.vehicle || 'a listed vehicle')}, from Launch Library 2${L.net_precision ? `, date known to the ${esc(precisionWords(L.net_precision))}` : ''}.`;
    if (L.date_source === 'cadence-estimate') return `<span class="flag">Estimated</span> No launch is published for your dates. This window is estimated from the site's usual cadence.`;
    if (L.date_source === 'on-demand') return '<span class="flag est">On demand</span> Flies when booked; the date is set with the provider.';
    return esc(L.date_source || '');
  }
  function windowText(L) {
    const a = parseDate(L.window_start); const b = parseDate(L.window_end);
    if (L.date_source === 'cadence-estimate' && a && b) return `${fmtDay(a)} to ${fmtDay(b)}`;
    if (L.date_source === 'cadence-estimate' && a) return `Around ${fmtWhen(L.window_start, 'month')}`; // an estimate, so no day or hour
    if (L.date_source === 'on-demand' && a) return `From ${fmtDay(a)}`;
    const s = fmtWhen(L.window_start, L.net_precision);
    return b && L.date_source !== 'launch-library-2' ? `${s} to ${fmtDay(b)}` : s;
  }

  function metricCell(label, value, sub, check) {
    const st = check ? check.status : '';
    return `<div class="metric ${st === 'warn' || st === 'fail' ? st : ''}"><span>${label}</span><b>${value}</b>${sub ? `<small>${sub}</small>` : ''}</div>`;
  }

  function renderOption(r, o, isTop, isMock) {
    const L = o.launch || {}; const P = o.profile || {}; const M = o.metrics || {}; const C = o.cost || {};
    const cm = checkMap(o); const A = o.ai || {};
    const plat = o.platform || {};
    const peak = Math.max(isNum(M.peak_launch_g) ? M.peak_launch_g : 0, isNum(M.peak_reentry_g) ? M.peak_reentry_g : 0) || null;
    const land = o.landing || {};
    return `<li>
      <details class="opt${isTop ? ' opt-top' : ''}" id="${esc(o.id)}"${isTop ? ' open' : ''}>
        <summary class="opt-sum">
          <span class="opt-rank" aria-label="Rank ${esc(o.rank)}">${esc(o.rank)}</span>
          <span class="opt-main">
            <span class="opt-name" role="heading" aria-level="3">${esc(plat.name || plat.id || 'Option')}</span>
            <span class="opt-where" style="display:block">${esc(KIND[plat.kind] || plat.kind || '')}${L.site_name ? `, from ${esc(L.site_name)}` : ''}${L.city ? `, ${esc(L.city)}` : ''}${L.country ? ` (${esc(L.country)})` : ''}</span>
            <span class="opt-when" style="display:block">${esc(windowText(L))}${L.vehicle ? `, ${esc(L.vehicle)}` : ''}${L.date_source === 'launch-library-2' ? ', real launch' : L.date_source === 'cadence-estimate' ? ', estimated date' : L.date_source === 'on-demand' ? ', on demand' : ''}</span>
            ${A.headline ? `<span class="opt-head-line" style="display:block">${esc(A.headline)}</span>` : ''}
            ${hardFailText(o) ? `<span class="opt-when" style="display:block;color:var(--heat)">${esc(hardFailText(o))}</span>` : ''}
          </span>
          <span class="opt-right">
            <span class="score">Score <b>${isNum(o.score) ? Math.round(o.score * 100) : '–'}</b></span>
            ${tally(o.checks)}
            <span class="chev" aria-hidden="true"></span>
          </span>
        </summary>
        <div class="opt-body">
          <div class="metrics">
            ${metricCell('Usable microgravity', esc(fmtDuration(P.microgravity_s)), cm.duration ? `need ${esc(cm.duration.limit)}` : '', cm.duration)}
            ${metricCell('Residual acceleration', esc(fmtG(P.residual_g)), P.residual_range ? `range ${esc(prettyE(P.residual_range))}` : cm.quality ? `limit ${esc(cm.quality.limit)}` : '', cm.quality)}
            ${metricCell('Mission length', esc(fmtDuration(P.mission_duration_s)), '', null)}
            ${metricCell('Time to your lab', isNum(P.time_to_lab_h) ? `${fmtNum(P.time_to_lab_h)} h` : 'Not returned', cm.time_to_lab ? `limit ${esc(cm.time_to_lab.limit)}` : '', cm.time_to_lab)}
            ${metricCell('Total dose', isNum(M.dose_total_mgy) ? `${sig(M.dose_total_mgy, 3)} mGy` : '–', cm.radiation ? `limit ${esc(cm.radiation.limit)}` : '', cm.radiation)}
            ${metricCell('Peak load', peak ? `${sig(peak, 3)} g` : '–', `launch ${isNum(M.peak_launch_g) ? sig(M.peak_launch_g, 3) : '–'}, return ${isNum(M.peak_reentry_g) ? sig(M.peak_reentry_g, 3) : '–'}`, cm.loads)}
            ${metricCell('Cost, estimate', esc(fmtRange(C.low_usd, C.high_usd)), isNum(C.estimate_usd) ? `central ${esc(fmtUSD(C.estimate_usd))}` : '', cm.budget)}
          </div>
          <div class="opt-ai">
            <div><h4>Why this option</h4><p>${esc(prettyE(A.why || (o.compatibility || {}).summary || ''))}</p></div>
            <div class="risks"><h4>Risks</h4>${listOr(A.risks, 'None flagged.')}</div>
            <div class="verify"><h4>What to verify</h4>${listOr(A.verify, 'Nothing extra.')}</div>
          </div>
          <p class="scores-line">Compatibility <b>${isNum((o.compatibility || {}).score) ? Math.round(o.compatibility.score * 100) : '–'}</b>: ${esc((o.compatibility || {}).summary || '')} Durability <b>${isNum((o.durability || {}).score) ? Math.round(o.durability.score * 100) : '–'}</b>: ${esc((o.durability || {}).summary || '')}</p>
          <details class="checks-d">
            <summary>The ${(o.checks || []).length} checks ${tally(o.checks)}<span class="chev" aria-hidden="true"></span></summary>
            <table class="check-table">
              <thead><tr><th>Check</th><th>Result</th><th>Value</th><th>Limit</th><th>Detail</th></tr></thead>
              <tbody>${(o.checks || []).map((c) => `<tr><td>${esc(c.label)}</td><td><span class="mark ${esc(c.status)}">${STATUS_WORD[c.status] || esc(c.status)}</span></td><td class="c-v">${esc(prettyE(c.value))}</td><td class="c-l">${esc(prettyE(c.limit))}</td><td class="c-d">${esc(prettyE(c.detail))}</td></tr>`).join('')}</tbody>
            </table>
          </details>
          <div class="blocks">
            ${renderLaunchBlock(o, r.sources || [])}
            ${renderSpaceBlock(o)}
            ${renderOrbitBlock(o)}
            ${renderDurability(o)}
          </div>
          <div class="opt-foot">
            <p class="cost-basis"><b>Date.</b> ${dateSource(L)}${L.match_reason ? ` Matched as a ${esc(L.match_reason)}.` : ''} ${land.kind === 'none' ? esc(land.name || 'No sample return') : `Returns to ${esc(land.name || 'a recovery zone')}${land.kind ? ` (${esc(LANDING[land.kind] || land.kind)})` : ''}`}.<br><b>Cost.</b> ${esc(C.basis || 'Estimate.')}${isNum(C.per_microgravity_minute_usd) ? ` About ${esc(fmtUSD(C.per_microgravity_minute_usd))} per minute of microgravity.` : ''}</p>
            <a class="btn btn-primary btn-sm" href="${esc(tripHref(r, o, isMock))}">Visualize trip${isMock ? ' (sample render)' : ''}</a>
          </div>
        </div>
      </details>
    </li>`;
  }
  function listOr(arr, empty) {
    const a = (Array.isArray(arr) ? arr : []).filter(Boolean);
    return a.length ? `<ul>${a.map((x) => `<li>${esc(prettyE(x))}</li>`).join('')}</ul>` : `<p>${esc(empty)}</p>`;
  }
  const kv = (rows) => `<dl class="kv">${rows.filter(Boolean).map(([k, v, cls]) => `<dt>${esc(k)}</dt><dd${cls ? ` class="${esc(cls)}"` : ''}>${v}</dd>`).join('')}</dl>`;

  function renderLaunchBlock(o, sources) {
    const w = (o.conditions || {}).launch_weather || {};
    if (!w.mode || w.mode === 'not-applicable') {
      return `<div class="blk"><h4>Launch weather</h4><p class="blk-sub">Not needed: this platform does not depend on weather at a launch pad.</p></div>`;
    }
    const v = w.values || {};
    // every Open-Meteo request shares one source id, so match the exact request (id + url) first
    const src = sources.find((s) => s.id === w.source_id && w.source_url && s.url === w.source_url) || sources.find((s) => s.id === w.source_id);
    const modeText = w.mode === 'forecast' ? `Forecast for the ${w.window_hours || ''} h launch window` : `Climatology: how often past weather at this site allowed launch around this date${isNum(w.days_evaluated) ? ` (${w.days_evaluated} days checked)` : ''}, because the launch is beyond the 16-day forecast range`;
    return `<div class="blk"><h4>Launch weather</h4>
      <p class="blk-sub">${esc(modeText)}.</p>
      <div class="big-prob"><b>${pct(w.go_probability)}</b><span>chance the weather allows launch${w.worst_factor ? `; most limiting: ${esc(w.worst_factor)}` : ''}</span></div>
      ${kv([
        isNum(v.wind_speed_kt) && ['Surface wind', `${fmtNum(v.wind_speed_kt)} kt`],
        isNum(v.wind_gust_kt) && ['Surface gusts', `${fmtNum(v.wind_gust_kt)} kt`],
        isNum(v.upper_wind_kt) && ['Upper-level wind', `${fmtNum(v.upper_wind_kt)} kt`],
        isNum(v.cape_jkg) && ['Storm energy (CAPE)', `${fmtNum(v.cape_jkg)} J/kg`],
        isNum(v.precip_prob_pct) && ['Chance of rain', `${fmtNum(v.precip_prob_pct)} %`],
        isNum(v.cloud_low_pct) && ['Low cloud', `${fmtNum(v.cloud_low_pct)} %`],
        isNum(v.cloud_mean_pct) && ['Mean cloud cover', `${fmtNum(v.cloud_mean_pct)} %`],
        isNum(v.precip_mm) && ['Precipitation', `${fmtNum(v.precip_mm, 1)} mm`],
        isNum(v.temp_c) && ['Temperature', `${fmtNum(v.temp_c)} °C`],
      ])}
      <p class="blk-sub" style="margin-top:8px">${esc(w.source_name || (src ? src.name : w.source_id || 'Open-Meteo'))}, fetched ${esc(fmtFetched(w.fetched_at || (src && src.fetched_at)))}${(src && src.sample) || w.sample ? '<span class="flag">Sample data</span>' : ''}</p>
    </div>`;
  }
  function renderSpaceBlock(o) {
    const s = (o.conditions || {}).space_weather || {};
    if (!s.mode || s.mode === 'not-applicable') return `<div class="blk"><h4>Space weather at the window</h4><p class="blk-sub">Not relevant for this platform.</p></div>`;
    const MODE = { 'kp-forecast': 'NOAA 3-day Kp forecast', '27-day-outlook': 'NOAA 27-day outlook', 'solar-cycle-forecast': 'NOAA solar cycle forecast for the launch month' };
    return `<div class="blk"><h4>Space weather at the window</h4>
      <p class="blk-sub">From the ${esc(MODE[s.mode] || s.mode)}.</p>
      ${kv([
        ['Risk', esc(s.risk ? s.risk[0].toUpperCase() + s.risk.slice(1) : '–'), s.risk === 'high' ? 'fail' : s.risk === 'moderate' ? 'warn' : ''],
        isNum(s.kp_expected) && ['Expected Kp', fmtNum(s.kp_expected, 1)],
        isNum(s.ap_expected) && ['Expected Ap', fmtNum(s.ap_expected)],
        isNum(s.f107) && ['F10.7 solar flux', `${fmtNum(s.f107)} sfu`],
      ])}
      ${s.note ? `<p class="blk-sub" style="margin-top:8px">${esc(s.note)}</p>` : ''}
    </div>`;
  }
  function renderOrbitBlock(o) {
    const e = (o.conditions || {}).orbital_env; const P = o.profile || {}; const M = o.metrics || {};
    if (!e) {
      return `<div class="blk"><h4>Flight profile</h4><p class="blk-sub">No orbit: this is a ${esc(P.kind || 'short')} flight.</p>${kv([
        isNum(P.altitude_km) && ['Peak altitude', `${fmtNum(P.altitude_km)} km`],
        isNum(P.microgravity_s) && ['Microgravity', fmtDuration(P.microgravity_s)],
        isNum(P.mission_duration_s) && ['Flight time', fmtDuration(P.mission_duration_s)],
        isNum(M.vibration_grms) && ['Random vibration', `${sig(M.vibration_grms, 2)} grms`],
      ])}</div>`;
    }
    return `<div class="blk"><h4>Orbital environment</h4>
      <p class="blk-sub">${isNum(P.altitude_km) ? `${fmtNum(P.altitude_km)} km` : ''}${isNum(P.inclination_deg) ? `, ${fmtNum(P.inclination_deg, 1)}° inclination` : ''}${isNum(P.period_min) ? `, ${fmtNum(P.period_min, 1)} min per orbit` : ''}.</p>
      ${kv([
        isNum(e.density_kg_m3) && ['Air density', fmtSci(e.density_kg_m3, 'kg/m³')],
        isNum(e.drag_residual_g) && ['Drag acceleration', fmtG(e.drag_residual_g)],
        isNum(e.eclipse_fraction) && ['Time in shadow', `${pct(e.eclipse_fraction)}${isNum(e.sunlit_min_per_orbit) ? `, ${fmtNum(e.sunlit_min_per_orbit)} min sunlit per orbit` : ''}`],
        isNum(e.thermal_min_c) && ['Bare outer surface, no thermal control', `${fmtNum(e.thermal_min_c)} to ${fmtNum(e.thermal_max_c)} °C`],
        isNum(e.dose_mgy_per_day) && ['Dose rate', `${sig(e.dose_mgy_per_day, 2)} mGy/day`],
        isNum(e.saa_crossings_per_day) && ['South Atlantic Anomaly passes', `${fmtNum(e.saa_crossings_per_day)} per day`],
        isNum(e.orbits_per_day) && ['Orbits per day', fmtNum(e.orbits_per_day, 1)],
        isNum(M.orbital_lifetime_days) && ['Orbit lifetime without boost', fmtDuration(M.orbital_lifetime_days * 86400)],
      ])}
    </div>`;
  }
  function renderDurability(o) {
    const d = o.durability || {};
    return `<div class="blk"><h4>Durability</h4>
      <p class="blk-sub">What the sample goes through against your limits.</p>
      ${(d.items || []).length ? kv(d.items.map((i) => [i.label, `${esc(i.value)}${i.limit && !/^none/i.test(i.limit) ? ` <span style="color:var(--mute)">of ${esc(i.limit)}</span>` : ''}`, i.status])) : '<p class="blk-sub">No durability items.</p>'}
    </div>`;
  }

  function goTo(id) {
    const el = document.getElementById(id);
    if (!el) return;
    if (el.tagName === 'DETAILS') el.open = true;
    el.scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'start' });
    const sum = el.querySelector('summary');
    if (sum) sum.focus({ preventScroll: true });
    el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), 1400);
  }

  function wireResult(root) {
    root.addEventListener('click', (e) => {
      const g = e.target.closest('[data-goto]');
      if (g) { e.preventDefault(); goTo(g.getAttribute('data-goto')); return; }
      if (e.target.closest('[data-edit]')) {
        F('f_title').scrollIntoView({ behavior: reduceMotion() ? 'auto' : 'smooth', block: 'center' });
        F('f_title').focus({ preventScroll: true });
      }
    });
    root.addEventListener('keydown', (e) => {
      const g = e.target.closest && e.target.closest('g[data-goto]');
      if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); goTo(g.getAttribute('data-goto')); }
    });
    root.addEventListener('change', (e) => {
      if (!e.target.matches('[data-assume]')) return;
      const all = $$('[data-assume]', root);
      const n = all.filter((x) => x.checked).length;
      const c = F('specCount');
      if (c) c.textContent = `${n} of ${all.length} confirmed`;
    });
  }

  /* ---------------- boot ---------------- */
  if (MOCK) F('mockBanner').hidden = false;
  updateResgHelp(); updateMgSeconds();
  loadHealth();
  const PLAN = params.get('plan');
  if (PLAN && !MOCK) {
    // reopen a finished plan, for example from a shared link or after visiting the trip view
    fetch(`/api/plan/${encodeURIComponent(PLAN)}`, { cache: 'no-store' }).then((r) => r.json()).then((d) => {
      if (d && d.result) { if (d.result.input) fillForm(d.result.input); showResult(d.result, false); }
      else F('formMsg').textContent = (d && d.error) || 'That plan could not be found. It may have expired.';
    }).catch(() => { F('formMsg').textContent = 'Could not load that plan from the server.'; });
  } else if (DEMO || MOCK) {
    fillForm(EXAMPLE);
    setTimeout(() => form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true })), DEMO ? 600 : 50);
  }
})();
