/* Orbit Assay marketplace: For providers (host.html).
   GET /api/host?provider=, KPIs, manifest with fill per unit type, incoming requests
   with Accept / Decline via POST /api/bookings/:id/action. */
(function () {
  'use strict';
  const esc = OA.esc;
  const fmt = OA.fmt;
  const $ = (id) => document.getElementById(id);
  let state = null;

  function kpis(d) {
    const rides = d.rides || [];
    let cap = 0; let booked = 0;
    rides.forEach((r) => (r.units || []).forEach((u) => { cap += u.capacity || 0; booked += (u.capacity || 0) - (u.available || 0); }));
    const units = rides.reduce((a, r) => a + (r.booked_units != null ? r.booked_units : 0), 0) || booked;
    const fill = cap ? Math.round(100 * booked / cap) : 0;
    const k = (label, val, note) => '<div class="kpi card"><span class="caps">' + esc(label) + '</span><b class="num">' + esc(val) + '</b>' + (note ? '<span class="note">' + esc(note) + '</span>' : '') + '</div>';
    $('kpis').innerHTML = k('Rides listed', rides.length, 'real launches') + k('Units booked', units, 'of ' + cap + ' listed') +
      k('Fill', fill + '%', 'across all rides') + k('Earnings, estimate', fmt.money(d.earnings_usd || 0), 'confirmed requests');
  }

  function manifest(d) {
    const rides = d.rides || [];
    if (!rides.length) { $('manifest').innerHTML = '<div class="empty"><b>No rides with experiment capacity.</b> This provider has no bookable launches in the schedule.</div>'; return; }
    $('manifest').innerHTML = rides.map((r) => {
      const units = (r.units || []).filter((u) => u.capacity > 0);
      const bars = units.map((u) => {
        const used = u.capacity - (u.available || 0);
        const pct = Math.round(100 * used / u.capacity);
        return '<div class="fillrow"><span class="fill-label">' + esc(u.label || u.type) + '</span><span class="fill-bar" role="img" aria-label="' + esc(used + ' of ' + u.capacity + ' booked') + '"><i style="width:' + pct + '%"></i></span>' +
          '<span class="fill-num num">' + esc(used) + ' / ' + esc(u.capacity) + '</span><span class="fill-price num">' + esc(fmt.money(u.price_usd)) + '</span></div>';
      }).join('');
      return '<div class="manifest-item">' + OA.render.rideRow(r, { slots: true }) +
        '<div class="card fills">' + (bars || '<p class="muted">No units listed on this ride.</p>') +
        '<p class="note">Fill ' + esc(Math.round((r.fill || 0) * 100)) + '% · capacity and prices are illustrative</p></div></div>';
    }).join('');
  }

  function requestRow(b) {
    const m = b.match || {};
    const u = m.units || {};
    const ride = m.ride ? m.ride.mission : (m.launch && m.launch.mission) || 'Estimated launch';
    const open = b.status === 'requested';
    return '<div class="card req-row" data-id="' + esc(b.id) + '">' +
      '<div class="rq-main"><div class="rq-top"><b>' + esc((b.lab && b.lab.name) || 'Lab') + '</b>' + FLOW.statusPill(b) + '</div>' +
        '<div class="rq-exp">' + esc((b.experiment && b.experiment.title) || '') + '</div>' +
        '<div class="rq-meta">' + esc([ride, m.stay && m.stay.name, (u.count || 1) + ' × ' + (u.label || u.type || 'unit'), 'sent ' + fmt.date(b.created_at)].filter(Boolean).join(' · ')) + '</div></div>' +
      '<div class="rq-fare"><b class="num">' + esc(fmt.money(m.fare && m.fare.total_usd)) + '</b><span class="note">fare, estimate</span></div>' +
      '<div class="rq-act">' + (open ? '<button class="btn btn-primary btn-sm" type="button" data-act="accept">Accept</button><button class="btn btn-ghost btn-sm" type="button" data-act="decline">Decline</button>'
        : '<a class="btn btn-ghost btn-sm" href="booking.html?id=' + encodeURIComponent(b.id) + '">View trip</a>') + '</div>' +
      '<p class="rq-msg" role="status" aria-live="polite"></p></div>';
  }
  function bindRequests() {
    $('requests').querySelectorAll('.req-row').forEach((row) => {
      row.querySelectorAll('[data-act]').forEach((btn) => {
        btn.onclick = async () => {
          row.querySelectorAll('button').forEach((x) => { x.disabled = true; });
          try {
            const nb = await FLOW.api('/api/bookings/' + encodeURIComponent(row.dataset.id) + '/action', { method: 'POST', body: { action: btn.dataset.act } });
            const i = state.requests.findIndex((x) => x.id === nb.id);
            if (i >= 0) state.requests[i] = nb;
            const tmp = document.createElement('div'); tmp.innerHTML = requestRow(nb);
            const fresh = tmp.firstElementChild; row.replaceWith(fresh);
            fresh.querySelector('.rq-msg').textContent = btn.dataset.act === 'accept' ? 'Accepted. The lab sees the trip as confirmed.' : 'Declined. The lab is told to pick another trip.';
            fresh.classList.add('is-flash');
            bindRequests();
            FLOW.api('/api/host?provider=' + encodeURIComponent(state.provider || '')).then((d) => { state.earnings_usd = d.earnings_usd; state.rides = d.rides; kpis(state); manifest(state); }).catch(() => {});
          } catch (e) {
            row.querySelector('.rq-msg').textContent = e.message;
            row.querySelectorAll('button').forEach((x) => { x.disabled = false; });
          }
        };
      });
    });
  }
  function requests(d) {
    const list = d.requests || [];
    $('requests').innerHTML = list.length ? list.map(requestRow).join('') :
      '<div class="empty"><b>No requests for ' + esc(d.provider || 'this provider') + ' yet.</b> When a lab books a trip on one of these launches it shows up here. <a href="request.html?demo=1">Send a demo request</a></div>';
    bindRequests();
  }

  async function load(provider) {
    $('kpis').innerHTML = '<div class="kpi card skeleton"></div><div class="kpi card skeleton"></div><div class="kpi card skeleton"></div><div class="kpi card skeleton"></div>';
    $('manifest').innerHTML = '<div class="ride-row skeleton"></div>';
    $('requests').innerHTML = '<div class="ride-row skeleton"></div>';
    try {
      const d = await FLOW.api('/api/host' + (provider ? '?provider=' + encodeURIComponent(provider) : ''));
      state = d;
      const sel = $('prov');
      sel.innerHTML = (d.providers || []).map((p) => '<option' + (p === d.provider ? ' selected' : '') + '>' + esc(p) + '</option>').join('');
      if (d.note) $('host-note').innerHTML = '<p class="note">' + esc(d.note) + '</p><p class="note">Launches are real (Launch Library 2). Providers shown are not partners.</p>';
      kpis(d); requests(d); manifest(d);
      const open = (d.rides || []).find((r) => (r.units || []).some((x) => (x.available || 0) > 0)) || (d.rides || [])[0];
      const sc = $('host-scout');
      if (sc) sc.href = 'scout.html?tab=ride' + (open && open.id ? '&ride=' + encodeURIComponent(open.id) : '');
      const u = new URL(location.href); u.searchParams.set('provider', d.provider || ''); history.replaceState(null, '', u);
    } catch (e) {
      $('kpis').innerHTML = '';
      $('manifest').innerHTML = '';
      $('requests').innerHTML = '<div class="error"><b>Could not load provider data.</b> ' + esc(e.message) + ' <button class="btn btn-sm btn-ghost" type="button" id="h-retry">Try again</button></div>';
      $('h-retry').onclick = () => load(provider);
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    OA.mountChrome({ active: 'host' });
    $('prov').addEventListener('change', (e) => load(e.target.value));
    const p = OA.qs('provider');
    if (p) { load(p); return; }
    // No provider chosen: open the one with the newest open request, so the demo lands on it.
    FLOW.api('/api/bookings').then((d) => {
      const all = ((d && d.bookings) || []).filter((b) => b.host && b.host.name);
      const open = all.find((b) => b.status === 'requested') || all[0];
      load(open ? open.host.name : null);
    }).catch(() => load(null));
  });
})();
