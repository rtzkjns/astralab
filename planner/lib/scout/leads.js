'use strict';
// Lab leads: normalise OpenAlex works, NIH projects and NSF awards into labs (name + institution), dedupe,
// classify, work out needs, fit a platform, stay and the next real ride, estimate the total from catalog constants,
// score deterministically (score_parts) and draft an outreach offer that a person approves.
const crypto = require('node:crypto');
const C = require('./classify');
const { rebuildAbstract } = require('./sources/openalex');
const { projectUrl } = require('./sources/nih');
const { awardUrl } = require('./sources/nsf');
const { scrubEmails } = require('./sources/http');
const L = require('../market/labs');
const R = require('../market/rides');
const { FEE_RATE } = require('../market/matches');
const { round1k, DAY_MS } = require('../market/util');

const clean = (v, max = 400) => scrubEmails(String(v ?? '')).replace(/<[^>]*>/g, ' ').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const hash = (s) => crypto.createHash('sha1').update(s).digest('hex').slice(0, 10);

/** Title-cases strings that arrive in all caps (NIH organisation names); leaves mixed case alone. */
function tidyCase(s) {
  s = clean(s, 200);
  if (!s || s !== s.toUpperCase()) return s;
  const small = new Set(['of', 'and', 'the', 'at', 'for', 'in', 'de', 'la']);
  return s.toLowerCase().replace(/[a-z][a-z']*/g, (w, i) => (i > 0 && small.has(w) ? w : w[0].toUpperCase() + w.slice(1))).replace(/\bLlc\b/g, 'LLC').replace(/\bSuny\b/g, 'SUNY').replace(/'S\b/g, "'s");
}

const COUNTRY = { 'UNITED STATES': 'US', USA: 'US', CANADA: 'CA', 'UNITED KINGDOM': 'GB', GERMANY: 'DE', FRANCE: 'FR', JAPAN: 'JP' };
function isoDate(s) {
  if (!s) return null;
  const m = String(s).match(/^(\d{2})\/(\d{2})\/(\d{4})$/); // NSF MM/DD/YYYY
  if (m) return `${m[3]}-${m[1]}-${m[2]}`;
  const d = String(s).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null;
}

function nameKey(name) {
  const parts = clean(name, 120).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z\s-]/g, ' ').split(/\s+/).filter(Boolean);
  if (!parts.length) return '';
  return `${parts[parts.length - 1]}_${parts[0][0]}`;
}
function instKey(inst) {
  const stop = new Set(['the', 'of', 'and', 'at', 'university', 'inc', 'llc', 'school', 'medicine', 'medical', 'college', 'institute', 'center', 'centre', 'for', 'de']);
  const toks = clean(inst, 200).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((t) => t && !stop.has(t));
  return toks.slice(0, 2).join('_') || 'unknown';
}

// ---------- per-source records: { name, institution, country, evidence, text, signals } ----------

function fromWork(w) {
  const auths = w.authorships || [];
  if (!auths.length) return null;
  const corr = auths.filter((a) => a.is_corresponding);
  const head = corr.length ? corr[corr.length - 1] : (auths.find((a) => a.author_position === 'last') || auths[auths.length - 1]);
  const name = clean(head.author?.display_name, 120);
  const inst = head.institutions?.[0];
  if (!name || !inst?.display_name) return null;
  const abstract = rebuildAbstract(w.abstract_inverted_index);
  const title = clean(w.title, 300);
  const text = `${title} ${abstract}`;
  if (!C.isRelevant(text)) return null;
  return {
    name, institution: clean(inst.display_name, 200), country: inst.country_code || null,
    text, title, abstract,
    evidence: { type: 'paper', source: 'OpenAlex', title, date: isoDate(w.publication_date), amount_usd: null,
      url: w.doi || w.primary_location?.landing_page_url || w.id, venue: clean(w.primary_location?.source?.display_name, 160) || null, cited_by: w.cited_by_count || 0, query: w.query || null },
  };
}

