'use strict';
// Optional OpenAI help for Scout (only when OPENAI_API_KEY is set), same pattern as lib/ai.js:
// Chat Completions with a strict JSON schema. The model only picks a class from a fixed list and polishes wording;
// every number, date and link stays the engine's, and a polished draft that drops one is discarded.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { apiKey, config } = require('../env');
const { CLASSES } = require('./classify');
const { DIR } = require('./sources/http');

const URL_CHAT = 'https://api.openai.com/v1/chat/completions';
const CLASS_FILE = path.join(DIR, 'ai_classes.json');
const scrub = (s) => String(s || '').replace(/sk-[^\s"',)]+/g, '[redacted]').slice(0, 200);

async function chat(messages, name, schema, { maxTokens = 3000, timeoutMs = 30000, fetchImpl = globalThis.fetch } = {}) {
  const key = apiKey();
  if (!key) throw new Error('no OpenAI API key configured');
  const model = config().model;
  const res = await fetchImpl(URL_CHAT, {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages, response_format: { type: 'json_schema', json_schema: { name, strict: true, schema } }, max_completion_tokens: maxTokens }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`OpenAI error: ${scrub(body?.error?.message || res.status)}`);
  const msg = body?.choices?.[0]?.message;
  if (!msg || msg.refusal) throw new Error('OpenAI returned no usable answer');
  return { data: JSON.parse(msg.content), model: body.model || model };
}

const CLASS_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['labs'],
  properties: { labs: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'experiment_class'],
    properties: { id: { type: 'string' }, experiment_class: { type: 'string', enum: CLASSES } } } } },
};

let classes = null;
function loadClasses() {
  if (classes) return classes;
  try { classes = JSON.parse(fs.readFileSync(CLASS_FILE, 'utf8')); } catch { classes = {}; }
  return classes;
}
const textHash = (t) => crypto.createHash('sha1').update(t).digest('hex').slice(0, 12);

/** Cached AI classes for raw labs whose text has not changed: id -> { experiment_class, model }. */
function cachedClasses(rawLabs) {
  if (!config().hasKey) return {};
  const c = loadClasses(), out = {};
  for (const r of rawLabs) { const e = c[r.id]; if (e && e.h === textHash(r.texts.map((t) => t.title).join('|'))) out[r.id] = e; }
  return out;
}

let running = null;
/** Classifies uncached labs in the background (batches of 40). Resolves to the number classified. */
function refreshClasses(rawLabs, onDone) {
  if (!config().hasKey || config().offline || running) return running;
  const c = loadClasses();
  const todo = rawLabs.filter((r) => { const e = c[r.id]; return !e || e.h !== textHash(r.texts.map((t) => t.title).join('|')); }).slice(0, 200);
  if (!todo.length) return null;
  running = (async () => {
    let n = 0;
    for (let i = 0; i < todo.length; i += 40) {
      const batch = todo.slice(i, i + 40);
      const items = batch.map((r) => ({ id: r.id, text: r.texts.map((t) => t.text).join(' ').slice(0, 700) }));
      try {
        const { data, model } = await chat([
          { role: 'system', content: `Classify each lab's microgravity research by the experiment it would fly. Classes: ${CLASSES.join(', ')}. tissue-chips = organ chips, organoids, microphysiological systems; cell-biology = cells, tissues, animals, plants, microbes; fluids = two-phase flow, boiling, capillary; materials = solidification, alloys, glass, manufacturing; crystallization = protein or other crystal growth; combustion = flames; physics = fundamental physics, cold atoms, plasma, granular; other = anything else (for example human physiology studies). Return every id.` },
          { role: 'user', content: JSON.stringify(items) },
        ], 'scout_classes', CLASS_SCHEMA);
        for (const x of data.labs || []) {
          const r = batch.find((b) => b.id === x.id);
          if (r && CLASSES.includes(x.experiment_class)) { c[r.id] = { experiment_class: x.experiment_class, model, h: textHash(r.texts.map((t) => t.title).join('|')) }; n++; }
        }
      } catch (e) { console.error('scout AI classification skipped:', scrub(e.message)); break; }
    }
    try { fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(CLASS_FILE, JSON.stringify(c)); } catch { /* best effort */ }
    if (n && onDone) onDone();
    return n;
  })().finally(() => { running = null; });
  return running;
}

const POLISH_SCHEMA = { type: 'object', additionalProperties: false, required: ['subject', 'body'], properties: { subject: { type: 'string' }, body: { type: 'string' } } };
const polished = new Map();

/** Polishes an outreach draft's wording. Keeps the template if any number, money amount or link would change. */
async function polishOutreach(lead) {
  if (!config().hasKey || config().offline) return lead.outreach;
  const k = `${lead.id}|${textHash(lead.outreach.body)}`;
  if (polished.has(k)) return polished.get(k);
  const o = lead.outreach;
  try {
    const { data, model } = await chat([
      { role: 'system', content: 'Polish this short outreach email to a researcher: warm, plain, concise, no hype. Keep every number, money amount, date, mission name, title in quotes and link exactly as written. Do not add facts, claims, partners or contact details. Keep the closing lines.' },
      { role: 'user', content: JSON.stringify({ subject: o.subject, body: o.body }) },
    ], 'scout_outreach', POLISH_SCHEMA, { maxTokens: 900, timeoutMs: 12000 });
    const tokens = (o.body.match(/\$[\d.]+[kM]?|\/app\/\?invite=\S+|\b\d{4}\b|\b\d+\b/g) || []);
    const keep = tokens.every((t) => data.body.includes(t)) && /\[Your name\]/.test(data.body);
    const out = keep ? { ...o, subject: String(data.subject).slice(0, 200), body: String(data.body).slice(0, 5000), generated_by: `template polished by ${model}` } : o;
    polished.set(k, out);
    return out;
  } catch { return o; }
}

module.exports = { cachedClasses, refreshClasses, polishOutreach, CLASS_SCHEMA };
