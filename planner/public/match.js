/* Orbit Assay options page: match.html[?plan=<id>[&option=<id>]].
   Without a plan it POSTs the saved form to /api/plan, polls every 700 ms, then reads
   /api/plan/:id and /api/plan/:id/matches. Options show as small tiles; a tile opens the big view. */
(function () {
  'use strict';
  const C = window.OAC;
  const { $, esc, api, KEY } = C;

  const STEP_WORDS = {
    parse: 'Reading your experiment',
    'space-weather': 'Checking space weather from NOAA',
    launches: 'Looking for upcoming launches that fit your dates',
    weather: 'Checking launch weather at the candidate sites',
    physics: 'Working out orbit, radiation dose and loads',
    rank: 'Scoring each provider against your requirements',
    explain: 'Writing up the results',
  };
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DAY = 86400;

  function money(n) {
    if (n == null || !isFinite(n)) return '–';
    const a = Math.abs(n);
    if (a >= 1e6) return '$' + (a / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
    if (a >= 1e3) return '$' + Math.round(a / 1e3) + 'k';
    return '$' + Math.round(a);
  }
  function fmtDate(d, withYear) {
    d = d instanceof Date ? d : new Date(d);
    if (isNaN(d)) return '–';
    return d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + (withYear === false ? '' : ' ' + d.getUTCFullYear());
  }
  function dur(s) {
    if (s == null || !isFinite(s)) return '–';
    if (s < 90) return Math.round(s) + ' s';
    if (s < 5400) return Math.round(s / 60) + ' min';
    if (s < 2 * DAY) return Math.round(s / 3600) + ' h';
    return Math.round(s / DAY) + ' days';
  }
  function launchDate(l, short) {
    const d = new Date(l && l.window_start);
    if (!l || isNaN(d)) return 'Date not set';
    const p = String(l.net_precision || '').toLowerCase();
    const my = MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear();
    if (l.date_source === 'cadence-estimate') return (short ? '~' : 'Around ') + my;
    if (l.date_source === 'on-demand') return (short ? 'From ' : 'On demand, from ') + my;
    if (/tbd|year|half/.test(p)) return String(d.getUTCFullYear());
    if (/quarter/.test(p)) return 'Q' + (Math.floor(d.getUTCMonth() / 3) + 1) + ' ' + d.getUTCFullYear();
    if (/month/.test(p)) return my;
    return fmtDate(d);
  }
  // Real launch provider when there is a ride; otherwise the platform provider that flies from this site
  // (Esrange for Kiruna, NASA for a US range), otherwise the first one listed.
  const GENERIC = /^(space|station|launch|center|centre|program|programme|rockets?|sounding|commercial|access|partners|implementation|national|industries|company)$/i;
  function providerName(m, o) {
    if (m && m.ride && m.ride.provider && m.ride.provider.name) return m.ride.provider.name;
    const p = o && o.platform;
    const list = (p && Array.isArray(p.providers) ? p.providers : []).map((s) => String(s).replace(/\s*\(.*\)\s*$/, ''));
    if (list.length) {
      const l = (o && o.launch) || {};
      const where = ((l.site_name || '') + ' ' + (l.city || '')).toLowerCase();
      const here = list.find((n) => n.split(/\s+/).some((w) => w.length > 3 && !GENERIC.test(w) && where.includes(w.toLowerCase())));
      if (here) return here;
      const us = l.country === 'US' && list.find((n) => /\bNASA\b/.test(n));
      return us || list[0];
    }
    return (p && p.name) || 'Flight provider';
  }
  // 1e-4 -> 10⁻⁴, 3e-6 -> 3×10⁻⁶; small plain numbers (0.000003) the same way.
  const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  const sup = (s) => String(s).split('').map((c) => SUP[c] || c).join('');
  function sci(s) {
    return String(s == null ? '' : s).replace(/(\d+(?:\.\d+)?)e([+-]?)0*(\d+)/gi, (x, a, sg, b) => (a === '1' ? '' : a + '×') + '10' + sup((sg === '-' ? '-' : '') + b));
  }
  function smallNum(n) {
    if (n == null || !isFinite(n)) return '–';
    if (n === 0 || Math.abs(n) >= 0.001) return String(n);
    return sci(Number(n).toExponential(0));
  }
  function vehicleLine(o) {
    const l = o.launch || {};
    if (l.date_source === 'launch-library-2') return [l.vehicle, shortMission(l.mission)].filter(Boolean).join(', ');
    return [l.vehicle, 'Estimated launch'].filter(Boolean).join(', ');
  }
  const shortMission = (s) => (s ? String(s).replace(/\s*\(.*\)\s*$/, '') : '');
  const clip = (s) => String(s || '').replace(/\s*\(.*\)\s*$/, '');
  // "Space Launch Complex 40, Cape Canaveral" + "Cape Canaveral, Florida" -> "SLC-40, Cape Canaveral, Florida"
  function siteName(l) {
    if (!l || (!l.site_name && !l.city)) return '–';
    const site = String(l.site_name || '').replace(/^Space Launch Complex\s+/i, 'SLC-').replace(/^Launch Complex\s+/i, 'LC-');
    const extra = String(l.city || '').split(',').map((x) => x.trim()).filter((x) => x && !site.toLowerCase().includes(x.toLowerCase()));
    return [site].concat(extra).filter(Boolean).join(', ');
  }
  // One price per option on screen: the marketplace fare (ride + stay + return + platform fee) when there is one,
  // otherwise the engine's cost estimate. The Budget check is re-read against that same total.
  function priceOf(o, m) {
    if (m && m.fare && m.fare.total_usd != null) return m.fare.total_usd;
    return o.cost && o.cost.estimate_usd != null ? o.cost.estimate_usd : null;
  }
  function userBudget() {
    const r = S.result || {}; const nd = Object.assign({}, (r.spec && r.spec.needs) || {}, (r.input && r.input.needs) || {});
    const b = nd.budget_usd != null ? nd.budget_usd : r.spec && r.spec.budget_usd;
    return b != null && isFinite(b) ? Number(b) : null;
  }
  function checksOf(o, m) {
    const fare = m && m.fare;
    const budget = userBudget();
    return (o.checks || []).map((c) => {
      if (c.id !== 'budget' || !fare || fare.total_usd == null || budget == null) return c;
      const total = fare.total_usd, low = fare.low_usd;
      const status = total <= budget ? 'pass' : low != null && low <= budget ? 'warn' : 'fail';
      const fee = fare.fee_rate != null ? Math.round(fare.fee_rate * 100) + '% platform fee' : 'platform fee';
      const detail = status === 'pass' ? 'The estimated price fits your budget.'
        : status === 'warn' ? 'Only the low end of the estimate (' + money(low) + ') fits your budget.'
        : 'Even the low estimate (' + money(low) + ') is above your budget.';
      return Object.assign({}, c, { status, value: money(total), limit: '≤ ' + money(budget), detail: detail + ' Estimate, includes the ' + fee + '.', basis: 'includes a ' + fee });
    });
  }
  function fit(o, m) {
    const checks = checksOf(o, m);
    return { passed: checks.filter((c) => c.status === 'pass').length, total: checks.length || 14 };
  }
  const STATUS = { pass: ['ok', 'Meets'], warn: ['close', 'Close'], fail: ['no', 'Doesn’t meet'] };
  const stDot = (s) => '<span class="dot ' + (STATUS[s] || STATUS.warn)[0] + '" aria-hidden="true"></span>';

  // ---------- state ----------
  const S = { plan: null, result: null, byId: {}, opts: [], sel: null };
  const qs = new URLSearchParams(location.search);
  let pollTimer = null;
  const setProgress = (t) => { $('progress').textContent = t; };

  function showError(msg, retry) {
    clearTimeout(pollTimer);
    setProgress('');
    $('status').innerHTML = '<div class="panel err" role="alert"><p>' + esc(msg) + '</p><p><button class="btn" type="button" id="retry">Try again</button> <a class="qlink" href="/" style="margin-left:12px">Change the request</a></p></div>';
    $('retry').onclick = () => { $('status').innerHTML = ''; retry(); };
  }

  async function start() {
    const plan = qs.get('plan');
    if (plan) return poll(plan);
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) { saved = null; }
    if (!saved || !saved.body) {
      setProgress('');
      $('status').innerHTML = '<div class="panel err"><p>There is no request yet.</p><p><a class="btn btn-primary" href="/">Describe your experiment</a></p></div>';
      return;
    }
    setProgress('Sending your request');
    let res;
    try { res = await api('/api/plan', { method: 'POST', body: saved.body }); }
    catch (e) { return showError('We could not start matching. ' + e.message, start); }
    saved.plan_id = res.plan_id;
    sessionStorage.setItem(KEY, JSON.stringify(saved));
    history.replaceState(null, '', 'match.html?plan=' + encodeURIComponent(res.plan_id));
    poll(res.plan_id);
  }

  async function poll(plan) {
    C.chrome(2);
    let p;
    try { p = await api('/api/plan/' + encodeURIComponent(plan)); }
    catch (e) { return showError('We could not read this match. ' + e.message, () => poll(plan)); }
    if (p.status === 'running') {
      const s = (p.steps || []).find((x) => x.status === 'running') || (p.steps || []).find((x) => x.status === 'pending');
      setProgress(s ? (STEP_WORDS[s.id] || s.label) : 'Working');
      pollTimer = setTimeout(() => poll(plan), 700);
      return;
    }
    if (p.status === 'error' || !p.result) return showError(p.error || 'The matching stopped before it finished.', () => { history.replaceState(null, '', 'match.html'); location.reload(); });
    setProgress('Comparing providers');
    let mm;
    try { mm = await api('/api/plan/' + encodeURIComponent(plan) + '/matches'); }
    catch (e) { return showError('We found flights but could not list the providers. ' + e.message, () => poll(plan)); }
    render(plan, p.result, mm);
  }

  // ---------- request summary ----------
  function askHTML(result) {
    const input = result.input || {};
    const spec = result.spec || {};
    const smp = spec.sample || {};
    const mat = input.materials || {};
    const nd = Object.assign({}, spec.needs || {}, input.needs || {});
    const sch = spec.schedule || {};
    const title = (input.experiment && input.experiment.title) || spec.title || 'Your experiment';
    const mass = mat.mass_g != null ? mat.mass_g : smp.mass_g;
    const vol = mat.volume_cm3 != null ? mat.volume_cm3 : smp.volume_cm3;
    const tmin = mat.temp_min_c != null ? mat.temp_min_c : smp.temp_min_c;
    const tmax = mat.temp_max_c != null ? mat.temp_max_c : smp.temp_max_c;
    const budget = nd.budget_usd != null ? nd.budget_usd : spec.budget_usd;
    const ed = nd.earliest_date || sch.earliest_date; const dd = nd.deadline_date || sch.deadline_date;
    let org = '';
    try { const s = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (s && s.plan_id === S.plan && s.form) org = s.form.org || ''; } catch (e) { /* ignore */ }
    const lv = (l, v) => '<div class="lv"><span class="l">' + l + '</span><span class="v">' + esc(v) + '</span></div>';
    return '<div class="lv ask-t"><span class="l">' + esc(org ? 'Request from ' + org : 'Your request') + '</span><span class="v">' + esc(title) + '</span></div>' +
      lv('Sample', [mass != null ? mass + ' g' : null, vol != null ? vol + ' cm³' : null].filter(Boolean).join(', ') || '–') +
      lv('Microgravity', dur(nd.microgravity_min_s)) +
      lv('Comes back', nd.return_required === false ? 'No' : nd.return_required ? 'Yes' : 'Either') +
      lv('Temperature', tmin != null && tmax != null ? tmin + ' to ' + tmax + ' °C' : '–') +
      lv('Dates', ed || dd ? (ed ? fmtDate(ed, false) : 'Now') + ' to ' + (dd ? fmtDate(dd) : 'open') : 'Any') +
      lv('Budget', money(budget)) +
      '<a class="qlink" href="/">Change</a>';
  }

  // ---------- tiles ----------
  function tileHTML(o, i) {
    const m = S.byId[o.id];
    const score = Math.round((o.score || 0) * 100);
    const f = fit(o, m);
    const checks = checksOf(o, m);
    const fails = checks.filter((c) => c.status === 'fail');
    const budgetFail = fails.some((c) => c.id === 'budget');
    let st, dot;
    if (budgetFail && fails.length === 1) { st = 'Over budget'; dot = 'no'; }
    else if (fails.length) { st = f.passed + ' of ' + f.total + ' met, ' + fails.length + ' not met'; dot = 'no'; }
    else { st = f.passed + ' of ' + f.total + ' met'; dot = f.passed === f.total ? 'ok' : 'close'; }
    return '<button type="button" class="tile" data-id="' + esc(o.id) + '" aria-pressed="' + (S.sel === o.id) + '" aria-controls="big" aria-label="' + esc(providerName(m, o) + ', ' + score + ' percent match, ' + st) + '">' +
      '<span class="t-top"><span>Option ' + (i + 1) + '</span><span>' + esc(launchDate(o.launch, true)) + '</span></span>' +
      '<span class="t-prov">' + esc(providerName(m, o)) + '</span>' +
      '<span class="t-veh">' + esc(vehicleLine(o) || o.platform.name) + '</span>' +
      '<span class="t-score">' + score + '%<small>match</small></span>' +
      '<span class="t-bar" aria-hidden="true"><i style="width:' + score + '%"></i></span>' +
      '<span class="t-st"><span class="dot ' + dot + '" aria-hidden="true"></span>' + esc(st) + '</span>' +
      '</button>';
  }

  function render(plan, result, mm) {
    setProgress('');
    S.plan = plan; S.result = result;
    S.byId = {};
    ((mm && mm.matches) || []).forEach((m) => { S.byId[m.option_id] = m; });
    S.opts = (result.options || []).slice().sort((a, b) => (b.score || 0) - (a.score || 0));
    $('ask').innerHTML = askHTML(result); $('ask').hidden = false;
    const title = (result.input && result.input.experiment && result.input.experiment.title) || (result.spec && result.spec.title) || '';
    document.title = 'Options for ' + title + ', Orbit Assay';
    if (!S.opts.length) {
      $('status').innerHTML = '<div class="panel err"><p>No provider fits these requirements. Try a later results date, a higher budget, or no return.</p><p><a class="qlink" href="/">Change the request</a></p></div>';
      return;
    }
    $('count').textContent = S.opts.length + (S.opts.length === 1 ? ' option' : ' options') + ', best match first';
    $('options').hidden = false;
    drawTiles();
    $('tiles').addEventListener('click', (ev) => {
      const b = ev.target.closest('.tile');
      if (b) select(b.dataset.id, true);
    });
    const want = qs.get('option');
    if (want && S.opts.some((o) => o.id === want)) select(want, 'jump');
  }
  function drawTiles() { $('tiles').innerHTML = S.opts.map(tileHTML).join(''); }

  function tripUrl(o) {
    const back = 'match.html?plan=' + encodeURIComponent(S.plan) + '&option=' + encodeURIComponent(o.id);
    return 'trip.html?plan=' + encodeURIComponent(S.plan) + '&option=' + encodeURIComponent(o.id) + '&back=' + encodeURIComponent(back);
  }

  function select(id, scroll) {
    S.sel = id;
    document.querySelectorAll('.tile').forEach((t) => t.setAttribute('aria-pressed', String(t.dataset.id === id)));
    const o = S.opts.find((x) => x.id === id);
    if (!o) return;
    history.replaceState(null, '', 'match.html?plan=' + encodeURIComponent(S.plan) + '&option=' + encodeURIComponent(id));
    C.chrome(2, { trip: tripUrl(o) });
    $('hint').hidden = true;
    const big = $('big');
    big.innerHTML = bigHTML(o, S.byId[id]);
    big.hidden = false;
    const img = big.querySelector('image.tex');
    if (img && window.OA_TEX && window.OA_TEX.day) img.setAttribute('href', window.OA_TEX.day);
    else if (img) window.addEventListener('load', () => { if (window.OA_TEX) img.setAttribute('href', window.OA_TEX.day); }, { once: true });
    const tg = $('tblMore');
    if (tg) tg.addEventListener('click', () => {
      const open = tg.getAttribute('aria-expanded') === 'true';
      tg.setAttribute('aria-expanded', String(!open));
      big.querySelectorAll('tr.extra').forEach((r) => { r.hidden = open; });
      tg.textContent = open ? 'Show all ' + (o.checks || []).length : 'Show fewer';
    });
    const fig = big.querySelector('.fig');
    const you = fig && [...fig.querySelectorAll('rect')].filter((r) => r.getAttribute('fill') === '#6d3cf5').pop();
    if (fig && you && fig.scrollWidth > fig.clientWidth) {
      const fr = fig.getBoundingClientRect(), yr = you.getBoundingClientRect();
      fig.scrollLeft = Math.max(0, yr.left - fr.left - fr.width / 2 + yr.width / 2);
    }
    if (scroll) big.scrollIntoView({ behavior: scroll === 'jump' ? 'auto' : 'smooth', block: 'start' });
  }

  // ---------- the model's analysis of this option and of the request ----------
  function listHTML(v) { const a = Array.isArray(v) ? v : (v ? [v] : []); return a.filter(Boolean).map((x) => '<li>' + esc(x) + '</li>').join(''); }
  function aiHTML(o) {
    const a = o.ai || {};
    const R = S.result || {};
    const on = !!(R.ai && R.ai.enabled);
    const model = String((R.ai && R.ai.model) || '').replace(/-\d{4}-\d{2}-\d{2}$/, '');
    const assumed = ((R.spec && R.spec.assumptions) || []).map((x) => String(x).replace(/^AI note:\s*/, '')).slice(0, 7);
    if (!a.headline && !a.why && !assumed.length) return '';
    const risks = listHTML(a.risks);
    const verify = listHTML(a.verify);
    return '<div class="panel ai-panel">' +
      '<div class="ai-col"><div class="card-h"><h2>Why this option</h2><span class="ai-by">' + esc(on ? 'Analysis by ' + model + ' from the engine’s numbers' : 'Template text, no AI key set') + '</span></div>' +
        (a.headline ? '<p class="ai-head">' + esc(a.headline) + '</p>' : '') +
        (a.why ? '<p class="ai-why">' + esc(a.why) + '</p>' : '') +
        (risks ? '<h3>Risks</h3><ul>' + risks + '</ul>' : '') +
        (verify ? '<h3>Check before booking</h3><ul>' + verify + '</ul>' : '') +
      '</div>' +
      (assumed.length ? '<div class="ai-col"><div class="card-h"><h2>What we understood from your request</h2></div><ul class="ai-assume">' + assumed.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul></div>' : '') +
    '</div>';
  }

  // ---------- big view ----------
  function bigHTML(o, m) {
    const l = o.launch || {};
    const score = Math.round((o.score || 0) * 100);
    const f = fit(o, m);
    const lay = slots(o, m);
    const wx = o.conditions && o.conditions.launch_weather;
    const go = wx && wx.go_probability != null ? Math.round(wx.go_probability * 100) + '% go' : '–';
    const price = priceOf(o, m);
    const name = providerName(m, o);
    const callout = (lab, v, cls) => '<div class="callout' + (cls ? ' ' + cls : '') + '"><span class="l">' + lab + '</span><span class="v">' + esc(v) + '</span></div>';
    return '<div class="panel hero">' +
      '<div class="hero-h"><div><h2>' + esc(name) + (l.mission && l.date_source === 'launch-library-2' ? ', ' + esc(shortMission(l.mission)) : '') + '</h2>' +
        '<div class="sub">' + esc([l.vehicle, launchDate(l), l.city].filter(Boolean).join(', ')) + '</div></div>' +
        '<div class="hero-act"><a class="qlink" href="report.html?plan=' + encodeURIComponent(S.plan) + '">Full report</a>' +
        '<a class="btn btn-primary" id="watch" href="' + esc(tripUrl(o)) + '">Watch the trip</a></div></div>' +
      '<div class="callouts">' +
        callout('Match', score + '%', 'vi') +
        callout('Requirements', f.passed + ' of ' + f.total + ' met') +
        callout('Slots used', lay.used + ' of ' + lay.cap + (lay.real ? '' : ' (example)')) +
        callout('Launch weather', go) +
        callout('Estimated price', money(price)) +
      '</div>' +
      '<div class="hero-body"><dl class="specs">' + specsHTML(o, m) + '</dl>' +
        '<figure class="fig">' + vehicleSVG(o, lay) + '<figcaption><span class="lg"><i class="sw you"></i>Your experiment</span><span class="lg"><i class="sw bk"></i>Booked</span><span class="lg"><i class="sw op"></i>Open</span><span class="note">Slot layout is illustrative.</span></figcaption></figure></div>' +
      '</div>' +
      aiHTML(o) +
      '<div class="row-3">' +
        '<div class="panel card map"><div class="card-h"><h2>Route</h2></div>' + mapHTML(o, m) + '</div>' +
        '<div class="panel card"><div class="card-h"><h2>Trip timeline</h2></div>' + timelineHTML(o, m) + '</div>' +
        '<div class="panel card card-tbl"><div class="card-h"><h2>Conditions vs your requirements</h2></div>' + condHTML(o, m) + '</div>' +
      '</div>';
  }

  function specsHTML(o, m) {
    const l = o.launch || {}; const p = o.profile || {};
    const ride = m && m.ride;
    const kind = o.platform.kind;
    const dest = p.kind === 'orbit' ? ((ride && ride.destination && ride.destination.label) || (kind === 'iss' ? 'International Space Station' : 'Low Earth orbit'))
      : p.kind === 'suborbital' ? 'Space, back the same day' : 'Microgravity on Earth';
    const orb = p.kind === 'orbit' ? Math.round(p.altitude_km) + ' km, ' + Math.round(p.inclination_deg * 10) / 10 + '°'
      : p.altitude_km ? Math.round(p.altitude_km) + ' km' : '–';
    const stay = m && m.stay && m.stay.name;
    const craft = kind === 'iss' ? ['Facility', stay || 'ISS lab rack'] : [p.kind === 'orbit' ? 'Spacecraft' : 'Platform', stay || o.platform.name];
    const rows = [
      ['Provider', providerName(m, o)],
      ['Vehicle', l.vehicle || '–'],
      craft,
      ['Destination', dest],
      [p.kind === 'orbit' ? 'Orbit' : 'Apogee', orb],
      ['Launch site', siteName(l)],
      ['Landing', o.landing ? clip(o.landing.name) : 'No return'],
    ].filter((r) => r[1] && r[1] !== '–' || r[0] !== 'Apogee');
    return rows.map((r) => '<div class="lv"><dt>' + r[0] + '</dt><dd>' + esc(r[1]) + '</dd></div>').join('');
  }

  // Slot layout: real unit counts when the match has a ride, otherwise an example layout for the platform kind.
  const EXAMPLE_SLOTS = { 'orbital-return': [10, 6], iss: [16, 10], 'orbital-no-return': [12, 8], suborbital: [12, 7], 'sounding-rocket': [8, 5], 'parabolic-flight': [10, 6], 'drop-tower': [4, 2] };
  const UNIT_CODE = { locker: ['L', 'Locker'], 'powered-locker': ['P', 'Powered'], 'cold-4': ['K', '+4 °C'], 'cold-80': ['F', '−80 °C'], '1u-box': ['U', '1U box'], 'capsule-slot': ['C', 'Capsule'], 'deploy-slot': ['D', 'Deploy'] };
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function slots(o, m) {
    const units = m && m.ride && Array.isArray(m.ride.units) && m.ride.units.length ? m.ride.units : null;
    const mine = (m && m.units && m.units.type) || null;
    let groups;
    let cap = 0, booked = 0;
    if (units) {
      units.forEach((u) => { cap += u.capacity || 0; booked += Math.max(0, (u.capacity || 0) - (u.available || 0)); });
      const scale = cap > 24 ? 24 / cap : 1;
      groups = units.map((u) => {
        const c = Math.max(1, Math.round((u.capacity || 0) * scale));
        let a = Math.round((u.available || 0) * (c / Math.max(1, u.capacity || 1)));
        if (u.type === mine && a < 1) a = 1;
        return { type: u.type, cap: c, avail: Math.min(a, c) };
      });
    } else {
      const ex = EXAMPLE_SLOTS[o.platform.kind] || [10, 6];
      cap = ex[0]; booked = ex[1];
      groups = [{ type: 'slot', cap: ex[0], avail: ex[0] - ex[1] }];
    }
    const cells = [];
    let youPlaced = false;
    const mass = (o.input_mass_g != null) ? o.input_mass_g : null;
    groups.forEach((g) => {
      const code = (UNIT_CODE[g.type] || ['S', 'Slot']);
      for (let i = 0; i < g.cap; i++) {
        const id = code[0] + String(cells.length + 1).padStart(2, '0');
        const isBooked = i < g.cap - g.avail;
        let kind = isBooked ? 'booked' : 'open';
        if (!isBooked && !youPlaced && (!mine || !units || g.type === mine)) { kind = 'you'; youPlaced = true; }
        const h = hash(o.id + id);
        cells.push({ id, kind, unit: code[1], kg: (0.4 + (h % 90) / 10).toFixed(1) + ' kg', route: ['to LEO', 'to orbit', 'round trip', 'one way'][h % 4] });
      }
    });
    if (!youPlaced && cells.length) { const c = cells.find((x) => x.kind === 'open') || cells[cells.length - 1]; c.kind = 'you'; }
    const usedCells = cells.filter((c) => c.kind !== 'open').length;
    return { cells, cap, used: booked + 1 > cap ? cap : booked + 1, real: !!units, pct: Math.round(100 * usedCells / Math.max(1, cells.length)), mass };
  }

  // Side views, nose left. Each returns the payload bay rectangle and the body drawn around it.
  const B = 'fill="#f8f8f9" stroke="#c9c9ce" stroke-width="1.25"';
  const B2 = 'fill="#ececef" stroke="#c9c9ce" stroke-width="1.25"';
  const D = 'fill="#26262b"';
  const r = (x, y, w, h, st, rx) => '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '"' + (rx ? ' rx="' + rx + '"' : '') + ' ' + st + '/>';
  // Solar array seen face-on: dark panel with a cell grid.
  function solar(x, y, w, h, cols, rows) {
    let s = '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="2" fill="#30343f"/>';
    for (let i = 1; i < cols; i++) s += '<line x1="' + (x + (w * i) / cols) + '" y1="' + y + '" x2="' + (x + (w * i) / cols) + '" y2="' + (y + h) + '" stroke="#4b5263" stroke-width="1"/>';
    for (let j = 1; j < rows; j++) s += '<line x1="' + x + '" y1="' + (y + (h * j) / rows) + '" x2="' + (x + w) + '" y2="' + (y + (h * j) / rows) + '" stroke="#4b5263" stroke-width="1"/>';
    return s;
  }
  const boom = (x1, x2, y) => '<line x1="' + x1 + '" y1="' + y + '" x2="' + x2 + '" y2="' + y + '" stroke="#a3a3ab" stroke-width="2.5"/>';
  // Side views, nose left. bay = [x0, y0, x1, y1] of the slot grid; back is drawn first, front holds the hull.
  function body(kind) {
    switch (kind) {
      case 'iss': return { top: 64, bay: [350, 78, 818, 222], back: boom(876, 892, 150) + solar(892, 98, 92, 46, 4, 2) + solar(892, 156, 92, 46, 4, 2),
        front: '<path d="M336 64 L262 94 L262 206 L336 236 Z" ' + B + '/>' + r(246, 112, 16, 76, B2, 3) +
          r(334, 64, 500, 172, B, 6) + r(834, 86, 42, 128, B2, 4) };
      case 'orbital-no-return': return { top: 68, bay: [376, 82, 724, 218], back: boom(336, 362, 150) + boom(738, 764, 150) + solar(122, 120, 214, 60, 6, 2) + solar(764, 120, 214, 60, 6, 2),
        front: r(362, 68, 376, 164, B, 6) };
      case 'suborbital': return { top: 68, bay: [316, 82, 634, 218], back: '',
        front: '<path d="M302 68 Q198 68 158 150 Q198 232 302 232 Z" ' + B + '/><path d="M246 76 Q222 150 246 224" fill="none" stroke="#dcdce0" stroke-width="1.25"/>' +
          r(300, 68, 350, 164, B, 4) + r(650, 98, 262, 104, B2) + r(904, 86, 30, 128, B2, 3) + '<path d="M934 118 L960 108 L960 192 L934 182 Z" ' + D + '/>' };
      case 'sounding-rocket': return { top: 100, bay: [352, 110, 700, 190], back: '',
        front: '<path d="M342 100 Q232 104 124 150 Q232 196 342 200 Z" ' + B + '/>' + r(340, 100, 372, 100, B, 3) +
          r(712, 108, 232, 84, B2) + '<line x1="790" y1="108" x2="790" y2="192" stroke="#c9c9ce" stroke-width="1.25"/>' +
          '<path d="M884 108 L944 64 L954 64 L954 108 Z M884 192 L944 236 L954 236 L954 192 Z" ' + B2 + '/>' + r(944, 122, 16, 56, D, 2) };
      case 'parabolic-flight': return { top: 82, bay: [334, 96, 816, 204], back: '<path d="M520 214 L612 262 L686 262 L640 214 Z" ' + B2 + '/>',
        front: '<path d="M322 82 L158 90 Q86 104 82 150 Q86 196 158 210 L322 218 Z" ' + B + '/><path d="M114 120 L166 111 L166 127 L110 133 Z" ' + D + '/>' +
          r(320, 82, 512, 136, B, 4) + '<path d="M830 82 L948 112 L948 140 L830 218 Z" ' + B + '/><path d="M872 92 L936 30 L968 30 L950 122 Z" ' + B2 + '/>' };
      case 'drop-tower': return { top: 72, bay: [378, 86, 662, 214], back: '',
        front: '<path d="M364 72 Q262 72 262 150 Q262 228 364 228 Z" ' + B2 + '/><path d="M676 72 Q778 72 778 150 Q778 228 676 228 Z" ' + B2 + '/>' + r(362, 72, 316, 156, B, 4) };
      default: return { top: 62, bay: [350, 78, 808, 222], back: boom(852, 872, 150) + solar(872, 112, 112, 76, 5, 2),
        front: '<path d="M332 64 L198 102 Q180 107 180 120 L180 180 Q180 193 198 198 L332 236 Z" ' + B + '/>' + r(166, 128, 14, 44, B2, 3) +
          r(334, 64, 490, 172, B, 6) + r(326, 62, 8, 176, D, 2) + r(824, 94, 28, 112, B2, 3) };
    }
  }
  function vehicleSVG(o, lay) {
    const v = body(o.platform.kind);
    const [x0, y0, x1, y1] = v.bay;
    const n = lay.cells.length;
    const rows = n <= 4 ? 1 : n <= 12 ? 2 : n <= 18 ? 3 : 4;
    const rowsUse = (y1 - y0) < 110 ? Math.min(rows, 2) : rows;
    const cols = Math.ceil(n / rowsUse);
    const g = 3, cw = (x1 - x0 - g * (cols - 1)) / cols, ch = (y1 - y0 - g * (rowsUse - 1)) / rowsUse;
    const fs = Math.max(8, Math.min(11, cw / 6));
    const mass = (S.result && S.result.spec && S.result.spec.sample && S.result.spec.sample.mass_g);
    let cells = '';
    lay.cells.forEach((c, i) => {
      const cx = x0 + (i % cols) * (cw + g), cy = y0 + Math.floor(i / cols) * (ch + g);
      const fill = c.kind === 'you' ? '#6d3cf5' : c.kind === 'booked' ? '#efefef' : '#ffffff';
      const tc = c.kind === 'you' ? '#ffffff' : '#555';
      const sub = c.kind === 'you' ? '#e6dcff' : '#9a9a9a';
      cells += '<g><rect x="' + cx.toFixed(1) + '" y="' + cy.toFixed(1) + '" width="' + cw.toFixed(1) + '" height="' + ch.toFixed(1) + '" fill="' + fill + '" stroke="' + (c.kind === 'you' ? '#6d3cf5' : '#d6d6d6') + '"/>';
      cells += '<text x="' + (cx + 5).toFixed(1) + '" y="' + (cy + fs + 3).toFixed(1) + '" font-size="' + fs + '" fill="' + tc + '" font-weight="600">' + (c.kind === 'you' ? 'You' : c.id) + '</text>';
      if (ch > 34) {
        if (c.kind === 'you') {
          cells += '<text x="' + (cx + 5).toFixed(1) + '" y="' + (cy + ch - 6).toFixed(1) + '" font-size="' + fs + '" fill="' + sub + '">' + (mass != null ? esc(mass + ' g') : 'Your sample') + '</text>';
          if (cw > 96 && ch > 50) cells += '<text x="' + (cx + 5).toFixed(1) + '" y="' + (cy + ch / 2 + 4).toFixed(1) + '" font-size="' + (fs + 1) + '" fill="#fff" font-weight="600">Your experiment</text>';
        } else if (c.kind === 'booked') {
          cells += '<text x="' + (cx + 5).toFixed(1) + '" y="' + (cy + ch - 6).toFixed(1) + '" font-size="' + fs + '" fill="' + sub + '">' + c.kg + '</text>';
          if (cw > 54 && ch > 54) cells += '<text x="' + (cx + 5).toFixed(1) + '" y="' + (cy + fs * 2 + 7).toFixed(1) + '" font-size="' + (fs - 1) + '" fill="' + sub + '">' + esc(c.unit) + '</text>';
        } else {
          cells += '<text x="' + (cx + 5).toFixed(1) + '" y="' + (cy + ch - 6).toFixed(1) + '" font-size="' + fs + '" fill="#b5b5b5">Open</text>';
        }
      }
      cells += '</g>';
    });
    const top = v.top || y0 - 14;
    const label = '<text x="' + x1 + '" y="' + (top - 22) + '" text-anchor="end" font-size="26" font-weight="600" fill="#111" letter-spacing="-0.5">' + lay.pct + '%</text>' +
      '<text x="' + x1 + '" y="' + (top - 8) + '" text-anchor="end" font-size="12" fill="#8a8a8a">Loaded space</text>';
    // On a phone, crop to the payload bay so the slot labels stay readable.
    const narrow = window.matchMedia && window.matchMedia('(max-width: 760px)').matches;
    const vb = narrow ? [x0 - 26, top - 48, x1 - x0 + 52, y1 - top + 64].map((n) => Math.round(n)).join(' ') : '50 22 940 268';
    return '<svg viewBox="' + vb + '" role="img" aria-label="' + esc(o.platform.name + ' side view, payload slots: ' + lay.pct + ' percent loaded, your experiment in violet') + '" font-family="Inter, system-ui, sans-serif">' +
      '<ellipse cx="540" cy="274" rx="420" ry="7" fill="#ececec"/>' + v.back + v.front + cells + label + '</svg>';
  }

  // ---------- map ----------
  const X = (lon) => ((((lon + 180) % 360) + 360) % 360);
  const Y = (lat) => 90 - lat;
  function groundTrack(o) {
    const p = o.profile || {}; const l = o.launch || {};
    if (p.kind !== 'orbit' || !p.inclination_deg || l.lat == null) return null;
    const r = Math.PI / 180;
    const inc = p.inclination_deg * r;
    let lat0 = l.lat * r;
    const lim = Math.min(Math.abs(Math.sin(inc)), 1) * 0.999;
    const s0 = Math.max(-lim, Math.min(lim, Math.sin(lat0)));
    const u0 = Math.asin(s0 / Math.sin(inc));
    const lonAt = (u) => Math.atan2(Math.cos(inc) * Math.sin(u), Math.cos(u)) / r;
    const off = l.lon - lonAt(u0);
    const drift = 360 * ((p.period_min || 92) / 1436);
    const segs = []; let cur = []; let prevX = null;
    for (let k = 0; k <= 360; k++) {
      const u = u0 + (k / 360) * 2 * Math.PI * 1.6;
      const lat = Math.asin(Math.sin(inc) * Math.sin(u)) / r;
      const lon = lonAt(u) + off - ((u - u0) / (2 * Math.PI)) * drift;
      const x = X(lon), y = Y(lat);
      if (prevX != null && Math.abs(x - prevX) > 180) { segs.push(cur); cur = []; }
      cur.push(x.toFixed(1) + ',' + y.toFixed(1)); prevX = x;
    }
    segs.push(cur);
    const mid = (() => { const u = u0 + Math.PI * 0.55; return [lonAt(u) + off - 0.275 * drift, Math.asin(Math.sin(inc) * Math.sin(u)) / r]; })();
    return { segs, mid };
  }
  function mapHTML(o, m) {
    const l = o.launch || {}; const p = o.profile || {}; const land = o.landing;
    const gt = groundTrack(o);
    const pts = [];
    if (l.lat != null) pts.push({ lat: l.lat, lon: l.lon, t: 'Launch', d: clip(l.city || l.site_name) });
    if (gt) pts.push({ lat: gt.mid[1], lon: gt.mid[0], t: (m && m.ride && m.ride.destination && m.ride.destination.kind === 'iss') || o.platform.kind === 'iss' ? 'ISS orbit' : 'In orbit', d: Math.round(p.altitude_km) + ' km, ' + Math.round(p.inclination_deg) + '°' });
    else if (l.lat != null && land) pts.push({ lat: (l.lat + land.lat) / 2, lon: (l.lon + land.lon) / 2, t: 'Apogee', d: p.altitude_km ? Math.round(p.altitude_km) + ' km' : '' });
    if (land) pts.push({ lat: land.lat, lon: land.lon, t: land.kind === 'ocean' ? 'Splashdown' : land.kind === 'runway' ? 'Runway landing' : 'Landing', d: clip(land.name).replace(/^Runway landing at /i, '') });
    let lines = '';
    if (gt) lines = gt.segs.map((s) => '<polyline points="' + s.join(' ') + '" fill="none" stroke="#3aa76d" stroke-width="0.8" stroke-opacity="0.75"/>').join('');
    else if (pts.length >= 2) lines = '<polyline points="' + pts.map((q) => X(q.lon).toFixed(1) + ',' + Y(q.lat).toFixed(1)).join(' ') + '" fill="none" stroke="#3aa76d" stroke-width="1"/>';
    const dots = pts.map((q) => '<circle cx="' + X(q.lon).toFixed(1) + '" cy="' + Y(q.lat).toFixed(1) + '" r="3.4" fill="#3aa76d" stroke="#fff" stroke-width="1.3"/>').join('');
    return '<svg viewBox="0 0 360 180" role="img" aria-label="Route map with launch, ' + (gt ? 'orbit' : 'apogee') + ' and landing"><image class="tex" x="0" y="0" width="360" height="180" preserveAspectRatio="none"/>' + lines + dots + '</svg>' +
      '<ul class="map-legend">' + pts.map((q) => '<li><span class="dot"></span><b>' + esc(q.t) + '</b> ' + esc(q.d || '') + '</li>').join('') + '</ul>' + routeFacts(o);
  }

  function routeFacts(o) {
    const p = o.profile || {};
    const f = [];
    if (p.kind === 'orbit') {
      if (p.altitude_km) f.push(['Altitude', Math.round(p.altitude_km) + ' km']);
      if (p.inclination_deg != null) f.push(['Inclination', Math.round(p.inclination_deg * 10) / 10 + '°']);
      if (p.period_min) f.push(['One orbit', Math.round(p.period_min) + ' min']);
    } else if (p.altitude_km) f.push(['Apogee', Math.round(p.altitude_km) + ' km']);
    if (p.mission_duration_s) f.push(['Time aloft', dur(p.mission_duration_s)]);
    if (p.microgravity_s && p.kind !== 'orbit') f.push(['Microgravity', dur(p.microgravity_s)]);
    if (p.time_to_lab_h != null && f.length < 4) f.push(['Landing to lab', Math.round(p.time_to_lab_h) + ' h']);
    return f.length ? '<dl class="facts">' + f.slice(0, 4).map((x) => '<div class="lv"><dt>' + x[0] + '</dt><dd>' + esc(x[1]) + '</dd></div>').join('') + '</dl>' : '';
  }

  // ---------- timeline ----------
  function landStop(land) {
    const n = clip(land.name);
    if (land.kind === 'ocean') return 'Splashdown, ' + n;
    if (land.kind === 'runway') return /^runway landing/i.test(n) ? n : 'Runway landing, ' + n;
    return 'Landing, ' + n;
  }
  function timelineHTML(o, m) {
    const l = o.launch || {}; const tl = o.timeline || []; const eta = (m && m.eta) || {};
    const ws = Date.parse(l.window_start);
    const T = (ph) => { const e = tl.find((x) => x.phase === ph); return e ? e.t_s : null; };
    const at = (t) => (isNaN(ws) || t == null ? null : new Date(ws + t * 1000));
    const rel = (t) => (t == null || t < 0 ? '' : 'T+' + dur(t));
    // Launch dates known only to the month (or estimated) give month-level dates for every stop.
    const precise = l.date_source === 'launch-library-2' && !/week|month|quarter|half|year|tbd/i.test(l.net_precision || '');
    const D = (d) => { d = d instanceof Date ? d : new Date(d); if (!d || isNaN(d)) return '–'; return precise ? fmtDate(d) : MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); };
    const span = (a, b) => {
      const x = D(a), y = D(b);
      if (x === y) return x;
      return precise ? fmtDate(a, false) + ' to ' + y : (x.slice(-4) === y.slice(-4) ? x.slice(0, -5) : x) + ' to ' + y;
    };
    const stops = [];
    const ho = eta.handover ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(eta.handover) ? eta.handover + 'T00:00:00Z' : eta.handover) : at(T('integration'));
    const leadDays = ho && !isNaN(ho) && !isNaN(ws) ? Math.round((ws - ho.getTime()) / (DAY * 1000)) : (T('integration') != null ? Math.round(-T('integration') / DAY) : null);
    stops.push({ n: 'Sample handover', d: D(ho), s: leadDays != null && leadDays > 0 ? leadDays + (leadDays === 1 ? ' day' : ' days') + ' before launch' : '' });
    stops.push({ n: 'Liftoff from ' + (clip(l.city) || clip(l.site_name) || 'the launch site'), d: launchDate(l) });
    const dock = T('docking'); const ins = T('orbit-insertion'); const apo = T('apogee');
    if (dock != null) stops.push({ n: 'Docked to the ISS', d: D(at(dock)), s: rel(dock) });
    else if (ins != null) stops.push({ n: 'In orbit', d: D(at(ins)), s: rel(ins) });
    else if (apo != null) stops.push({ n: 'Apogee' + (o.profile && o.profile.altitude_km ? ', ' + Math.round(o.profile.altitude_km) + ' km' : ''), d: D(at(apo)), s: rel(apo) });
    const es = T('experiment-start'), ee = T('experiment-end');
    if (es != null) stops.push({ n: 'Experiment running', d: ee != null && ee - es > DAY ? span(at(es), at(ee)) : D(at(es)), s: ee != null ? dur(ee - es) + ' of microgravity' : '', vi: true });
    const ld = T('landing') != null ? T('landing') : T('splashdown');
    if (o.landing && ld != null) stops.push({ n: landStop(o.landing), d: D(at(ld)), s: rel(ld) });
    const lab = T('sample-to-lab');
    if (o.landing) stops.push({ n: 'Sample in your lab', d: lab != null ? D(at(lab)) : D(eta.back_in_lab), s: o.profile && o.profile.time_to_lab_h != null ? 'about ' + Math.round(o.profile.time_to_lab_h) + ' h after landing' : '' });
    else stops.push({ n: 'No return, data only', d: ee != null ? D(at(ee)) : '–' });
    return '<ol class="tl">' + stops.map((s) => '<li' + (s.vi ? ' class="vi"' : '') + '><span class="d">' + esc(s.d) + (s.s ? ', ' + esc(s.s) : '') + '</span><span class="n">' + esc(s.n) + '</span></li>').join('') + '</ol>';
  }

  // ---------- conditions ----------
  const ENV = ['quality', 'duration', 'temperature', 'radiation', 'loads', 'vibration', 'launch_weather', 'space_weather', 'time_to_lab'];
  // Table text in the same units as the rest of the page: ISO dates as "15 Jan 2027", "33 d" as "33 days".
  const tv = (x) => (x == null ? x : sci(x).replace(/\b(\d{4}-\d{2}-\d{2})\b/g, (d) => fmtDate(d + 'T00:00:00Z')).replace(/^(\d+(?:\.\d+)?) d$/, '$1 days'));
  function condHTML(o, m) {
    const checks = checksOf(o, m);
    const rank = (c) => { const i = ENV.indexOf(c.id); return i < 0 ? 100 : i; };
    checks.sort((a, b) => rank(a) - rank(b));
    const rows = checks.map((c, i) => {
      const st = STATUS[c.status] || STATUS.warn;
      const extra = i >= ENV.length;
      return '<tr' + (extra ? ' class="extra" hidden' : '') + ' title="' + esc(c.detail || '') + '"><td>' + esc(c.label) + (c.basis ? '<small class="basis">' + esc(c.basis) + '</small>' : '') + '</td><td class="num">' + esc(tv(c.limit) || '–') + '</td><td class="num">' + esc(tv(c.value) || '–') + '<span class="need">need ' + esc(tv(c.limit) || '–') + '</span></td><td><span class="st">' + stDot(c.status) + st[1] + '</span></td></tr>';
    }).join('');
    const cond = o.conditions || {}; const oe = cond.orbital_env || {}; const sw = cond.space_weather || {}; const lw = cond.launch_weather || {};
    const p = o.profile || {};
    const env = [];
    const cap = (x) => String(x).charAt(0).toUpperCase() + String(x).slice(1);
    // Measured values the table rows do not already show.
    if (lw.worst_factor) env.push(['Main launch weather risk', lw.worst_factor]);
    if (oe.dose_mgy_per_day != null) env.push(['Dose per day', oe.dose_mgy_per_day + ' mGy']);
    if (oe.thermal_min_c != null) env.push(['Thermal range in orbit', String(oe.thermal_min_c).replace('-', '−') + ' to ' + oe.thermal_max_c + ' °C']);
    if (oe.eclipse_fraction != null) env.push(['Time in shadow', Math.round(oe.eclipse_fraction * 100) + '% of each orbit']);
    if (sw.kp_expected != null) env.push(['Space weather risk', (sw.risk || 'unknown') + ', Kp ' + sw.kp_expected]);
    if (lw.values && lw.values.wind_gust_kt != null) env.push(['Typical wind gusts', lw.values.wind_gust_kt + ' kt']);
    env.splice(4);
    env.forEach((e) => { e[1] = cap(e[1]); });
    return '<table class="tbl"><thead><tr><th scope="col">Requirement</th><th scope="col">You need</th><th scope="col">This trip</th><th scope="col">Status</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      (checks.length > ENV.length ? '<p style="margin:10px 0 0"><button type="button" class="linkbtn" id="tblMore" aria-expanded="false">Show all ' + checks.length + '</button></p>' : '') +
      (env.length ? '<dl class="envs">' + env.map((e) => '<div class="lv"><dt>' + e[0] + '</dt><dd>' + esc(e[1]) + '</dd></div>').join('') + '</dl>' : '');
  }

  document.addEventListener('DOMContentLoaded', () => { C.chrome(2); start(); });
})();
