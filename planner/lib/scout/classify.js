'use strict';
// Rule-based classification of a lab's research (title + abstract) into an experiment class, its needs and a platform.
// Deterministic. lib/scout/ai.js may refine the class with OpenAI (strict JSON schema) when a key is set.

const CLASSES = ['tissue-chips', 'cell-biology', 'fluids', 'materials', 'crystallization', 'combustion', 'physics', 'other'];

// [class, regex, weight]; title matches count double.
const RULES = [
  ['tissue-chips', /\b(organ[- ]on[- ]a?[- ]?chips?|organ chips?|tissue chips?|microphysiological|organoids?|lung[- ]on|heart[- ]on|chip model)\b/g, 3],
  ['crystallization', /\b(crystalli[sz]ation|crystal growth|protein crystals?|crystalli[sz]ed|nucleation of crystals|single crystals?)\b/g, 3],
  ['combustion', /\b(combustion|flames?|burning|ignition|soot|fire safety)\b/g, 3],
  ['fluids', /\b(two[- ]phase|multiphase|boiling|condensation|bubbles?|capillar(y|ity)|droplets?|wetting|interfacial|sloshing|heat pipes?|cryogenic fluids?|fluid dynamics|thermocapillary|marangoni)\b/g, 2],
  ['materials', /\b(solidification|alloys?|dendrit\w*|melts?|metallurg\w*|casting|ceramics?|glass(es)?|semiconductors?|additive manufacturing|3d print\w*|composites?|sintering|eutectic|foams?)\b/g, 2],
  ['physics', /\b(cold atoms?|bose[- ]einstein|quantum gas|atom interferomet\w*|dusty plasma|complex plasma|granular|colloid\w*|soft matter|equivalence principle|critical point)\b/g, 3],
  ['cell-biology', /\b(cells?|cellular|stem cells?|osteoblasts?|osteoclasts?|osteocytes?|bone|muscle|myoblasts?|immune|macrophages?|lymphocytes?|t cells?|gene expression|transcriptom\w*|bacteria\w*|microb\w*|yeast|plants?|roots?|seedlings?|arabidopsis|mice|rats?|tissues?|cancer|tumou?r|endothelial|neurons?|cardiomyocytes?|fibroblasts?|hindlimb)\b/g, 1],
];

const SIMULATED_RE = /\b(simulated microgravity|clinostat\w*|random positioning machine|rpm\b|rotating wall vessel|rotary cell culture|rccs|hindlimb (unloading|suspension)|diamagnetic levitation|magnetic levitation|2d clinostat|3d clinostat)\b/i;
// a real flight context beyond the word "microgravity" (every lead mentions that)
const SPACEFLIGHT_RE = /\b(spaceflight|space flight|international space station|space station|iss|astronauts?|low earth orbit|on orbit|in orbit|parabolic flights?|drop tower|sounding rockets?|suborbital|space shuttle)\b/i;
const FLEW_RE = /\b(aboard the (international space station|iss)|on board the (international space station|iss)|onboard the (international space station|iss)|flown (on|to|aboard)|flight experiment|iss national lab|casis|returned from (the )?(iss|space station)|spacex crs|crs-\d+)\b/i;
const RELEVANT_RE = /\b(microgravity|micro-gravity|weightless\w*|spaceflight|space flight|clinostat\w*|random positioning|space station|reduced gravity|zero gravity|parabolic flight|drop tower|sounding rocket|hypergravity|rotating wall vessel|hindlimb unloading|unloading)\b/i;

function scoreClasses(title, text) {
  const t = String(title || '').toLowerCase(), all = String(text || '').toLowerCase();
  const scores = Object.fromEntries(CLASSES.map((c) => [c, 0]));
  for (const [cls, re, w] of RULES) {
    const inTitle = (t.match(re) || []).length, inAll = (all.match(re) || []).length;
    scores[cls] += w * (Math.min(inAll, 6) + 2 * Math.min(inTitle, 3));
  }
  return scores;
}

