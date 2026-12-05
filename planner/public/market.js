/* Orbit Assay marketplace: global OA API (chrome, fetch, formatting, countdown).
   Contract: planner/MARKET.md. No framework, no build step. */
(function () {
  'use strict';

  const esc = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  const qs = (name) => new URLSearchParams(location.search).get(name);

  async function api(path, opts) {
    const o = opts || {};
    const init = { method: o.method || (o.body ? 'POST' : 'GET'), headers: { Accept: 'application/json' } };
    if (o.body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = typeof o.body === 'string' ? o.body : JSON.stringify(o.body);
    }
    let res;
    try { res = await fetch(path, init); } catch (e) { throw new Error('Network error: the server did not answer.'); }
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
    if (!res.ok) {
      const msg = (data && (data.error || data.message)) || (text && text.length < 200 ? text : '') || ('Request failed (HTTP ' + res.status + ')');
      const err = new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
      err.status = res.status;
      throw err;
    }
    if (data === null && text) throw new Error('The server sent a reply that is not JSON.');
    return data;
  }

  // ---------- time zone helpers ----------
  const TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) { return 'UTC'; } })();
  const TZ_ABBR = {
    'Asia/Tokyo': 'JST', 'Asia/Seoul': 'KST', 'Asia/Shanghai': 'CST', 'Asia/Hong_Kong': 'HKT', 'Asia/Singapore': 'SGT',
    'Asia/Kolkata': 'IST', 'Asia/Almaty': 'ALMT', 'Asia/Dubai': 'GST', 'Europe/Berlin': 'CET', 'Europe/Paris': 'CET',
    'Europe/Amsterdam': 'CET', 'Europe/Madrid': 'CET', 'Europe/Rome': 'CET', 'Europe/Moscow': 'MSK', 'Australia/Sydney': 'AEST',
    'UTC': 'UTC', 'Etc/UTC': 'UTC',
  };
  function tzAbbr(date) {
    try {
      const part = new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' }).formatToParts(date || new Date())
        .find((p) => p.type === 'timeZoneName');
      const v = part ? part.value : '';
      if (v && !/^GMT|^UTC[+-]/.test(v)) return v;
      return TZ_ABBR[TZ] || v || 'local';
    } catch (e) { return TZ_ABBR[TZ] || 'local'; }
  }
  function tzLabel() {
    try {
      const part = new Intl.DateTimeFormat('en-US', { timeZoneName: 'long' }).formatToParts(new Date())
        .find((p) => p.type === 'timeZoneName');
      return part ? part.value : TZ;
    } catch (e) { return TZ; }
  }

  const toDate = (iso) => { if (!iso) return null; const d = new Date(iso); return isNaN(d) ? null : d; };
  const ampm = (s) => s.replace(/\s?AM$/i, ' a.m.').replace(/\s?PM$/i, ' p.m.');
  const localDayKey = (d) => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  const utcDayKey = (d) => d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();

  function localTime(iso) {
    const d = toDate(iso); if (!d) return '';
    return ampm(d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })) + ' ' + tzAbbr(d);
  }
  function utcTime(iso) {
    const d = toDate(iso); if (!d) return '';
    const hh = String(d.getUTCHours()).padStart(2, '0');
    const mm = String(d.getUTCMinutes()).padStart(2, '0');
    const diff = Math.sign(utcDayKey(d) - localDayKey(d));
    return hh + ':' + mm + ' UTC' + (diff < 0 ? ' −1D' : diff > 0 ? ' +1D' : '');
  }
  function date(iso) {
    const d = toDate(iso); if (!d) return '';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }
  function dateTime(iso) {
    const d = toDate(iso); if (!d) return '';
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ', ' + localTime(iso);
  }

  // net_precision: Second|Minute|Hour = exact time; Day = date known, time TBD (NET);
  // Month = month known (NET); Quarter|Half|Year = year only (TBD + year); TBD or no date = TBD.
  function precisionOf(ride) {
    const p = String((ride && ride.net_precision) || '').toLowerCase();
    const d = toDate(ride && ride.net);
    if (!d || p === 'tbd') return 'tbd';
    if (p === 'day') return 'day';
    if (p === 'month') return 'month';
    // LL2 sends compound values such as "Quarter 2" or "Year Half 1".
    if (/\b(quarter|half|year|decade)\b/.test(p)) return 'year';
    return 'exact';
  }
  function dateBlock(ride) {
    const d = toDate(ride && ride.net);
    const precision = precisionOf(ride);
    const out = { dow: '', day: '', mon: '', year: d ? String(d.getFullYear()) : '', net: false, tbd: false, precision };
    if (precision === 'tbd' || precision === 'year') { out.tbd = true; out.day = 'TBD'; if (precision === 'tbd') out.year = d ? out.year : ''; return out; }
    if (precision === 'month') {
      out.net = true;
      out.day = d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase();
      out.mon = out.year;
      return out;
    }
    out.dow = d.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase();
    out.day = String(d.getDate());
    out.mon = d.toLocaleDateString('en-US', { month: 'short' }).toUpperCase();
    out.net = precision === 'day';
    return out;
  }
  // { local, utc } for the right-hand time column, honouring net_precision.
  function timeCell(ride) {
    const precision = precisionOf(ride);
    if (precision === 'exact') return { local: localTime(ride.net), utc: utcTime(ride.net) };
    if (precision === 'day') return { local: 'Time TBD', utc: '' };
    if (precision === 'month') return { local: 'Day TBD', utc: '' };
    return { local: 'Date TBD', utc: '' };
  }

  function money(usd) {
    const n = Number(usd);
    if (!isFinite(n)) return '';
    const a = Math.abs(n);
    if (a >= 1e6) return '$' + (n / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
    if (a >= 1e3) return '$' + (n / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'k';
    return '$' + Math.round(n);
  }
  function moneyFull(usd) {
    const n = Number(usd);
    if (!isFinite(n)) return '';
    return '$' + Math.round(n).toLocaleString('en-US');
  }
  const A3 = { USA: 'US', CHN: 'CN', RUS: 'RU', JPN: 'JP', IND: 'IN', FRA: 'FR', GUF: 'GF', KAZ: 'KZ', NZL: 'NZ', GBR: 'GB',
    DEU: 'DE', ITA: 'IT', ESP: 'ES', SWE: 'SE', NOR: 'NO', AUS: 'AU', KOR: 'KR', PRK: 'KP', IRN: 'IR', ISR: 'IL', BRA: 'BR', CAN: 'CA' };
  function flag(cc) {
    let c = String(cc || '').trim().toUpperCase();
    if (c.length === 3) c = A3[c] || '';
    if (!/^[A-Z]{2}$/.test(c)) return '';
    return String.fromCodePoint(...[...c].map((ch) => 0x1F1E6 + ch.charCodeAt(0) - 65));
  }
  function relDays(iso) {
    const d = toDate(iso); if (!d) return '';
    const days = Math.round((d - Date.now()) / 86400000);
    if (days === 0) return 'today';
    if (days === 1) return 'tomorrow';
    if (days === -1) return 'yesterday';
    return days > 0 ? 'in ' + days + ' days' : Math.abs(days) + ' days ago';
  }

  // ---------- countdown ----------
  function countdown(el, iso) {
    if (!el) return () => {};
    if (el._oaTimer) clearInterval(el._oaTimer);
    const target = toDate(iso);
    el.classList.add('countdown');
    el.setAttribute('role', 'timer');
    el.innerHTML = ['Days', 'Hrs', 'Min', 'Sec'].map((l) =>
      '<span class="cd-cell"><span class="cd-num">--</span><span class="cd-lab">' + l + '</span></span>').join('');
    const nums = el.querySelectorAll('.cd-num');
    const tick = () => {
      if (!target) return;
      let s = Math.max(0, Math.floor((target - Date.now()) / 1000));
      el.classList.toggle('is-past', s === 0);
      const v = [Math.floor(s / 86400), Math.floor((s % 86400) / 3600), Math.floor((s % 3600) / 60), s % 60];
      v.forEach((n, i) => { nums[i].textContent = String(n).padStart(2, '0'); });
      if (s === 0 && el._oaTimer) { clearInterval(el._oaTimer); el._oaTimer = null; }
    };
    tick();
    el._oaTimer = target ? setInterval(tick, 1000) : null;
    return () => { if (el._oaTimer) clearInterval(el._oaTimer); el._oaTimer = null; };
  }

  // ---------- shared renderers ----------
  function dateBlockHTML(ride) {
    const b = dateBlock(ride);
    if (b.tbd) return '<div class="date-block"><span class="tbd">TBD</span>' + (b.year ? '<span class="mon">' + esc(b.year) + '</span>' : '') + '</div>';
    if (b.precision === 'month') return '<div class="date-block"><span class="net">NET</span><span class="day is-month">' + esc(b.day) + '</span><span class="mon">' + esc(b.mon) + '</span></div>';
    return '<div class="date-block"><span class="top">' + (b.net ? '<span class="net">NET</span>' : '') +
      '<span class="dow">' + esc(b.dow) + '</span></span><span class="day">' + esc(b.day) + '</span><span class="mon">' + esc(b.mon) + '</span></div>';
  }
  const TAG = {
    returns: ['b-return', 'Returns'], iss: ['b-iss', 'ISS'], cold: ['b-cold', 'Cold stowage'], orbit: ['b-orbit', 'Orbit'],
    suborbital: ['b-sub', 'Suborbital'], live: ['b-live', 'Live'], estimate: ['b-est', 'Estimate'],
  };
  function badge(tag) {
    const t = TAG[tag] || ['', String(tag).replace(/[-_]/g, ' ')];
    return '<span class="badge ' + t[0] + '">' + esc(t[1]) + '</span>';
  }
  // Full ride-row markup from a Ride (MARKET.md shape). opts: { href, tags: false, slots: false }
  function rideRow(ride, opts) {
    const o = opts || {};
    const r = ride || {};
    const href = o.href || ('ride.html?id=' + encodeURIComponent(r.id || ''));
    const pad = r.pad || {};
    const prov = r.provider || {};
    const meta = [r.vehicle, prov.name, [pad.name, pad.site].filter(Boolean).join(', ')].filter(Boolean);
    const fl = flag(pad.country || prov.country);
    const metaHTML = meta.map((m, i) => '<span>' + esc(m) + (i === meta.length - 1 && fl ? '<span class="flag" aria-hidden="true">' + fl + '</span>' : '') + '</span>').join('');
    const t = timeCell(r);
    let slots = '';
    if (o.slots !== false) {
      if (r.bookable && r.slots_left > 0) {
        slots = '<div class="ride-slots"><span class="left' + (r.slots_left <= 3 ? ' is-low' : '') + '">' + esc(r.slots_left) + ' slot' + (r.slots_left === 1 ? '' : 's') + ' left</span>' +
          (r.from_price_usd != null ? '<span class="from">from <b>' + esc(money(r.from_price_usd)) + '</b></span>' : '') + '</div>';
      } else if (r.bookable) {
        slots = '<div class="ride-slots"><span class="none">Fully booked</span></div>';
      } else {
        slots = '<div class="ride-slots"><span class="none">No experiment slots</span></div>';
      }
    }
    const tags = o.tags === false || !Array.isArray(r.tags) || !r.tags.length ? '' :
      '<div class="ride-tags">' + r.tags.map(badge).join('') + '</div>';
    return '<a class="ride-row' + (r.bookable === false ? ' is-muted' : '') + '" href="' + esc(href) + '">' +
      dateBlockHTML(r) +
      '<div class="ride-main"><span class="mission">' + esc(r.mission || 'Unnamed mission') + '</span><div class="meta">' + metaHTML + '</div></div>' +
      tags + slots +
      '<div class="ride-time"><span class="local">' + esc(t.local) + '</span>' + (t.utc ? '<span class="utc">' + esc(t.utc) + '</span>' : '') + '</div>' +
      '<span class="chev" aria-hidden="true">›</span></a>';
  }

  // ---------- chrome ----------
  const MARK = (opts) => {
    const o = opts || {};
    return '<svg viewBox="0 0 32 32" aria-hidden="true"><ellipse cx="16" cy="16" rx="13.2" ry="5.6" fill="none" stroke="' + (o.ring || '#13325c') +
      '" stroke-width="1.5" transform="rotate(-28 16 16)"/><circle cx="16" cy="16" r="4.3" fill="' + (o.core || '#0b2342') +
      '"/><circle cx="27.1" cy="10.3" r="1.9" fill="' + (o.moon || '#b23a1e') + '"/></svg>';
  };
  const NAV = [
    ['rides', 'rides.html', 'Rides'],
    ['labs', 'labs.html', 'Labs in orbit'],
    ['request', 'request.html', 'Request'],
    ['bookings', 'bookings.html', 'Bookings'],
    ['host', 'host.html', 'Providers'],
    ['scout', 'scout.html', 'Scout'],
    ['app', '/app/', 'Lab app'],
  ];
  const SEARCH_ICON = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.6" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M10.5 10.5l3 3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  const DEMO_TEXT = 'Demo marketplace. Launches, weather and space weather are real. Slots, prices and bookings are illustrative, and the providers shown are not partners.';

  function topDateText() {
    return new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase();
  }
  function clockText() {
    return ampm(new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true })).toUpperCase() + ' ' + tzAbbr(new Date());
  }

  function topHTML(active) {
    const q = active === 'rides' ? (qs('q') || '') : '';
    return '<a class="skip-link" href="#main">Skip to content</a>' +
      '<div class="topbar"><div class="wrap">' +
        '<div class="topbar-left"><span class="topbar-date">' + esc(topDateText()) + '</span><span class="tb-sep" aria-hidden="true"></span>' +
        '<span class="topbar-clock" id="oa-clock" title="' + esc(tzLabel()) + '">' + esc(clockText()) + '</span></div>' +
        '<nav class="topbar-links" aria-label="Utility"><a href="#oa-about">About</a><a class="tb-hide-sm" href="host.html">For providers</a><a href="bookings.html" title="Demo: no accounts, bookings are kept on this server">Sign in</a></nav>' +
      '</div></div>' +
      '<header class="site-header"><div class="wrap">' +
        '<div class="header-left">' +
          '<a class="brand" href="rides.html" aria-label="Orbit Assay, rides home">' + MARK() + '<span class="brand-word">Orbit Assay</span></a>' +
          '<nav class="site-nav" aria-label="Main">' + NAV.map((n) =>
            '<a href="' + n[1] + '"' + (n[0] === active ? ' class="is-active" aria-current="page"' : '') + '>' + esc(n[2]) + '</a>').join('') + '</nav>' +
        '</div>' +
        '<div class="header-right">' +
          '<div class="next-ride" id="oa-next" aria-live="polite"><div class="nr-info"><div class="nr-kicker">Next ride with open slots</div><div class="nr-loading">Ride schedule loading</div></div></div>' +
          '<form class="site-search" role="search" action="rides.html" method="get"><label class="sr-only" for="oa-q">Search rides</label>' +
            '<input id="oa-q" name="q" type="search" placeholder="Search rides, labs, providers" value="' + esc(q) + '" autocomplete="off">' +
            '<button type="submit" aria-label="Search">' + SEARCH_ICON + '</button></form>' +
        '</div>' +
      '</div></header>' +
      '<div class="accent-rule" role="presentation"></div>' +
      '<div class="demo-banner" role="note"><div class="wrap"><b>Demo</b><span>' + esc(DEMO_TEXT) + '</span></div></div>';
  }

  function footHTML() {
    const y = new Date().getFullYear();
    return '<footer class="site-footer" id="oa-about"><div class="wrap">' +
      '<div><a class="brand" href="rides.html">' + MARK({ ring: '#c9d3e0', core: '#a4b8ff', moon: '#d6b47c' }) + '<span class="brand-word">Orbit Assay</span></a>' +
        '<p>A marketplace for space experiments. Labs book a ride to orbit and a place to run the experiment; providers list the capacity on their launches and facilities.</p>' +
        '<p>' + esc(DEMO_TEXT) + '</p></div>' +
      '<div><h4>Marketplace</h4><ul>' + NAV.map((n) => '<li><a href="' + n[1] + '">' + esc(n[2]) + '</a></li>').join('') +
        '<li><a href="report.html">Full fit report</a></li></ul></div>' +
      '<div><h4>Real data sources</h4><ul>' +
        '<li><a href="https://thespacedevs.com/llapi" rel="noopener" target="_blank">Launch Library 2 (launches)</a></li>' +
        '<li><a href="https://open-meteo.com/" rel="noopener" target="_blank">Open-Meteo (launch weather)</a></li>' +
        '<li><a href="https://www.swpc.noaa.gov/" rel="noopener" target="_blank">NOAA SWPC (space weather)</a></li>' +
        '<li><a href="https://celestrak.org/" rel="noopener" target="_blank">CelesTrak (ISS orbit)</a></li>' +
      '</ul></div>' +
      '</div><div class="footer-base"><div class="wrap">Orbit Assay · c0mpiled-15 demo · ' + y + ' · Times shown in ' + esc(tzLabel()) + '</div></div></footer>';
  }

  function nextRideHTML(r) {
    const pad = r.pad || {};
    const when = precisionOf(r) === 'exact' ? dateTime(r.net) : date(r.net);
    const site = [pad.name, pad.site || pad.city].filter(Boolean).join(', ');
    return '<div class="nr-info"><div class="nr-kicker">Next ride with open slots</div>' +
      '<div class="nr-mission">' + esc(r.mission || '') + '</div>' +
      '<div class="nr-site"><span class="nr-when">' + esc(when) + '</span>' + (site ? ' \u00B7 ' + esc(site) : '') + '</div></div>' +
      '<div class="countdown" id="oa-cd"></div>';
  }

  async function loadNextRide() {
    const box = document.getElementById('oa-next');
    if (!box) return;
    const quiet = () => {
      box.innerHTML = '<div class="nr-info"><div class="nr-kicker">Next ride with open slots</div><div class="nr-loading">Ride schedule loading</div></div>';
    };
    try {
      const data = await api('/api/rides?has_slots=1&limit=1');
      const r = data && Array.isArray(data.rides) ? data.rides[0] : null;
      if (!r) { quiet(); return; }
      const a = document.createElement('a');
      a.className = 'next-ride';
      a.id = 'oa-next';
      a.href = 'ride.html?id=' + encodeURIComponent(r.id || '');
      a.setAttribute('aria-label', 'Next ride with open slots: ' + (r.mission || ''));
      a.innerHTML = nextRideHTML(r);
      box.replaceWith(a);
      countdown(a.querySelector('#oa-cd'), r.net);
    } catch (e) {
      quiet();
      if (window.console && console.warn) console.warn('[OA] next ride unavailable:', e && e.message);
    }
  }

  function mountChrome(opts) {
    const active = (opts && opts.active) || '';
    let top = document.getElementById('oa-top');
    if (!top) { top = document.createElement('div'); top.id = 'oa-top'; document.body.prepend(top); }
    top.innerHTML = topHTML(active);
    // narrow screens scroll the nav sideways: bring the current page's link into view
    const nav = top.querySelector('.site-nav');
    const cur = nav && nav.querySelector('.is-active');
    const showCurrent = () => {
      if (cur && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = Math.max(0, cur.getBoundingClientRect().left - nav.getBoundingClientRect().left + nav.scrollLeft - 16);
    };
    showCurrent();
    if (cur && document.fonts && document.fonts.ready) document.fonts.ready.then(showCurrent).catch(() => {});
    let foot = document.getElementById('oa-foot');
    if (!foot) { foot = document.createElement('div'); foot.id = 'oa-foot'; document.body.appendChild(foot); }
    foot.innerHTML = footHTML();
    const clock = document.getElementById('oa-clock');
    if (clock) {
      if (window._oaClock) clearInterval(window._oaClock);
      window._oaClock = setInterval(() => { clock.textContent = clockText(); }, 1000);
    }
    if (!opts || opts.nextRide !== false) loadNextRide();
  }

  window.OA = {
    mountChrome, api, qs, esc, countdown, tzLabel,
    fmt: { dateBlock, timeCell, localTime, utcTime, date, dateTime, money, moneyFull, flag, relDays, tzAbbr },
    render: { rideRow, dateBlockHTML, badge, mark: MARK },
  };
})();
