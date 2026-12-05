// Builds the brief each agent starts from. An agent knows how to work from its role and skills,
// and what to work on from its card, the upstream handoffs and the human's decisions.
import path from 'node:path';
import { LOOPS, readText, stripFrontmatter } from './util.mjs';

export const roleDoc = (role) => stripFrontmatter(readText(path.join(LOOPS, 'agents', `${role}.md`), `You are the ${role}.`));
// loop skills first, then the space-factory plugin's skills (space, hardware, robotics, UI, data, demand,
// market and review skills); .claude/skills in the repo is a link to the same folder
export const skillDoc = (name) => stripFrontmatter(readText(path.join(LOOPS, 'skills', name, 'SKILL.md'), '') || readText(path.join(LOOPS, '..', 'plugins', 'space-factory', 'skills', name, 'SKILL.md'), ''));
export const expandCmd = (cmd) => cmd.replaceAll('$LOOPS', LOOPS);

const list = (items, fallback = '- none') => (items && items.length ? items.map((x) => `- ${x}`).join('\n') : fallback);

export function composePrompt({ card, upstream = [], decisions = [], diff = '', target = null }) {
  const parts = [];
  if (card.intro) parts.push([
    `# ${card.intro.title || 'You are one agent in an Orbit Assay loop'}`,
    ...(card.intro.lines || []),
    'Your working directory is your own git worktree of the run\'s workspace. Everything the upstream agents produced is already in it. `booking.json` holds the input of this run, and `context/` holds read-only copies of the repo files you may need.',
    'Work autonomously. Do not ask the user anything in chat: questions go into your report, where the human answers them.',
  ].join('\n'));
  else parts.push([
    '# You are one agent in an Orbit Assay booking loop',
    'Orbit Assay is a marketplace where labs book space on flights run by space flight providers. When a booking comes in, several independent agents do the work around it together. Each works in its own loop: do the work, get checked by machines and by an independent evaluator, fix, repeat. Other agents run in parallel on other cards; you own only this card.',
    'Your working directory is your own git worktree of the booking workspace. Everything the upstream agents produced is already in it, and `booking.json` holds the booking: the lab, the flight provider, the experiment and the flight option the lab picked.',
    'Work autonomously. Do not ask the user anything in chat: questions go into your report, where the human answers them.',
  ].join('\n'));

  parts.push(`# Your role: ${card.role}\n\n${roleDoc(card.role)}`);

  const skills = (card.skills || []).map((s) => ({ s, body: skillDoc(s) })).filter((x) => x.body);
  if (skills.length) parts.push(`# Skills you follow\n\n${skills.map((x) => `## ${x.s}\n\n${x.body}`).join('\n\n')}`);

  parts.push([
    '# Your card',
    `- id: ${card.id}`,
    `- title: ${card.title}`,
    `- iteration: ${card.iter}`,
    `- depends on: ${(card.depends_on || []).join(', ') || 'nothing'}`,
    '',
    '## Acceptance criteria',
    list(card.acceptance),
    '',
    '## Read these inputs',
    list(card.inputs),
    '',
    '## Produce these outputs',
    list(card.outputs),
    '',
    '## Scope: you may only create or change files matching',
    list([...(card.scope || []), `.loops/${card.id}/**`]),
    'Changes outside the scope fail the card and are thrown away.',
    '',
    '## Checks that run after you finish',
    'Run them yourself first and fix whatever fails:',
    list((card.checks || []).map((c) => `\`${expandCmd(c)}\``)),
  ].join('\n'));

  if (upstream.length) {
    parts.push(`# Handoffs from upstream agents\n\n${upstream.map((u) => `## ${u.id} (${u.role})\n\n${u.handoff.trim() || '(no handoff written)'}`).join('\n\n')}`);
  }
  if (decisions.length) {
    parts.push(`# Decisions made by the human\n\n${decisions.map((d) => `- ${d.title}: ${d.status}${d.answer ? `, answer: ${d.answer}` : ''}`).join('\n')}`);
  }
  if (card.feedback && card.feedback.length) {
    parts.push(`# Fix this first\n\nThe previous attempt was rejected. Address every point below before anything else:\n\n${list(card.feedback)}`);
  }
  if (card.kind === 'evaluate' && target) {
    parts.push([
      `# What you evaluate: card ${target.id} (${target.role}), iteration ${target.iter}`,
      `Its acceptance criteria:\n${list(target.acceptance)}`,
      target.summary ? `Its own summary (do not trust it, verify): ${target.summary}` : '',
      diff ? `## Its diff\n\n\`\`\`diff\n${diff}\n\`\`\`` : '',
    ].filter(Boolean).join('\n\n'));
  }

  const evalFields = card.kind === 'evaluate'
    ? ',\n  "verdict": "pass" | "fail",\n  "score": 0-10,\n  "feedback": ["one concrete, fixable instruction per item"]'
    : '';
  parts.push([
    '# Finish protocol',
    `1. Write \`.loops/${card.id}/report.json\`:`,
    '```json',
    `{\n  "status": "done" | "blocked",\n  "summary": "two sentences",\n  "outputs": ["paths you wrote"],\n  "questions": [{ "q": "what you could not decide", "blocking": false }],\n  "risks": ["what could still be wrong"]${evalFields}\n}`,
    '```',
    `2. Write \`.loops/${card.id}/handoff.md\` for the agents after you: what you produced, the exact file paths, the key numbers and decisions. Under 250 words.`,
    '3. Do not run git commit. The loop commits your work, checks the scope, runs the checks and merges it.',
    `4. End your final message with the line: DONE ${card.id}`,
  ].join('\n'));

  return parts.join('\n\n---\n\n');
}
