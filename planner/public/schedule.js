/* Orbit Assay: Rides schedule home (index.html). Contract: planner/MARKET.md. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const esc = OA.esc;
  const MOCK = OA.qs('mock') === '1';

  const state = {
    q: OA.qs('q') || '',
    dest: ['iss', 'orbit', 'suborbital'].includes(OA.qs('dest')) ? OA.qs('dest') : 'all',
    returns: OA.qs('returns') === '1',
    all: OA.qs('all') === '1',
    view: OA.qs('view') === 'month' ? 'month' : 'list',
    tz: OA.qs('tz') === 'utc' ? 'utc' : 'local',
    monthOffset: 0,
    data: null,
  };

  OA.mountChrome({ active: 'rides' });
  $('tzName').textContent = OA.tzLabel();

  // ---------- URL state ----------
  function syncUrl() {
    const p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.dest !== 'all') p.set('dest', state.dest);
    if (state.returns) p.set('returns', '1');
    if (state.all) p.set('all', '1');
    if (state.view === 'month') p.set('view', 'month');
    if (state.tz === 'utc') p.set('tz', 'utc');
    if (MOCK) p.set('mock', '1');
    const s = p.toString();
    history.replaceState(null, '', location.pathname + (s ? '?' + s : ''));
  }

  function normPrecision(r) {
    if (r && typeof r.net_precision === 'string') r.net_precision = r.net_precision.replace(/^(Quarter|Half)\b.*$/i, '$1');
    return r;
  }

  // ---------- filtering ----------
  function haystack(r) {
    const pad = r.pad || {};
    return [r.mission, r.mission_type, r.vehicle, r.provider && r.provider.name, pad.name, pad.site, pad.city,
      r.destination && r.destination.label, r.destination && r.destination.orbit, r.status && r.status.name,
      (r.tags || []).join(' '), (r.units || []).map((u) => u.label).join(' ')].filter(Boolean).join(' ').toLowerCase();
  }
  function filtered() {
    const rides = (state.data && state.data.rides) || [];
    const terms = state.q.toLowerCase().split(/\s+/).filter(Boolean);
    return rides.filter((r) => {
      if (!state.all && !r.bookable) return false;
      if (state.dest !== 'all' && (!r.destination || r.destination.kind !== state.dest)) return false;
      if (state.returns && !r.returns) return false;
      if (terms.length) { const h = haystack(r); if (!terms.every((t) => h.includes(t))) return false; }
      return true;
    });
  }
  function baseCount() {
    const rides = (state.data && state.data.rides) || [];
    return rides.filter((r) => state.all || r.bookable).length;
  }

  // ---------- ride rows ----------
  const SHOW_TAGS = ['returns', 'iss', 'cold', 'orbit', 'suborbital'];
  function wxBadge(w) {
    if (!w || w.go_probability == null) return '';
    const pct = Math.round(w.go_probability * 100);
    const cls = pct >= 70 ? 'b-ok' : pct >= 40 ? 'b-warn' : 'b-bad';
    return '<span class="badge b-live ' + cls + '" title="' + esc((w.mode === 'forecast' ? 'Live forecast' : 'Climatology') + (w.worst_factor ? ', worst factor: ' + w.worst_factor : '') + ' (Open-Meteo)') + '">Weather ' + esc(pct) + '% go</span>';
  }
  function rowHTML(r) {
    const tags = (r.tags || []).filter((t) => SHOW_TAGS.includes(t));
    const copy = Object.assign({}, r, { tags });
    let html = OA.render.rideRow(copy);
    const wx = wxBadge(r.weather);
    if (wx) {
      html = html.includes('<div class="ride-tags">')
        ? html.replace('<div class="ride-tags">', '<div class="ride-tags">' + wx)
        : html.replace('<div class="ride-slots">', '<div class="ride-tags">' + wx + '</div><div class="ride-slots">');
    }
    if (state.tz === 'utc') {
      // Swap the big and small times so UTC leads.
      html = html.replace(/<span class="local">([^<]*)<\/span><span class="utc">([^<]*)<\/span>/, (m, l, u) =>
        '<span class="local">' + u.replace(/ [−+]1D$/, '') + '</span><span class="utc">' + l + '</span>');
    }
    return html;
  }

  // ---------- month view ----------
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function monthHTML(rides, y, m) {
    const first = new Date(y, m, 1);
    const days = new Date(y, m + 1, 0).getDate();
    const title = first.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    const byDay = {};
    const loose = [];
    rides.forEach((r) => {
      const b = OA.fmt.dateBlock(r);
      const d = new Date(r.net);
      if (isNaN(d) || d.getFullYear() !== y || d.getMonth() !== m) return;
      if (b.precision === 'exact' || b.precision === 'day') (byDay[d.getDate()] = byDay[d.getDate()] || []).push(r);
      else if (b.precision === 'month') loose.push(r);
    });
    const today = new Date();
    let cells = DOW.map((d) => '<div class="cal-dow">' + d + '</div>').join('');
    for (let i = 0; i < first.getDay(); i++) cells += '<div class="cal-cell is-pad" aria-hidden="true"></div>';
    for (let d = 1; d <= days; d++) {
      const isToday = today.getFullYear() === y && today.getMonth() === m && today.getDate() === d;
      const list = byDay[d] || [];
      cells += '<div class="cal-cell' + (isToday ? ' is-today' : '') + (list.length ? ' has-rides' : '') + '"><span class="cal-num">' + d + '</span>' +
        list.map((r) => '<a class="cal-chip' + (r.bookable ? '' : ' is-muted') + '" href="ride.html?id=' + encodeURIComponent(r.id) + '" title="' + esc(r.mission + ' · ' + OA.fmt.timeCell(r).local) + '">' + esc(r.mission) + '</a>').join('') +
        '</div>';
    }
    const looseHTML = loose.length ? '<div class="cal-loose"><span class="caps">NET ' + esc(first.toLocaleDateString('en-US', { month: 'short' })) + ', day TBD</span>' +
      loose.map((r) => '<a class="cal-chip' + (r.bookable ? '' : ' is-muted') + '" href="ride.html?id=' + encodeURIComponent(r.id) + '">' + esc(r.mission) + '</a>').join('') + '</div>' : '';
    return '<section class="cal"><h3 class="cal-title">' + esc(title) + '</h3><div class="cal-grid">' + cells + '</div>' + looseHTML + '</section>';
  }
  function monthView(rides) {
    const now = new Date();
    const a = new Date(now.getFullYear(), now.getMonth() + state.monthOffset, 1);
    const b = new Date(a.getFullYear(), a.getMonth() + 1, 1);
    const end = new Date(b.getFullYear(), b.getMonth() + 1, 1);
    const later = rides.filter((r) => { const d = new Date(r.net); return !isNaN(d) && d >= end; }).length;
    const nav = '<div class="cal-nav"><button class="btn btn-ghost btn-sm" type="button" data-mo="-1"' + (state.monthOffset <= 0 ? ' disabled' : '') + '>‹ Earlier</button>' +
      '<span class="note">' + (later ? esc(later) + ' more after ' + esc(b.toLocaleDateString('en-US', { month: 'long' })) : 'Nothing later in this view') + '</span>' +
      '<button class="btn btn-ghost btn-sm" type="button" data-mo="1">Later ›</button></div>';
    return nav + monthHTML(rides, a.getFullYear(), a.getMonth()) + monthHTML(rides, b.getFullYear(), b.getMonth());
  }

  // ---------- render ----------
  function render() {
    const box = $('rides');
    if (!state.data) return;
    const list = filtered();
    const total = baseCount();
    $('count').textContent = list.length + ' of ' + total + (state.all ? ' launches' : ' rides');
    if (!list.length) {
      box.innerHTML = '<div class="empty"><b>No rides match</b>' +
        (state.all ? 'Try another destination or clear the search.' : 'Try another destination, clear the search, or show all launches.') +
        '<div class="sch-empty-cta"><a class="btn btn-primary btn-sm" href="request.html' + (state.q ? '?what=' + encodeURIComponent(state.q) : '') + '">Request a ride instead</a></div></div>';
      return;
    }
    if (state.view === 'month') { box.innerHTML = monthView(list); return; }
    box.innerHTML = list.map(rowHTML).join('');
  }

  function setPressed(attr, val) {
    document.querySelectorAll('[data-' + attr + ']').forEach((b) => {
      const on = b.getAttribute('data-' + attr) === String(val);
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function syncControls() {
    $('q').value = state.q;
    $('destSel').value = state.dest;
    $('retSel').value = state.returns ? '1' : '';
    $('tzSel').value = state.tz;
    setPressed('all', state.all ? 1 : 0);
    setPressed('view', state.view);
  }

  // ---------- data ----------
  function updatedText(d) {
    const src = (d.sources || []).find((s) => s.id === 'll2') || (d.sources || [])[0];
    const at = d.updated_at || (src && src.fetched_at);
    const when = at ? OA.fmt.dateTime(at) : '';
    return 'Updated ' + when + (src && src.sample ? ' · saved sample' : '');
  }
  async function loadRides() {
    $('refresh').disabled = true;
    $('updated').textContent = 'Updating';
    try {
      const d = await OA.api(MOCK ? 'mock/market/schedule-rides.json' : '/api/rides?all=1&limit=200');
      state.data = d || { rides: [] };
      // LL2 sends "Quarter 4" / "Half 1"; market.js expects the bare word, so normalise before rendering.
      (state.data.rides || []).forEach(normPrecision);
      $('updated').textContent = updatedText(state.data);
      const src = (state.data.sources || [])[0];
      $('ridesSource').innerHTML = src
        ? 'Launches: <a href="' + esc(src.url) + '" rel="noopener" target="_blank">' + esc(src.name) + '</a>' + (src.sample ? ' (saved sample, ' + esc(OA.fmt.dateTime(src.fetched_at)) + ')' : '') +
          '. Slots, availability and prices are illustrative estimates.'
        : 'Slots, availability and prices are illustrative estimates.';
      render();
    } catch (e) {
      $('updated').textContent = 'Not updated';
      $('count').textContent = 'Rides unavailable';
      $('rides').innerHTML = '<div class="error" role="alert"><b>Could not load rides</b>' + esc(e.message) + ' Try Refresh.</div>';
    } finally {
      $('refresh').disabled = false;
    }
  }

  async function loadLabs() {
    const box = $('labs');
    try {
      const d = await OA.api(MOCK ? 'mock/market/schedule-labs.json' : '/api/labs');
      const labs = (d && d.labs) || [];
      const pref = ['kibo', 'columbus', 'destiny', 'cold-atom-lab'];
      let pick = pref.map((id) => labs.find((l) => l.id === id)).filter(Boolean);
      labs.forEach((l) => { if (pick.length < 4 && !pick.includes(l)) pick.push(l); });
      pick = pick.slice(0, 4);
      if (!pick.length) { box.innerHTML = '<p class="note">No lab listings yet.</p>'; return; }
      const mark = OA.render.mark({ ring: '#c9d3e0', core: '#a4b8ff', moon: '#d6b47c' });
      box.innerHTML = pick.map((l) => '<a class="side-item" href="lab.html?id=' + encodeURIComponent(l.id) + '"><span class="thumb">' + mark + '</span><span>' +
        '<span class="si-title">' + esc(l.name) + '</span>' +
        '<span class="si-sub">' + esc(l.subtitle || '') + '</span>' +
        '<span class="si-meta">' + esc((l.host && l.host.name) || '') + (l.price && l.price.usd ? ' · from ' + esc(OA.fmt.money(l.price.usd)) + ' est.' : '') + '</span></span></a>').join('');
    } catch (e) {
      box.innerHTML = '<p class="note">Lab listings are unavailable right now.</p>';
    }
  }

  // ---------- space weather ----------
  function kpLine(k) {
    if (k == null) return '';
    if (k >= 7) return 'Strong geomagnetic storm';
    if (k >= 5) return 'Geomagnetic storm (G1 or higher)';
    if (k >= 4) return 'Active, below storm level';
    if (k >= 3) return 'Unsettled, no storm';
    return 'Quiet';
  }
  function windLine(v) { if (v == null) return ''; return v >= 600 ? 'Fast stream, storms more likely' : v >= 500 ? 'Somewhat fast' : 'Typical speed (about 300 to 500)'; }
  function bzLine(v) { if (v == null) return ''; return v <= -10 ? 'Strongly south, storm driver' : v < 0 ? 'Southward, lets some energy in' : 'Northward, shields Earth'; }
  function protonLine(v) { if (v == null) return ''; return v >= 10 ? 'Radiation storm: hold sensitive payloads' : v >= 1 ? 'Elevated, below storm level' : 'Background, storm starts at 10 pfu'; }
  function xrayLine(c) { if (!c) return ''; const k = c[0]; return k === 'X' ? 'Major flare in progress' : k === 'M' ? 'Moderate flare' : k === 'C' ? 'Minor flare level' : 'Quiet sun'; }
  function f107Line(v) { if (v == null) return ''; return v >= 150 ? 'High activity, more drag in low orbit' : v >= 100 ? 'Moderate activity, normal drag' : 'Low activity, less drag'; }
  const num = (v, dp) => (v == null || !isFinite(v) ? '–' : Number(v).toFixed(dp).replace(/\.0+$/, ''));

  async function loadSpaceWeather() {
    const box = $('sw');
    try {
      const d = await OA.api(MOCK ? 'mock/market/schedule-conditions.json' : '/api/conditions/now');
      const rows = [
        ['Kp now', num(d.kp_now, 1) + (d.kp_max_24h != null ? ' <small>24 h max ' + esc(num(d.kp_max_24h, 1)) + '</small>' : ''), kpLine(Math.max(d.kp_now || 0, d.kp_max_24h || 0))],
        ['Solar wind', esc(num(d.solar_wind_kms, 0)) + ' km/s', windLine(d.solar_wind_kms)],
        ['Bz', esc(num(d.bz_nt, 1)) + ' nT', bzLine(d.bz_nt)],
        ['Protons', esc(num(d.proton_10mev_pfu, 2)) + ' pfu', protonLine(d.proton_10mev_pfu)],
        ['X-ray', esc(d.xray_class || '–'), xrayLine(d.xray_class)],
        ['F10.7', esc(num(d.f107_now, 0)) + ' sfu', f107Line(d.f107_now)],
      ];
      box.innerHTML = '<dl class="sw-list">' + rows.map((r) =>
        '<div class="sw-row"><dt>' + esc(r[0]) + '</dt><dd><span class="sw-val">' + r[1] + '</span><span class="sw-say">' + esc(r[2]) + '</span></dd></div>').join('') + '</dl>' +
        '<p class="source sw-src">Source: <a href="https://www.swpc.noaa.gov/" rel="noopener" target="_blank">NOAA SWPC</a>' +
        (d.fetched_at ? ' · ' + esc(OA.fmt.dateTime(d.fetched_at)) : '') +
        (d.sample ? ' · <span class="badge b-est">Saved sample</span>' : ' · <span class="badge b-live">Live</span>') + '</p>';
    } catch (e) {
      box.innerHTML = '<p class="note">Space weather is unavailable right now (' + esc(e.message) + ').</p>';
    }
  }

  // ---------- events ----------
  let qTimer = null;
  $('q').addEventListener('input', (e) => {
    clearTimeout(qTimer);
    qTimer = setTimeout(() => { state.q = e.target.value.trim(); syncUrl(); render(); }, 80);
  });
  $('destSel').addEventListener('change', (e) => { state.dest = e.target.value; syncUrl(); render(); });
  $('retSel').addEventListener('change', (e) => { state.returns = e.target.value === '1'; syncUrl(); render(); });
  $('tzSel').addEventListener('change', (e) => {
    state.tz = e.target.value;
    $('tzName').textContent = state.tz === 'utc' ? 'Coordinated Universal Time' : OA.tzLabel();
    syncUrl(); render();
  });
  document.querySelectorAll('[data-all]').forEach((b) => b.addEventListener('click', () => {
    state.all = b.getAttribute('data-all') === '1'; setPressed('all', state.all ? 1 : 0); syncUrl(); render();
  }));
  document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
    state.view = b.getAttribute('data-view'); setPressed('view', state.view); syncUrl(); render();
  }));
  $('rides').addEventListener('click', (e) => {
    const b = e.target.closest('[data-mo]');
    if (!b) return;
    state.monthOffset = Math.max(0, state.monthOffset + Number(b.getAttribute('data-mo')));
    render();
  });
  $('refresh').addEventListener('click', loadRides);

  // Header search lands here with ?q=; keep it filtering live when typing in the header box too.
  const headerQ = document.getElementById('oa-q');
  if (headerQ) headerQ.addEventListener('input', () => { state.q = headerQ.value.trim(); $('q').value = state.q; syncUrl(); render(); });

  // Default the request form's date to about 4 months out.
  const by = document.querySelector('#reqForm input[name="by"]');
  if (by) { const d = new Date(Date.now() + 120 * 86400000); by.value = d.toISOString().slice(0, 10); }
  const reqForm = $('reqForm');
  reqForm.addEventListener('submit', () => {
    // Drop empty fields so request.html sees only what the lab filled in.
    reqForm.querySelectorAll('input').forEach((i) => { if (!i.value) i.disabled = true; });
    setTimeout(() => reqForm.querySelectorAll('input').forEach((i) => { i.disabled = false; }), 0);
  });

  if (state.tz === 'utc') $('tzName').textContent = 'Coordinated Universal Time';
  syncControls();
  loadRides();
  loadLabs();
  loadSpaceWeather();
})();