function fromProject(p) {
  const pi = p.contact_pi;
  if (!pi) return null;
  const name = clean([pi.first_name, pi.middle_name, pi.last_name].filter(Boolean).join(' ') || pi.full_name, 120);
  const org = p.organization || {};
  if (!name || !org.org_name) return null;
  const title = tidyCase(p.project_title) || clean(p.project_title, 300);
  const text = `${title} ${p.abstract_text || ''}`;
  if (!C.isRelevant(text)) return null;
  return {
    name: tidyCase(name), institution: tidyCase(org.org_name), country: COUNTRY[String(org.org_country || '').toUpperCase()] || null,
    text, title, abstract: clean(p.abstract_text, 4000),
    evidence: { type: 'grant', source: 'NIH RePORTER', title, date: isoDate(p.project_start_date), end_date: isoDate(p.project_end_date),
      amount_usd: Number(p.award_amount) || null, url: projectUrl(p.appl_id), agency: p.agency ? `NIH ${p.agency}` : 'NIH', fiscal_year: Number(p.fiscal_year) || null },
  };
}

function fromAward(a) {
  const name = clean(`${a.piFirstName || ''} ${a.piLastName || ''}`, 120);
  if (!name || !a.awardeeName) return null;
  const title = clean(a.title, 300);
  const text = `${title} ${a.abstractText || ''}`;
  if (!C.isRelevant(text)) return null;
  return {
    name: tidyCase(name), institution: tidyCase(a.awardeeName), country: 'US',
    text, title, abstract: clean(a.abstractText, 4000), iss_award: /^ISS:/i.test(title),
    evidence: { type: 'award', source: 'NSF', title, date: isoDate(a.startDate), end_date: isoDate(a.expDate),
      amount_usd: Number(a.fundsObligatedAmt) || null, url: awardUrl(a.id), nsf_casis: /^ISS:/i.test(title) },
  };
}

/** Normalises all three sources and merges records of the same lab (name + institution). */
function collect({ works = [], projects = [], awards = [] }) {
  const recs = [...works.map(fromWork), ...projects.map(fromProject), ...awards.map(fromAward)].filter(Boolean);
  const byKey = new Map();
  const seenEvidence = new Set();
  for (const r of recs) {
    const key = `${nameKey(r.name)}|${instKey(r.institution)}`;
    if (!byKey.has(key)) byKey.set(key, { key, id: `lab_${hash(key)}`, name: r.name, institution: r.institution, country: r.country, evidence: [], texts: [], iss_award: false });
    const lab = byKey.get(key);
    const ek = `${key}|${r.evidence.url}`;
    if (seenEvidence.has(ek)) continue; // the same paper found by two searches
    seenEvidence.add(ek);
    lab.evidence.push(r.evidence);
    lab.texts.push({ title: r.title, text: r.text, type: r.evidence.type });
    if (r.iss_award) lab.iss_award = true;
    if (!lab.country && r.country) lab.country = r.country;
    if (r.name.length > lab.name.length && r.name.split(' ').length <= 4) lab.name = r.name; // keep the fullest published form
  }
  return [...byKey.values()];
}

// ---------- enrich: classify, needs, fit, estimate, score, why, outreach ----------

const UNIT_KG = { locker: 5, 'powered-locker': 5, 'cold-4': 2, 'cold-80': 2, '1u-box': 1 }; // same masses as lib/market/rides.js unit definitions
const PREFERRED_UNIT = { 'cell-biology': 'cold-4', 'tissue-chips': 'powered-locker', crystallization: '1u-box' };

function rideSummary(r) {
  if (!r) return null;
  return { id: r.id, mission: r.mission, provider: { name: r.provider.name, country: r.provider.country }, vehicle: r.vehicle, net: r.net, net_precision: r.net_precision,
    pad: { site: r.pad.site, city: r.pad.city }, destination: r.destination, returns: r.returns, slots_left: r.slots_left, from_price_usd: r.from_price_usd, tags: r.tags };
}

function mainUnitHandover(r) { const u = r.units.find((x) => x.available > 0) || r.units[0]; return u ? u.handover_days_before : 30; }

