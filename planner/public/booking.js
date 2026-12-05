/* Orbit Assay marketplace: shared flow helpers (window.FLOW) plus the
   My bookings (bookings.html) and One trip (booking.html) pages.
   request.html and host.html load this file for the shared renderers.
   Contract: planner/MARKET.md. Every API string goes through OA.esc. */
(function () {
  'use strict';
  const esc = OA.esc;
  const fmt = OA.fmt;

  // ?mock=1 serves the shapes from public/mock/market/flow-*.json (used only while the backend was missing).
  const MOCK = OA.qs('mock') === '1';
  async function api(path, opts) {
    if (MOCK) {
      const method = (opts && opts.method) || (opts && opts.body ? 'POST' : 'GET');
      let file = null;
      if (/^\/api\/plan\/[^/]+\/matches/.test(path)) file = 'flow-matches.json';
      else if (/^\/api\/bookings\/[^/]+\/action/.test(path)) file = 'flow-booking.json';
      else if (/^\/api\/bookings\/[^/?]+/.test(path)) file = 'flow-booking.json';
      else if (/^\/api\/bookings/.test(path)) file = method === 'POST' ? 'flow-booking.json' : 'flow-bookings.json';
      else if (/^\/api\/host/.test(path)) file = 'flow-host.json';
      if (file) return OA.api('mock/market/' + file);
    }
    return OA.api(path, opts);
  }

  const STATUS_CLASS = {
    requested: 'b-warn', confirmed: 'b-ok', declined: 'b-bad', cancelled: 'b-bad',
    handover: 'b-iss', launched: 'b-live', in_orbit: 'b-orbit', returning: 'b-return', delivered: 'b-ok',
  };
  const STATUS_TEXT = {
    requested: 'Waiting for the provider', confirmed: 'Confirmed', declined: 'Declined', cancelled: 'Cancelled',
    handover: 'Sample handed over', launched: 'Launched', in_orbit: 'In orbit', returning: 'Returning', delivered: 'Delivered',
  };
  function statusPill(b) {
    const s = (b && b.status) || '';
    return '<span class="badge status-pill ' + (STATUS_CLASS[s] || '') + '">' + esc((b && b.status_label) || STATUS_TEXT[s] || s) + '</span>';
  }
  function shortStatus(s) { return STATUS_TEXT[s] || s; }

  const CHECK_WORDS = {
    duration: 'Microgravity time', quality: 'Microgravity quality', return: 'Sample return', time_to_lab: 'Time back to your lab',
    mass_volume: 'Mass and volume', hazard: 'Hazard level', temperature: 'Temperature range', radiation: 'Radiation dose',
    loads: 'Launch and reentry loads', vibration: 'Vibration', schedule: 'Your dates', budget: 'Your budget',
    launch_weather: 'Launch weather', space_weather: 'Space weather',
  };
  const checkWord = (id) => CHECK_WORDS[id] || String(id).replace(/[_-]/g, ' ');

  const RETURN_WORD = { splashdown: 'Splashdown', land: 'Landing', none: 'No return', 'same-site': 'Back at the launch site' };

  // A "ride" object for the date block when the match has no real launch (cadence estimate).
  function rideForBlock(m) {
    if (m && m.ride) return m.ride;
    const eta = (m && m.eta) || {};
    return { net: eta.launch ? eta.launch + 'T12:00:00Z' : null, net_precision: eta.net_precision || (eta.launch ? 'Month' : 'TBD') };
  }

  // Uber-style route: ride up, stay, return.
  function tripLine(m, opts) {
    const o = opts || {};
    const eta = m.eta || {};
    const r = m.ride;
    const stay = m.stay || {};
    const ret = m.return || {};
    const launch = m.launch || {};
    let ride;
    if (r) {
      const pad = r.pad || {};
      const meta = [r.vehicle, (r.provider || {}).name, [pad.name, pad.site].filter(Boolean).join(', ')].filter(Boolean);
      ride = '<div class="stop-title">' + esc(r.mission || 'Launch') + (r.status && r.status.abbrev ? ' <span class="badge">' + esc(r.status.abbrev) + '</span>' : '') + '</div>' +
        '<div class="stop-meta">' + esc(meta.join(' · ')) + (fmt.flag(pad.country) ? ' <span aria-hidden="true">' + fmt.flag(pad.country) + '</span>' : '') + '</div>';
    } else {
      const what = m.on_demand ? 'On-demand flight' : 'Estimated launch';
      ride = '<div class="stop-title">' + esc(what) + ' <span class="badge b-est">Estimate</span></div>' +
        '<div class="stop-meta">' + esc([launch.vehicle, launch.site_name || launch.city].filter(Boolean).join(' · ') || 'No matching launch listed yet; date from the usual cadence') + '</div>';
    }
    const when = (iso) => (iso ? fmt.date(iso + 'T12:00:00Z') : '');
    const stayDates = eta.stay_start ? when(eta.stay_start) + (eta.stay_end && eta.stay_end !== eta.stay_start ? ' to ' + when(eta.stay_end) : '') : '';
    const hostName = stay.host && stay.host.name;
    const units = m.units ? (m.units.count || 1) + ' × ' + (m.units.label || m.units.type || 'unit') : '';
    return '<ol class="trip-line">' +
      '<li class="stop stop-ride">' + OA.render.dateBlockHTML(rideForBlock(m)) +
        '<div class="stop-body"><div class="stop-kicker">Ride up' + (eta.handover ? ' · hand over by ' + esc(when(eta.handover)) : '') + '</div>' + ride +
        (o.units !== false && units ? '<div class="stop-meta">' + esc(units) + '</div>' : '') + '</div></li>' +
      '<li class="stop stop-stay"><span class="stop-dot" aria-hidden="true"></span><div class="stop-body"><div class="stop-kicker">Stay' + (stayDates ? ' · ' + esc(stayDates) : '') + '</div>' +
        '<div class="stop-title">' + (stay.id ? '<a href="lab.html?id=' + encodeURIComponent(stay.id) + '">' + esc(stay.name || stay.id) + '</a>' : esc(stay.name || 'Platform')) + '</div>' +
        '<div class="stop-meta">' + esc([stay.subtitle, hostName].filter(Boolean).join(' · ')) + '</div></div></li>' +
      '<li class="stop stop-return"><span class="stop-dot" aria-hidden="true"></span><div class="stop-body"><div class="stop-kicker">' + esc(RETURN_WORD[ret.kind] || 'Return') +
        (eta.back_in_lab ? ' · back in your lab ' + esc(when(eta.back_in_lab)) : '') + '</div>' +
        '<div class="stop-title">' + esc(ret.place || (ret.kind === 'none' ? 'The sample stays in orbit' : 'Return')) + '</div></div></li>' +
      '</ol>';
  }

  function fareTable(fare) {
    const f = fare || {};
    const row = (k, v, cls) => '<tr' + (cls ? ' class="' + cls + '"' : '') + '><td>' + k + '</td><td class="r num">' + esc(fmt.moneyFull(v)) + '</td></tr>';
    return '<table class="table fare-table"><tbody>' +
      row('Ride up', f.ride_usd) + row('Stay', f.stay_usd) + row('Return', f.return_usd) +
      row('Platform fee (' + Math.round((f.fee_rate || 0.12) * 100) + '%)', f.fee_usd) +
      row('<b>Total, estimate</b>', f.total_usd, 'is-total') +
      '<tr><td>Range</td><td class="r num">' + esc(fmt.money(f.low_usd)) + ' to ' + esc(fmt.money(f.high_usd)) + '</td></tr>' +
      '</tbody></table>' + (f.basis ? '<p class="note fare-basis">' + esc(f.basis) + '</p>' : '');
  }

  const dayDate = (d) => (d ? fmt.date(String(d).length <= 10 ? d + 'T12:00:00Z' : d) : '');

  // ---------- My bookings ----------
  function bookingRow(b) {
    const m = b.match || {};
    const stay = (m.stay && m.stay.name) || '';
    const ride = m.ride ? m.ride.mission : (m.launch && m.launch.mission) || 'Estimated launch';
    const total = m.fare && m.fare.total_usd;
    return '<a class="ride-row booking-row" href="booking.html?id=' + encodeURIComponent(b.id) + '">' +
      OA.render.dateBlockHTML(rideForBlock(m)) +
      '<div class="ride-main"><span class="mission">' + esc((b.experiment && b.experiment.title) || 'Experiment') + '</span>' +
        '<div class="meta"><span>' + esc(ride) + '</span>' + (stay ? '<span>' + esc(stay) + '</span>' : '') + '<span>' + esc((b.lab && b.lab.name) || '') + '</span></div></div>' +
      '<div class="ride-tags">' + statusPill(b) + '</div>' +
      '<div class="ride-slots"><span class="left">' + esc(fmt.money(total)) + '</span><span class="from">estimate</span></div>' +
      '<span class="chev" aria-hidden="true">›</span></a>';
  }

  async function initList(root) {
    root.innerHTML = '<div class="ride-row skeleton"></div><div class="ride-row skeleton"></div>';
    try {
      const data = await api('/api/bookings');
      const list = (data && data.bookings) || [];
      const count = document.getElementById('bk-count');
      if (count) count.textContent = list.length + ' booking' + (list.length === 1 ? '' : 's');
      if (!list.length) {
        root.innerHTML = '<div class="empty"><b>No bookings yet.</b> Describe your experiment and we will match a ride, a lab and a return.<div class="empty-actions"><a class="btn btn-primary" href="request.html">Request a ride</a> <a class="btn btn-ghost" href="request.html?demo=1">Try the demo request</a></div></div>';
        return;
      }
      root.innerHTML = list.map(bookingRow).join('');
    } catch (e) {
      root.innerHTML = '<div class="error"><b>Could not load your bookings.</b> ' + esc(e.message) + ' <button class="btn btn-sm btn-ghost" type="button" id="bk-retry">Try again</button></div>';
      document.getElementById('bk-retry').onclick = () => initList(root);
    }
  }

  // ---------- One trip ----------
  function paySchedule(policy, total) {
    const parts = [];
    const re = /(\d+)\s*%\s*at\s+([a-z ]+?)(?=,|\.|;| and |$)/gi;
    let mm;
    while ((mm = re.exec(policy || ''))) parts.push({ pct: Number(mm[1]), when: mm[2].trim() });
    const list = parts.length ? parts : [{ pct: 20, when: 'booking' }, { pct: 60, when: 'handover' }, { pct: 20, when: 'delivery' }];
    return '<table class="table pay-table"><thead><tr><th>Payment</th><th>When</th><th class="r">Amount</th></tr></thead><tbody>' +
      list.map((p) => '<tr><td>' + esc(p.pct) + '%</td><td>At ' + esc(p.when) + '</td><td class="r num">' + esc(fmt.moneyFull(Math.round((total || 0) * p.pct / 100))) + '</td></tr>').join('') +
      '</tbody></table>';
  }

  function timeline(b) {
    const ms = b.milestones || [];
    const ended = b.status === 'declined' || b.status === 'cancelled';
    return '<ol class="milestones' + (ended ? ' is-ended' : '') + '">' + ms.map((x) => {
      const st = x.state || 'next';
      return '<li class="ms is-' + esc(st) + '"><span class="ms-dot" aria-hidden="true"></span><div class="ms-body"><span class="ms-label">' + esc(x.label) + '</span>' +
        '<span class="ms-date">' + esc(dayDate(x.date)) + (st === 'current' ? ' · <b>now</b>' : st === 'next' ? ' · planned' : '') + '</span></div></li>';
    }).join('') + '</ol>' + (ended ? '<p class="note">' + esc(b.status_label || shortStatus(b.status)) + '. The dates above were the plan.</p>' : '');
  }

  function weatherHTML(w) {
    if (!w) return '<p class="muted">Pad weather appears when the ride is within the forecast or climatology range.</p>';
    const pct = w.go_probability != null ? Math.round(w.go_probability * 100) + '%' : 'n/a';
    const v = w.values || {};
    const rows = [['Chance of go', pct], ['Worst factor', w.worst_factor || 'none'], ['Gusts', v.wind_gust_kt != null ? v.wind_gust_kt + ' kt' : null],
      ['Cloud', v.cloud_mean_pct != null ? v.cloud_mean_pct + '%' : v.cloud_low_pct != null ? v.cloud_low_pct + '% low' : null], ['Temperature', v.temp_c != null ? v.temp_c + ' °C' : null]]
      .filter((r) => r[1] != null);
    return '<dl class="kv">' + rows.map((r) => '<dt>' + esc(r[0]) + '</dt><dd class="num">' + esc(r[1]) + '</dd>').join('') + '</dl>' +
      '<p class="source">' + esc(w.mode === 'forecast' ? 'Forecast' : 'Climatology') + ' · ' +
      (w.source_url ? '<a href="' + esc(w.source_url) + '" target="_blank" rel="noopener">' + esc(w.source_name || 'Open-Meteo') + '</a>' : esc(w.source_name || 'Open-Meteo')) +
      (w.sample ? ' · saved sample' : '') + '</p>';
  }
  function spaceWxHTML(s) {
    if (!s) return '<p class="muted">Space weather is unavailable right now.</p>';
    const sc = s.scales || {};
    const rows = [['Kp now', s.kp_now], ['Kp max, 24 h', s.kp_max_24h], ['X-ray', s.xray_class], ['Solar wind', s.solar_wind_kms != null ? s.solar_wind_kms + ' km/s' : null],
      ['NOAA scales', 'R' + (sc.R || 0) + ' S' + (sc.S || 0) + ' G' + (sc.G || 0)]].filter((r) => r[1] != null);
    return '<dl class="kv">' + rows.map((r) => '<dt>' + esc(r[0]) + '</dt><dd class="num">' + esc(r[1]) + '</dd>').join('') + '</dl>' +
      '<p class="source"><a href="https://www.swpc.noaa.gov/" target="_blank" rel="noopener">NOAA SWPC</a>' + (s.fetched_at ? ' · ' + esc(fmt.dateTime(s.fetched_at)) : '') + (s.sample ? ' · saved sample' : '') + '</p>';
  }

  async function loadConditions(b) {
    const padBox = document.getElementById('bk-pad');
    const swBox = document.getElementById('bk-sw');
    const m = b.match || {};
    if (padBox) {
      if (m.ride && m.ride.id) {
        try { const d = await api('/api/rides/' + encodeURIComponent(m.ride.id)); padBox.innerHTML = weatherHTML(d && d.weather); }
        catch (e) { padBox.innerHTML = '<p class="muted">Pad weather unavailable: ' + esc(e.message) + '</p>'; }
      } else padBox.innerHTML = '<p class="muted">No listed launch yet (estimated date), so there is no pad to check.</p>';
    }
    if (swBox) {
      try { swBox.innerHTML = spaceWxHTML(await api('/api/conditions/now')); }
      catch (e) { swBox.innerHTML = '<p class="muted">Space weather unavailable: ' + esc(e.message) + '</p>'; }
    }
  }

  function renderTrip(root, side, b) {
    const m = b.match || {};
    const f = m.fare || {};
    const back = encodeURIComponent('booking.html?id=' + b.id);
    const tripUrl = 'trip.html?plan=' + encodeURIComponent(b.plan_id || '') + '&option=' + encodeURIComponent(b.option_id || '') + '&back=' + back;
    const s = b.status;
    document.title = ((b.experiment && b.experiment.title) || 'Trip') + ' · Orbit Assay';
    root.innerHTML =
      '<section class="card status-head st-' + esc(s) + '">' +
        '<div class="sh-top"><span class="caps">Booking ' + esc(b.id) + '</span>' + statusPill(b) + (b.illustrative !== false ? '<span class="badge b-est">Illustrative booking</span>' : '') + '</div>' +
        '<h1 class="page-title">' + esc(b.status_label || shortStatus(s)) + '</h1>' +
        '<p class="sh-sub">' + esc((b.experiment && b.experiment.title) || '') + (b.lab && b.lab.name ? ' · for ' + esc(b.lab.name) : '') + '</p>' +
        '<div class="sh-actions"><a class="btn btn-primary" href="' + esc(tripUrl) + '">Watch your ride</a>' +
          (b.report_url || m.report_url ? '<a class="btn btn-ghost" href="' + esc(b.report_url || m.report_url) + '">Full fit report</a>' : '') + '</div>' +
      '</section>' +
      '<h2 class="section-title">Timeline</h2><section class="card">' + timeline(b) + '</section>' +
      '<h2 class="section-title">Your trip</h2><section class="card">' + tripLine(m) + '</section>' +
      '<h2 class="section-title">Fare and payments</h2><section class="card fare-card"><div class="fare-grid"><div>' + fareTable(f) + '</div><div>' +
        paySchedule(b.policy, f.total_usd) + (b.policy ? '<p class="note policy">' + esc(b.policy) + '</p>' : '') + '</div></div></section>';

    const host = b.host || {};
    side.innerHTML =
      '<section class="card demo-box"><h3>Demo controls</h3><p class="note">For the demo only: move this booking along its milestones, or start over.</p>' +
        '<div class="demo-btns"><button class="btn btn-navy btn-sm" type="button" data-act="advance"' + (s === 'delivered' || s === 'declined' || s === 'cancelled' ? ' disabled' : '') + '>Advance</button>' +
        '<button class="btn btn-ghost btn-sm" type="button" data-act="reset">Reset</button></div><p class="demo-msg" role="status" aria-live="polite"></p></section>' +
      '<section class="card ops-loop"><h3>Ops loop</h3><p class="note">Once the provider accepts, this booking\u2019s ops run through <code>loops/</code>: agents write the spec, flight analysis, cargo manifest and lab brief; checks recompute the numbers, an independent evaluator judges, and the lab, provider and ops approve at the gates.</p>' +
        '<p class="caps ops-k">Run from the repo root</p><pre class="ops-cmd"><code>' + ['node', 'loops/bin/loops.mjs', 'start', '--booking', b.id, '--serve'].map((t) => '<span>' + esc(t) + '</span>').join(' ') + '</code></pre>' +
        '<p class="note">Add <code>--mock</code> for scripted agents (no tokens). Control pane: <code>http://127.0.0.1:4317</code>. Shown as text; nothing runs from this page.</p></section>' +
      '<h2 class="section-title">Live conditions</h2>' +
      '<section class="card"><h3>Pad weather</h3><div id="bk-pad"><div class="skeleton-line"></div></div></section>' +
      '<section class="card"><h3>Space weather now</h3><div id="bk-sw"><div class="skeleton-line"></div></div></section>' +
      '<h2 class="section-title">Provider</h2>' +
      '<section class="card provider-card"><h3>' + esc(host.name || 'Provider') + '</h3><p class="muted">' + esc(host.kind || '') + '</p>' +
        (m.stay && m.stay.host ? '<dl class="kv"><dt>Stay host</dt><dd>' + esc(m.stay.host.name) + '</dd></dl>' : '') +
        '<p class="note">Illustrative. Providers shown are not partners of this demo, and no request reaches them.</p></section>';

    side.querySelectorAll('[data-act]').forEach((btn) => {
      btn.onclick = async () => {
        const msg = side.querySelector('.demo-msg');
        side.querySelectorAll('[data-act]').forEach((x) => { x.disabled = true; });
        msg.textContent = 'Updating…';
        try {
          const nb = await api('/api/bookings/' + encodeURIComponent(b.id) + '/action', { method: 'POST', body: { action: btn.dataset.act } });
          renderTrip(root, side, nb);
          loadConditions(nb);
          const m2 = side.querySelector('.demo-msg'); if (m2) m2.textContent = 'Now: ' + (nb.status_label || shortStatus(nb.status));
        } catch (e) {
          msg.textContent = e.message;
          side.querySelectorAll('[data-act]').forEach((x) => { x.disabled = false; });
        }
      };
    });
  }

  async function initOne(root, side) {
    const id = OA.qs('id');
    if (!id) {
      root.innerHTML = '<div class="empty"><b>No booking selected.</b> Open one from <a href="bookings.html">My bookings</a>, or <a href="request.html">request a ride</a>.</div>';
      side.innerHTML = '';
      return;
    }
    root.innerHTML = '<div class="card skeleton" style="height:180px"></div><div class="card skeleton" style="height:320px"></div>';
    try {
      const b = await api('/api/bookings/' + encodeURIComponent(id));
      renderTrip(root, side, b);
      loadConditions(b);
    } catch (e) {
      root.innerHTML = '<div class="error"><b>Could not load this booking.</b> ' + esc(e.message) + ' <button class="btn btn-sm btn-ghost" type="button" id="bk-retry">Try again</button> <a href="bookings.html">All bookings</a></div>';
      document.getElementById('bk-retry').onclick = () => initOne(root, side);
    }
  }

  window.FLOW = { api, statusPill, shortStatus, tripLine, fareTable, checkWord, rideForBlock, dayDate, MOCK };

  document.addEventListener('DOMContentLoaded', () => {
    const list = document.getElementById('bookings-list');
    if (list) initList(list);
    const one = document.getElementById('booking-root');
    if (one) initOne(one, document.getElementById('booking-side'));
  });
})();
