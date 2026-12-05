/* Orbit Assay lab app (/app/): onboarding and invites, Home, Request, Trips, Account.
   Plain JS, no build. Every API string goes through esc(). State lives in localStorage. */
(function () {
  'use strict';

  // ---------- helpers ----------
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const qs = (n) => new URLSearchParams(location.search).get(n);
  const reduced = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function api(path, opts = {}) {
    const res = await fetch(path, {
      method: opts.method || 'GET',
      headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    let data = null;
    try { data = await res.json(); } catch { /* not json */ }
    if (!res.ok) { const e = new Error((data && data.error) || ('Request failed (' + res.status + ')')); e.status = res.status; throw e; }
    return data;
  }

  const store = {
    get(k, d) { try { const v = localStorage.getItem('oa_app_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem('oa_app_' + k, JSON.stringify(v)); } catch { /* storage full or blocked */ } },
    del(k) { try { localStorage.removeItem('oa_app_' + k); } catch { /* ignore */ } },
  };

  const fmt = {
    money(v) {
      if (v == null || !isFinite(v)) return '—';
      if (v >= 1e6) return '$' + (v / 1e6).toFixed(v >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
      if (v >= 1e3) return '$' + Math.round(v / 1e3) + 'k';
      return '$' + Math.round(v);
    },
    moneyFull: (v) => (v == null ? '—' : '$' + Math.round(v).toLocaleString('en-US')),
    date(iso, opt) {
      if (!iso) return '—';
      const d = new Date(iso.length === 10 ? iso + 'T00:00:00Z' : iso);
      if (isNaN(d)) return esc(iso);
      return d.toLocaleDateString('en-US', Object.assign({ month: 'short', day: 'numeric', timeZone: 'UTC' }, opt || {}));
    },
    dateBlock(r) {
      const d = new Date(r.net); const p = r.net_precision;
      const tbd = !r.net || p === 'TBD' || p === 'Year' || p === 'Half' || p === 'Quarter';
      const monthOnly = p === 'Month';
      return {
        dow: tbd || monthOnly ? 'NET' : d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' }).toUpperCase(),
        day: tbd ? 'TBD' : monthOnly ? d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }) : String(d.getUTCDate()),
        mon: tbd || monthOnly ? String(d.getUTCFullYear()) : d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }),
        net: !tbd && !monthOnly && p && p !== 'Hour' && p !== 'Minute' && p !== 'Second' && p !== 'Day',
      };
    },
    flag(cc) { if (!cc || cc.length !== 2) return ''; return String.fromCodePoint(...cc.toUpperCase().split('').map((c) => 127397 + c.charCodeAt(0))); },
    dur(s) {
      if (!s) return '—';
      if (s >= 86400 * 2) return Math.round(s / 86400) + ' days';
      if (s >= 3600) return Math.round(s / 3600) + ' h';
      if (s >= 60) return Math.round(s / 60) + ' min';
      return s + ' s';
    },
  };
  const initials = (s) => String(s || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

  const ICONS = {
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg>',
    request: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="12" rx="10" ry="4.2" transform="rotate(-28 12 12)"/><circle cx="12" cy="12" r="3"/></svg>',
    trips: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="14" rx="2"/><path d="M8 6V4h8v2M3 12h18"/></svg>',
    account: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/></svg>',
    module: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="8" width="18" height="8" rx="3"/><path d="M8 8v8M16 8v8"/></svg>',
    platform: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 15h18M6 15V9h12v6M9 9V6h6v3"/></svg>',
    capsule: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M8 4h8l3 14H5z"/><path d="M5 18h14v2H5z"/></svg>',
    rocket: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 2c3 3 4 7 4 11l-4 4-4-4c0-4 1-8 4-11z"/><path d="M8 13l-3 4h4M16 13l3 4h-4"/></svg>',
    plane: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M2 13l20-6-6 13-3-5z"/></svg>',
    tower: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 21V5l3-3 3 3v16M6 21h12"/></svg>',
    atom: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="2"/><ellipse cx="12" cy="12" rx="10" ry="4"/><ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)"/></svg>',
  };
  const labIcon = (k) => ICONS[{ module: 'module', route: 'module', glovebox: 'module', platform: 'platform', capsule: 'capsule', rocket: 'rocket', plane: 'plane', tower: 'tower', atom: 'atom' }[k] || 'module'];

  // ---------- state ----------
  const S = {
    profile: store.get('profile', null),
    application: store.get('application', null),
    bookings: store.get('bookings', []),
    draft: store.get('draft', null),
    invite: null,
    tab: 'home',
    plan: null, // { id, steps, status, matches, warnings }
    reqStage: 'form',
  };
  const saveProfile = () => store.set('profile', S.profile);

  // ---------- chrome ----------
  const TABS = [['home', 'Home'], ['request', 'Request'], ['trips', 'Trips'], ['account', 'Account']];
  function renderTabs() {
    $('tabbar').innerHTML = TABS.map(([id, label]) =>
      '<button class="tab' + (S.tab === id ? ' on' : '') + '" data-tab="' + id + '"' + (S.tab === id ? ' aria-current="page"' : '') + '>' +
      ICONS[id] + '<span>' + label + '</span>' + (id === 'trips' && S.bookings.length ? '<span class="dotc">' + S.bookings.length + '</span>' : '') + '</button>').join('');
  }
  function renderBar(title, subtitle, back) {
    const p = S.profile || {};
    $('appbar').innerHTML = (back ? '<button class="ab-back" data-back="' + back + '" aria-label="Back">‹</button>' : '<span class="ab-mark" aria-hidden="true"></span>') +
      '<div class="ab-title"><div class="ab-t1">' + esc(title) + '</div><div class="ab-t2">' + esc(subtitle || '') + '</div></div>' +
      '<button class="ab-avatar" data-tab="account" aria-label="Account">' + esc(initials(p.lab)) + '</button>';
  }
  function setView(html) {
    const v = $('view');
    v.innerHTML = '<div class="screen">' + html + '</div>';
    v.scrollTop = 0;
  }
  let toastT;
  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 2800);
  }
  function openSheet(html, onMount) {
    const w = $('sheet');
    w.innerHTML = '<div class="sheet-bg" data-close="1"></div><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>' + html + '</div>';
    w.hidden = false;
    if (onMount) onMount(w.querySelector('.sheet'));
    const f = w.querySelector('button, input'); if (f) f.focus({ preventScroll: true });
  }
  async function closeSheet() {
    const w = $('sheet'); const sh = w.querySelector('.sheet');
    if (sh && !reduced()) { sh.classList.add('closing'); await sleep(200); }
    w.hidden = true; w.innerHTML = '';
  }

  function go(tab) {
    S.tab = tab;
    $('phone').classList.remove('is-onboard');
    if (location.hash !== '#' + tab || location.search) history.replaceState(null, '', location.pathname + '#' + tab);
    renderTabs();
    ({ home: renderHome, request: renderRequest, trips: renderTrips, account: renderAccount }[tab] || renderHome)();
  }

  // ---------- applications ----------
  async function submitApplication(source, experiment, leadId) {
    const p = S.profile;
    const body = { lab: { name: p.lab, institution: p.institution, role: p.role }, source };
    if (p.email) body.lab.email = p.email;
    if (experiment) body.experiment = experiment;
    if (leadId) body.lead_id = leadId;
    S.application = { status: 'saving', source, lead_id: leadId || null, body, saved_at: new Date().toISOString() };
    try {
      const app = await api('/api/applications', { method: 'POST', body });
      S.application = { status: (app && app.status) || 'received', status_label: app && app.status_label, id: app && app.id, source, lead_id: leadId || null, saved_at: (app && app.created_at) || new Date().toISOString() };
    } catch (e) {
      S.application = { status: 'local', source, lead_id: leadId || null, body, saved_at: new Date().toISOString(), reason: e.status === 404 ? 'not-live' : 'error' };
    }
    store.set('application', S.application);
    return S.application;
  }
  // Applications saved only on this device are retried every few minutes, once the API goes live.
  async function retryApplication() {
    const a = S.application;
    if (!a || a.status !== 'local' || !a.body) return;
    try {
      const app = await api('/api/applications', { method: 'POST', body: a.body });
      S.application = { status: (app && app.status) || 'received', status_label: app && app.status_label, id: app && app.id, source: a.source, lead_id: a.lead_id, saved_at: (app && app.created_at) || new Date().toISOString() };
      store.set('application', S.application);
      if (S.tab === 'account') renderAccount();
    } catch { /* still not live */ }
  }

  // ---------- onboarding ----------
  function renderOnboarding(err) {
    $('phone').classList.add('is-onboard');
    const p = S.profile || {};
    $('view').innerHTML =
      '<div class="onb"><div class="onb-top"><div class="onb-mark" aria-hidden="true"></div>' +
      '<div class="kicker">Orbit Assay for labs</div><h1 class="h1">Your experiment,<br>in orbit.</h1>' +
      '<p class="sub">Tell us who you are. Then describe the experiment and we match it to a real launch.</p></div>' +
      '<form class="onb-body" id="onb-form" novalidate>' +
      (err ? '<div class="err" style="margin-bottom:14px">' + esc(err) + '</div>' : '') +
      '<label class="field"><span>Lab name</span><input name="lab" required maxlength="120" autocomplete="organization" placeholder="Microgravity Materials Lab" value="' + esc(p.lab) + '"></label>' +
      '<label class="field"><span>Institution</span><input name="institution" required maxlength="160" placeholder="University or company" value="' + esc(p.institution) + '"></label>' +
      '<label class="field"><span>Your role</span><select name="role">' + ['Principal investigator', 'Researcher', 'Lab manager', 'Engineer', 'Student'].map((r) => '<option' + (p.role === r ? ' selected' : '') + '>' + r + '</option>').join('') + '</select></label>' +
      '<label class="field"><span>Email <em>(optional)</em></span><input name="email" type="email" maxlength="160" autocomplete="email" placeholder="you@lab.org" value="' + esc(p.email) + '"></label>' +
      '<button class="btn btn-primary btn-big" type="submit">Continue</button>' +
      '<p class="muted small" style="text-align:center;margin:12px 0 0">Demo marketplace. Launches and space weather are real; slots, prices and bookings are illustrative.</p>' +
      '</form></div>';
    $('onb-form').onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const lab = String(f.get('lab') || '').trim(); const inst = String(f.get('institution') || '').trim();
      if (!lab || !inst) return renderOnboarding('Add your lab name and institution to continue.');
      S.profile = { lab, institution: inst, role: String(f.get('role') || ''), email: String(f.get('email') || '').trim() || null, created_at: new Date().toISOString() };
      saveProfile();
      e.target.querySelector('button[type=submit]').disabled = true;
      const a = await submitApplication('app', null, null);
      toast(a.status === 'local' ? 'Welcome. Your profile is saved on this device.' : 'Welcome. Your application is in.');
      go('home');
    };
  }

  // ---------- invite ----------
  async function loadInvite(id) {
    try {
      const d = await api('/api/scout/labs/' + encodeURIComponent(id));
      return { lead: d.lead, plan_request: d.plan_request, sample: false };
    } catch (e) {
      if (e.status && e.status !== 404) throw e;
      const m = await api('/app/mock/invite.json');
      return { lead: m.lead, plan_request: m.plan_request, sample: true, note: m.note, missing: e.message };
    }
  }
  function evidenceHtml(ev) {
    const kind = { grant: 'NIH', paper: 'PDF', award: 'NSF' }[ev.type] || 'SRC';
    const meta = [ev.source, ev.date ? evDate(ev.date) : null, ev.amount_usd ? fmt.moneyFull(ev.amount_usd) : null].filter(Boolean);
    let link = '';
    if (ev.url && /^https:\/\//.test(ev.url)) link = ' · <a href="' + esc(ev.url) + '" target="_blank" rel="noopener">Source</a>';
    return '<div class="ev"><div class="ev-ico">' + esc(ev.type === 'paper' ? 'DOC' : kind) + '</div><div><div class="ev-t">' + esc(ev.title) + '</div><div class="ev-m">' + meta.map(esc).join(' · ') + link + '</div></div></div>';
  }
  function evDate(d) {
    d = String(d);
    if (/^\d{4}$/.test(d)) return d;
    if (/^\d{4}-\d{2}$/.test(d)) return new Date(d + '-01T00:00:00Z').toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
    return fmt.date(d, { year: 'numeric' });
  }
  async function renderInvite(id) {
    $('phone').classList.add('is-onboard');
    $('view').innerHTML = '<div class="onb"><div class="onb-top"><div class="onb-mark"></div><div class="kicker">Invitation</div><h1 class="h1">Opening your invite</h1></div><div class="onb-body"><div class="skel" style="height:160px"></div><div class="skel" style="height:56px;margin-top:14px"></div></div></div>';
    let inv;
    try { inv = await loadInvite(id); } catch (e) {
      $('view').innerHTML = '<div class="onb"><div class="onb-top"><div class="onb-mark"></div><h1 class="h1">Invite not found</h1></div><div class="onb-body"><div class="err">' + esc(e.message) + '</div><button class="btn btn-primary btn-big" style="margin-top:14px" id="inv-skip">Continue without the invite</button></div></div>';
      $('inv-skip').onclick = () => (S.profile ? go('home') : renderOnboarding());
      return;
    }
    S.invite = inv;
    const L = inv.lead || {}; const ev = L.evidence || []; const first = ev[0] || {};
    const fit = L.fit || {};
    $('view').innerHTML =
      '<div class="onb"><div class="onb-top"><div class="onb-mark" aria-hidden="true"></div>' +
      '<div class="kicker">Invitation for ' + esc(L.name || 'your lab') + '</div>' +
      '<h1 class="h1" style="font-size:26px">We found your work on ' + esc(lcFirst(String(L.summary || first.title || 'microgravity research').replace(/^ISS:\s*/, ''))) + '</h1>' +
      '<p class="sub">It already needs a flight. Here is what we read, all from public records.</p></div>' +
      '<form class="onb-body" id="inv-form" novalidate>' +
      (inv.sample ? '<div class="note warn" style="margin-bottom:12px">Sample invite. Scout is not live on this server yet, so this shows the example lead.</div>' : '') +
      '<div class="card evidence"><div class="lbl" style="margin-bottom:8px">What we found</div>' + ev.slice(0, 3).map(evidenceHtml).join('') +
      (fit.why && fit.why.length ? '<div class="lbl" style="margin-top:12px">Why a flight fits</div><ul class="why">' + fit.why.slice(0, 3).map((w) => '<li>' + esc(w) + '</li>').join('') + '</ul>' : '') + '</div>' +
      '<label class="field"><span>Lab name</span><input name="lab" maxlength="120" value="' + esc(L.name ? L.name + ' Lab' : '') + '"></label>' +
      '<label class="field"><span>Institution</span><input name="institution" maxlength="160" value="' + esc(L.institution || '') + '"></label>' +
      '<label class="field"><span>Your role</span><select name="role"><option>Principal investigator</option><option>Researcher</option><option>Lab manager</option><option>Engineer</option></select></label>' +
      '<label class="field"><span>Email <em>(optional)</em></span><input name="email" type="email" maxlength="160" placeholder="you@lab.org"></label>' +
      '<button class="btn btn-primary btn-big" type="submit">Confirm and plan my flight</button>' +
      '<p class="muted small" style="text-align:center;margin:12px 0 0">We use published, professional information only: names as published, institutions and the titles of papers and grants.</p>' +
      '</form></div>';
    $('inv-form').onsubmit = async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      S.profile = { lab: String(f.get('lab') || '').trim() || L.name || 'My lab', institution: String(f.get('institution') || '').trim() || L.institution || '', role: String(f.get('role') || ''), email: String(f.get('email') || '').trim() || null, name: L.name || null, lead_id: L.id || id, created_at: new Date().toISOString() };
      saveProfile();
      if (inv.plan_request) { S.draft = inv.plan_request; store.set('draft', S.draft); }
      e.target.querySelector('button[type=submit]').disabled = true;
      const exp = inv.plan_request ? inv.plan_request.experiment : null;
      const a = await submitApplication('invite', exp, L.id || id);
      toast(a.status === 'local' ? 'Saved on this device. Your experiment is ready.' : 'Welcome aboard. Your experiment is ready.');
      S.reqStage = 'form';
      go('request');
    };
  }
  const lcFirst = (s) => { s = String(s); return /^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s; };

  // ---------- home ----------
  let homeData = null;
  async function loadHome() {
    const [rides, labs, sw] = await Promise.allSettled([api('/api/rides?has_slots=1&limit=6'), api('/api/labs'), api('/api/conditions/now')]);
    homeData = { rides: rides.value || null, labs: labs.value || null, sw: sw.value || null, at: Date.now() };
    return homeData;
  }
  function rideCard(r) {
    const b = fmt.dateBlock(r);
    return '<a class="card ride-card" href="#request" data-ride="' + esc(r.id) + '"><div class="rc-top"><div class="dblock"><div class="dow">' + esc(b.dow) + '</div><div class="day">' + esc(b.day) + '</div><div class="mon">' + esc(b.mon) + '</div></div>' +
      '<div style="min-width:0"><div class="rc-mission">' + esc(r.mission) + '</div><div class="rc-meta">' + fmt.flag(r.provider && r.provider.country) + ' ' + esc(r.vehicle) + ' · ' + esc(r.pad && r.pad.site) + '</div></div></div>' +
      '<div class="badges">' + (r.destination ? '<span class="badge' + (r.destination.kind === 'iss' ? ' b-iss' : '') + '">' + esc(r.destination.kind === 'iss' ? 'ISS' : r.destination.label) + '</span>' : '') + (r.returns ? '<span class="badge b-return">Returns</span>' : '') + '</div>' +
      '<div class="rc-foot"><span class="slots">' + esc(r.slots_left) + ' slots left</span><span>from <b>' + fmt.money(r.from_price_usd) + '</b></span></div></a>';
  }
  function swLine(sw) {
    if (!sw) return '<div class="card sw"><span class="pulse"></span>Space weather is unavailable right now.</div>';
    const kp = Number(sw.kp_now); const storm = (sw.scales && (sw.scales.G || sw.scales.S || sw.scales.R)) || kp >= 5;
    return '<div class="card sw' + (storm ? ' is-warn' : '') + '"><span class="pulse"></span><span>Space weather: <b>' + (storm ? 'active' : 'quiet') + '</b> · Kp ' + esc(isFinite(kp) ? kp.toFixed(1).replace(/\.0$/, '') : '—') + ' · X-ray ' + esc(sw.xray_class || '—') + '</span>' + (sw.sample ? '<span class="badge b-sample" style="margin-left:auto">Sample</span>' : '<span class="badge b-return" style="margin-left:auto">NOAA</span>') + '</div>';
  }
  async function renderHome() {
    const p = S.profile || {};
    renderBar('Orbit Assay', p.lab ? p.lab + ' · ' + (p.institution || '') : '');
    const hour = new Date().getHours();
    const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    const SUGG = ['Protein crystals, 2 weeks, return', 'Tissue chips at 37 °C', 'Two-phase flow, minutes', 'Alloy solidification'];
    setView(
      '<div class="hero"><div class="kicker">' + esc(greet) + (p.lab ? ', ' + esc(p.lab) : '') + '</div><h1 class="h1">Book a ride to orbit<br>for your experiment.</h1></div>' +
      '<form class="where home-where" id="where"><span class="dot" aria-hidden="true"></span><label class="sr-only" for="where-q">Where does your experiment need to go?</label>' +
      '<span class="wq"><b aria-hidden="true">Where does your experiment need to go?</b><input id="where-q" autocomplete="off" maxlength="300" placeholder="Crystals, 2 weeks, back to the lab"></span><button type="submit">Go</button></form>' +
      '<div class="chips">' + SUGG.map((s) => '<button class="chip" data-suggest="' + esc(s) + '">' + esc(s) + '</button>').join('') + '</div>' +
      '<div id="home-sw"><div class="skel" style="height:46px;margin-top:14px"></div></div>' +
      '<div class="sec"><span class="lbl">Next rides with slots</span></div><div class="strip" id="home-rides">' + '<div class="skel" style="flex:none;width:236px;height:150px"></div>'.repeat(2) + '</div>' +
      '<div class="sec"><span class="lbl">Labs in orbit</span></div><div class="lab-list" id="home-labs">' + '<div class="skel" style="height:132px"></div>'.repeat(4) + '</div>' +
      '<div class="demo-line">Demo marketplace. Launches, weather and space weather are real. Slots, prices and bookings are illustrative, and the providers shown are not partners.</div>');
    $('where').onsubmit = (e) => { e.preventDefault(); startRequestFromText($('where-q').value); };
    const d = homeData && Date.now() - homeData.at < 60000 ? homeData : await loadHome();
    if (S.tab !== 'home') return;
    $('home-sw').innerHTML = swLine(d.sw);
    const rides = (d.rides && d.rides.rides) || [];
    $('home-rides').innerHTML = rides.length ? rides.map(rideCard).join('') : '<div class="card empty" style="width:100%"><b>No open rides right now.</b><div class="muted small">Request one and we will match the next launch.</div></div>';
    const labs = (d.labs && d.labs.labs) || [];
    const pick = ['kibo', 'free-flyer', 'parabolic', 'cold-atom-lab'].map((id) => labs.find((l) => l.id === id)).filter(Boolean);
    const show = pick.length >= 2 ? pick : labs.slice(0, 4);
    $('home-labs').innerHTML = show.length ? show.map((l) => '<button class="card lab-tile" data-lab="' + esc(l.id) + '"><span class="lab-ico">' + labIcon(l.image) + '</span><span class="lab-name">' + esc(l.name) + '</span><span class="lab-sub">' + esc(l.subtitle) + '</span><span class="lab-price">from <b>' + fmt.money(l.price && l.price.usd) + '</b> <span class="muted">est.</span></span></button>').join('') : '<div class="err">Labs could not be loaded.</div>';
  }
  function startRequestFromText(text) {
    text = String(text || '').trim();
    const d = S.draft || blankDraft();
    if (text) { d.experiment.context = text; if (!d.experiment.title) d.experiment.title = text.slice(0, 80); }
    S.draft = d; store.set('draft', d); S.reqStage = 'form'; go('request');
  }

  // ---------- request ----------
  function blankDraft() {
    return { experiment: { title: '', context: '' }, materials: { description: '', mass_g: null, hazard: 'encapsulated' }, needs: { microgravity_min_s: 1209600, return_required: true, earliest_date: '', deadline_date: '', budget_usd: null, preferred_region: 'any' } };
  }
  const EXAMPLE = {
    experiment: { title: 'Lysozyme protein crystal growth', context: 'Grow larger, more ordered lysozyme crystals without convection to improve X-ray diffraction resolution against a matched ground control.', measurement: 'Diffraction resolution at least 0.3 Å better than ground control' },
    materials: { description: 'Lysozyme solution in sealed capillaries inside a passive crystallization kit', mass_g: 300, hazard: 'encapsulated' },
    needs: { microgravity_min_s: 1209600, return_required: true, earliest_date: '2027-01-10', deadline_date: '2027-09-30', budget_usd: 600000, preferred_region: 'any' },
  };
  function renderRequest() {
    if (S.reqStage === 'finding') return renderFinding();
    if (S.reqStage === 'matches') return renderMatches();
    renderBar('Request a ride', 'Describe it, we find the launch');
    const d = S.draft || blankDraft();
    const e = d.experiment || {}; const m = d.materials || {}; const n = d.needs || {};
    const mg = Number(n.microgravity_min_s) || 1209600;
    const unit = mg >= 86400 && mg % 86400 === 0 ? 'd' : mg >= 3600 && mg % 3600 === 0 ? 'h' : mg >= 60 && mg % 60 === 0 ? 'min' : 's';
    const uval = mg / { d: 86400, h: 3600, min: 60, s: 1 }[unit];
    setView(
      '<h1 class="h1">Where does your experiment need to go?</h1><p class="sub">A few details and we match it to real launches, a lab in orbit and a ride home.</p>' +
      (S.invite || (S.profile && S.profile.lead_id && S.draft && S.draft.experiment && S.draft.experiment.title) ? '<div class="note ok" style="margin-bottom:14px">Prefilled from your published research. Check it and change anything.</div>' : '') +
      '<form id="rq" novalidate>' +
      '<label class="field"><span>Experiment</span><input name="title" maxlength="160" required placeholder="Protein crystal growth" value="' + esc(e.title) + '"></label>' +
      '<label class="field"><span>What are you testing?</span><textarea name="context" maxlength="1500" required placeholder="Goal, hypothesis and what microgravity changes">' + esc(e.context) + '</textarea></label>' +
      '<label class="field"><span>Sample and materials</span><input name="mdesc" maxlength="300" required placeholder="Sealed capillaries with protein solution" value="' + esc(m.description) + '"></label>' +
      '<div class="row2"><label class="field"><span>Mass <em>(g)</em></span><input name="mass" type="number" inputmode="decimal" min="1" max="100000" value="' + esc(m.mass_g == null ? '' : m.mass_g) + '" placeholder="300"></label>' +
      '<label class="field"><span>Budget <em>(USD)</em></span><input name="budget" type="number" inputmode="numeric" min="0" step="1000" value="' + esc(n.budget_usd == null ? '' : n.budget_usd) + '" placeholder="Optional"></label></div>' +
      '<div class="field"><span>Microgravity needed</span><div class="row2"><input name="mg" class="input" type="number" inputmode="decimal" min="1" value="' + esc(uval) + '" aria-label="Duration"><select name="mgu" class="input" aria-label="Unit">' + [['s', 'seconds'], ['min', 'minutes'], ['h', 'hours'], ['d', 'days']].map(([k, l]) => '<option value="' + k + '"' + (k === unit ? ' selected' : '') + '>' + l + '</option>').join('') + '</select></div></div>' +
      '<div class="field"><span>Sample back to the lab?</span><div class="seg" id="rq-ret"><button type="button" data-v="1" class="' + (n.return_required !== false ? 'on' : '') + '">Yes, return it</button><button type="button" data-v="0" class="' + (n.return_required === false ? 'on' : '') + '">No return</button></div></div>' +
      '<div class="row2"><label class="field"><span>Earliest</span><input name="earliest" type="date" value="' + esc(n.earliest_date || '') + '"></label><label class="field"><span>Deadline</span><input name="deadline" type="date" value="' + esc(n.deadline_date || '') + '"></label></div>' +
      '<div id="rq-err"></div>' +
      '<div class="sticky-cta"><button class="btn btn-primary btn-big" type="submit">Find my ride</button>' +
      '<div style="text-align:center;margin-top:6px"><button type="button" class="link" id="rq-example">Fill an example</button></div></div>' +
      '</form>');
    let ret = n.return_required !== false;
    $('rq-ret').onclick = (ev) => { const b = ev.target.closest('button'); if (!b) return; ret = b.dataset.v === '1'; [...$('rq-ret').children].forEach((x) => x.classList.toggle('on', x === b)); };
    $('rq-example').onclick = () => { S.draft = JSON.parse(JSON.stringify(EXAMPLE)); store.set('draft', S.draft); renderRequest(); };
    $('rq').onsubmit = (ev) => {
      ev.preventDefault();
      const f = new FormData(ev.target);
      const num = (k) => { const v = String(f.get(k) || '').trim(); return v === '' ? null : Number(v); };
      const base = S.draft || blankDraft();
      const body = {
        experiment: Object.assign({}, base.experiment, { title: String(f.get('title') || '').trim(), context: String(f.get('context') || '').trim() }),
        materials: Object.assign({}, base.materials, { description: String(f.get('mdesc') || '').trim(), mass_g: num('mass') }),
        needs: Object.assign({}, base.needs, {
          microgravity_min_s: Math.round((num('mg') || 0) * { d: 86400, h: 3600, min: 60, s: 1 }[f.get('mgu')]) || null,
          return_required: ret, budget_usd: num('budget'),
          earliest_date: String(f.get('earliest') || '') || null, deadline_date: String(f.get('deadline') || '') || null,
        }),
      };
      const miss = [];
      if (!body.experiment.title) miss.push('the experiment name');
      if (!body.experiment.context) miss.push('what you are testing');
      if (!body.materials.description) miss.push('the sample');
      if (miss.length) { $('rq-err').innerHTML = '<div class="err" style="margin-bottom:12px">Add ' + esc(miss.join(', ')) + '.</div>'; return; }
      Object.keys(body.materials).forEach((k) => body.materials[k] == null && delete body.materials[k]);
      Object.keys(body.needs).forEach((k) => body.needs[k] == null && delete body.needs[k]);
      S.draft = body; store.set('draft', body);
      startPlan(body);
    };
  }

  const STEP_LABELS = { parse: 'Reading your experiment', 'space-weather': 'Reading space weather', launches: 'Matching upcoming launches', weather: 'Checking launch weather', physics: 'Computing orbit, dose and loads', rank: 'Scoring fit and cost', explain: 'Writing your options' };
  let pollT = null;
  async function startPlan(body) {
    clearTimeout(pollT);
    S.plan = { id: null, steps: Object.keys(STEP_LABELS).map((id) => ({ id, label: STEP_LABELS[id], status: 'pending' })), status: 'running', error: null, revealed: 0, serverDone: false };
    S.reqStage = 'finding'; renderFinding();
    tick();
    try {
      const r = await api('/api/plan', { method: 'POST', body });
      S.plan.id = r.plan_id; poll();
    } catch (e) { S.plan.status = 'error'; S.plan.error = e.message; renderFinding(); }
  }
  async function poll() {
    if (!S.plan || !S.plan.id) return;
    try {
      const st = await api('/api/plan/' + encodeURIComponent(S.plan.id));
      S.plan.steps = st.steps || S.plan.steps;
      if (st.status === 'error') { S.plan.status = 'error'; S.plan.error = st.error || 'The planner stopped.'; }
      if (st.status === 'done') {
        const m = await api('/api/plan/' + encodeURIComponent(S.plan.id) + '/matches');
        S.plan.matches = m.matches || []; S.plan.warnings = m.warnings || [];
        S.plan.serverDone = true;
        return;
      }
      if (S.tab === 'request' && S.reqStage === 'finding') updateFinding();
      if (S.plan.status !== 'error') pollT = setTimeout(poll, 700);
      else if (S.tab === 'request') renderFinding();
    } catch (e) { S.plan.status = 'error'; S.plan.error = e.message; if (S.tab === 'request') renderFinding(); }
  }
  // Steps are revealed one at a time (about 0.45 s each, instant with reduced motion), never ahead of the engine.
  function tick() {
    const P = S.plan; if (!P || P.status === 'error') return;
    if (reduced()) P.revealed = P.steps.length;
    else if (P.revealed < P.steps.length) {
      const cur = P.steps[P.revealed];
      if (cur && (cur.status === 'done' || cur.status === 'skipped')) P.revealed++;
    }
    if (S.tab === 'request' && S.reqStage === 'finding') updateFinding();
    if (P.serverDone && P.revealed >= P.steps.length) {
      setTimeout(() => { if (S.plan !== P) return; P.status = 'done'; S.reqStage = 'matches'; if (S.tab === 'request') renderMatches(); }, reduced() ? 0 : 500);
      return;
    }
    setTimeout(tick, 450);
  }
  function shownSteps() {
    const P = S.plan;
    return P.steps.map((s, i) => {
      if (P.status === 'error') return s;
      if (i < P.revealed) return s;
      if (i === P.revealed) return Object.assign({}, s, { status: 'running', detail: null });
      return Object.assign({}, s, { status: 'pending' });
    });
  }
  function stepsHtml() {
    return shownSteps().map((s) => '<li class="' + esc(s.status) + '"><span class="st-ico" aria-hidden="true"></span><div><div class="st-l">' + esc(STEP_LABELS[s.id] || s.label) + '</div>' + (s.detail && s.status !== 'pending' ? '<div class="st-d">' + esc(s.detail) + '</div>' : '') + '</div></li>').join('');
  }
  function renderFinding() {
    renderBar('Finding your ride', (S.draft && S.draft.experiment && S.draft.experiment.title) || '', 'request-form');
    const err = S.plan && S.plan.status === 'error';
    setView('<div class="finding">' + (err ? '' : '<div class="radar" aria-hidden="true"><i></i><i></i><i></i><b></b></div>') +
      '<h1 class="h1">' + (err ? 'We could not plan this one' : 'Finding your ride') + '</h1><p class="sub">' + (err ? esc(S.plan.error) : 'Checking real launches, labs in orbit and the way home.') + '</p></div>' +
      (err ? '<button class="btn btn-primary btn-big" data-back="request-form">Edit the request</button>' : '<ol class="card steps" id="steps">' + stepsHtml() + '</ol>'));
  }
  function updateFinding() { const el = $('steps'); if (el) el.innerHTML = stepsHtml(); }

  function routeHtml(m) {
    const r = m.ride; const L = m.launch || {}; const eta = m.eta || {};
    const site = (r && r.pad && (r.pad.city || r.pad.site)) || L.city || L.site_name || (m.platform && m.platform.name) || 'Launch site';
    const ret = m.return || {};
    return '<div class="route">' +
      '<div><div class="r-k">Hand over</div><div class="r-v">Your lab</div><div class="r-d">' + fmt.date(eta.handover) + '</div></div>' +
      '<div><div class="r-k">Ride</div><div class="r-v">' + esc(String(site).split(',')[0]) + '</div><div class="r-d">' + fmt.date(eta.launch) + (eta.launch_estimate ? ' est.' : '') + '</div></div>' +
      '<div><div class="r-k">Stay</div><div class="r-v">' + esc(m.stay && m.stay.name) + '</div><div class="r-d">' + fmt.date(eta.stay_start) + '</div></div>' +
      '<div><div class="r-k">Return</div><div class="r-v">' + esc(ret.kind === 'none' ? 'No return' : (ret.place || 'Back home').split(/[(,]/)[0]) + '</div><div class="r-d">' + fmt.date(eta.back_in_lab) + '</div></div></div>';
  }
  function matchTitle(m) {
    if (m.ride) return m.ride.mission;
    return (m.platform && m.platform.name) || (m.stay && m.stay.name) || 'Option';
  }
  function renderMatches() {
    renderBar('Your matches', (S.draft && S.draft.experiment && S.draft.experiment.title) || '', 'request-form');
    const ms = (S.plan && S.plan.matches) || [];
    if (!ms.length) {
      setView('<div class="card empty"><div class="em-ico"></div><div class="h2">No ride fits yet</div><p class="sub">Try a later deadline, a shorter duration or a higher budget.</p><button class="btn btn-primary" data-back="request-form">Edit the request</button></div>');
      return;
    }
    setView('<h1 class="h1">' + ms.length + ' ways to fly</h1><p class="sub">Ranked by fit, then cost. Tap one to book.</p>' +
      ms.map((m, i) => {
        const fit = m.fit || {}; const pct = fit.total ? Math.round((fit.passed / fit.total) * 100) : 0;
        const r = m.ride;
        return '<button class="card match' + (i === 0 ? ' best' : '') + '" data-opt="' + esc(m.option_id) + '">' +
          '<div class="m-head"><div style="min-width:0"><div class="m-rank">' + (i === 0 ? 'Best match' : 'Option ' + esc(m.rank || i + 1)) + '</div><div class="m-title">' + esc(matchTitle(m)) + '</div>' +
          '<div class="rc-meta">' + (r ? fmt.flag(r.provider && r.provider.country) + ' ' + esc(r.vehicle) + ' · ' + esc(r.provider && r.provider.name) : esc(m.on_demand ? 'On-demand campaign' : 'Cadence estimate, not a booked launch')) + '</div></div>' +
          '<div class="m-fare"><b class="num">' + fmt.money(m.fare && m.fare.total_usd) + '</b><span>' + fmt.money(m.fare && m.fare.low_usd) + '–' + fmt.money(m.fare && m.fare.high_usd) + ' est.</span></div></div>' +
          routeHtml(m) +
          '<div class="m-foot"><span>Back in lab <span class="eta">' + fmt.date(m.eta && m.eta.back_in_lab, { year: 'numeric' }) + '</span></span><span class="fitbar" title="Fit"><i style="width:' + pct + '%"></i></span><span class="num">' + esc(fit.passed) + '/' + esc(fit.total) + ' checks</span></div>' +
          '</button>';
      }).join('') +
      ((S.plan.warnings || []).length ? '<details class="card" style="padding:12px 14px;margin-top:4px"><summary class="small" style="cursor:pointer;font-weight:600">Data notes (' + S.plan.warnings.length + ')</summary><ul class="why">' + S.plan.warnings.map((w) => '<li>' + esc(w) + '</li>').join('') + '</ul></details>' : '') +
      '<div class="demo-line">Launches are real. Slots, prices and provider acceptance are illustrative estimates from the planning engine.</div>');
  }

  function openBooking(optId) {
    const m = ((S.plan && S.plan.matches) || []).find((x) => x.option_id === optId);
    if (!m) return;
    const f = m.fare || {}; const p = S.profile || {};
    openSheet(
      '<div class="m-rank">Book this trip</div><div class="h2" style="margin-top:4px">' + esc(matchTitle(m)) + '</div>' +
      '<div class="muted small">' + esc(m.headline || '') + '</div>' +
      routeHtml(m) +
      '<div class="card lines">' +
      '<div><span>Ride' + (m.units ? ' · ' + esc(m.units.count) + ' × ' + esc(m.units.label || m.units.type) : '') + '</span><span>' + fmt.moneyFull(f.ride_usd) + '</span></div>' +
      '<div><span>Stay · ' + esc(m.stay && m.stay.name) + '</span><span>' + fmt.moneyFull(f.stay_usd) + '</span></div>' +
      '<div><span>Return</span><span>' + fmt.moneyFull(f.return_usd) + '</span></div>' +
      '<div><span>Platform fee (' + Math.round((f.fee_rate || 0.12) * 100) + '%)</span><span>' + fmt.moneyFull(f.fee_usd) + '</span></div>' +
      '<div class="tot"><span>Total, estimate</span><span>' + fmt.moneyFull(f.total_usd) + '</span></div></div>' +
      '<p class="muted small" style="margin:0 0 12px">Pay 20% at booking, 60% at handover, 20% at delivery. Free rebooking onto the next ride if the launch slips more than 7 days.</p>' +
      '<label class="field"><span>Booking for</span><input id="bk-name" maxlength="120" value="' + esc(p.lab || '') + '"></label>' +
      '<label class="field"><span>Contact <em>(optional)</em></span><input id="bk-contact" maxlength="160" value="' + esc(p.email || p.institution || '') + '"></label>' +
      '<div id="bk-err"></div>' +
      '<button class="btn btn-primary btn-big" id="bk-go" data-opt="' + esc(m.option_id) + '">Request this ride · ' + fmt.money(f.total_usd) + '</button>' +
      '<button class="btn btn-ghost btn-big" style="margin-top:8px" data-close="1">Not now</button>');
  }
  async function book(optId, btn) {
    btn.disabled = true; btn.textContent = 'Sending your request…';
    try {
      const bk = await api('/api/bookings', { method: 'POST', body: { plan_id: S.plan.id, option_id: optId, lab: { name: ($('bk-name').value || '').trim() || (S.profile && S.profile.lab) || 'Lab', contact: ($('bk-contact').value || '').trim() } } });
      S.bookings = [bk.id].concat(S.bookings.filter((x) => x !== bk.id)).slice(0, 30);
      store.set('bookings', S.bookings);
      await closeSheet();
      S.reqStage = 'form';
      toast('Request sent. The provider will confirm.');
      go('trips');
    } catch (e) {
      $('bk-err').innerHTML = '<div class="err" style="margin-bottom:10px">' + esc(e.message) + '</div>';
      btn.disabled = false; btn.textContent = 'Try again';
    }
  }

  // ---------- trips ----------
  const GOOD = new Set(['confirmed', 'handover', 'launched', 'in_orbit', 'returning', 'delivered']);
  async function renderTrips() {
    renderBar('Trips', S.bookings.length ? S.bookings.length + (S.bookings.length === 1 ? ' booking' : ' bookings') + ' on this device' : 'Your bookings');
    if (!S.bookings.length) {
      setView('<div class="card empty"><div class="em-ico"></div><div class="h2">No trips yet</div><p class="sub">Request a ride and your bookings show up here with live status.</p><button class="btn btn-primary" data-tab="request">Request a ride</button></div>');
      return;
    }
    setView('<div id="trips">' + '<div class="skel" style="height:260px;margin-bottom:14px"></div>'.repeat(Math.min(2, S.bookings.length)) + '</div>');
    const res = await Promise.allSettled(S.bookings.map((id) => api('/api/bookings/' + encodeURIComponent(id))));
    if (S.tab !== 'trips') return;
    const html = res.map((r, i) => {
      if (r.status !== 'fulfilled') return '<div class="card trip"><div class="muted small">Booking ' + esc(S.bookings[i]) + '</div><div class="err" style="margin-top:8px">' + esc(r.reason && r.reason.message) + '</div></div>';
      const b = r.value; const m = b.match || {};
      const cls = GOOD.has(b.status) ? 's-good' : b.status === 'declined' || b.status === 'cancelled' ? 's-bad' : '';
      const trip = '/trip.html?plan=' + encodeURIComponent(b.plan_id) + '&option=' + encodeURIComponent(b.option_id) + '&back=' + encodeURIComponent('/app/');
      return '<article class="card trip"><div class="trip-head"><div style="min-width:0"><div class="m-rank">' + esc(b.id) + '</div><div class="m-title">' + esc(matchTitle(m)) + '</div><div class="rc-meta">' + esc(m.stay && m.stay.name) + ' · ' + esc((b.experiment && b.experiment.title) || '') + '</div></div>' +
        '<span class="status ' + cls + '">' + esc(b.status_label || b.status) + '</span></div>' +
        '<ol class="ms">' + (b.milestones || []).map((x) => '<li class="' + esc(x.state || 'next') + '"><i></i><span>' + esc(x.label) + '</span>' + (x.date ? '<span class="d">' + fmt.date(x.date) + '</span>' : '') + '</li>').join('') + '</ol>' +
        '<div class="trip-actions"><a class="btn btn-navy" href="' + esc(trip) + '">Watch your ride</a><button class="btn btn-ghost" data-refresh="1">Refresh</button></div>' +
        '<div class="policy"><b>' + fmt.moneyFull(m.fare && m.fare.total_usd) + '</b> estimate · ' + esc(b.policy || '') + '</div></article>';
    }).join('');
    $('trips').innerHTML = html + '<div class="demo-line">Bookings and provider responses are illustrative in this demo.</div>';
  }

  // ---------- account ----------
  function renderAccount() {
    const p = S.profile || {}; const a = S.application;
    renderBar('Account', p.institution || '');
    const st = !a ? ['Not sent', ''] : a.status === 'local' ? ['Saved on this device', 'warn'] : a.status === 'saving' ? ['Sending', ''] : [a.status_label || ('Received' + (a.status && a.status !== 'received' ? ' · ' + a.status : '')), 'ok'];
    const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
    const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    setView(
      '<div class="card prof"><div class="av">' + esc(initials(p.lab)) + '</div><div style="min-width:0"><div class="h2">' + esc(p.lab) + '</div><div class="muted small">' + esc([p.role, p.institution].filter(Boolean).join(' · ')) + '</div></div></div>' +
      '<div class="sec"><span class="lbl">Application</span></div>' +
      '<div class="card kv"><div><span>Status</span><span>' + esc(st[0]) + '</span></div>' +
      '<div><span>Source</span><span>' + esc(a ? (a.source === 'invite' ? 'Scout invite' : 'App sign-up') : '—') + '</span></div>' +
      (a && a.id ? '<div><span>Reference</span><span class="num">' + esc(a.id) + '</span></div>' : '') +
      '<div><span>Email</span><span>' + esc(p.email || 'Not given') + '</span></div>' +
      '<div><span>Trips</span><span>' + S.bookings.length + '</span></div></div>' +
      (a && a.status === 'local' ? '<p class="note warn" style="margin-top:10px">Saved on this device. We send it as soon as sign-ups open on this server, and check again every few minutes.</p>' : '') +
      '<div class="sec"><span class="lbl">Install the app</span></div>' +
      '<div class="card install">' + (standalone ? '<b>Installed.</b> You are using the home-screen app.' :
        '<b>' + (isIOS ? 'iPhone and iPad' : 'Add it to your home screen') + '</b><ol>' +
        (isIOS ? '<li>Open this page in Safari.</li><li>Tap the Share button.</li><li>Choose <b>Add to Home Screen</b>.</li>'
          : '<li><b>iPhone:</b> in Safari tap Share, then <b>Add to Home Screen</b>.</li><li><b>Android:</b> in Chrome open the ⋮ menu, then <b>Install app</b>.</li><li><b>Desktop:</b> use the install icon in the address bar.</li>') +
        '</ol>' + (deferredInstall ? '<button class="btn btn-navy btn-big" style="margin-top:12px" id="do-install">Install Orbit Assay</button>' : '')) + '</div>' +
      '<div class="sec"><span class="lbl">Privacy</span></div>' +
      '<p class="muted small" style="margin:0 0 14px;line-height:1.5">Your profile and trips are stored on this device. Invites come from Scout, which reads public, professional records only. Every message from us is drafted by AI and approved and sent by a person.</p>' +
      '<button class="btn btn-ghost btn-big" id="reset">Sign out and clear this device</button>');
    $('reset').onclick = () => { ['profile', 'application', 'bookings', 'draft'].forEach(store.del); location.href = '/app/'; };
    const di = $('do-install'); if (di) di.onclick = async () => { deferredInstall.prompt(); deferredInstall = null; };
  }
  let deferredInstall = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; });

  // ---------- events ----------
  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-tab],[data-back],[data-close],[data-opt],[data-suggest],[data-ride],[data-lab],[data-refresh],#bk-go');
    if (!t) return;
    if (t.id === 'bk-go') { e.preventDefault(); return book(t.dataset.opt, t); }
    if (t.dataset.close) { e.preventDefault(); return closeSheet(); }
    if (t.dataset.tab) { e.preventDefault(); if (t.dataset.tab === 'request' && S.reqStage === 'finding' && S.plan && S.plan.status === 'error') S.reqStage = 'form'; return go(t.dataset.tab); }
    if (t.dataset.back) { e.preventDefault(); clearTimeout(pollT); S.reqStage = 'form'; return go('request'); }
    if (t.dataset.opt) { e.preventDefault(); return openBooking(t.dataset.opt); }
    if (t.dataset.suggest) { e.preventDefault(); $('where-q').value = t.dataset.suggest; return startRequestFromText(t.dataset.suggest); }
    if (t.dataset.ride) {
      e.preventDefault();
      const r = ((homeData && homeData.rides && homeData.rides.rides) || []).find((x) => x.id === t.dataset.ride);
      const d = S.draft || blankDraft();
      if (r && r.net) { const dt = new Date(r.net); dt.setUTCDate(dt.getUTCDate() - 30); d.needs.earliest_date = d.needs.earliest_date || dt.toISOString().slice(0, 10); d.needs.return_required = !!r.returns; }
      S.draft = d; store.set('draft', d); S.reqStage = 'form'; toast(r ? 'Planning around ' + r.mission : 'Request a ride');
      return go('request');
    }
    if (t.dataset.lab) {
      e.preventDefault();
      const l = ((homeData && homeData.labs && homeData.labs.labs) || []).find((x) => x.id === t.dataset.lab);
      const d = S.draft || blankDraft();
      if (l) d.needs.notes = 'Preferred stay: ' + l.name;
      S.draft = d; store.set('draft', d); S.reqStage = 'form';
      return go('request');
    }
    if (t.dataset.refresh) { e.preventDefault(); return renderTrips(); }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('sheet').hidden) closeSheet(); });

  // ---------- boot ----------
  function boot() {
    const invite = qs('invite');
    if (invite && /^[\w-]{1,80}$/.test(invite)) return renderInvite(invite);
    if (!S.profile) return renderOnboarding();
    const h = location.hash.replace('#', '');
    go(TABS.some((x) => x[0] === h) ? h : 'home');
  }
  boot();
  setInterval(retryApplication, 3 * 60 * 1000);
  setTimeout(retryApplication, 20000);
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/app/sw.js', { scope: '/app/' }).then(() => { window.__oaSW = 'registered'; }).catch((e) => { window.__oaSW = 'error: ' + e.message; });
    });
  }
})();
