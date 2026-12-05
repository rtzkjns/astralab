/* Labs in orbit: shared stay helpers (window.OAStays) and the labs.html list.
   lab.html loads this file too for the illustrations and formatters; the list only runs when #labs-list exists.
   Data: GET /api/labs (MARKET.md). Prices are estimates; facts are public descriptions; no ratings. */
(function () {
  'use strict';
  const esc = (s) => OA.esc(s);

  // ---------- line illustrations (navy strokes via currentColor, one red "your experiment" mark each) ----------
  const ACC = 'class="acc"';
  const ART = {
    module:
      '<path d="M28 24H88A9 18 0 0 1 88 60H28"/><ellipse cx="28" cy="42" rx="9" ry="18"/>' +
      '<path class="faint" d="M48 24A9 18 0 0 1 48 60M68 24A9 18 0 0 1 68 60"/>' +
      '<rect x="10" y="36" width="9" height="12" rx="1.5"/><circle cx="28" cy="42" r="5"/>' +
      '<path d="M78 24V12h14v12M78 60v12h14V60" class="faint"/><rect ' + ACC + ' x="53" y="36" width="9" height="12" rx="1"/>',
    platform:
      '<rect x="12" y="50" width="96" height="9" rx="1.5"/>' +
      '<path class="faint" d="M12 59 24 50M24 59 36 50M36 59 48 50M48 59 60 50M60 59 72 50M72 59 84 50M84 59 96 50M96 59 108 50"/>' +
      '<rect x="20" y="34" width="16" height="16" rx="1"/><rect ' + ACC + ' x="42" y="28" width="20" height="22" rx="1"/><rect x="68" y="38" width="14" height="12" rx="1"/>' +
      '<path d="M92 50V38l8-8m0 0 4 2m-4-2 2-4"/><circle cx="24" cy="16" r="5"/><path class="faint" d="M24 6v3M24 23v3M14 16h3M31 16h3"/>',
    route:
      '<path d="M8 42h104"/>' +
      '<rect x="14" y="18" width="10" height="48"/><rect x="28" y="18" width="10" height="48"/><rect x="82" y="18" width="10" height="48"/><rect x="96" y="18" width="10" height="48"/>' +
      '<path class="faint" d="M14 30h24M14 54h24M82 30h24M82 54h24"/><rect x="46" y="34" width="28" height="16" rx="8"/><circle ' + ACC + ' cx="60" cy="42" r="3"/>',
    glovebox:
      '<rect x="18" y="14" width="84" height="56" rx="4"/><path d="M28 22h64l-6 18H34z"/>' +
      '<circle cx="44" cy="54" r="8"/><circle cx="76" cy="54" r="8"/><path class="faint" d="M40 54h8M72 54h8M24 70v7M96 70v7"/>' +
      '<ellipse ' + ACC + ' cx="60" cy="33" rx="8" ry="2.6"/>',
    atom:
      '<rect x="16" y="12" width="88" height="60" rx="6"/><ellipse cx="60" cy="42" rx="27" ry="9"/>' +
      '<ellipse cx="60" cy="42" rx="27" ry="9" transform="rotate(60 60 42)"/><ellipse cx="60" cy="42" rx="27" ry="9" transform="rotate(-60 60 42)"/>' +
      '<circle ' + ACC + ' cx="60" cy="42" r="3.4"/>',
    capsule:
      '<path class="faint dash" d="M6 70Q60-8 114 70"/><path d="M46 60 52 28Q60 21 68 28L74 60"/><path d="M41 60Q60 71 79 60z"/>' +
      '<path class="faint" d="M49 46h22"/><circle ' + ACC + ' cx="60" cy="38" r="4"/>',
    rocket:
      '<path d="M60 6Q67 15 67 26V62H53V26Q53 15 60 6z"/><path d="M53 50 44 64h9M67 50l9 14h-9"/>' +
      '<path ' + ACC + ' d="M53 28h14v10H53z"/><path class="faint" d="M57 66l-1 6M63 66l1 6M28 78h64"/>',
    plane:
      '<path class="faint dash" d="M6 66Q60-12 114 66"/>' +
      '<path d="M28 52Q28 45 37 45h46l10-11h6l-3 12q0 7-9 7H35q-7 0-7-1z"/><path d="M54 50l15 12h7l-8-12"/>' +
      '<path class="faint" d="M40 49h2M46 49h2M52 49h2M58 49h2M64 49h2M70 49h2"/><circle ' + ACC + ' cx="60" cy="27" r="2.6"/>',
    tower:
      '<rect x="47" y="4" width="26" height="5" rx="1"/><rect x="50" y="9" width="20" height="62"/><path d="M42 71h36v7H42zM24 78h72"/>' +
      '<rect ' + ACC + ' x="55" y="22" width="10" height="14" rx="3"/><path class="faint dash" d="M60 40v18"/>',
  };
  const KIND_ART = { 'iss-module': 'module', 'iss-facility': 'glovebox', 'free-flyer': 'capsule', suborbital: 'capsule', 'sounding-rocket': 'rocket', parabolic: 'plane', 'drop-tower': 'tower' };
  function art(lab, cls) {
    const key = (lab && ART[lab.image]) ? lab.image : KIND_ART[lab && lab.kind] || 'module';
    return '<svg class="stay-art-svg ' + (cls || '') + '" viewBox="0 0 120 84" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' + ART[key] + '</svg>';
  }

  // ---------- formatters ----------
  const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  const sup = (n) => String(n).split('').map((c) => SUP[c] || c).join('');
  function pow10(tok) {
    const n = Number(tok);
    if (!isFinite(n) || n <= 0) return tok;
    const e = Math.log10(n);
    if (Math.abs(e - Math.round(e)) < 1e-9 && e < 0) return '10' + sup(Math.round(e));
    const m = /^(\d(?:\.\d+)?)e(-?\d+)$/i.exec(tok);
    if (m) return m[1] + '×10' + sup(Number(m[2]));
    return tok;
  }
  // "1e-6 to 1e-4 g" -> "10⁻⁶ to 10⁻⁴ g"; "0.001" -> "10⁻³ g"
  function gLevel(s) {
    if (s == null || s === '') return '';
    const str = String(s).replace(/(\d+(?:\.\d+)?(?:e-?\d+)?)/gi, (t) => pow10(t));
    return /g\s*$/.test(str) ? str : str + ' g';
  }
  // Short duration for chips: drop the parenthesis and anything after the first comma.
  const shortDuration = (s) => String(s || '').split(' (')[0].split(',')[0].trim();
  const tempRange = (t) => (Array.isArray(t) && t.length === 2 ? t[0] + ' to ' + t[1] + ' °C' : '');
  const SECTION = (kind) => (kind === 'iss-module' || kind === 'iss-facility') ? 'iss' : kind === 'free-flyer' ? 'free' : 'short';
  const KIND_LABEL = { 'iss-module': 'ISS module', 'iss-facility': 'ISS facility', 'free-flyer': 'Free-flyer', suborbital: 'Suborbital flight', 'sounding-rocket': 'Sounding rocket', parabolic: 'Parabolic flight', 'drop-tower': 'Drop tower' };

  function chips(lab) {
    const s = lab.specs || {};
    const out = [];
    if (s.microgravity_g) out.push(gLevel(s.microgravity_g));
    if (s.max_duration) out.push(shortDuration(s.max_duration));
    if (s.vacuum_exposure) out.push('Vacuum exposure');
    else if (lab.pressurized) out.push('Pressurized');
    else out.push('Sealed payload');
    const crew = String(s.crew_time || '');
    if (/^none/i.test(crew)) out.push('No crew time');
    else if (/ground/i.test(crew)) out.push('Ground operated');
    else if (/robotic/i.test(crew)) out.push('Robotic install');
    else if (/researchers fly/i.test(crew)) out.push('You fly with it');
    else if (crew) out.push('Crew time');
    return out.slice(0, 4);
  }

  // Compact "next ride" cell: a small date and the mission.
  function nextRideCell(lab) {
    const r = lab.next_ride;
    if (r) {
      const b = OA.fmt.dateBlock(r);
      let when;
      if (b.tbd) when = 'TBD' + (b.year ? ' ' + b.year : '');
      else if (b.precision === 'month') when = 'NET ' + b.day + ' ' + b.mon;
      else when = (b.net ? 'NET ' : '') + b.mon + ' ' + b.day;
      return '<div class="stay-next"><span class="sn-k">Next ride</span><span class="sn-when">' + esc(when) + '</span>' +
        '<span class="sn-mission">' + esc(r.mission || '') + '</span></div>';
    }
    if (lab.campaign) {
      return '<div class="stay-next"><span class="sn-k">Schedule</span><span class="sn-when is-text">Campaign</span><span class="sn-mission">' + esc(lab.campaign) + '</span></div>';
    }
    return '<div class="stay-next"><span class="sn-k">Next ride</span><span class="sn-when is-text">None listed</span><span class="sn-mission">Request and we match the next flight</span></div>';
  }

  function priceCell(lab) {
    const p = lab.price || {};
    if (p.usd == null) return '<div class="stay-price"><span class="sp-none">Price on request</span></div>';
    return '<div class="stay-price"><span class="sp-from">from</span><b>' + esc(OA.fmt.money(p.usd)) + '</b><span class="sp-unit">' + esc(p.unit || '') + '</span><span class="sp-est">estimate</span></div>';
  }

  function stayRow(lab) {
    const host = lab.host && lab.host.name;
    return '<a class="stay-row" href="lab.html?id=' + encodeURIComponent(lab.id) + '" data-kind="' + esc(lab.kind) + '">' +
      '<span class="stay-art">' + art(lab) + '</span>' +
      '<div class="stay-main"><span class="stay-kind">' + esc(KIND_LABEL[lab.kind] || lab.kind) + '</span>' +
        '<span class="stay-name">' + esc(lab.name) + '</span>' +
        '<span class="stay-sub">' + esc(lab.subtitle || '') + '</span>' +
        '<span class="stay-host">' + (host ? '<span>Hosted by ' + esc(host) + '</span>' : '') + (lab.location ? '<span>' + esc(lab.location) + '</span>' : '') + '</span>' +
        '<span class="stay-chips">' + chips(lab).map((c) => '<span class="chip">' + esc(c) + '</span>').join('') + '</span>' +
      '</div>' +
      nextRideCell(lab) + priceCell(lab) +
      '<span class="chev" aria-hidden="true">›</span></a>';
  }

  window.OAStays = { art, gLevel, shortDuration, tempRange, chips, stayRow, KIND_LABEL, SECTION };

  // ---------- labs.html ----------
  const listEl = document.getElementById('labs-list');
  if (!listEl) return;

  const FILTERS = {
    all: () => true,
    'iss-module': (l) => l.kind === 'iss-module',
    'iss-facility': (l) => l.kind === 'iss-facility',
    'free-flyer': (l) => l.kind === 'free-flyer',
    short: (l) => SECTION(l.kind) === 'short',
  };
  const SECTIONS = [
    ['iss', 'On the ISS', 'Modules, racks and platforms on the International Space Station, reached on cargo and crew rides.'],
    ['free', 'Free-flying', 'Automated spacecraft that run your experiment for weeks and bring it back in a capsule.'],
    ['short', 'Short flights and ground', 'Minutes or seconds of microgravity: fast, cheap and repeatable, good for a first test.'],
  ];
  let labs = [];
  let filter = FILTERS[OA.qs('kind')] ? OA.qs('kind') : 'all';
  let query = '';

  const countEl = document.getElementById('labs-count');
  const searchEl = document.getElementById('labs-q');

  function render() {
    const q = query.trim().toLowerCase();
    const shown = labs.filter(FILTERS[filter]).filter((l) => !q ||
      [l.name, l.subtitle, l.location, l.host && l.host.name, (l.amenities || []).join(' '), (l.facilities || []).map((f) => f.name).join(' ')]
        .join(' ').toLowerCase().includes(q));
    countEl.textContent = shown.length + ' of ' + labs.length + ' labs';
    if (!shown.length) {
      listEl.innerHTML = '<div class="empty"><b>No labs match</b>Try another kind or clear the search.</div>';
      return;
    }
    listEl.innerHTML = SECTIONS.map(([key, title, blurb]) => {
      const items = shown.filter((l) => SECTION(l.kind) === key);
      if (!items.length) return '';
      return '<section class="stay-section" id="sec-' + key + '"><h2 class="section-title">' + esc(title) + '<span class="sec-n">' + items.length + '</span></h2>' +
        '<p class="stay-blurb">' + esc(blurb) + '</p><div class="stay-list">' + items.map(stayRow).join('') + '</div></section>';
    }).join('');
  }

  function setFilter(f) {
    filter = f;
    document.querySelectorAll('#labs-kind .toggle-btn').forEach((b) => {
      const on = b.dataset.kind === f;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const u = new URL(location.href);
    if (f === 'all') u.searchParams.delete('kind'); else u.searchParams.set('kind', f);
    history.replaceState(null, '', u);
    render();
  }

  document.querySelectorAll('#labs-kind .toggle-btn').forEach((b) => b.addEventListener('click', () => setFilter(b.dataset.kind)));
  searchEl.addEventListener('input', () => { query = searchEl.value; render(); });
  // Sidebar "Where it runs" links: if the section is filtered out, show all first, then jump.
  document.addEventListener('click', (e) => {
    const a = e.target.closest('#labs-counts a[href^="#sec-"]');
    if (!a || document.querySelector(a.getAttribute('href'))) return;
    e.preventDefault();
    query = ''; searchEl.value = '';
    setFilter('all');
    const t = document.querySelector(a.getAttribute('href'));
    if (t) t.scrollIntoView({ block: 'start' });
  });

  async function load() {
    listEl.innerHTML = '<div class="stay-list">' + '<div class="stay-row skeleton is-row" aria-hidden="true"></div>'.repeat(4) + '</div>';
    try {
      const data = await OA.api('/api/labs' + (OA.qs('mock') ? '?mock=1' : ''));
      labs = (data && data.labs) || [];
      document.getElementById('labs-updated').textContent = 'Listings · ' + labs.length + ' labs · next rides from Launch Library 2';
      setFilter(filter);
      const sideCounts = document.getElementById('labs-counts');
      if (sideCounts) {
        sideCounts.innerHTML = SECTIONS.map(([key, title]) => {
          const n = labs.filter((l) => SECTION(l.kind) === key).length;
          return '<a class="side-item" href="#sec-' + key + '"><span class="thumb">' + art({ image: key === 'iss' ? 'route' : key === 'free' ? 'capsule' : 'tower' }) + '</span>' +
            '<span><span class="si-title">' + esc(title) + '</span><span class="si-meta">' + n + ' listing' + (n === 1 ? '' : 's') + '</span></span></a>';
        }).join('');
      }
    } catch (e) {
      listEl.innerHTML = '<div class="error" role="alert"><b>Could not load labs</b>' + esc(e.message) + '</div>';
      countEl.textContent = '';
    }
  }
  load();
})();
