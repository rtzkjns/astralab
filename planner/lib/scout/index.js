'use strict';
// Scout: builds lab and provider leads from OpenAlex, NIH RePORTER and NSF (12 h disk cache, samples offline)
// and the marketplace rides (Launch Library 2 6 h cache; Scout never triggers a new Launch Library call itself
// beyond the shared cached loader). Results are memoised per source fetch time.
const OA = require('./sources/openalex');
const NIH = require('./sources/nih');
const NSF = require('./sources/nsf');
const LD = require('./leads');
const PV = require('./providers');
const ST = require('./state');
const AI = require('./ai');
const R = require('../market/rides');

let memo = { key: null, value: null };
let building = null;

async function build({ force = false } = {}) {
  const [o, n, f, r] = await Promise.all([OA.getWorks(), NIH.getProjects(), NSF.getAwards(), R.loadRides()]);
  const raw = LD.collect({ works: o.works, projects: n.projects, awards: f.awards });
  const aiClasses = AI.cachedClasses(raw);
  const key = [o.source.fetched_at, o.source.sample, n.source.fetched_at, f.source.fetched_at, r.source.fetched_at, r.source.sample, Object.keys(aiClasses).length, new Date().toISOString().slice(0, 10)].join('|');
  if (!force && memo.key === key) return memo.value;
  const now = Date.now();
  const leads = raw.map((x) => LD.enrich(x, { rides: r.rides, now, aiClasses })).sort(LD.byScore);
  const providers = PV.buildProviders(r.rides, leads, now);
  const sources = [o.source, n.source, f.source, { id: r.source.id, name: r.source.name, url: r.source.url, fetched_at: r.source.fetched_at, sample: r.source.sample, note: 'Rides for matching: ' + (r.source.note || '') }];
  const updated_at = sources.map((s) => s.fetched_at).filter(Boolean).sort().pop() || null;
  memo = { key, value: { leads, providers, sources, updated_at, rides: r.rides } };
  AI.refreshClasses(raw, () => { memo.key = null; }); // background, only with a key and online
  return memo.value;
}

async function getAll() {
  if (!building) building = build().finally(() => { building = null; });
  return building;
}

const withState = (l) => ST.apply(l);

async function listLabs(sp) {
  const all = await getAll();
  const cls = sp.get('class'), platform = sp.get('platform'), q = String(sp.get('q') || '').trim().toLowerCase().slice(0, 100);
  const minScore = sp.get('min_score') ? Number(sp.get('min_score')) : 0;
  let limit = 50;
  if (sp.get('limit')) { limit = Number(sp.get('limit')); if (!Number.isInteger(limit) || limit < 1 || limit > 500) return { error: 'limit must be a whole number between 1 and 500.' }; }
  if (cls && !require('./classify').CLASSES.includes(cls)) return { error: `class must be one of ${require('./classify').CLASSES.join(', ')}.` };
  if (platform && !require('./classify').PLATFORMS.includes(platform)) return { error: `platform must be one of ${require('./classify').PLATFORMS.join(', ')}.` };
  if (!Number.isFinite(minScore) || minScore < 0 || minScore > 100) return { error: 'min_score must be a number between 0 and 100.' };
  const status = sp.get('status');
  if (status && !ST.STATUSES.includes(status)) return { error: `status must be one of ${ST.STATUSES.join(', ')}.` };
  const hits = all.leads.map(withState).filter((l) => (!cls || l.experiment_class === cls) && (!platform || l.fit.platform === platform) && l.score >= minScore
    && (!status || l.status === status)
    && (!q || `${l.name} ${l.institution} ${l.summary} ${l.evidence.map((e) => e.title).join(' ')}`.toLowerCase().includes(q)));
  return { value: { updated_at: all.updated_at, sources: all.sources, total: hits.length, leads: hits.slice(0, limit),
    note: 'Public professional information only. Scores are deterministic (score_parts); prices are estimates from the engine catalog; outreach is an AI draft a person approves and sends.' } };
}

