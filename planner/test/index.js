'use strict';
// Lets `node --test test/` (directory form, as in CONTRACT.md) run every test file.
// Under plain `node --test` each *.test.js file is already run on its own, so this file does nothing then.
const path = require('node:path');
const fs = require('node:fs');
if (!/index\.js$/.test(process.argv[1] || '')) {
  process.env.OA_OFFLINE = '1';
  process.env.OPENAI_API_KEY = '';
  for (const f of fs.readdirSync(__dirname).filter((x) => x.endsWith('.test.js')).sort()) require(path.join(__dirname, f));
}
