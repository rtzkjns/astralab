/* lab.html: one listing, Airbnb style. Data: GET /api/labs/:id -> { lab, rides } (MARKET.md).
   The reserve card is an illustrative estimate: stay + ride unit, plus the 12% platform fee. */
(function () {
  'use strict';
  const esc = (s) => OA.esc(s);
  const S = window.OAStays;
  const FEE_RATE = 0.12;
  const main = document.getElementById('lab-main');
  const side = document.getElementById('lab-side');
  const id = OA.qs('id');

  const ICON = {
    g: '<path d="M12 3v12m0 0-4-4m4 4 4-4M5 20h14"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    temp: '<path d="M10 4.5a2 2 0 0 1 4 0v9.3a4 4 0 1 1-4 0z"/><path d="M12 10v6"/>',
    power: '<path d="M13 3 6 13.5h5L10 21l7-10.5h-5z"/>',
    data: '<path d="M4 18h3v-4H4zM10.5 18h3V9h-3zM17 18h3V5h-3z"/>',
    crew: '<circle cx="12" cy="7.5" r="3.3"/><path d="M5.5 20c.6-4 3.2-6 6.5-6s5.9 2 6.5 6"/>',
    vacuum: '<circle cx="12" cy="12" r="8.5" stroke-dasharray="2.5 2.6"/><circle cx="12" cy="12" r="2"/>',
    pressure: '<path d="M4.5 15a7.5 7.5 0 1 1 15 0"/><path d="M12 15l3.5-4.5M4 19h16"/>',
    rule: '<path d="M12 3.5 4.5 6.5v5c0 4.6 3.2 8 7.5 9 4.3-1 7.5-4.4 7.5-9v-5z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
  };
  const icon = (k) => '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + ICON[k] + '</svg>';
  const cap = (s) => { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); };

  let lab = null;
  let rides = [];
  let selected = null; // ride id
  let units = 1;

  function unitFor(ride) {
    if (!ride || !ride.bookable) return null;
    const open = (ride.units || []).filter((u) => u.available > 0);
    if (!open.length) return null;
    const sp = lab.specs || {};
    const pref = lab.kind === 'free-flyer' ? ['capsule-slot', 'deploy-slot']
      : lab.kind === 'suborbital' ? ['payload-locker', 'locker']
      : sp.vacuum_exposure ? ['1u-box', 'locker']
      : ['locker', 'powered-locker', '1u-box', 'cold-4', 'cold-80'];
    for (const t of pref) { const u = open.find((x) => x.type === t); if (u) return u; }
    return open.reduce((a, b) => (a.price_usd <= b.price_usd ? a : b));
  }
  const selectable = (r) => !!unitFor(r);
  const selRide = () => rides.find((r) => r.id === selected) || null;

  function whenText(r) {
    const b = OA.fmt.dateBlock(r);
    if (b.tbd) return 'TBD' + (b.year ? ' ' + b.year : '');
    if (b.precision === 'month') return 'NET ' + b.day + ' ' + b.mon;
    return (b.net ? 'NET ' : '') + OA.fmt.date(r.net);
  }

  // ---------- sections ----------
  function heroHTML() {
    const host = lab.host || {};
    return '<section class="lab-hero">' +
      '<div class="lab-hero-art">' + S.art(lab, 'is-hero') +
        '<span class="lab-hero-kind">' + esc(S.KIND_LABEL[lab.kind] || lab.kind) + '</span></div>' +
      '<div class="lab-hero-text"><h1 class="page-title">' + esc(lab.name) + '</h1>' +
        '<p class="lab-sub">' + esc(lab.subtitle || '') + '</p>' +
        '<p class="lab-hostline"><span>Hosted by <b>' + esc(host.name || 'host') + '</b></span>' + (lab.location ? '<span>' + esc(lab.location) + '</span>' : '') + '</p>' +
        '<div class="stay-chips">' + S.chips(lab).map((c) => '<span class="chip">' + esc(c) + '</span>').join('') + '</div>' +
      '</div></section>';
  }

  function specsHTML() {
    const sp = lab.specs || {};
    const temp = S.tempRange(sp.temperature_c) || (sp.vacuum_exposure ? 'Open to the space environment' : 'Set by the host');
    const items = [
      ['g', 'Microgravity level', S.gLevel(sp.microgravity_g)],
      ['clock', 'Duration', cap(sp.max_duration)],
      ['temp', 'Temperature', temp],
      ['power', 'Power', cap(sp.power)],
      ['data', 'Data', cap(sp.data)],
      ['crew', 'Crew time', cap(sp.crew_time)],
      ['vacuum', 'Vacuum exposure', sp.vacuum_exposure ? 'Yes, payload sits outside' : 'No'],
      ['pressure', 'Pressurized', lab.pressurized ? 'Yes' : 'No'],
    ].filter((x) => x[2]);
    return '<section class="lab-sec"><h2 class="section-title">Key specs</h2><div class="amenity-grid">' +
      items.map(([k, label, v]) => '<div class="amenity">' + icon(k) + '<div><span class="am-k">' + esc(label) + '</span><span class="am-v">' + esc(v) + '</span></div></div>').join('') +
      '</div>' + (sp.unit ? '<p class="note">Booked per ' + esc(sp.unit) + (sp.max_mass_kg ? ', up to about ' + esc(sp.max_mass_kg) + ' kg' : '') + '.</p>' : '') + '</section>';
  }

  function aboutHTML() {
    const am = lab.amenities || [];
    return '<section class="lab-sec"><h2 class="section-title">About this lab</h2><p class="lab-summary">' + esc(lab.summary || '') + '</p>' +
      (am.length ? '<div class="amen-tags">' + am.map((a) => '<span class="badge">' + esc(a) + '</span>').join('') + '</div>' : '') + '</section>';
  }

  function facilitiesHTML() {
    const f = lab.facilities || [];
    if (!f.length) return '';
    return '<section class="lab-sec"><h2 class="section-title">Facilities</h2><ul class="fac-list">' +
      f.map((x) => '<li><b>' + esc(x.name) + '</b><span>' + esc(x.what || '') + '</span></li>').join('') + '</ul></section>';
  }

  function rulesHTML() {
    const r = lab.house_rules || [];
    if (!r.length) return '';
    return '<section class="lab-sec"><h2 class="section-title">House rules</h2>' +
      '<p class="note">Safety limits the host enforces. Every payload passes review before it flies.</p><ul class="rule-list">' +
      r.map((x) => '<li>' + icon('rule') + '<span>' + esc(x) + '</span></li>').join('') + '</ul></section>';
  }

  function availRow(r) {
    const pad = r.pad || {};
    const prov = r.provider || {};
    const u = unitFor(r);
    const ok = !!u;
    const fl = OA.fmt.flag(pad.country || prov.country);
    const parts = [r.vehicle, prov.name, pad.site || pad.name].filter(Boolean);
    const meta = parts.map((m, i) => '<span>' + esc(m) + (i === parts.length - 1 && fl ? '<span class="flag-only" aria-hidden="true">' + fl + '</span>' : '') + '</span>').join('');
    const t = OA.fmt.timeCell(r);
    const slots = ok
      ? '<span class="left' + (u.available <= 2 ? ' is-low' : '') + '">' + esc(u.available) + ' ' + esc(u.label) + (u.available === 1 ? '' : 's') + ' left</span><span class="from"><b>' + esc(OA.fmt.money(u.price_usd)) + '</b> each</span>'
      : '<span class="none">' + (r.bookable ? 'Fully booked' : 'No experiment slots') + '</span>';
    return '<label class="avail-row' + (ok ? '' : ' is-off') + (r.id === selected ? ' is-selected' : '') + '">' +
      '<input type="radio" name="ride" value="' + esc(r.id) + '"' + (r.id === selected ? ' checked' : '') + (ok ? '' : ' disabled') + '>' +
      '<span class="pick" aria-hidden="true"></span>' +
      OA.render.dateBlockHTML(r) +
      '<span class="ride-main"><span class="mission">' + esc(r.mission || 'Unnamed mission') + '</span><span class="meta">' + meta + '</span>' +
        '<span class="av-time">' + esc(t.local) + (t.utc ? ' · ' + esc(t.utc) : '') + (r.returns ? ' · returns' : '') + '</span></span>' +
      '<span class="ride-slots">' + slots + '</span>' +
      '<a class="av-link" href="ride.html?id=' + encodeURIComponent(r.id) + '" aria-label="Ride details for ' + esc(r.mission || '') + '">Details ›</a>' +
      '</label>';
  }

  function ridesHTML() {
    let body;
    if (rides.length) {
      body = '<div class="avail-list" id="avail">' + rides.map(availRow).join('') + '</div>' +
        '<p class="source">Launches: <a href="https://thespacedevs.com/llapi" target="_blank" rel="noopener">Launch Library 2</a> (real). Slots, availability and prices: illustrative estimates.</p>';
    } else if (lab.campaign) {
      body = '<div class="empty"><b>Runs as campaigns</b>' + esc(cap(lab.campaign)) + '. No launch to pick: request it and the host schedules your slot.</div>';
    } else {
      body = '<div class="empty"><b>No ride listed yet</b>No upcoming launch in the schedule reaches this lab. Request it and we match the next flight.</div>';
    }
    return '<section class="lab-sec" id="rides"><h2 class="section-title">Rides that reach this lab</h2>' + body + '</section>';
  }

  function flownHTML() {
    const f = lab.flown_here || [];
    if (!f.length) return '';
    return '<section class="lab-sec"><h2 class="section-title">Flown here</h2>' +
      '<p class="note">Well-documented past experiments, not reviews.</p><ul class="flown-list">' +
      f.slice().sort((a, b) => (b.year || 0) - (a.year || 0)).map((x) => '<li><span class="fy">' + esc(x.year || '') + '</span><span><b>' + esc(x.name) + '</b><span>' + esc(x.note || '') + '</span></span></li>').join('') +
      '</ul></section>';
  }

  // ---------- reserve card ----------
  function reserveHTML() {
    const p = lab.price || {};
    const r = selRide();
    const u = unitFor(r);
    const max = u ? Math.max(1, Math.min(u.available, 6)) : 4;
    if (units > max) units = max;
    const stay = (p.usd || 0) * units;
    const ride = u ? u.price_usd * units : 0;
    const fee = Math.round((stay + ride) * FEE_RATE);
    const total = stay + ride + fee;
    const href = 'request.html?lab=' + encodeURIComponent(lab.id) + (r && u ? '&ride=' + encodeURIComponent(r.id) : '') + '&units=' + units;
    let rideBox;
    if (r && u) {
      rideBox = '<a class="rs-ride" href="#rides"><span class="rs-k">Ride up</span><b>' + esc(r.mission) + '</b><span>' + esc(whenText(r)) + ' · ' + esc(u.label) + '</span></a>';
    } else if (rides.some(selectable)) {
      rideBox = '<a class="rs-ride" href="#rides"><span class="rs-k">Ride up</span><b>Pick a ride</b><span>Choose one from the list</span></a>';
    } else {
      rideBox = '<div class="rs-ride"><span class="rs-k">Schedule</span><b>' + (lab.campaign ? 'Campaign slot' : 'Matched on request') + '</b><span>' +
        esc(lab.campaign ? cap(lab.campaign) : 'No listed launch reaches this lab yet') + '</span></div>';
    }
    return '<div class="card reserve" id="reserve">' +
      '<div class="rs-price"><b>' + esc(p.usd != null ? OA.fmt.moneyFull(p.usd) : 'On request') + '</b><span>' + esc(p.unit || '') + '</span> <span class="badge b-est">Estimate</span></div>' +
      rideBox +
      '<div class="rs-units"><span class="rs-k">Units</span><div class="stepper">' +
        '<button type="button" class="step" data-d="-1" aria-label="Fewer units"' + (units <= 1 ? ' disabled' : '') + '>−</button>' +
        '<output id="rs-n" aria-live="polite">' + units + '</output>' +
        '<button type="button" class="step" data-d="1" aria-label="More units"' + (units >= max ? ' disabled' : '') + '>+</button></div></div>' +
      '<dl class="rs-lines">' +
        '<dt>Stay · ' + units + ' × ' + esc(OA.fmt.money(p.usd)) + '</dt><dd>' + esc(OA.fmt.moneyFull(stay)) + '</dd>' +
        (u ? '<dt>Ride up · ' + units + ' × ' + esc(OA.fmt.money(u.price_usd)) + '</dt><dd>' + esc(OA.fmt.moneyFull(ride)) + '</dd>' : '') +
        '<dt>Platform fee 12%</dt><dd>' + esc(OA.fmt.moneyFull(fee)) + '</dd>' +
        '<dt class="rs-total">Total estimate</dt><dd class="rs-total">' + esc(OA.fmt.moneyFull(total)) + '</dd>' +
      '</dl>' +
      '<a class="btn btn-primary btn-block" id="rs-go" href="' + esc(href) + '">Request this lab</a>' +
      '<p class="note">Illustrative estimate, nothing is charged. ' + (u ? 'Return is priced when your request is matched. ' : '') + 'Slots and prices are not real offers.</p>' +
      (p.basis ? '<details class="rs-basis"><summary>How the price is set</summary><p>' + esc(p.basis) + '</p>' + (u && u.price_basis ? '<p>Ride: ' + esc(u.price_basis) + '</p>' : '') + '</details>' : '') +
      '</div>';
  }

  function sideHTML() {
    return reserveHTML() +
      '<section><h2 class="section-title">Host</h2><div class="side-list"><div class="side-item"><span class="thumb">' + S.art(lab) + '</span><span><span class="si-title">' +
      esc((lab.host && lab.host.name) || '') + '</span><span class="si-meta">' + esc((lab.host && lab.host.kind) || '') + ' · not a partner</span></span></div></div></section>';
  }

  function renderSide() {
    side.innerHTML = '<div class="reserve-sticky">' + sideHTML() + '</div>';
    // Small screens: a bottom bar with the total and the request button (the card sits below the content).
    const go = side.querySelector('#rs-go');
    const tot = side.querySelector('dd.rs-total');
    let bar = document.getElementById('rs-bar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'rs-bar';
      bar.className = 'rs-bar';
      document.body.appendChild(bar);
      document.body.classList.add('has-rs-bar');
    }
    bar.innerHTML = '<a class="rs-bar-info" href="#reserve"><b>' + esc(tot ? tot.textContent : '') + '</b><span>total estimate · ' + units + ' unit' + (units === 1 ? '' : 's') + '</span></a>' +
      '<a class="btn btn-primary btn-sm" href="' + esc(go ? go.getAttribute('href') : 'request.html') + '">Request this lab</a>';
  }

  side.addEventListener('click', (e) => {
    const b = e.target.closest('.step');
    if (!b || b.disabled) return;
    units += Number(b.dataset.d);
    if (units < 1) units = 1;
    renderSide();
    const again = side.querySelector('.step[data-d="' + b.dataset.d + '"]');
    if (again && !again.disabled) again.focus();
  });
  main.addEventListener('change', (e) => {
    if (e.target.name !== 'ride') return;
    selected = e.target.value;
    main.querySelectorAll('.avail-row').forEach((row) => row.classList.toggle('is-selected', row.querySelector('input').value === selected));
    const u = new URL(location.href); u.searchParams.set('ride', selected); history.replaceState(null, '', u);
    renderSide();
  });

  function fail(title, msg) {
    main.innerHTML = '<a class="stay-back" href="labs.html">‹ Labs in orbit</a><div class="error" role="alert"><b>' + esc(title) + '</b>' + esc(msg) +
      ' <a href="labs.html">Browse all labs</a>.</div>';
    side.innerHTML = '';
    document.title = 'Lab not found · Orbit Assay';
  }

  async function load() {
    if (!id) return fail('No lab chosen', 'This page needs a lab id.');
    try {
      const data = await OA.api('/api/labs/' + encodeURIComponent(id) + (OA.qs('mock') ? '?mock=1' : ''));
      lab = data.lab;
      rides = Array.isArray(data.rides) ? data.rides : [];
      if (!lab) return fail('Lab not found', 'The server did not return this lab.');
      const want = OA.qs('ride');
      const pick = rides.find((r) => r.id === want && selectable(r)) || rides.find(selectable);
      selected = pick ? pick.id : null;
      const n = Number(OA.qs('units'));
      if (n >= 1 && n <= 6) units = Math.floor(n);
      document.title = lab.name + ' · Labs in orbit · Orbit Assay';
      main.innerHTML = '<a class="stay-back" href="labs.html">‹ Labs in orbit</a>' + heroHTML() + specsHTML() + aboutHTML() + facilitiesHTML() + rulesHTML() + ridesHTML() + flownHTML();
      renderSide();
    } catch (e) {
      if (e.status === 404) fail('Lab not found', 'There is no lab "' + id + '" in the listings.');
      else fail('Could not load this lab', e.message);
    }
  }
  load();
})();
