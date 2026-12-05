// Generic check for a Markdown output: the file exists, has every required section, stays under a word
// limit and cites enough links. A section counts when a heading, list item, table cell or bold label starts
// with its name; a name that starts with ~ only has to appear somewhere in the text.
//   node sections.mjs <file.md> [--max-words N] [--min-links N] "Section" "~phrase" ...
import fs from 'node:fs';
import path from 'node:path';
import { cwd, fail, pass } from './lib.mjs';

const args = process.argv.slice(2);
const file = args.shift();
let maxWords = Infinity;
let minLinks = 0;
const need = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--max-words') maxWords = Number(args[++i]);
  else if (args[i] === '--min-links') minLinks = Number(args[++i]);
  else need.push(args[i]);
}
if (!file) fail(['usage: sections.mjs <file.md> [--max-words N] [--min-links N] "Section" ...']);
const p = path.resolve(cwd, file);
if (!fs.existsSync(p)) fail([`${file} does not exist`]);
const text = fs.readFileSync(p, 'utf8');
const lower = text.toLowerCase();
const labels = text.split('\n').map((l) => l.replace(/^[\s>#*\-+\d.)|_]*/, '').trim().toLowerCase());

const P = [];
for (const name of need) {
  if (name.startsWith('~')) {
    if (!lower.includes(name.slice(1).toLowerCase())) P.push(`${file} must mention "${name.slice(1)}"`);
  } else if (!labels.some((l) => l.startsWith(name.toLowerCase()))) {
    P.push(`${file} is missing the section "${name}" (a heading, list item or bold label that starts with it)`);
  }
}
const words = text.split(/\s+/).filter(Boolean).length;
if (words > maxWords) P.push(`${file} has ${words} words; the limit is ${maxWords}. Cut, do not summarise the cut parts`);
const links = new Set(text.match(/https?:\/\/[^\s)>\]]+/g) || []);
if (links.size < minLinks) P.push(`${file} cites ${links.size} distinct links; at least ${minLinks} sources are needed`);
if (/lorem ipsum|\bTODO\b|\bTBD\b/i.test(text)) P.push(`${file} still contains placeholder text (TODO, TBD or lorem ipsum)`);
if (P.length) fail(P);
pass(`${file}: ${need.length} sections, ${words} words, ${links.size} links`);