async function labDetail(id) {
  const all = await getAll();
  const lead = all.leads.find((l) => l.id === id);
  if (!lead) return null;
  const out = withState(lead);
  if (!out.outreach.edited) out.outreach = await AI.polishOutreach(out);
  return { lead: out, plan_request: LD.planRequestFor(out), sources: all.sources };
}

async function forRide(rideId) {
  const all = await getAll();
  const ride = all.rides.find((r) => r.id === rideId || r.ll2_id === rideId);
  if (!ride) return null;
  const C = require('./classify');
  const now = Date.now();
  const scored = [];
  for (const l of all.leads) {
    const dest = C.PLATFORM_DEST[l.fit.platform];
    if (!ride.bookable || dest !== ride.destination.kind) continue;
    if (l.needs.return_required && !ride.returns) continue;
    const day = String(ride.net).slice(0, 10);
    const beforeDeadline = !l.needs.likely_deadline || day <= l.needs.likely_deadline;
    // re-fit this lead on this ride: estimate and fit points for this one slot
    const stay = require('../market/labs').labById(l.fit.stay_id);
    const est = LD.estimate(l.fit.platform, stay, ride, l.experiment_class, l.needs.return_required);
    const sc = LD.scoreLead({ signals: l.signals, fitInfo: { platform: l.fit.platform, ride, before_deadline: beforeDeadline }, cls: l.experiment_class }, now);
    const lead = withState({ ...l, score: sc.score, score_parts: sc.score_parts,
      fit: { ...l.fit, ride: LD.rideSummary(ride), before_deadline: beforeDeadline, ...est, why: [`Fits this ride: ${ride.destination.label}${ride.returns ? ', returns' : ''}, NET ${day}${beforeDeadline ? ', before the likely deadline' : ', after the likely deadline'}`, ...l.fit.why.slice(0, 3)] } });
    scored.push(lead);
  }
  scored.sort(LD.byScore);
  return { ride: LD.rideSummary(ride), total: scored.length, leads: scored.slice(0, 25),
    note: ride.bookable ? 'Labs whose needs fit this ride (destination, return, dates), ranked by score.' : 'This launch has no experiment slots in this demo.' };
}

async function providers() {
  const all = await getAll();
  return { updated_at: all.updated_at, sources: all.sources, leads: all.providers.map(withState),
    note: 'Launch providers come from real upcoming launches; hosts are a curated list of public names and websites. None are partners. Demand is the lab leads Scout holds; values are estimates.' };
}

async function summary() {
  const all = await getAll();
  const leads = all.leads.map(withState), provs = all.providers.map(withState);
  const count = (arr, f) => arr.reduce((a, x) => { const k = f(x); a[k] = (a[k] || 0) + 1; return a; }, {});
  const pipeline = Object.fromEntries(ST.STATUSES.map((s) => [s, 0]));
  for (const l of [...leads, ...provs]) pipeline[l.status] = (pipeline[l.status] || 0) + 1;
  return {
    updated_at: all.updated_at, sources: all.sources,
    labs_found: leads.length, with_active_funding: leads.filter((l) => l.signals.funding_usd > 0).length,
    total_active_funding_usd: leads.reduce((a, l) => a + l.signals.funding_usd, 0),
    est_pipeline_value_usd: leads.reduce((a, l) => a + l.fit.est_total_usd, 0),
    matched_to_ride: leads.filter((l) => l.fit.ride).length,
    by_class: count(leads, (l) => l.experiment_class), by_platform: count(leads, (l) => l.fit.platform),
    providers: provs.length, providers_by_type: count(provs, (p) => p.type),
    pipeline, top: leads.slice(0, 5).map((l) => ({ id: l.id, name: l.name, institution: l.institution, score: l.score, experiment_class: l.experiment_class })),
    note: 'Funding is the sum of active NIH and NSF awards found; pipeline value sums estimated trip totals (estimates).',
  };
}

async function findLead(id) {
  const all = await getAll();
  return all.leads.find((l) => l.id === id) || all.providers.find((p) => p.id === id) || null;
}

module.exports = { build, getAll, listLabs, labDetail, forRide, providers, summary, findLead };
