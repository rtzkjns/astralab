/* Orbit Assay: one ride (ride.html?id=). Contract: planner/MARKET.md, GET /api/rides/:id. */
(function () {
  'use strict';
  const esc = OA.esc;
  const F = OA.fmt;
  const MOCK = OA.qs('mock') === '1';
  const id = OA.qs('id') || '';
  const main = document.getElementById('rd-main');
  const side = document.getElementById('rd-side');
  const DAY = 86400000;

  OA.mountChrome({ active: 'rides' });

  const BACK = '<a class="rd-back" href="rides.html">‹ All rides</a>';
  const DEST = { iss: ['b-iss', 'ISS'], orbit: ['b-orbit', 'Orbit'], suborbital: ['b-sub', 'Suborbital'] };

  function statusBadge(s) {
    if (!s) return '';
    const a = String(s.abbrev || '').toLowerCase();
    const cls = a === 'go' || a === 'success' ? 'b-ok' : a === 'hold' || a.includes('fail') ? 'b-bad' : 'b-warn';
    return '<span class="badge ' + cls + '" title="' + esc(s.name || '') + '">' + esc(s.name || s.abbrev) + '</span>';
  }
  function destBadge(d) {
    if (!d) return '';
    const t = DEST[d.kind] || ['', d.label || d.kind];
    return '<span class="badge ' + t[0] + '" title="' + esc(d.label || '') + '">' + esc(t[1]) + '</span>';
  }
  const precisionOf = (r) => F.dateBlock(r).precision;
  const precisionNote = (r) => ({
    exact: '', day: 'Launch day is set; the time is not yet published.',
    month: 'Only the month is known (NET ' + new Date(r.net).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) + ').',
    year: 'Only the year is known.', tbd: 'The date is not yet set.',
  }[precisionOf(r)] || '');

  // ---------- sections ----------
  function headHTML(r) {
    const pad = r.pad || {};
    const prov = r.provider || {};
    const fl = F.flag(pad.country || prov.country);
    const tags = (r.tags || []).filter((t) => ['returns', 'cold'].includes(t)).map(OA.render.badge).join('');
    const t = F.timeCell(r);
    const p = precisionOf(r);
    const showCd = (p === 'exact' || p === 'day') && Date.parse(r.net) > Date.now() - DAY;
    const facts = [prov.name ? esc(prov.name) + (fl ? ' ' + fl : '') : '', esc(r.vehicle || '')].filter(Boolean);
    const padLine = [pad.name, pad.site].filter(Boolean).join(', ');
    return '<div class="rd-head">' +
      '<div class="card"><div class="rd-title">' + OA.render.dateBlockHTML(r) +
        '<div><h1>' + esc(r.mission || 'Unnamed mission') + '</h1>' +
        (r.mission_type ? '<p class="rd-type">' + esc(r.mission_type) + (r.destination && r.destination.label ? ' · ' + esc(r.destination.label) : '') + '</p>' : '') +
        '<div class="rd-facts">' + facts.map((f) => '<span>' + f + '</span>').join('') + '</div>' +
        (padLine ? '<div class="rd-pad">' + esc(padLine) + '</div>' : '') +
        '<div class="rd-badges">' + statusBadge(r.status) + destBadge(r.destination) + tags +
          (r.bookable ? '' : '<span class="badge">No experiment slots</span>') + '</div>' +
        '</div></div></div>' +
      '<div class="card card-navy rd-time"><span class="rt-kicker">' + (p === 'exact' ? 'Liftoff' : 'No earlier than') + '</span>' +
        '<span class="rt-local">' + esc(p === 'exact' ? t.local : p === 'day' ? F.date(r.net) : p === 'month' ? new Date(r.net).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : 'Date TBD') + '</span>' +
        (t.utc ? '<span class="rt-utc">' + esc(new Date(r.net).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })) + ' · ' + esc(t.utc.replace(/ [−+]1D$/, '')) + '</span>' : '') +
        (showCd ? '<div class="countdown" id="rd-cd"></div>' : '') +
        (precisionNote(r) ? '<span class="rt-note">' + esc(precisionNote(r)) + '</span>' : '') +
      '</div></div>';
  }

  function cutoff(r, u) {
    const t = Date.parse(r.net);
    if (!isFinite(t) || u.handover_days_before == null) return '<span class="u-cut">–</span>';
    const d = new Date(t - u.handover_days_before * DAY);
    const p = precisionOf(r);
    const closed = d.getTime() < Date.now();
    return '<span class="u-cut">' + (p === 'exact' || p === 'day' ? esc(F.date(d.toISOString())) : 'about ' + esc(d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' }))) +
      '<small>L−' + esc(u.handover_days_before) + ' days' + (closed ? ', closed' : '') + '</small></span>';
  }
  function unitsHTML(r) {
    const units = r.units || [];
    if (!r.bookable || !units.length) {
      return '<div class="empty"><b>No experiment slots on this launch</b>This launch carries no commercial research capacity in this demo. ' +
        '<div class="sch-empty-cta"><a class="btn btn-primary btn-sm" href="request.html">Request a ride and get matched</a></div></div>';
    }
    const sorted = units.slice().sort((a, b) => (b.capacity > 0) - (a.capacity > 0));
    const rows = sorted.map((u) => {
      const off = !u.capacity;
      const booked = Math.max(0, (u.capacity || 0) - (u.available || 0));
      const pctB = u.capacity ? (booked / u.capacity) * 100 : 0;
      const pctF = u.capacity ? (u.available / u.capacity) * 100 : 0;
      const availCls = off || !u.available ? 'is-none' : u.available <= 1 ? 'is-low' : '';
      const book = off ? '<span class="note">Not offered on this ride</span>'
        : !u.available ? '<button class="btn btn-ghost btn-sm" type="button" disabled>Fully booked</button>'
        : '<a class="btn btn-navy btn-sm" href="request.html?ride=' + encodeURIComponent(r.id) + '&amp;unit=' + encodeURIComponent(u.type) + '">Book</a>';
      return '<tr class="' + (off ? 'is-off' : '') + '">' +
        '<td class="u-c-unit"><span class="u-label">' + esc(u.label) + '</span><span class="u-cond">' + esc(u.conditions || '') + '</span>' +
          (u.price_basis && !off ? '<span class="u-basis">Price: ' + esc(u.price_basis) + '</span>' : '') + '</td>' +
        '<td class="u-c-cap" data-k="Capacity">' + (off ? '<span class="note">–</span>' :
          '<div class="cap" title="' + esc(booked + ' booked, ' + u.available + ' free of ' + u.capacity) + '"><div class="cap-bar"><span class="cap-booked" style="width:' + pctB.toFixed(1) + '%"></span><span class="cap-free" style="width:' + pctF.toFixed(1) + '%"></span></div>' +
          '<span class="cap-txt">' + esc(booked) + ' of ' + esc(u.capacity) + ' booked</span></div>') + '</td>' +
        '<td class="r" data-k="Available"><span class="u-avail ' + availCls + '">' + esc(off ? 0 : u.available) + '</span></td>' +
        (off ? '<td class="r" data-k="Price"><span class="note">–</span></td><td data-k="Handover by"><span class="note">–</span></td>' : '<td class="r" data-k="Price"><span class="u-price"' + (u.price_basis ? ' title="' + esc(u.price_basis) + '"' : '') + '>' + esc(F.moneyFull(u.price_usd)) + '</span>' + (u.estimate ? '<span class="u-est">estimate</span>' : '') + '</td>' +
        '<td data-k="Handover by">' + cutoff(r, u) + '</td>') +
        '<td class="r u-c-book">' + book + '</td></tr>';
    }).join('');
    return '<div class="table-wrap units-wrap"><table class="table units-table"><thead><tr><th>Unit</th><th>Capacity</th><th class="r">Left</th><th class="r">Price</th><th>Handover by</th><th class="r"><span class="sr-only">Book</span></th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      (r.return_note ? '<p class="rd-return"><b>Return:</b> ' + esc(r.return_note) + '</p>' : '') +
      '<p class="source">Units, capacity, availability and prices are illustrative; prices are estimates from the engine catalog. Handover is counted back from the NET.</p>';
  }

  function staysHTML(stays, r) {
    if (!stays || !stays.length) {
      return '<div class="empty"><b>No stays reached by this ride</b>' + (r.bookable ? 'Experiments on this launch stay aboard the vehicle.' : 'This launch has no experiment slots, so it reaches no labs.') +
        '<div class="sch-empty-cta"><a class="btn btn-ghost btn-sm" href="labs.html">Browse labs in orbit</a></div></div>';
    }
    const mark = OA.render.mark();
    return '<div class="stay-grid">' + stays.map((l) => '<a class="stay-card" href="lab.html?id=' + encodeURIComponent(l.id) + '">' +
      '<span class="st-top">' + mark + '<span class="st-name">' + esc(l.name) + '</span></span>' +
      (l.subtitle ? '<span class="st-sub">' + esc(l.subtitle) + '</span>' : '') +
      '<span class="st-host">' + esc((l.host && l.host.name) || '') + '</span>' +
      (l.price && l.price.usd ? '<span class="st-price">from <b>' + esc(F.money(l.price.usd)) + '</b> ' + esc(l.price.unit || '') + ' · est.</span>' : '') +
      '</a>').join('') + '</div>';
  }

  const WX_LABEL = {
    wind_gust_kt: ['Gusts', 'kt'], wind_speed_kt: ['Wind', 'kt'], upper_wind_kt: ['Upper wind', 'kt'], cape_jkg: ['CAPE', 'J/kg'],
    precip_prob_pct: ['Rain chance', '%'], cloud_low_pct: ['Low cloud', '%'], cloud_mean_pct: ['Cloud cover', '%'], precip_mm: ['Rain', 'mm'], temp_c: ['Temperature', '°C'],
  };
  function weatherHTML(w) {
    if (!w) return '<div class="card"><h3>Launch weather</h3><p class="note">No weather estimate for this pad and date.</p></div>';
    const pct = w.go_probability != null ? Math.round(w.go_probability * 100) : null;
    const vals = Object.keys(w.values || {}).filter((k) => w.values[k] != null && WX_LABEL[k])
      .map((k) => '<dt>' + esc(WX_LABEL[k][0]) + '</dt><dd>' + esc(Math.round(w.values[k] * 10) / 10) + ' ' + esc(WX_LABEL[k][1]) + '</dd>').join('');
    const modeTxt = w.mode === 'forecast' ? 'Live forecast for the launch window' :
      'Climatology: how often this month was launchable' + (w.days_evaluated ? ' over ' + w.days_evaluated + ' past days' : '');
    return '<div class="card"><h3>Launch weather <span class="badge ' + (w.mode === 'forecast' ? 'b-live' : 'b-est') + '">' + esc(w.mode === 'forecast' ? 'Forecast' : 'Climatology') + '</span></h3>' +
      (pct != null ? '<div class="big-stat"><span class="bs-num">' + esc(pct) + '%</span><span class="bs-lab">chance the weather is go' + (w.worst_factor ? '<br>worst factor: <b>' + esc(w.worst_factor) + '</b>' : '') + '</span></div>' : '') +
      (vals ? '<dl class="kv">' + vals + '</dl>' : '') +
      '<p class="rd-note-p">' + esc(modeTxt) + (w.criteria ? ', ' + esc(w.criteria) + ' limits' : '') + '.</p>' +
      '<p class="source">Source: ' + (w.source_url ? '<a href="' + esc(w.source_url) + '" rel="noopener" target="_blank">' + esc(w.source_name || 'Open-Meteo') + '</a>' : esc(w.source_name || 'Open-Meteo')) +
      (w.fetched_at ? ' · ' + esc(F.dateTime(w.fetched_at)) : '') + (w.sample ? ' · saved sample' : '') + '</p></div>';
  }
  function spaceWeatherHTML(s) {
    if (!s) return '<div class="card"><h3>Space weather at the window</h3><p class="note">Space weather is unavailable right now.</p></div>';
    const risk = String(s.risk || '').toLowerCase();
    const cls = risk === 'low' ? 'b-ok' : risk === 'high' ? 'b-bad' : 'b-warn';
    const rows = [
      s.kp_expected != null ? ['Kp expected', s.kp_expected] : null,
      s.ap_expected != null ? ['Ap expected', s.ap_expected] : null,
      s.f107 != null ? ['F10.7', s.f107 + ' sfu'] : null,
      s.mode ? ['Basis', String(s.mode).replace(/-/g, ' ')] : null,
    ].filter(Boolean);
    return '<div class="card"><h3>Space weather at the window ' + (s.risk ? '<span class="badge ' + cls + '">' + esc(s.risk) + ' risk</span>' : '') + '</h3>' +
      '<dl class="kv">' + rows.map((x) => '<dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd>').join('') + '</dl>' +
      (s.note ? '<p class="rd-note-p">' + esc(s.note) + '</p>' : '') +
      '<p class="source">Source: <a href="https://www.swpc.noaa.gov/" rel="noopener" target="_blank">' + esc(s.source || 'NOAA SWPC') + '</a>' + (s.sample ? ' · saved sample' : '') + '</p></div>';
  }
  function trajectoryHTML(t, r) {
    const rows = [];
    if (t && t.altitude_km != null) rows.push(['Altitude', Math.round(t.altitude_km) + ' km']);
    if (t && t.inclination_deg != null) rows.push(['Inclination', t.inclination_deg + '°']);
    if (r.destination) rows.push(['Orbit', r.destination.orbit || r.destination.label]);
    if (r.pad && r.pad.lat != null) rows.push(['Pad', Number(r.pad.lat).toFixed(2) + '°, ' + Number(r.pad.lon).toFixed(2) + '°']);
    return '<div class="card"><h3>Trajectory</h3>' +
      (rows.length ? '<dl class="kv">' + rows.map((x) => '<dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd>').join('') + '</dl>' : '<p class="note">No trajectory facts for this launch.</p>') +
      (t && t.basis ? '<p class="source">' + esc(t.basis) + '</p>' : '') +
      '<div class="rd-actions"><a class="btn btn-ghost btn-sm" href="trip.html?demo=1&amp;back=' + encodeURIComponent('ride.html?id=' + r.id) + '">Preview the trip ›</a></div></div>';
  }

  function sideHTML(r) {
    const pad = r.pad || {};
    const prov = r.provider || {};
    const p = precisionOf(r);
    const facts = [
      ['NET', p === 'exact' ? F.dateTime(r.net) : p === 'day' ? F.date(r.net) + ', time TBD' : p === 'month' ? new Date(r.net).toLocaleDateString('en-US', { month: 'long', year: 'numeric' }) : 'TBD'],
      r.window_start && r.window_end && r.window_start !== r.window_end && p === 'exact' ? ['Window', F.localTime(r.window_start) + ' to ' + F.localTime(r.window_end)] : null,
      ['Status', r.status && r.status.name],
      ['Provider', [prov.name, F.flag(prov.country)].filter(Boolean).join(' ')],
      ['Vehicle', r.vehicle],
      ['Pad', pad.name],
      ['Site', [pad.site, pad.city].filter(Boolean).join(', ')],
      ['Goes to', r.destination && r.destination.label],
      ['Returns', r.returns ? 'Yes' : 'No'],
      r.bookable ? ['Slots left', String(r.slots_left)] : null,
      r.bookable && r.from_price_usd != null ? ['From', F.moneyFull(r.from_price_usd) + ' est.'] : null,
    ].filter((x) => x && x[1]);
    return '<section><h2 class="section-title">Key facts</h2><div class="card"><dl class="kv">' +
      facts.map((x) => '<dt>' + esc(x[0]) + '</dt><dd>' + esc(x[1]) + '</dd>').join('') + '</dl>' +
      (r.ll2_url ? '<p class="source">Launch data: <a href="' + esc(r.ll2_url) + '" rel="noopener" target="_blank">Launch Library 2 record</a></p>' : '') +
      '</div></section>' +
      '<section><div class="card"><h3>' + (r.bookable ? 'Not sure which unit?' : 'Need a ride like this?') + '</h3><p class="rd-note-p" style="margin-top:0">Describe the experiment and we match a ride, a lab and a way back' + (r.bookable ? ', this launch included.' : ' on a launch that has slots.') + '</p>' +
      '<div class="rd-actions"><a class="btn btn-primary btn-block" href="request.html?ride=' + encodeURIComponent(r.id) + '">Request a ride</a></div></div></section>' +
      (r.bookable ? '<section><div class="card"><h3>Who should fly on this ride</h3><p class="rd-note-p" style="margin-top:0">Scout reads public NIH, NSF and OpenAlex records and ranks the labs whose work fits this slot. A person approves every offer.</p>' +
        '<div class="rd-actions"><a class="btn btn-ghost btn-block" id="rd-scout" href="scout.html?tab=ride&amp;ride=' + encodeURIComponent(r.id) + '">See matching labs ›</a></div></div></section>' : '') +
      '<section><div class="card rd-illus"><h3>About these numbers</h3>' +
      '<p>The launch, its date, pad and status are real, from Launch Library 2. Launch weather comes from Open-Meteo and space weather from NOAA SWPC.</p>' +
      '<p>Slots, capacity, availability and prices are illustrative estimates for this demo. The provider is not a partner and has not offered this capacity.</p></div></section>';
  }

  function errorHTML(msg) {
    return BACK + '<div class="error" role="alert"><b>Ride not found</b>' + esc(msg) + ' It may have launched or left the schedule.' +
      '<div class="sch-empty-cta"><a class="btn btn-navy btn-sm" href="rides.html">See all rides</a></div></div>';
  }

  async function load() {
    if (!id) { main.innerHTML = errorHTML('No ride id in the link.'); side.innerHTML = ''; return; }
    let d;
    try {
      d = await OA.api(MOCK ? 'mock/market/schedule-ride.json' : '/api/rides/' + encodeURIComponent(id));
    } catch (e) {
      main.innerHTML = e.status === 404 ? errorHTML(e.message) :
        BACK + '<div class="error" role="alert"><b>Could not load this ride</b>' + esc(e.message) + '</div>';
      side.innerHTML = '';
      return;
    }
    const norm = (x) => { if (x && typeof x.net_precision === 'string') x.net_precision = x.net_precision.replace(/^(Quarter|Half)\b.*$/i, '$1'); return x; };
    const r = norm(d && d.ride);
    (d && d.similar || []).forEach(norm);
    if (!r) { main.innerHTML = errorHTML('No ride with that id.'); side.innerHTML = ''; return; }
    document.title = (r.mission || 'Ride') + ' · Orbit Assay';
    main.innerHTML = BACK + headHTML(r) +
      '<section class="rd-sec"><h2 class="section-title">Experiment slots</h2>' +
        (r.bookable ? '<p class="rd-lead">' + esc(r.slots_left) + ' unit' + (r.slots_left === 1 ? '' : 's') + ' left on this launch. Book one, then hand your sample over before the cutoff.</p>' : '') +
        unitsHTML(r) + '</section>' +
      '<section class="rd-sec"><h2 class="section-title">Where your experiment stays</h2>' + staysHTML(d.stays, r) + '</section>' +
      '<section class="rd-sec"><h2 class="section-title">Conditions</h2><div class="rd-two">' + weatherHTML(d.weather || r.weather) + spaceWeatherHTML(d.space_weather) + '</div></section>' +
      '<section class="rd-sec"><h2 class="section-title">The trip</h2>' + trajectoryHTML(d.trajectory, r) + '</section>' +
      (d.similar && d.similar.length ? '<section class="rd-sec"><h2 class="section-title">Similar rides</h2><div class="ride-list">' +
        d.similar.map((s) => OA.render.rideRow(Object.assign({}, s, { tags: (s.tags || []).filter((t) => ['returns', 'iss', 'cold', 'orbit', 'suborbital'].includes(t)) }))).join('') + '</div></section>' : '');
    side.innerHTML = sideHTML(r);
    const cd = document.getElementById('rd-cd');
    if (cd) OA.countdown(cd, r.net);
  }

  load();
})();
