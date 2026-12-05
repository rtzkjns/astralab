// Intake from the marketplace: a booking made in the planner (POST /api/bookings) becomes a loop booking.
// Reads planner/data/cache/bookings/<id>.json and the plan it points to; nothing in the planner changes.
import crypto from 'node:crypto';
import path from 'node:path';
import { REPO, readJSON, writeJSON } from './util.mjs';

const DATA = () => process.env.OA_DATA || path.join(REPO, 'planner', 'data', 'cache');

export function fromMarketplace(bkId) {
  if (!/^bk_[a-z0-9]+$/i.test(bkId)) throw new Error(`not a marketplace booking id: ${bkId}`);
  const bk = readJSON(path.join(DATA(), 'bookings', `${bkId}.json`), null);
  if (!bk) throw new Error(`no booking ${bkId} in ${path.join(DATA(), 'bookings')}`);
  const saved = readJSON(path.join(DATA(), 'plans', `${bk.plan_id}.json`), null);
  if (!saved) throw new Error(`booking ${bkId} points to plan ${bk.plan_id}, which is not saved`);
  const plan = saved.result || saved;
  const option = (plan.options || []).find((o) => o.id === bk.option_id);
  if (!option) throw new Error(`plan ${bk.plan_id} has no option ${bk.option_id}`);
  const n = 1000 + (parseInt(crypto.createHash('sha1').update(bk.id).digest('hex').slice(0, 8), 16) % 9000);
  const match = bk.match || {};
  const booking = {
    booking_id: `OA-${n}`,
    booked_at: bk.created_at,
    lab: { name: (bk.lab && bk.lab.name) || 'Lab', team: (bk.lab && bk.lab.contact) || '' },
    provider: { name: (bk.host && bk.host.name) || (option.platform.providers || [])[0] || 'Provider', slot: match.unit_label || match.unit || match.slot || option.platform.name },
    source: { marketplace_booking: bk.id, plan_id: bk.plan_id, option_id: bk.option_id, note: 'Booked in the Orbit Assay marketplace' },
    experiment: plan.input && plan.input.experiment,
    spec: plan.spec,
    option,
    requests: ['Lab: a mission page the team can follow from launch to results', 'Lab: a short brief they can forward to management', 'Provider: a cargo manifest for the slot'],
  };
  const file = path.join(REPO, 'loops', 'bookings', `${booking.booking_id}.json`);
  writeJSON(file, booking);
  return file;
}
