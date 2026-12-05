/* Orbit Assay client flow, shared chrome and the request form (index.html). match.js runs the options page. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const KEY = 'oa.clean.request';

  // ---------- chrome ----------
  const MARK = '<svg viewBox="0 0 32 32" aria-hidden="true"><ellipse cx="16" cy="16" rx="13.2" ry="5.6" fill="none" stroke="#0b2342" stroke-width="1.6" transform="rotate(-28 16 16)"/><circle cx="16" cy="16" r="4.3" fill="#0b2342"/><circle cx="27.1" cy="10.3" r="1.9" fill="#666"/></svg>';
  // step: 1 request, 2 options, 3 trip. links: { options: url }
  function chrome(step, links) {
    links = links || {};
    const hd = $('hd');
    const pill = (n, label, href) => {
      if (n === step) return '<span class="on" aria-current="step">' + label + '</span>';
      if (href) return '<a href="' + esc(href) + '">' + label + '</a>';
      return '<span class="off">' + label + '</span>';
    };
    if (hd) hd.innerHTML = '<div class="hd-in"><a class="mark" href="/">' + MARK + '<span>Orbit Assay</span></a>' +
      '<nav class="steps" aria-label="Steps">' + pill(1, 'Request', '/') + pill(2, 'Options', links.options) + pill(3, 'Trip', links.trip) + '</nav><span class="spacer"></span></div>';
    const ft = $('ft');
    if (ft) ft.innerHTML = '<div class="ft-in">Launches from Launch Library 2, weather from Open-Meteo, space weather from NOAA. Prices and slot layouts are estimates.</div>';
  }

  async function api(path, opts) {
    let res;
    try {
      res = await fetch(path, { method: (opts && opts.method) || 'GET', headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: opts && opts.body ? JSON.stringify(opts.body) : undefined });
    } catch (e) { throw new Error('The server could not be reached. Check your connection and try again.'); }
    let data = null;
    try { data = await res.json(); } catch (e) { data = null; }
    if (!res.ok) throw new Error((data && data.error) || 'The server answered with an error (' + res.status + ').');
    return data;
  }

  // ---------- form (index.html) ----------
  const EXAMPLE = {
    org: 'Northfield Alloys R&D', name: 'Dana Ito',
    title: 'Al-4.5Cu directional solidification in sustained microgravity',
    what: 'We cast Al-4.5Cu turbine bracket blanks. On the ground, buoyancy-driven convection in the mushy zone causes copper macrosegregation and porosity. We want to know whether solidifying the same alloy without convection gives a measurably finer, more uniform microstructure. The sample is an Al-4.5Cu rod, 8 mm diameter, in a boron nitride crucible inside a sealed stainless steel cartridge.',
    mass: 250, volume: 120, mg: 10, mg_unit: 'min', ret: 'yes', tmin: -20, tmax: 40,
    earliest: '2027-01-15', deadline: '2027-06-30', budget: 150000,
    // Limits the form does not ask for, taken from the example in CONTRACT.md so the engine does not have to guess them.
    limits: { materials: { hazard: 'encapsulated', radiation_limit_mgy: 50, max_g_load: 15 }, needs: { max_residual_g: 0.0001, max_time_to_lab_h: 72, vibration_limit_grms: 8 } },
  };
  let limits = null;
  const FIELDS = ['org', 'name', 'title', 'what', 'mass', 'volume', 'mg', 'mg_unit', 'tmin', 'tmax', 'earliest', 'deadline', 'budget'];
  const UNIT_S = { min: 60, h: 3600, d: 86400 };

  function fillForm(v) {
    FIELDS.forEach((k) => { if (v[k] != null && $('f_' + k)) $('f_' + k).value = v[k]; });
    limits = v.limits || null;
    if (v.ret) { const r = document.querySelector('input[name="ret"][value="' + v.ret + '"]'); if (r) r.checked = true; }
  }
  function readForm() {
    const v = {};
    FIELDS.forEach((k) => { v[k] = $('f_' + k).value.trim(); });
    const r = document.querySelector('input[name="ret"]:checked');
    v.ret = r ? r.value : '';
    if (limits && v.title === EXAMPLE.title) v.limits = limits;
    return v;
  }
  const num = (s) => (s === '' || s == null ? null : Number(s));
  function toPlanRequest(v) {
    const mg = num(v.mg);
    const out = {
      experiment: { title: v.title, context: v.what, process: v.limits ? 'directional solidification' : null, measurement: v.limits ? 'Primary dendrite arm spacing and macrosegregation versus ground reference' : null },
      materials: { description: v.what, mass_g: num(v.mass), volume_cm3: num(v.volume), temp_min_c: num(v.tmin), temp_max_c: num(v.tmax) },
      needs: {
        microgravity_min_s: mg == null ? null : Math.round(mg * (UNIT_S[v.mg_unit] || 60)),
        return_required: v.ret === 'yes' ? true : v.ret === 'no' ? false : null,
        budget_usd: num(v.budget), earliest_date: v.earliest || null, deadline_date: v.deadline || null, preferred_region: 'any',
      },
    };
    if (v.limits) { Object.assign(out.materials, v.limits.materials); Object.assign(out.needs, v.limits.needs); }
    return out;
  }
  function initForm() {
    let last = null;
    try { const s0 = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (s0 && s0.plan_id) last = 'match.html?plan=' + encodeURIComponent(s0.plan_id); } catch (e) { /* ignore */ }
    chrome(1, { options: last });
    try { const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null'); if (saved && saved.form) fillForm(saved.form); } catch (e) { /* ignore */ }
    $('fill').addEventListener('click', () => { fillForm(EXAMPLE); $('f_title').focus(); });
    // Voice input is not built yet: the button is there on purpose and does nothing.
    $('voice').addEventListener('click', (ev) => { ev.preventDefault(); });
    $('form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const v = readForm();
      const err = $('form-err');
      err.textContent = '';
      if (!$('form').reportValidity()) return;
      if (v.tmin !== '' && v.tmax !== '' && Number(v.tmin) > Number(v.tmax)) { err.textContent = 'The lowest temperature is above the highest one.'; $('f_tmin').focus(); return; }
      if (v.earliest && v.deadline && v.deadline < v.earliest) { err.textContent = 'The results date is before the earliest launch date.'; $('f_deadline').focus(); return; }
      sessionStorage.setItem(KEY, JSON.stringify({ form: v, body: toPlanRequest(v) }));
      location.href = 'match.html';
    });
  }

  window.OAC = { $, esc, api, chrome, KEY };
  document.addEventListener('DOMContentLoaded', () => {
    if ($('form')) initForm();
  });
})();