/** Next real ride for a platform: bookable, right destination, returns when needed, open slots, handover still ahead. */
function nextRide(rides, platform, returnRequired, deadline, now) {
  const dest = C.PLATFORM_DEST[platform];
  if (!dest) return { ride: null, before_deadline: null };
  const cands = rides.filter((r) => r.bookable && r.destination.kind === dest && (!returnRequired || r.returns) && r.slots_left > 0
    && Date.parse(r.net) - mainUnitHandover(r) * DAY_MS > now);
  const before = deadline ? cands.find((r) => r.net.slice(0, 10) <= deadline) : null;
  const ride = before || cands[0] || null;
  return { ride, before_deadline: ride ? (deadline ? ride.net.slice(0, 10) <= deadline : true) : null };
}

/** Estimated total from the engine's catalog constants (same rules as the marketplace fare). */
function estimate(platform, stay, ride, cls, returnRequired) {
  let rideUsd = 0, stayUsd = stay ? stay.price.usd : 0, returnUsd = 0, unit = null, basis;
  if (platform === 'iss') {
    const pref = PREFERRED_UNIT[cls] || 'locker';
    unit = ride ? (ride.units.find((u) => u.type === pref && u.available > 0) || ride.units.find((u) => u.available > 0)) : null;
    const kg = UNIT_KG[unit ? unit.type : pref] || 5;
    rideUsd = unit ? unit.price_usd : round1k(kg * R.UPMASS_USD_PER_KG);
    if (returnRequired && (!ride || ride.returns)) returnUsd = round1k(kg * R.DOWNMASS_USD_PER_KG);
    basis = `Ride: ${unit ? `one ${unit.label} at the ride's unit price` : `about ${kg} kg at the catalog upmass rate`}. Stay: ${stay.name} (${stay.price.unit}). ${returnUsd ? `Return: about ${kg} kg at the catalog downmass rate. ` : ''}`;
  } else if (platform === 'orbital-return') {
    unit = ride ? ride.units.find((u) => u.type === 'capsule-slot' && u.available > 0) : null;
    rideUsd = unit ? unit.price_usd : round1k(2 * R.RIDESHARE_USD_PER_KG);
    basis = `Ride: one return-capsule slot at the catalog rideshare rate. Stay and return: the capsule operator estimate. `;
  } else if (platform === 'suborbital') {
    unit = ride ? ride.units.find((u) => u.available > 0) : null;
    rideUsd = unit ? unit.price_usd : stayUsd; stayUsd = 0;
    basis = 'Ride: the catalog suborbital locker estimate; the capsule lands on site. ';
  } else {
    basis = `Stay: the catalog campaign estimate for ${stay.name}; the flight or drop is part of the campaign. `;
  }
  const sub = rideUsd + stayUsd + returnUsd;
  const fee = round1k(sub * FEE_RATE);
  return { est_total_usd: sub + fee, est_parts: { ride_usd: rideUsd, stay_usd: stayUsd, return_usd: returnUsd, fee_usd: fee, unit: unit ? unit.label : null },
    est_basis: `${basis}Platform fee 12%. Estimate from the engine's catalog constants, not a quote.`, estimate: true };
}