/** Returns { experiment_class, scores }. Ties resolve by the RULES order (the more specific class first). */
function classify(title, abstract) {
  const text = `${title || ''} ${abstract || ''}`;
  const scores = scoreClasses(title, text);
  let best = 'other', bestS = 0;
  for (const [cls] of RULES) if (scores[cls] > bestS) { best = cls; bestS = scores[cls]; }
  return { experiment_class: bestS >= 2 ? best : 'other', scores };
}

function signalsFromText(text) {
  return {
    uses_simulated_microgravity: SIMULATED_RE.test(text),
    spaceflight_mention: SPACEFLIGHT_RE.test(text),
    flew_before: FLEW_RE.test(text),
  };
}
const isRelevant = (text) => RELEVANT_RE.test(String(text || ''));

/**
 * Needs and platform from the class (SCOUT.md rules):
 * crystallization and solidification: weeks, return; tissue chips and cell biology: days to weeks, 37 °C, return;
 * two-phase flow and combustion: seconds to minutes (parabolic or drop tower); fundamental physics: depends.
 * Returns { needs, platform, stay_id, microgravity_min_s }.
 */
function needsFor(cls, text) {
  const t = String(text || '').toLowerCase();
  const longRun = /\b(long[- ]duration|weeks|months|international space station|\biss\b|space station)\b/.test(t);
  const basis = 'rules from the title and abstract';
  switch (cls) {
    case 'crystallization':
      return { needs: { microgravity: 'weeks', return_required: true, temperature: 'controlled, about 20 °C', basis }, platform: 'iss', stay_id: 'kibo', microgravity_min_s: 21 * 86400 };
    case 'materials':
      return { needs: { microgravity: 'weeks', return_required: true, temperature: 'furnace-controlled processing, sealed cartridge', basis }, platform: 'orbital-return', stay_id: 'free-flyer', microgravity_min_s: 14 * 86400 };
    case 'tissue-chips':
      return { needs: { microgravity: 'weeks', return_required: true, temperature: '37 °C incubation', basis }, platform: 'iss', stay_id: 'iss-national-lab', microgravity_min_s: 14 * 86400 };
    case 'cell-biology':
      return { needs: { microgravity: 'days to weeks', return_required: true, temperature: '37 °C incubation', basis }, platform: 'iss', stay_id: 'lsg', microgravity_min_s: 7 * 86400 };
    case 'fluids':
      if (longRun) return { needs: { microgravity: 'hours to weeks', return_required: false, temperature: 'ambient', basis }, platform: 'iss', stay_id: 'msg', microgravity_min_s: 3600 };
      return { needs: { microgravity: 'seconds to minutes', return_required: false, temperature: 'ambient', basis }, platform: 'parabolic', stay_id: 'parabolic', microgravity_min_s: 20 };
    case 'combustion':
      return { needs: { microgravity: 'seconds', return_required: false, temperature: 'sealed combustion chamber', basis }, platform: 'drop-tower', stay_id: 'drop-tower', microgravity_min_s: 5 };
    case 'physics':
      if (/\b(cold atoms?|bose[- ]einstein|quantum gas|atom interferomet)/.test(t)) return { needs: { microgravity: 'weeks', return_required: false, temperature: 'instrument-controlled', basis }, platform: 'iss', stay_id: 'cold-atom-lab', microgravity_min_s: 7 * 86400 };
      return { needs: { microgravity: 'minutes', return_required: false, temperature: 'ambient', basis }, platform: 'sounding-rocket', stay_id: 'sounding-rocket', microgravity_min_s: 300 };
    default:
      return { needs: { microgravity: 'days to weeks', return_required: true, temperature: 'ambient', basis }, platform: 'iss', stay_id: 'iss-national-lab', microgravity_min_s: 7 * 86400 };
  }
}

// platform -> ride destination kind (null = on-demand or campaign, no launch to book)
const PLATFORM_DEST = { iss: 'iss', 'orbital-return': 'orbit', suborbital: 'suborbital', parabolic: null, 'drop-tower': null, 'sounding-rocket': null };
const PLATFORMS = Object.keys(PLATFORM_DEST);

module.exports = { CLASSES, PLATFORMS, PLATFORM_DEST, classify, scoreClasses, signalsFromText, isRelevant, needsFor };
