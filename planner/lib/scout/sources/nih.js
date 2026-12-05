'use strict';
// NIH RePORTER v2 project search: fiscal years 2025-2026, microgravity / spaceflight / simulated microgravity.
const H = require('./http');

const SAMPLE_FILE = 'scout_nih.json';
const URL = 'https://api.reporter.nih.gov/v2/projects/search';
const BODY = {
  criteria: {
    advanced_text_search: { operator: 'or', search_field: 'projecttitle,terms,abstracttext', search_text: 'microgravity spaceflight "simulated microgravity"' },
    fiscal_years: [2025, 2026],
  },
  include_fields: ['ApplId', 'ProjectNum', 'FiscalYear', 'Organization', 'ContactPiName', 'PrincipalInvestigators', 'AwardAmount', 'ProjectTitle', 'AbstractText', 'ProjectStartDate', 'ProjectEndDate', 'AgencyIcAdmin'],
  offset: 0, limit: 100, sort_field: 'award_amount', sort_order: 'desc',
};

function trimProject(p) {
  const pis = (p.principal_investigators || []);
  const contact = pis.find((x) => x.is_contact_pi) || pis[0] || null;
  return {
    appl_id: p.appl_id, project_num: p.project_num || null, fiscal_year: p.fiscal_year || null,
    organization: { org_name: p.organization?.org_name || null, org_city: p.organization?.org_city || null, org_state: p.organization?.org_state || null, org_country: p.organization?.org_country || null },
    contact_pi: contact ? { first_name: contact.first_name || '', middle_name: contact.middle_name || '', last_name: contact.last_name || '', full_name: contact.full_name || '' } : null,
    award_amount: p.award_amount ?? null, project_title: H.scrubEmails(p.project_title || ''), abstract_text: H.scrubEmails(p.abstract_text || '').slice(0, 4000),
    project_start_date: p.project_start_date || null, project_end_date: p.project_end_date || null,
    agency: p.agency_ic_admin?.abbreviation || null,
  };
}
const trim = (raw) => ({ total: raw?.meta?.total ?? null, results: (raw?.results || []).map(trimProject) });

async function getProjects(opts = {}) {
  let r;
  try {
    r = await H.cached({ key: 'nih_reporter', url: URL, method: 'POST', body: BODY, trim, fetchImpl: opts.fetchImpl,
      sample: () => { try { const s = H.readSample(SAMPLE_FILE); return { saved_at: s.saved_at, value: s.value }; } catch { return null; } } });
  } catch (e) { r = { value: { results: [] }, fetched_at: null, sample: false, note: String(e.message) }; }
  return {
    projects: r.value.results || [],
    source: { id: 'nih-reporter', name: 'NIH RePORTER v2', url: URL, fetched_at: r.fetched_at, sample: r.sample,
      note: `Projects for fiscal years 2025-2026 matching microgravity, spaceflight or simulated microgravity. ${r.sample ? '(samples/' + SAMPLE_FILE + ') ' : ''}${r.note}` },
  };
}

const projectUrl = (applId) => `https://reporter.nih.gov/project-details/${encodeURIComponent(applId)}`;
module.exports = { getProjects, trim, trimProject, projectUrl, BODY, URL, SAMPLE_FILE };