function money(usd) {
  if (!Number.isFinite(usd)) return '';
  if (usd >= 1e6) return `$${(usd / 1e6).toFixed(usd >= 1e7 ? 0 : 1).replace(/\.0$/, '')}M`;
  if (usd >= 1e3) return `$${Math.round(usd / 1e3)}k`;
  return `$${Math.round(usd)}`;
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthYear = (d) => (d ? `${MON[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}` : '');
const dayDate = (d) => (d ? `${MON[Number(d.slice(5, 7)) - 1]} ${Number(d.slice(8, 10))}, ${d.slice(0, 4)}` : '');

const SCORE_WEIGHTS = { intent: 35, funding: 25, recency: 15, fit: 25 };

/** Deterministic score. Returns { score, score_parts }. */
function scoreLead({ signals, fitInfo, cls }, now) {
  const intent = Math.min(SCORE_WEIGHTS.intent, (signals.uses_simulated_microgravity ? 15 : 0) + (signals.spaceflight_mention ? 10 : 0) + (signals.flew_before || signals.iss_award ? 10 : 0));
  const f = signals.funding_usd || 0;
  const funding = f > 0 ? Math.round(SCORE_WEIGHTS.funding * Math.max(0, Math.min(1, Math.log10(f / 25000) / Math.log10(5e6 / 25000)))) : 0;
  const t = Date.parse(signals.latest || '');
  const months = Number.isFinite(t) ? (now - t) / (30.44 * DAY_MS) : 99;
  const recency = Math.round(SCORE_WEIGHTS.recency * Math.max(0, Math.min(1, 1 - (months - 6) / 30)));
  let fit;
  if (!C.PLATFORM_DEST[fitInfo.platform]) fit = 18; // on-demand campaigns: always feasible, no launch needed
  else if (fitInfo.ride) fit = fitInfo.before_deadline ? 25 : 12;
  else fit = 6;
  if (cls === 'other') fit = Math.max(0, fit - 6);
  const score_parts = { intent, funding, recency, fit };
  return { score: intent + funding + recency + fit, score_parts };
}

const CLASS_LABEL = { 'tissue-chips': 'tissue chip', 'cell-biology': 'cell biology', fluids: 'fluid physics', materials: 'materials', crystallization: 'crystallization', combustion: 'combustion', physics: 'physics', other: 'microgravity' };

function evidenceRef(e) {
  if (e.type === 'paper') return `${e.date ? e.date.slice(0, 4) + ' ' : ''}paper "${e.title}"${e.venue ? ` (${e.venue})` : ''}`;
  if (e.type === 'grant') return `NIH project "${e.title}"`;
  return `NSF award "${e.title}"`;
}

function draftOutreach(lead, stay) {
  const e = lead.evidence[0];
  const last = lead.name.split(' ').filter(Boolean).pop();
  const ride = lead.fit.ride;
  const ret = lead.needs.return_required;
  const topic = CLASS_LABEL[lead.experiment_class];
  const subject = ride
    ? `A ${stay.name} slot on ${ride.mission} for your ${topic} work`
    : `A ${stay.name} campaign for your ${topic} work`;
  const where = ride
    ? `${stay.name} on ${ride.mission} (${ride.provider.name}, launch no earlier than ${dayDate(ride.net.slice(0, 10))})`
    : `${stay.name} (campaigns on demand, no launch needed)`;
  const body = [
    `Dear Dr. ${last},`,
    '',
    `I came across your ${evidenceRef(e)}. It looks like the work needs ${lead.needs.microgravity} of microgravity${ret ? ' with the samples back in your lab' : ''}.`,
    '',
    `Orbit Assay is a marketplace for space experiments. Our planner matched your work to ${where}. The estimated total, with ride, stay${ret && lead.fit.est_parts.return_usd ? ', return' : ''} and our 12% fee, is about ${money(lead.fit.est_total_usd)}. That is an estimate from our catalog constants, not a quote.`,
    '',
    `If it helps, this link opens a request prefilled from your published work, which you can edit or discard: ${lead.outreach_invite}`,
    '',
    'If this is not relevant, no reply is needed and we will not follow up.',
    '',
    'Best regards,',
    '[Your name], Orbit Assay',
  ].join('\n');
  return { subject: clean(subject, 200), body, label: 'AI draft', invite_url: lead.outreach_invite, generated_by: 'template' };
}

function whyBullets(lead, stay, sig) {
  const why = [];
  const paper = lead.evidence.find((e) => e.type === 'paper');
  const grant = lead.evidence.find((e) => e.type !== 'paper' && e.amount_usd);
  const casis = lead.evidence.find((e) => e.nsf_casis);
  if (casis) why.push(`Earlier NSF-CASIS space station award: "${casis.title}" (NSF, ${monthYear(casis.date)})`);
  else if (sig.uses_simulated_microgravity) {
    const e = lead.evidence.find((x) => x.type === 'paper') || lead.evidence[0];
    why.push(`Already simulates microgravity on the ground: "${e.title}" (${e.source}, ${monthYear(e.date)})`);
  } else if (sig.spaceflight_mention) why.push(`Spaceflight research: "${lead.evidence[0].title}" (${lead.evidence[0].source}, ${monthYear(lead.evidence[0].date)})`);
  else why.push(`Microgravity research: "${lead.evidence[0].title}" (${lead.evidence[0].source}, ${monthYear(lead.evidence[0].date)})`);
  if (sig.funding_usd > 0 && grant) why.push(`Active funding ${money(sig.funding_usd)}: ${grant.source} ${grant.type} through ${monthYear(grant.end_date) || 'an open end date'}`);
  else why.push(`${sig.papers} paper${sig.papers === 1 ? '' : 's'} since 2025 and no active NIH or NSF grant found${paper ? '' : ''}`);
  why.push(`Needs ${lead.needs.microgravity} of microgravity${lead.needs.temperature ? `, ${lead.needs.temperature}` : ''}${lead.needs.return_required ? ' and sample return' : ''}: fits ${stay.name}`);
  const r = lead.fit.ride;
  if (r) why.push(`Next ride with open slots${lead.fit.before_deadline ? ' before the likely deadline' : ''}: ${r.mission} (${r.provider.name}), NET ${r.net.slice(0, 10)}, ${r.slots_left} slots; estimated total ${money(lead.fit.est_total_usd)}`);
  else if (!C.PLATFORM_DEST[lead.fit.platform]) why.push(`${stay.name} runs on demand: no launch needed; estimated total ${money(lead.fit.est_total_usd)}`);
  else why.push(`No ride with open slots in the current schedule; estimated total ${money(lead.fit.est_total_usd)} on the next one`);
  return why;
}

/**
 * Builds full leads from merged records. ctx: { rides, now, aiClasses? (id -> { experiment_class }) }.
 */
function enrich(raw, ctx) {
  const now = ctx.now ?? Date.now();
  const today = new Date(now).toISOString().slice(0, 10);
  const ev = raw.evidence.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (b.amount_usd || 0) - (a.amount_usd || 0));
  // lead text: grants and awards first (they describe the planned work), then papers
  const texts = raw.texts.slice().sort((a, b) => (a.type === 'paper') - (b.type === 'paper'));
  const allText = texts.map((t) => t.text).join(' ').slice(0, 12000);
  const allTitles = texts.map((t) => t.title).join(' ');
  const rule = C.classify(allTitles, allText);
  const ai = ctx.aiClasses && ctx.aiClasses[raw.id];
  const cls = ai && C.CLASSES.includes(ai.experiment_class) ? ai.experiment_class : rule.experiment_class;
  const sigText = C.signalsFromText(allText);
  const active = ev.filter((e) => e.type !== 'paper' && e.amount_usd && (!e.end_date || e.end_date >= today));
  const signals = {
    uses_simulated_microgravity: sigText.uses_simulated_microgravity,
    spaceflight_mention: sigText.spaceflight_mention,
    flew_before: sigText.flew_before || raw.iss_award,
    iss_award: raw.iss_award,
    funding_usd: active.reduce((a, e) => a + e.amount_usd, 0),
    latest: ev.map((e) => e.date).filter(Boolean).sort().pop() || null,
    papers: ev.filter((e) => e.type === 'paper').length,
    grants: ev.filter((e) => e.type !== 'paper').length,
  };
  const nf = C.needsFor(cls, allText);
  const ends = ev.map((e) => e.end_date).filter((d) => d && d >= today).sort();
  let deadline = ends.length ? ends[ends.length - 1] : (signals.latest ? new Date(Date.parse(signals.latest) + 548 * DAY_MS).toISOString().slice(0, 10) : null);
  if (deadline && deadline < new Date(now + 30 * DAY_MS).toISOString().slice(0, 10)) deadline = null; // too close or past: assume none
  const stay = L.labById(nf.stay_id);
  const nr = nextRide(ctx.rides, nf.platform, nf.needs.return_required, deadline, now);
  const est = estimate(nf.platform, stay, nr.ride, cls, nf.needs.return_required);
  const lead = {
    id: raw.id, kind: 'lab', name: raw.name, institution: raw.institution, country: raw.country || null,
    experiment_class: cls, class_basis: ai ? `OpenAI (${ai.model || 'model'}) on the title and abstract` : 'rules on the title and abstract',
    summary: clean(ev.find((e) => e.type !== 'paper')?.title || ev[0].title, 200),
    evidence: ev.slice(0, 6),
    signals,
    needs: { ...nf.needs, microgravity_min_s: nf.microgravity_min_s, likely_deadline: deadline, deadline_basis: ends.length ? 'end of the active grant' : deadline ? 'about 18 months after the latest publication (assumption)' : 'none assumed: no active grant and no recent publication' },
    fit: { platform: nf.platform, stay_id: nf.stay_id, stay_name: stay.name, ride: rideSummary(nr.ride), before_deadline: nr.before_deadline, ...est, why: [] },
    score: 0, score_parts: null, outreach: null, status: 'new',
    outreach_invite: `/app/?invite=${raw.id}`,
  };
  Object.assign(lead, scoreLead({ signals, fitInfo: { platform: nf.platform, ride: nr.ride, before_deadline: nr.before_deadline }, cls }, now));
  lead.fit.why = whyBullets(lead, stay, signals);
  lead.outreach = draftOutreach(lead, stay);
  delete lead.outreach_invite;
  return lead;
}

