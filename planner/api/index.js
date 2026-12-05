// Vercel entry: the same request handler as `node server.js`, run as one serverless function for /api/*.
// Static pages are served from public/ by Vercel's CDN (see vercel.json).
const { createServer } = require('../server.js');

const handler = createServer().listeners('request')[0];

module.exports = (req, res) => handler(req, res);
