import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSite } from './scripts/build.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST = path.join(__dirname, 'dist');
const PORT = Number(process.env.PORT || 3000);
const HOST = '0.0.0.0';

async function start() {
  if (!fs.existsSync(path.join(DIST, 'index.html')) || process.env.NODE_ENV !== 'production') {
    await buildSite();
  }

  let redirects = {};
  const redirectsPath = path.join(DIST, '_redirects.json');
  if (fs.existsSync(redirectsPath)) {
    try {
      redirects = JSON.parse(fs.readFileSync(redirectsPath, 'utf8'));
    } catch {
      redirects = {};
    }
  }

  const app = express();

  // Redirect routes declared via Jekyll front matter `redirect_from`
  app.use((req, res, next) => {
    const target = redirects[req.path];
    if (target) return res.redirect(302, target);
    next();
  });

  // Serve built static site with clean directory indexes
  app.use(express.static(DIST, { extensions: ['html'] }));

  // Clean URL fallback for extensionless paths -> <path>/index.html
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const safePath = path.normalize(decodeURIComponent(req.path)).replace(/^(\.\.[/\\])+/, '');
    const indexCandidate = path.join(DIST, safePath, 'index.html');
    if (indexCandidate.startsWith(DIST) && fs.existsSync(indexCandidate)) {
      return res.sendFile(indexCandidate);
    }
    const htmlCandidate = path.join(DIST, `${safePath}.html`);
    if (htmlCandidate.startsWith(DIST) && fs.existsSync(htmlCandidate)) {
      return res.sendFile(htmlCandidate);
    }
    next();
  });

  // 404 page from Jekyll's _pages/404.md
  app.use((req, res) => {
    const notFound = path.join(DIST, '404.html');
    if (fs.existsSync(notFound)) {
      return res.status(404).sendFile(notFound);
    }
    res.status(404).send('Page Not Found');
  });

  app.listen(PORT, HOST, () => {
    console.log(`[server] Academic Pages running at http://${HOST}:${PORT}`);
  });
}

start().catch((err) => {
  console.error('[server] Failed to start:', err);
  process.exit(1);
});