const byScore = (a, b) => b.score - a.score || String(b.signals.latest || '').localeCompare(String(a.signals.latest || '')) || a.id.localeCompare(b.id);

/** Prefilled PlanRequest (CONTRACT.md) from a lead: the lab confirms or edits every field. */
const PROCESS = { 'tissue-chips': 'tissue chip culture', 'cell-biology': 'cell culture', fluids: 'two-phase flow observation', materials: 'directional solidification', crystallization: 'crystal growth', combustion: 'combustion test', physics: 'physics measurement', other: 'microgravity exposure' };
const MATERIAL = { 'tissue-chips': 'Organ chips with living human cells in a sealed, powered culture unit', 'cell-biology': 'Cell cultures in sealed culture chambers', fluids: 'Working fluid in a sealed test cell', materials: 'Sample material in a sealed processing cartridge', crystallization: 'Protein or crystal solutions in sealed crystallization plates', combustion: 'Fuel samples in a sealed combustion chamber', physics: 'Experiment hardware in a sealed enclosure', other: 'Samples in a sealed container' };
function planRequestFor(lead) {
  const e = lead.evidence[0];
  return {
    experiment: {
      title: clean(lead.summary, 200),
      context: clean(`${lead.name} (${lead.institution}). Based on the ${e.source} ${e.type} "${e.title}". Needs ${lead.needs.microgravity} of microgravity${lead.needs.return_required ? ' with sample return' : ''}. Prefilled by Orbit Assay Scout from public research; please confirm or edit.`, 4000),
      process: PROCESS[lead.experiment_class], measurement: `Compare flight samples with ground controls from the ${CLASS_LABEL[lead.experiment_class]} work`,
    },
    materials: { description: MATERIAL[lead.experiment_class], hazard: 'encapsulated' },
    needs: { microgravity_min_s: lead.needs.microgravity_min_s, return_required: lead.needs.return_required, deadline_date: lead.needs.likely_deadline || null, preferred_region: 'any',
      notes: clean(`Temperature: ${lead.needs.temperature}. Suggested stay: ${lead.fit.stay_name}.`, 2000) },
    prefill: { lead_id: lead.id, basis: 'Scout rules on the lab\'s public abstract; every field is a suggestion the lab confirms or edits.' },
  };
}

module.exports = { collect, enrich, byScore, scoreLead, planRequestFor, rideSummary, nextRide, estimate, money, nameKey, instKey, fromWork, fromProject, fromAward, tidyCase, SCORE_WEIGHTS, CLASS_LABEL, clean };
