/* Orbit Assay marketplace: Request a ride (request.html).
   Describe the experiment, POST /api/plan, poll the engine steps, then show ranked
   matches from /api/plan/:id/matches and book one via POST /api/bookings. */
(function () {
  'use strict';
  const esc = OA.esc;
  const fmt = OA.fmt;
  const $ = (id) => document.getElementById(id);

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

  const UNIT_S = { s: 1, min: 60, h: 3600, d: 86400 };
  const NUM = {
    f_mass: ['materials', 'mass_g'], f_volume: ['materials', 'volume_cm3'], f_tmin: ['materials', 'temp_min_c'], f_tmax: ['materials', 'temp_max_c'],
    f_rad: ['materials', 'radiation_limit_mgy'], f_gload: ['materials', 'max_g_load'], f_ttl: ['needs', 'max_time_to_lab_h'],
    f_vib: ['needs', 'vibration_limit_grms'], f_power: ['needs', 'power_w'], f_budget: ['needs', 'budget_usd'],
  };
  const TXT = {
    f_title: ['experiment', 'title'], f_context: ['experiment', 'context'], f_process: ['experiment', 'process'], f_measure: ['experiment', 'measurement'],
    f_mdesc: ['materials', 'description'], f_dims: ['materials', 'dimensions_mm'], f_hazard: ['materials', 'hazard'],
    f_earliest: ['needs', 'earliest_date'], f_deadline: ['needs', 'deadline_date'], f_notes: ['needs', 'notes'],
  };

  const pref = { lab: OA.qs('lab'), ride: OA.qs('ride'), unit: OA.qs('unit'), units: OA.qs('units'), labName: null, rideName: null };
  let ret = true;
  let lastBody = null;
  let pollTimer = null;
  let matchesById = {};
  let planId = null;
  let startedAt = 0;

  // ---------- form ----------
  function setReturn(v) {
    ret = !!v;
    document.querySelectorAll('#f_return .toggle-btn').forEach((b) => {
      const on = (b.dataset.v === '1') === ret;
      b.classList.toggle('is-active', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function setMg(seconds) {
    if (seconds == null || seconds === '') return;
    const s = Number(seconds);
    const unit = s >= 86400 && s % 86400 === 0 ? 'd' : s >= 3600 && s % 3600 === 0 ? 'h' : s >= 60 && s % 60 === 0 ? 'min' : 's';
    $('f_mg_unit').value = unit; $('f_mg').value = s / UNIT_S[unit];
  }
  function fill(req) {
    Object.entries(TXT).forEach(([id, [g, k]]) => { const v = req[g] && req[g][k]; if (v != null && $(id)) $(id).value = v; });
    Object.entries(NUM).forEach(([id, [g, k]]) => { const v = req[g] && req[g][k]; if (v != null && $(id)) $(id).value = v; });
    if (req.needs) {
      if (req.needs.return_required != null) setReturn(req.needs.return_required);
      setMg(req.needs.microgravity_min_s);
      if (req.needs.max_residual_g != null) $('f_resg').value = String(req.needs.max_residual_g);
    }
  }
  function collect() {
    const body = { experiment: {}, materials: {}, needs: {} };
    Object.entries(TXT).forEach(([id, [g, k]]) => { const v = $(id).value.trim(); body[g][k] = v || null; });
    Object.entries(NUM).forEach(([id, [g, k]]) => { const v = $(id).value.trim(); body[g][k] = v === '' ? null : Number(v); });
    const mg = $('f_mg').value.trim();
    body.needs.microgravity_min_s = mg === '' ? null : Math.round(Number(mg) * UNIT_S[$('f_mg_unit').value]);
    body.needs.max_residual_g = $('f_resg').value ? Number($('f_resg').value) : null;
    body.needs.return_required = ret;
    body.needs.preferred_region = 'any';
    if (!body.materials.hazard) body.materials.hazard = 'none';
    return body;
  }
  function prefill() {
    const what = OA.qs('what'); const mass = OA.qs('mass_g') || OA.qs('mass'); const by = OA.qs('by');
    const r = OA.qs('returns') != null ? OA.qs('returns') : OA.qs('return');
    if (what) { $('f_title').value = what; if (!$('f_mdesc').value) $('f_mdesc').value = what; }
    if (mass && !isNaN(Number(mass))) $('f_mass').value = Number(mass);
    if (r != null) setReturn(!/^(0|false|no)$/i.test(r));
    if (by && /^\d{4}-\d{2}-\d{2}$/.test(by)) $('f_deadline').value = by;
  }

  // ---------- preferred chip ----------
  function renderPref() {
    const box = $('pref');
    const chips = [];
    if (pref.lab) chips.push('<span class="pref-chip"><span class="caps">Preferred lab</span> <b>' + esc(pref.labName || pref.lab) + '</b></span>');
    if (pref.ride) chips.push('<span class="pref-chip"><span class="caps">Preferred ride</span> <b>' + esc(pref.rideName || pref.ride) + '</b></span>');
    if (pref.unit) chips.push('<span class="pref-chip"><span class="caps">Unit</span> <b>' + esc((pref.units || 1) + ' × ' + pref.unit) + '</b></span>');
    box.innerHTML = chips.length ? chips.join('') + '<span class="note">Matches using your preference are listed first.</span>' : '';
    box.hidden = !chips.length;
  }
  async function loadPrefNames() {
    renderPref();
    const jobs = [];
    if (pref.lab) jobs.push(OA.api('/api/labs/' + encodeURIComponent(pref.lab)).then((d) => { pref.labName = d && d.lab && d.lab.name; }).catch(() => {}));
    if (pref.ride) jobs.push(OA.api('/api/rides/' + encodeURIComponent(pref.ride)).then((d) => { pref.rideName = d && d.ride && d.ride.mission; }).catch(() => {}));
    await Promise.all(jobs);
    renderPref();
  }
  const isPref = (m) => (pref.lab && m.stay && m.stay.id === pref.lab) || (pref.ride && m.ride && m.ride.id === pref.ride);

  // ---------- finding your ride ----------
  const STEP_ICON = { done: '✓', running: '', error: '!', skipped: '–', pending: '' };
  function renderSteps(steps) {
    $('steps').innerHTML = (steps || []).map((s) =>
      '<li class="step is-' + esc(s.status) + '"><span class="step-ic" aria-hidden="true">' + (STEP_ICON[s.status] || '') + '</span><div><span class="step-label">' + esc(s.label) + '</span>' +
      (s.detail ? '<span class="step-detail">' + esc(s.detail) + '</span>' : '') + '</div></li>').join('');
  }
  function show(which) {
    $('form-wrap').hidden = which !== 'form';
    $('finding').hidden = which !== 'finding';
    $('results').hidden = which !== 'results';
  }
  function fail(where, msg) {
    clearTimeout(pollTimer);
    $(where).innerHTML = '<div class="error"><b>Something went wrong.</b> ' + esc(msg) +
      ' <span class="err-actions"><button class="btn btn-sm btn-navy" type="button" data-retry>Try again</button> <button class="btn btn-sm btn-ghost" type="button" data-edit>Edit request</button></span></div>';
    $(where).querySelector('[data-retry]').onclick = () => submit(lastBody);
    $(where).querySelector('[data-edit]').onclick = () => { $(where).innerHTML = ''; show('form'); };
  }

  async function submit(body) {
    lastBody = body;
    $('form-err').innerHTML = ''; $('finding-err').innerHTML = '';
    show('finding');
    renderSteps([{ label: 'Sending your request', status: 'running' }]);
    $('finding').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    let res;
    try { res = await OA.api('/api/plan', { method: 'POST', body }); }
    catch (e) { show('form'); $('form-err').innerHTML = '<div class="error"><b>We could not start matching.</b> ' + esc(e.message) + '</div>'; return; }
    planId = res.plan_id;
    startedAt = Date.now();
    poll();
  }
  // Offline the engine finishes in about a second; replay the steps so a person can follow them.
  async function replay(steps) {
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || Date.now() - startedAt > 2600 || !steps || !steps.length) { renderSteps(steps); return; }
    for (let k = 0; k <= steps.length; k++) {
      renderSteps(steps.map((st, i) => (i < k ? st : i === k ? { label: st.label, status: 'running' } : { label: st.label, status: 'pending' })));
      await new Promise((r) => setTimeout(r, 340));
    }
  }
  async function poll() {
    let p;
    try { p = await OA.api('/api/plan/' + encodeURIComponent(planId)); }
    catch (e) { fail('finding-err', e.message); return; }
    renderSteps(p.steps);
    if (p.status === 'running') { pollTimer = setTimeout(poll, 700); return; }
    if (p.status === 'error') { fail('finding-err', p.error || 'The engine stopped before it finished.'); return; }
    const mPromise = FLOW.api('/api/plan/' + encodeURIComponent(planId) + '/matches' + (pref.lab ? '?lab=' + encodeURIComponent(pref.lab) : ''));
    mPromise.catch(() => {});
    await replay(p.steps);
    $('finding-title').textContent = 'Found your options';
    try {
      const m = await mPromise;
      renderMatches(m);
    } catch (e) { fail('finding-err', e.message); }
  }

  // ---------- matches ----------
  function fitHTML(fit) {
    const f = fit || {};
    const total = f.total || 14;
    const passed = f.passed != null ? f.passed : total;
    const items = (f.failed || []).map((id) => '<li class="fit-fail"><b>Does not meet:</b> ' + esc(FLOW.checkWord(id)) + '</li>')
      .concat((f.warn || []).map((id) => '<li class="fit-warn"><b>Close call:</b> ' + esc(FLOW.checkWord(id)) + '</li>'));
    return '<div class="fit"><div class="fit-head"><span><b class="num">' + esc(passed) + ' of ' + esc(total) + '</b> requirements met</span>' +
      '<span class="fit-bar" aria-hidden="true"><i style="width:' + Math.round(100 * passed / total) + '%"></i></span></div>' +
      (items.length ? '<ul class="fit-items">' + items.join('') + '</ul>' : '<p class="fit-ok">Meets every requirement we checked.</p>') + '</div>';
  }
  function matchHTML(m, i) {
    const f = m.fare || {};
    const eta = m.eta || {};
    const preferred = isPref(m);
    const tags = [m.rank === 1 ? '<span class="badge b-ok">Best match</span>' : '', preferred ? '<span class="badge b-iss">Preferred</span>' : '',
      m.shown_despite_failures ? '<span class="badge b-bad">Shown despite failures</span>' : ''].join('');
    return '<article class="card match' + (i === 0 ? ' is-top' : '') + '" data-opt="' + esc(m.option_id) + '">' +
      '<header class="match-head"><span class="match-rank num">' + esc(i + 1) + '</span><div><div class="match-tags">' + tags + '</div>' +
        '<h3 class="match-headline">' + esc(m.headline || (m.platform && m.platform.name) || 'Option') + '</h3></div></header>' +
      '<div class="match-grid"><div class="match-route">' + FLOW.tripLine(m) + '</div>' +
        '<aside class="match-sum">' +
          '<div class="eta"><span class="caps">Back in your lab</span><b>' + esc(eta.back_in_lab ? FLOW.dayDate(eta.back_in_lab) : 'Not returned') + '</b>' +
            (eta.launch_estimate || !m.ride ? '<span class="note">Launch date is an estimate</span>' : eta.launch ? '<span class="note">Launch ' + esc(fmt.relDays(eta.launch + 'T12:00:00Z')) + '</span>' : '') + '</div>' +
          '<div class="fare"><span class="caps">Fare</span><b class="num">' + esc(fmt.moneyFull(f.total_usd)) + '</b><span class="badge b-est">Estimate</span>' +
            '<details class="fare-more"><summary>Fare breakdown</summary>' + FLOW.fareTable(f) + '</details></div>' +
          fitHTML(m.fit) +
        '</aside></div>' +
      '<footer class="match-actions"><button class="btn btn-primary" type="button" data-book="' + esc(m.option_id) + '">Book this trip</button>' +
        (m.report_url ? '<a class="btn btn-ghost" href="' + esc(m.report_url) + '">Full fit report</a>' : '') +
        (m.trip_url ? '<a class="btn btn-ghost" href="' + esc(m.trip_url) + '">Preview trip</a>' : '') + '</footer>' +
    '</article>';
  }
  function renderMatches(data) {
    const list = ((data && data.matches) || []).slice();
    list.sort((a, b) => (isPref(b) ? 1 : 0) - (isPref(a) ? 1 : 0) || (a.rank || 0) - (b.rank || 0));
    matchesById = {};
    list.forEach((m) => { matchesById[m.option_id] = m; });
    show('results');
    $('res-count').textContent = list.length + ' trip' + (list.length === 1 ? '' : 's') + ' matched';
    $('res-sub').textContent = lastBody && lastBody.experiment ? lastBody.experiment.title : '';
    $('res-warn').innerHTML = (data.warnings || []).length ? '<details class="warn-box"><summary>' + esc(data.warnings.length) + ' notes about the data behind these matches</summary><ul>' +
      data.warnings.map((w) => '<li>' + esc(w) + '</li>').join('') + '</ul></details>' : '';
    const wantPref = pref.lab || pref.ride;
    const prefNote = wantPref && list.length && !list.some(isPref) ? '<p class="pref-miss note">None of these trips use ' + esc(pref.labName || pref.rideName || wantPref) + ' for your requirements, so the best fits are shown.</p>' : '';
    $('res-warn').insertAdjacentHTML('beforeend', prefNote);
    $('matches').innerHTML = list.length ? list.map(matchHTML).join('') :
      '<div class="empty"><b>No trip fits yet.</b> Try a later deadline, a higher budget or turning off the return requirement.</div>';
    $('matches').querySelectorAll('[data-book]').forEach((b) => { b.onclick = () => openBook(b.dataset.book); });
    $('results').scrollIntoView({ block: 'start' });
  }

  // ---------- book ----------
  let bookOpt = null;
  function openBook(opt) {
    bookOpt = opt;
    const m = matchesById[opt] || {};
    $('bk-summary').innerHTML = '<b>' + esc(m.headline || '') + '</b><span class="num">' + esc(fmt.moneyFull(m.fare && m.fare.total_usd)) + ' estimate</span>';
    $('bk-err').textContent = '';
    const d = $('book-dlg');
    if (d.showModal) d.showModal(); else d.setAttribute('open', '');
    $('bk-name').focus();
  }
  async function doBook(ev) {
    ev.preventDefault();
    const name = $('bk-name').value.trim(); const contact = $('bk-contact').value.trim();
    if (!name || !contact) { $('bk-err').textContent = 'Please add your lab name and a contact.'; return; }
    const btn = $('bk-go'); btn.disabled = true; btn.textContent = 'Booking…';
    try {
      const chosen = matchesById[bookOpt] || {};
      const body = { plan_id: planId, option_id: bookOpt, lab: { name, contact } };
      if (pref.lab && chosen.stay && chosen.stay.id === pref.lab) body.stay_id = pref.lab; // keep the requested lab as the stay
      const b = await FLOW.api('/api/bookings', { method: 'POST', body });
      location.href = 'booking.html?id=' + encodeURIComponent(b.id);
    } catch (e) {
      $('bk-err').textContent = e.message; btn.disabled = false; btn.textContent = 'Send booking request';
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    OA.mountChrome({ active: 'request' });
    document.querySelectorAll('#f_return .toggle-btn').forEach((b) => { b.onclick = () => setReturn(b.dataset.v === '1'); });
    setReturn(true);
    prefill();
    loadPrefNames();
    $('fill-example').onclick = () => fill(EXAMPLE);
    $('req-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      if (!$('req-form').reportValidity()) return;
      submit(collect());
    });
    $('new-req').onclick = () => { show('form'); $('form-wrap').scrollIntoView({ block: 'start' }); };
    $('bk-form').addEventListener('submit', doBook);
    $('bk-cancel').onclick = () => $('book-dlg').close();
    if (OA.qs('demo') === '1') {
      fill(EXAMPLE);
      prefill();
      submit(collect());
    }
  });
})();
