// Headless screenshot of a page, with console errors. No dependencies (Node 24, local Chrome).
// node tools/shot.js <url> <out.png> [--width 1440] [--height 900] [--wait "<js expression>"]
//                    [--delay 800] [--full] [--reduced-motion] [--port 9400]
// --wait polls the expression in the page until it is truthy (20 s timeout) before the shot.
// --full captures the whole page height. Never opens a visible window.
const { openChrome, sleep } = require('./cdp.js');

const VALUED = new Set(['--width', '--height', '--wait', '--delay', '--port']);
const args = process.argv.slice(2);
const opts = {}; const pos = [];
for (let i = 0; i < args.length; i++) {
  if (VALUED.has(args[i])) { opts[args[i].slice(2)] = args[++i]; continue; }
  if (args[i].startsWith('--')) { opts[args[i].slice(2)] = true; continue; }
  pos.push(args[i]);
}
const opt = (name, dflt) => (opts[name] === undefined ? dflt : opts[name]);
const flag = (name) => opts[name] === true;
const [url, out] = pos;

if (!url || !out) {
  console.error('usage: node tools/shot.js <url> <out.png> [--width 1440] [--height 900] [--wait expr] [--delay ms] [--full] [--reduced-motion] [--port 9400]');
  process.exit(2);
}

(async () => {
  const width = Number(opt('width', 1440));
  const height = Number(opt('height', 900));
  const port = Number(opt('port', 9400 + Math.floor(Math.random() * 500)));
  const s = await openChrome({ width, height, port });
  try {
    const p = await s.page(url, { width, height, reducedMotion: flag('reduced-motion') });
    await p.waitFor("document.readyState === 'complete'", 20000);
    const wait = opt('wait', null);
    if (wait && !(await p.waitFor(wait, 20000))) console.log('wait timed out:', wait);
    await sleep(Number(opt('delay', 800)));
    await p.shot(out, { full: flag('full') });
    const bad = p.logs.filter((l) => /EXCEPTION|console\.error|HTTP [45]\d\d/.test(l));
    console.log(out);
    console.log(bad.length ? bad.join('\n') : 'no console errors');
    await p.close();
  } finally {
    await s.close();
  }
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
