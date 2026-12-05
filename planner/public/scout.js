/* Scout: the growth console. Spec: planner/SCOUT.md. Uses the global OA from market.js.
   Data: /api/scout/* ; with ?mock=1, or when the scout API answers 404, it falls back to
   public/mock/scout/*.json and says so on the page. Every API string goes through OA.esc. */
(function () {
  'use strict';
  const esc = OA.esc, fmt = OA.fmt;
  const $ = (id) => document.getElementById(id);

  const CLASS_LABEL = {
    'tissue-chips': 'Tissue chips', 'cell-biology': 'Cell biology', fluids: 'Fluids', materials: 'Materials',
    crystallization: 'Crystallization', combustion: 'Combustion', physics: 'Physics', other: 'Other',
  };
  const PLATFORM_LABEL = {
    'orbital-return': 'Orbital, with return', iss: 'ISS', suborbital: 'Suborbital', parabolic: 'Parabolic flight',
    'drop-tower': 'Drop tower', 'sounding-rocket': 'Sounding rocket',
  };
  const TYPE_LABEL = {
    launch: 'Launch provider', capsule: 'Return capsule', 'iss-partner': 'ISS partner', suborbital: 'Suborbital',
    parabolic: 'Parabolic flights', 'sounding-rocket': 'Sounding rockets', 'drop-tower': 'Drop tower',
  };
  const STATUS = ['new', 'approved', 'sent', 'replied', 'rejected'];
  const humanize = (s) => String(s || '').replace(/[-_]/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

  const S = {
    tab: 'labs', mock: OA.qs('mock') === '1', mockReason: '', summary: null, labs: null, providers: null,
    rides: [], forRide: null, limit: 40, rideId: OA.qs('ride') || '', stays: {}, open: new Set(), drafts: {},
  };
  const t0 = OA.qs('tab');
  if (t0 === 'ride' || t0 === 'providers' || t0 === 'labs') S.tab = t0;

  // ---------- data ----------
  async function getMock(name) {
    const r = await fetch('mock/scout/' + name + '.json', { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('Mock file ' + name + '.json is missing.');
    return r.json();
  }
  function useMock(reason) {
    if (!S.mock) { S.mock = true; S.mockReason = reason; }
  }
  // Real API first; a 404 (route not live yet) switches the whole page to mock data.
  async function scoutGet(path, mockName) {
    if (!S.mock) {
      try { return await OA.api(path); } catch (e) {
        if (e.status !== 404) throw e;
        useMock('The scout API is not live yet (404).');
      }
    }
    return getMock(mockName);
  }
  function showMockNote() {
    const el = $('mockNote');
    if (!S.mock) { el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = '<b>Mock data.</b> ' + esc(S.mockReason || 'Opened with ?mock=1.') +
      ' The leads below are placeholders in the API shape, not real labs or providers. Actions change this page only.';
  }

  async function loadStays() {
    try {
      const d = await OA.api('/api/labs');
      (d.labs || []).forEach((l) => { S.stays[l.id] = l.name; });
    } catch (e) { /* stay names fall back to the id */ }
  }
  async function loadRides() {
    try {
      const d = await OA.api('/api/rides?has_slots=1');
      S.rides = (d.rides || []).filter((r) => r.bookable !== false);
    } catch (e) { S.rides = []; }
    const sel = $('fRide');
    if (!S.rides.length) { sel.innerHTML = '<option value="">No upcoming rides with open slots</option>'; return; }
    if (!S.rideId || !S.rides.some((r) => r.id === S.rideId)) S.rideId = S.rides[0].id;
    sel.innerHTML = S.rides.map((r) => {
      const dest = (r.destination && r.destination.label) || '';
      const label = fmt.date(r.net) + ' · ' + (r.mission || 'Unnamed mission') + ' · ' + dest + ' · ' + r.slots_left + ' slot' + (r.slots_left === 1 ? '' : 's') + ' left';
      return '<option value="' + esc(r.id) + '"' + (r.id === S.rideId ? ' selected' : '') + '>' + esc(label) + '</option>';
    }).join('');
  }

  async function loadAll() {
    $('list').innerHTML = '<div class="sc-row skeleton" aria-hidden="true"></div>'.repeat(3);
    try {
      const [labs] = await Promise.all([scoutGet('/api/scout/labs?limit=200', 'labs'), loadStays(), loadRides()]);
      S.labs = labs;
      const [summary, providers] = await Promise.all([
        scoutGet('/api/scout/summary', 'summary'), scoutGet('/api/scout/providers', 'providers'),
      ]);
      S.summary = summary; S.providers = providers;
      if (!S.labs || !Array.isArray(S.labs.leads)) throw new Error('The scout API sent labs in an unexpected shape.');
    } catch (e) {
      showMockNote();
      $('list').innerHTML = '<div class="error" role="alert"><b>Could not load Scout</b>' + esc(e.message) + '</div>';
      $('kpis').innerHTML = '';
      $('count').textContent = 'No data';
      return;
    }
    showMockNote();
    fillFilters();
    renderKpis(); renderSide(); renderSources();
    await renderTab();
  }

  // ---------- helpers ----------
  const allLeads = () => [].concat((S.labs && S.labs.leads) || [], (S.providers && S.providers.leads) || []);
  const findLead = (id) => (S.tab === 'ride' && S.forRide && Array.isArray(S.forRide.leads) ? S.forRide.leads : []).concat(allLeads()).find((l) => l.id === id);
  const num = (v) => (typeof v === 'number' && isFinite(v) ? v : null);
  const pick = (o, keys) => { for (const k of keys) { if (o && o[k] != null) return o[k]; } return null; };

  function pipeline() {
    const sp = S.summary && (S.summary.pipeline || S.summary.outreach);
    const p = {};
    STATUS.forEach((s) => { p[s] = sp && num(sp[s]) != null ? sp[s] : allLeads().filter((l) => l.status === s).length; });
    return p;
  }
  function bump(from, to) {
    if (from === to) return;
    const sp = S.summary && (S.summary.pipeline || S.summary.outreach);
    if (sp) {
      if (num(sp[from]) != null) sp[from] = Math.max(0, sp[from] - 1);
      if (num(sp[to]) != null) sp[to] += 1;
    }
  }
  function evidenceChips(l) {
    const ev = Array.isArray(l.evidence) ? l.evidence : [];
    const chips = [];
    ev.filter((e) => e.type === 'grant' || e.type === 'award').forEach((e) => {
      const src = String(e.source || '');
      const iss = e.nsf_casis || /^ISS:/i.test(String(e.title || ''));
      let label = /NIH/i.test(src) ? 'NIH grant' : /NSF/i.test(src) ? (iss ? 'NSF ISS award' : 'NSF award') : humanize(e.type);
      if (num(e.amount_usd)) label += ' ' + fmt.money(e.amount_usd);
      chips.push(label);
    });
    const papers = ev.filter((e) => e.type === 'paper');
    const nPapers = num(l.signals && l.signals.papers) != null ? l.signals.papers : papers.length;
    if (nPapers > 0) {
      const years = papers.map((p) => String(p.date || '').slice(0, 4)).filter(Boolean).sort();
      chips.push(nPapers + ' paper' + (nPapers === 1 ? '' : 's') + (years.length ? ' ' + years[years.length - 1] : ''));
    }
    if (l.signals && l.signals.uses_simulated_microgravity) chips.push('Simulated µg');
    if (l.signals && l.signals.flew_before) chips.push('Flew before');
    return chips.slice(0, 4);
  }
  function statusPill(s) {
    const st = STATUS.includes(s) ? s : 'new';
    return '<span class="st-pill st-' + st + '">' + esc(st) + '</span>';
  }
  function stayName(fit) {
    if (!fit) return '';
    if (fit.stay_name) return fit.stay_name;
    if (fit.stay_id && S.stays[fit.stay_id]) return S.stays[fit.stay_id];
    if (fit.stay && fit.stay.name) return fit.stay.name;
    return fit.stay_id ? humanize(fit.stay_id) : (PLATFORM_LABEL[fit.platform] || humanize(fit.platform));
  }

  // ---------- filters ----------
  function fillFilters() {
    const leads = (S.labs && S.labs.leads) || [];
    const opts = (sel, values, labels) => {
      const cur = sel.value;
      sel.innerHTML = '<option value="">All</option>' + values.map((v) => '<option value="' + esc(v) + '">' + esc(labels[v] || humanize(v)) + '</option>').join('');
      if (values.includes(cur)) sel.value = cur;
    };
    const uniq = (a) => [...new Set(a.filter(Boolean))].sort();
    opts($('fClass'), uniq(leads.map((l) => l.experiment_class)), CLASS_LABEL);
    opts($('fPlatform'), uniq(leads.map((l) => l.fit && l.fit.platform)), PLATFORM_LABEL);
    opts($('fType'), uniq(((S.providers && S.providers.leads) || []).map((l) => l.type)), TYPE_LABEL);
  }
  function filtered(leads, kind) {
    const c = $('fClass').value, p = $('fPlatform').value, t = $('fType').value;
    const min = Number($('fScore').value) || 0;
    const q = $('q').value.trim().toLowerCase();
    return leads.slice().sort((a, b) => (num(b.score) || 0) - (num(a.score) || 0)).filter((l) => {
      if ((num(l.score) || 0) < min) return false;
      if (kind === 'provider') { if (t && l.type !== t) return false; }
      else {
        if (c && l.experiment_class !== c) return false;
        if (p && !(l.fit && l.fit.platform === p)) return false;
      }
      if (!q) return true;
      const hay = [l.name, l.institution, l.summary, l.experiment_class, l.type, l.website,
        ...(l.evidence || []).map((e) => e.title)].join(' ').toLowerCase();
      return hay.includes(q);
    });
  }

  // ---------- KPIs and sidebar ----------
  function renderKpis() {
    const s = S.summary || {};
    const labs = (S.labs && S.labs.leads) || [];
    const labsFound = pick(s, ['labs_found', 'labs', 'total_labs']) ?? (S.labs && S.labs.total) ?? labs.length;
    const funding = pick(s, ['total_active_funding_usd', 'total_funding_usd', 'active_funding_usd', 'funding_usd']) ??
      labs.reduce((a, l) => a + ((l.signals && num(l.signals.funding_usd)) || 0), 0);
    const providersRaw = pick(s, ['providers', 'providers_found']);
    const providers = num(providersRaw) != null ? providersRaw : ((S.providers && S.providers.leads) || []).length;
    const p = pipeline();
    const kpi = (lab, n, sub) => '<div class="sc-kpi"><span class="sc-kpi-lab">' + esc(lab) + '</span><span class="sc-kpi-num">' + esc(n) +
      '</span><span class="sc-kpi-sub">' + esc(sub) + '</span></div>';
    $('kpis').innerHTML =
      kpi('Labs found', labsFound, num(s.matched_to_ride) != null ? s.matched_to_ride + ' matched to a real ride' : 'from public research and grants') +
      kpi('Active funding', fmt.money(funding) || '$0', num(s.with_active_funding) != null ? 'NIH and NSF awards, ' + s.with_active_funding + ' funded labs' : 'grant money behind these labs') +
      kpi('Providers', providers, 'launch and host operators') +
      '<div class="sc-kpi sc-kpi-wide"><span class="sc-kpi-lab">Outreach pipeline</span><div class="sc-pipe">' +
      ['new', 'approved', 'sent', 'replied'].map((k) => '<div class="sc-pipe-cell p-' + k + '"><span class="sc-kpi-num">' + esc(p[k]) +
        '</span><span class="sc-kpi-sub">' + esc(k) + '</span></div>').join('') + '</div></div>';
  }
  function barRows(entries, labels) {
    const max = Math.max(1, ...entries.map((e) => e[1]));
    return '<div class="sc-side-rows">' + entries.map(([k, v]) => '<span>' + esc(labels[k] || humanize(k)) + '</span><span class="sc-bar"><i style="width:' +
      Math.round((v / max) * 100) + '%"></i></span><span class="v">' + esc(v) + '</span>').join('') + '</div>';
  }
  function renderSide() {
    const p = pipeline();
    $('sidePipeline').innerHTML = barRows(STATUS.map((k) => [k, p[k] || 0]), {}) +
      '<p class="note" style="margin:10px 0 0">Nothing is sent automatically. Approve a draft, send it from your own mail, then mark it sent.</p>';
    let byClass = S.summary && S.summary.by_class;
    if (!byClass || typeof byClass !== 'object') {
      byClass = {};
      ((S.labs && S.labs.leads) || []).forEach((l) => { byClass[l.experiment_class] = (byClass[l.experiment_class] || 0) + 1; });
    }
    const entries = Array.isArray(byClass) ? byClass.map((e) => [e.class || e.id || e.key, e.count || e.n || 0]) : Object.entries(byClass);
    entries.sort((a, b) => b[1] - a[1]);
    $('sideClass').innerHTML = entries.length ? barRows(entries, CLASS_LABEL) : '<p class="note">No labs yet.</p>';
  }
  function renderSources() {
    const src = (S.labs && S.labs.sources) || (S.summary && S.summary.sources) || [];
    const upd = (S.labs && S.labs.updated_at) || (S.summary && S.summary.updated_at);
    const anySample = src.some((s) => s.sample);
    $('updated').textContent = (S.mock ? 'Mock data' : 'Updated ' + (upd ? fmt.dateTime(upd) : '—')) + (anySample && !S.mock ? ' · saved samples' : '');
    $('sideSources').innerHTML = src.length ? '<ul class="sc-src">' + src.map((s) => '<li>' +
      (s.url ? '<a href="' + esc(s.url) + '" target="_blank" rel="noopener">' + esc(s.name || s.id) + '</a>' : esc(s.name || s.id)) +
      '<span class="source" style="display:block">' + (s.fetched_at ? 'Fetched ' + esc(fmt.dateTime(s.fetched_at)) : '') +
      (s.sample ? ' · saved sample' : '') + '</span>' + (s.note ? '<span class="source sc-src-note">' + esc(s.note) + '</span>' : '') + '</li>').join('') + '</ul>'
      : '<p class="note">No sources reported.</p>';
  }

  // Compact ride card for the narrow detail column (the full ride row needs the main column width).
  // Ride summaries in leads are trimmed; prefer the full ride from /api/rides when we have it.
  const fullRide = (r) => (r ? Object.assign({ bookable: r.slots_left > 0 }, r, S.rides.find((x) => x.id === r.id) || {}) : null);
  function rideMini(r0) {
    const r = fullRide(r0);
    if (!r) return '';
    const pad = r.pad || {}, prov = r.provider || {};
    const meta = [r.vehicle, prov.name, pad.site || pad.name].filter(Boolean).join(' · ');
    const slots = r.bookable && r.slots_left > 0 ? r.slots_left + ' slot' + (r.slots_left === 1 ? '' : 's') + ' left' + (r.from_price_usd != null ? ' · from ' + fmt.money(r.from_price_usd) : '') : 'No open slots';
    return '<a class="sc-ride-mini" href="ride.html?id=' + encodeURIComponent(r.id || '') + '">' + OA.render.dateBlockHTML(r) +
      '<span class="rm-main"><span class="rm-mission">' + esc(r.mission || 'Unnamed mission') + '</span><span class="rm-meta">' + esc(meta) +
      (fmt.flag(pad.country || prov.country) ? ' ' + fmt.flag(pad.country || prov.country) : '') + '</span><span class="rm-slots">' + esc(slots) + '</span></span>' +
      '<span class="chev" aria-hidden="true">›</span></a>';
  }

  // ---------- rows ----------
  function labRow(l, opts) {
    const o = opts || {};
    const fit = l.fit || {};
    const ride = fit.ride;
    const isOpen = S.open.has(l.id);
    const hot = (num(l.score) || 0) >= 80;
    const metaParts = [l.institution].filter(Boolean);
    const fl = fmt.flag(l.country);
    const chips = '<span class="badge sc-chip-class">' + esc(CLASS_LABEL[l.experiment_class] || humanize(l.experiment_class || 'other')) + '</span>' +
      evidenceChips(l).map((c) => '<span class="badge sc-chip-ev">' + esc(c) + '</span>').join('');
    const fitHTML = '<div class="sc-fit"><span class="k">Best fit</span><span class="stay">' + esc(stayName(fit)) + '</span>' +
      '<span class="ride">' + (ride ? 'Next ride ' + esc(fmt.date(ride.net)) : esc(PLATFORM_LABEL[fit.platform] || 'On demand')) + '</span>' +
      (num(fit.est_total_usd) ? '<span class="total">est. <b>' + esc(fmt.money(fit.est_total_usd)) + '</b></span>' : '') + '</div>';
    const reason = o.reason && Array.isArray(fit.why) && fit.why.length
      ? '<div class="sc-reason"><b>Fit:</b> ' + esc(fit.why[0]) + '</div>' : '';
    return '<article class="sc-row' + (isOpen ? ' is-open' : '') + (l.status === 'rejected' ? ' is-rejected' : '') + '" data-id="' + esc(l.id) + '">' +
      '<button class="sc-head" type="button" aria-expanded="' + isOpen + '" aria-controls="d-' + esc(l.id) + '">' +
      '<div class="sc-score"><span class="n' + (hot ? ' is-hot' : '') + '">' + esc(num(l.score) != null ? l.score : '–') + '</span><span class="l">Score</span></div>' +
      '<div class="sc-main"><span class="mission">' + esc(l.name || 'Unnamed lab') + '</span><div class="meta">' +
      metaParts.map((m) => '<span>' + esc(m) + (fl ? '<span class="flag" aria-hidden="true">' + fl + '</span>' : '') + '</span>').join('') +
      '</div><div class="sc-chips">' + chips + '</div></div>' +
      fitHTML + '<div class="sc-status">' + statusPill(l.status) + '</div><span class="chev" aria-hidden="true">›</span></button>' +
      reason +
      '<div class="sc-detail" id="d-' + esc(l.id) + '"' + (isOpen ? '' : ' hidden') + '>' + (isOpen ? labDetail(l) : '') + '</div></article>';
  }
  function evidenceList(l) {
    const ev = Array.isArray(l.evidence) ? l.evidence : [];
    if (!ev.length) return '<p class="note">No evidence listed.</p>';
    return '<ul class="sc-ev">' + ev.map((e) => {
      const title = esc(e.title || humanize(e.type));
      const link = e.url ? '<a href="' + esc(e.url) + '" target="_blank" rel="noopener">' + title + '</a>' : title;
      const meta = [humanize(e.type), e.source, e.date ? fmt.date(e.date) || e.date : '', num(e.amount_usd) ? fmt.moneyFull(e.amount_usd) : ''].filter(Boolean);
      return '<li>' + link + '<span class="ev-meta">' + esc(meta.join(' · ')) + '</span></li>';
    }).join('') + '</ul>';
  }
  function draftBox(l) {
    const out = l.outreach || {};
    const d = S.drafts[l.id] || {};
    const subject = d.subject != null ? d.subject : (out.subject || '');
    const body = d.body != null ? d.body : (out.body || '');
    return '<div class="sc-draft"><div class="sc-draft-head"><h4>Outreach</h4><span class="badge b-est">' + esc(out.label || 'AI draft') + '</span></div>' +
      '<label for="s-' + esc(l.id) + '">Subject</label><input id="s-' + esc(l.id) + '" data-draft="subject" value="' + esc(subject) + '" maxlength="200">' +
      '<label for="b-' + esc(l.id) + '">Message</label><textarea id="b-' + esc(l.id) + '" data-draft="body" maxlength="4000">' + esc(body) + '</textarea>' +
      '<p class="note">Written by AI from public information. Edit it, approve it, send it from your own mail, then mark it sent.</p></div>';
  }
  function actions(l, kind) {
    const s = l.status || 'new';
    const btn = (act, label, cls, enabled) => '<button class="btn btn-sm ' + cls + '" type="button" data-act="' + act + '"' + (enabled ? '' : ' disabled') + '>' + esc(label) + '</button>';
    let h = btn('approve', s === 'approved' ? 'Save draft' : 'Approve', 'btn-primary', s === 'new' || s === 'approved') +
      btn('mark_sent', 'Mark sent', 'btn-navy', s === 'approved') +
      btn('mark_replied', 'Mark replied', 'btn-ghost', s === 'sent') +
      btn('reject', 'Reject', 'btn-ghost', s === 'new' || s === 'approved') +
      btn('reset', 'Reset', 'btn-ghost', s !== 'new');
    if (kind === 'lab') {
      const inv = (l.outreach && l.outreach.invite_url) || ('/app/?invite=' + encodeURIComponent(l.id));
      h += '<button class="btn btn-sm btn-ghost" type="button" data-copy="' + esc(inv) + '">Copy invite link</button>' +
        '<a class="btn btn-sm btn-ghost" href="' + esc(inv) + '" target="_blank" rel="noopener">Open as the lab</a>';
    }
    return '<div class="sc-actions">' + h + '</div>';
  }
  function scoreBars(l) {
    const sp = l.score_parts || {};
    const max = { intent: 35, funding: 25, recency: 15, fit: 25 };
    return '<div class="sc-bars">' + Object.keys(max).map((k) => {
      const v = num(sp[k]) || 0;
      return '<span>' + esc(humanize(k)) + '</span><span class="sc-bar"><i style="width:' + Math.min(100, Math.round((v / max[k]) * 100)) + '%"></i></span><span class="v">' + esc(v) + '/' + max[k] + '</span>';
    }).join('') + '</div>';
  }
  function labDetail(l) {
    const fit = l.fit || {};
    const needs = l.needs || {};
    const why = Array.isArray(fit.why) ? fit.why : [];
    const kv = [
      ['Platform', PLATFORM_LABEL[fit.platform] || humanize(fit.platform)],
      ['Stay', stayName(fit)],
      ['Microgravity', needs.microgravity],
      ['Return', needs.return_required == null ? '' : (needs.return_required ? 'Required' : 'Not needed')],
      ['Temperature', needs.temperature],
      ['Estimate', num(fit.est_total_usd) ? fmt.moneyFull(fit.est_total_usd) + ' total, engine estimate' : ''],
    ].filter((r) => r[1]);
    return '<div class="sc-cols"><div>' +
      (l.summary ? '<p class="sc-summary">' + esc(l.summary) + '</p>' : '') +
      '<h4>Why this lab</h4>' + (why.length ? '<ul class="sc-why">' + why.map((w) => '<li>' + esc(w) + '</li>').join('') + '</ul>' : '<p class="note">No reasons given.</p>') +
      '<h4>Score</h4>' + scoreBars(l) +
      '<h4>Needs and fit</h4><dl class="kv">' + kv.map((r) => '<dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd>').join('') + '</dl>' +
      (needs.basis ? '<p class="note" style="margin:-6px 0 14px">Needs: ' + esc(needs.basis) + '</p>' : '') +
      (fit.ride ? '<h4>Best ride</h4>' + rideMini(fit.ride) : '') +
      '<h4>Evidence</h4>' + evidenceList(l) +
      '</div><div>' + draftBox(l) + actions(l, 'lab') + '</div></div>';
  }

  function providerRow(l) {
    const cap = l.capacity || {};
    const dem = l.demand || {};
    const isOpen = S.open.has(l.id);
    let host = '';
    try { host = l.website ? new URL(l.website).hostname.replace(/^www\./, '') : ''; } catch (e) { host = ''; }
    const chips = '<span class="badge sc-chip-class">' + esc(TYPE_LABEL[l.type] || humanize(l.type)) + '</span>' +
      (Array.isArray(l.evidence) ? l.evidence.slice(0, 2).map((e) => '<span class="badge sc-chip-ev">' + esc(e.title && e.title !== l.name ? e.title : (e.source || humanize(e.type))) + '</span>').join('') : '');
    const nr = cap.next_ride;
    return '<article class="sc-row' + (isOpen ? ' is-open' : '') + (l.status === 'rejected' ? ' is-rejected' : '') + '" data-id="' + esc(l.id) + '">' +
      '<button class="sc-head" type="button" aria-expanded="' + isOpen + '" aria-controls="d-' + esc(l.id) + '">' +
      '<div class="sc-score"><span class="n">' + esc(num(l.score) != null ? l.score : '–') + '</span><span class="l">Score</span></div>' +
      '<div class="sc-main"><span class="mission">' + esc(l.name || 'Unnamed provider') + '</span><div class="meta">' +
      (host ? '<span>' + esc(host) + '</span>' : '') +
      '<span>' + esc((num(cap.rides_next_6_months) != null ? cap.rides_next_6_months + ' ride' + (cap.rides_next_6_months === 1 ? '' : 's') + ' in 6 months' : 'Capacity unknown') +
        (nr ? ', next ' + fmt.date(nr.net) : '')) + '</span>' +
      '</div><div class="sc-chips">' + chips + '</div></div>' +
      '<div class="sc-fit"><span class="k">Demand we hold</span><span class="stay">' + esc(num(dem.matching_labs) != null ? dem.matching_labs + ' matching lab' + (dem.matching_labs === 1 ? '' : 's') : '—') + '</span>' +
      (num(dem.est_value_usd) ? '<span class="total">est. <b>' + esc(fmt.money(dem.est_value_usd)) + '</b></span>' : '') + '</div>' +
      '<div class="sc-status">' + statusPill(l.status) + '</div><span class="chev" aria-hidden="true">›</span></button>' +
      '<div class="sc-detail" id="d-' + esc(l.id) + '"' + (isOpen ? '' : ' hidden') + '>' + (isOpen ? providerDetail(l) : '') + '</div></article>';
  }
  function providerDetail(l) {
    const cap = l.capacity || {};
    const dem = l.demand || {};
    const kv = [
      ['Type', TYPE_LABEL[l.type] || humanize(l.type)],
      ['Website', l.website ? '<a href="' + esc(l.website) + '" target="_blank" rel="noopener">' + esc(l.website) + '</a>' : ''],
      ['Rides, 6 months', num(cap.rides_next_6_months) != null ? esc(cap.rides_next_6_months) : ''],
      ['Matching labs', num(dem.matching_labs) != null ? esc(dem.matching_labs) : ''],
      ['Demand value', num(dem.est_value_usd) ? esc(fmt.moneyFull(dem.est_value_usd)) + ', engine estimate' : ''],
    ].filter((r) => r[1]);
    return '<div class="sc-cols"><div>' +
      '<h4>Capacity and demand</h4><dl class="kv">' + kv.map((r) => '<dt>' + esc(r[0]) + '</dt><dd>' + r[1] + '</dd>').join('') + '</dl>' +
      (cap.next_ride ? '<h4>Next ride</h4>' + rideMini(cap.next_ride) : '') +
      '<h4>Evidence</h4>' + evidenceList(l) +
      '<p class="note">Listed from public information. Not a partner of Orbit Assay.</p>' +
      '</div><div>' + draftBox(l) + actions(l, 'provider') + '</div></div>';
  }

  // ---------- tabs ----------
  function syncUrl() {
    const u = new URL(location.href);
    u.searchParams.set('tab', S.tab);
    if (S.tab === 'ride' && S.rideId) u.searchParams.set('ride', S.rideId); else u.searchParams.delete('ride');
    history.replaceState(null, '', u.pathname + u.search + u.hash);
  }
  function setCount(n, total, noun) {
    $('count').textContent = n + ' of ' + total + ' ' + noun;
  }
  async function loadForRide() {
    if (!S.rideId) { S.forRide = { ride: null, leads: [] }; return; }
    // The labs list already decided the mode: with the live API, a 404 here means an unknown ride.
    if (!S.mock) { S.forRide = await OA.api('/api/scout/for-ride/' + encodeURIComponent(S.rideId)); return; }
    // Mock: rank mock labs whose platform this ride can serve.
    const ride = S.rides.find((r) => r.id === S.rideId) || null;
    const kind = ride && ride.destination ? ride.destination.kind : '';
    const ok = { iss: ['iss', 'orbital-return'], orbit: ['orbital-return'], suborbital: ['suborbital', 'parabolic', 'drop-tower'] }[kind] || [];
    const leads = ((S.labs && S.labs.leads) || []).filter((l) => l.fit && ok.includes(l.fit.platform))
      .map((l) => Object.assign({}, l, { fit: Object.assign({}, l.fit, { ride }) }))
      .sort((a, b) => (b.score || 0) - (a.score || 0));
    S.forRide = { ride, leads };
  }
  async function renderTab() {
    document.querySelectorAll('.sc-tabs [data-tab]').forEach((b) => {
      const on = b.dataset.tab === S.tab;
      b.setAttribute('aria-selected', String(on));
      b.classList.toggle('is-active', on);
    });
    document.querySelectorAll('#filters [data-for]').forEach((el) => { el.hidden = !el.dataset.for.split(' ').includes(S.tab); });
    $('ridePick').hidden = S.tab !== 'ride';
    $('q').placeholder = S.tab === 'providers' ? 'Search provider, type, website' : 'Search name, institution, topic, grant';
    syncUrl();
    const list = $('list');
    $('rideHead').innerHTML = '';
    if (S.tab === 'labs') {
      const all = (S.labs && S.labs.leads) || [];
      const rows = filtered(all, 'lab');
      setCount(rows.length, all.length, 'labs');
      list.innerHTML = rows.length ? rows.slice(0, S.limit).map((l) => labRow(l)).join('') +
        (rows.length > S.limit ? '<button class="btn btn-ghost btn-block" type="button" id="more">Show ' + Math.min(40, rows.length - S.limit) + ' more of ' + (rows.length - S.limit) + '</button>' : '')
        : '<div class="empty"><b>No labs match</b>Lower the minimum score or clear the search.</div>';
    } else if (S.tab === 'providers') {
      const all = (S.providers && S.providers.leads) || [];
      const rows = filtered(all, 'provider');
      setCount(rows.length, all.length, 'providers');
      list.innerHTML = rows.length ? rows.map(providerRow).join('')
        : '<div class="empty"><b>No providers match</b>Clear the filters or the search.</div>';
    } else {
      list.innerHTML = '<div class="sc-row skeleton" aria-hidden="true"></div>'.repeat(2);
      try { await loadForRide(); } catch (e) {
        list.innerHTML = '<div class="error" role="alert"><b>Could not rank labs for this ride</b>' + esc(e.message) + '</div>';
        setCount(0, 0, 'labs'); return;
      }
      if (S.tab !== 'ride') return;
      const fr = S.forRide || {};
      const ride = S.rides.find((r) => r.id === S.rideId) || fullRide(fr.ride);
      $('rideHead').innerHTML = ride ? '<div class="sc-ride-head">' + OA.render.rideRow(ride) +
        '<h2 class="section-title">Who should fly on this ride</h2>' + (fr.note ? '<p class="note">' + esc(fr.note) + '</p>' : '') + '</div>' : '';
      const all = Array.isArray(fr.leads) ? fr.leads : [];
      const rows = filtered(all, 'lab');
      setCount(rows.length, all.length, 'labs for this ride');
      list.innerHTML = rows.length ? rows.map((l) => labRow(l, { reason: true })).join('')
        : '<div class="empty"><b>No lab fits this ride yet</b>Try another ride, or lower the minimum score.</div>';
    }
  }

  // ---------- events ----------
  function toast(msg) {
    const t = $('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, 3200);
  }
  function rerenderRow(id) {
    const l = findLead(id);
    const el = document.querySelector('.sc-row[data-id="' + CSS.escape(id) + '"]');
    if (!l || !el) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = l.kind === 'provider' ? providerRow(l) : labRow(l, { reason: S.tab === 'ride' });
    el.replaceWith(tmp.firstElementChild);
  }
  function replaceLead(updated) {
    const swap = (arr) => { if (!Array.isArray(arr)) return; const i = arr.findIndex((x) => x.id === updated.id); if (i >= 0) arr[i] = Object.assign({}, arr[i], { status: updated.status, outreach: updated.outreach || arr[i].outreach }); };
    swap(S.labs && S.labs.leads); swap(S.providers && S.providers.leads); swap(S.forRide && S.forRide.leads);
  }
  async function doAction(id, act, btn) {
    const lead = findLead(id);
    if (!lead) return;
    const d = S.drafts[id];
    const body = { action: act };
    if (d && (act === 'approve' || act === 'mark_sent')) {
      body.outreach = { subject: d.subject != null ? d.subject : lead.outreach.subject, body: d.body != null ? d.body : lead.outreach.body };
    }
    const from = lead.status || 'new';
    btn.disabled = true;
    let updated;
    try {
      if (S.mock) {
        const next = { approve: 'approved', reject: 'rejected', mark_sent: 'sent', mark_replied: 'replied', reset: 'new' }[act] || from;
        updated = Object.assign({}, lead, { status: next }, body.outreach ? { outreach: Object.assign({}, lead.outreach, body.outreach) } : {});
      } else {
        const r = await OA.api('/api/scout/leads/' + encodeURIComponent(id) + '/action', { method: 'POST', body });
        updated = (r && r.lead) || r;
      }
    } catch (e) {
      btn.disabled = false;
      toast('Could not ' + act.replace('_', ' ') + ': ' + e.message);
      return;
    }
    if (body.outreach) delete S.drafts[id];
    replaceLead(updated);
    bump(from, updated.status);
    rerenderRow(id);
    renderKpis(); renderSide();
    const msg = { approved: 'Approved. Send it from your own mail, then mark it sent.', sent: 'Marked sent.', replied: 'Marked replied.', rejected: 'Rejected. This lead stays rejected.', new: 'Reset to new.' }[updated.status];
    toast((msg || 'Updated.') + (S.mock ? ' (mock: not saved)' : ''));
  }
  async function copyInvite(path) {
    const url = new URL(path, location.origin).href;
    try { await navigator.clipboard.writeText(url); toast('Invite link copied: ' + url); }
    catch (e) { toast('Invite link: ' + url); }
  }

  document.addEventListener('click', (ev) => {
    const tab = ev.target.closest('.sc-tabs [data-tab]');
    if (tab) { if (S.tab !== tab.dataset.tab) { S.tab = tab.dataset.tab; S.open.clear(); renderTab(); } return; }
    const act = ev.target.closest('[data-act]');
    if (act) { const row = act.closest('.sc-row'); if (row) doAction(row.dataset.id, act.dataset.act, act); return; }
    if (ev.target.id === 'more') { S.limit += 40; renderTab(); return; }
    const cp = ev.target.closest('[data-copy]');
    if (cp) { copyInvite(cp.dataset.copy); return; }
    const head = ev.target.closest('.sc-head');
    if (head) {
      const id = head.closest('.sc-row').dataset.id;
      if (S.open.has(id)) S.open.delete(id); else S.open.add(id);
      rerenderRow(id);
    }
  });
  document.addEventListener('input', (ev) => {
    const f = ev.target.closest('[data-draft]');
    if (f) {
      const id = f.closest('.sc-row').dataset.id;
      S.drafts[id] = S.drafts[id] || {};
      S.drafts[id][f.dataset.draft] = f.value;
      return;
    }
    if (ev.target.id === 'q') { clearTimeout(S._qt); S._qt = setTimeout(renderTab, 150); }
  });
  ['fClass', 'fPlatform', 'fType', 'fScore'].forEach((id) => $(id).addEventListener('change', renderTab));
  $('fRide').addEventListener('change', (ev) => { S.rideId = ev.target.value; S.open.clear(); renderTab(); });
  $('refresh').addEventListener('click', () => { S.open.clear(); loadAll(); });

  loadAll();
})();
