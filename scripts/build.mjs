import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { load as yamlLoad } from 'js-yaml';
import matter from 'gray-matter';
import { marked } from 'marked';
import * as sass from 'sass';
import { Liquid } from 'liquidjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const INCLUDES_DIR = path.join(ROOT, '_includes');
const LAYOUTS_DIR = path.join(ROOT, '_layouts');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyDir(src, dest) {
  if (!fs.existsSync(src)) return;
  ensureDir(dest);
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function loadYamlFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const raw = fs.readFileSync(filePath, 'utf8');
  return yamlLoad(raw) || {};
}

function loadDataDir(dirPath) {
  const result = {};
  if (!fs.existsSync(dirPath)) return result;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      result[entry.name] = loadDataDir(full);
    } else if (entry.isFile() && /\.(ya?ml)$/i.test(entry.name)) {
      const key = entry.name.replace(/\.(ya?ml)$/i, '');
      result[key] = loadYamlFile(full);
    } else if (entry.isFile() && /\.json$/i.test(entry.name)) {
      const key = entry.name.replace(/\.json$/i, '');
      try {
        result[key] = JSON.parse(fs.readFileSync(full, 'utf8'));
      } catch {
        result[key] = {};
      }
    }
  }
  return result;
}

function slugify(str) {
  return String(str ?? '')
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function stripHtml(str) {
  return String(str ?? '').replace(/<[^>]*>/g, '');
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeOnce(str) {
  return String(str ?? '')
    .replace(/&(?!(?:[a-zA-Z]+|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function parseDate(val, fallback) {
  if (val instanceof Date && !Number.isNaN(val.getTime())) return val;
  if (typeof val === 'string' || typeof val === 'number') {
    const d = new Date(val);
    if (!Number.isNaN(d.getTime())) return d;
  }
  if (fallback) {
    const d = new Date(fallback);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return null;
}

function extractDateFromFilename(filename) {
  const m = filename.match(/^(\d{4}-\d{2}-\d{2})-(.+)\.(md|markdown|mkdown|mkdn|mkd|html?)$/i);
  if (m) return { dateStr: m[1], slug: m[2] };
  return { dateStr: null, slug: filename.replace(/\.(md|markdown|mkdown|mkdn|mkd|html?)$/i, '') };
}

function preprocessJekyllLiquid(src) {
  return src
    // Fix leading slash in Jekyll include tags: {% include /components/citations.html ... %}
    .replace(/(\{%-?\s*include\s+)\/([^\s%]+)/g, '$1$2')
    // Fix Jekyll `{% assign x = (expr) %}` in category-list.html / tag-list.html
    .replace(/(\{%-?\s*assign\s+[\w-]+\s*=\s*)\(([^%]+?)\)(\s*-?%\})/g, '$1$2$3')
    // Fix Jekyll `| sort:0`
    .replace(/\|\s*sort\s*:\s*0\b/g, '| sort')
    // Fix Jekyll `{% for x in arr | sort %}` in _includes/group-by-array
    .replace(/(\{%-?\s*for\s+\w+\s+in\s+[^%|]+?)\s*\|\s*sort\s*(-?%\})/g, '$1 $2');
}

function preprocessMarkdown(md) {
  let out = md;
  // Convert simple kramdown block attribute notices:
  // Paragraph\n{: .notice}
  out = out.replace(/(^|\n)([^\n]+)\n\{:\s*\.([\w-]+)\s*\}/g, (_, prefix, line, cls) => {
    return `${prefix}<div class="${cls}">${marked.parseInline(line)}</div>`;
  });
  // Handle kramdown TOC placeholder inside <nav class="toc">
  out = out.replace(/\*\s+Auto generated table of contents\s*\n\{:toc[^}]*\}/gi, '<!-- TOC_PLACEHOLDER -->');
  // Strip remaining standalone kramdown attribute lists like {: .class}
  out = out.replace(/^\{:[^}]+\}\s*$/gm, '');
  return out;
}

function addHeadingIdsAndToc(html) {
  const headings = [];
  const used = new Map();
  const updated = html.replace(/<h([1-6])([^>]*)>([\s\S]*?)<\/h\1>/gi, (match, level, attrs, inner) => {
    const existingId = attrs.match(/\bid="([^"]+)"/i);
    let id = existingId ? existingId[1] : slugify(stripHtml(inner));
    if (!id) id = `section-${headings.length + 1}`;
    if (!existingId) {
      const count = used.get(id) || 0;
      used.set(id, count + 1);
      if (count > 0) id = `${id}-${count}`;
    }
    const lvl = Number(level);
    if (lvl >= 2 && lvl <= 4) {
      headings.push({ level: lvl, id, text: stripHtml(inner).trim() });
    }
    const newAttrs = existingId ? attrs : `${attrs} id="${id}"`;
    return `<h${level}${newAttrs}>${inner}</h${level}>`;
  });

  if (!updated.includes('<!-- TOC_PLACEHOLDER -->')) return updated;
  const tocItems = headings
    .map((h) => `<li class="toc__item toc__h${h.level}"><a href="#${h.id}">${h.text}</a></li>`)
    .join('\n');
  return updated.replace('<!-- TOC_PLACEHOLDER -->', `<ul class="toc__menu">${tocItems}</ul>`);
}

function renderMarkdown(md) {
  const pre = preprocessMarkdown(String(md ?? ''));
  const html = marked.parse(pre, { gfm: true, breaks: false });
  return addHeadingIdsAndToc(String(html));
}

function createLiquidEngine() {
  const customFs = {
    sep: path.sep,
    exists: async (filepath) => fs.existsSync(filepath),
    existsSync: (filepath) => fs.existsSync(filepath),
    readFile: async (filepath) => preprocessJekyllLiquid(fs.readFileSync(filepath, 'utf8')),
    readFileSync: (filepath) => preprocessJekyllLiquid(fs.readFileSync(filepath, 'utf8')),
    resolve: (dir, file, ext) => {
      const normalized = String(file).replace(/^\/+/, '');
      return path.resolve(dir, normalized + (ext || ''));
    },
    dirname: (filepath) => path.dirname(filepath),
    contains: (root, file) => path.resolve(file).startsWith(path.resolve(root)),
  };

  const liquid = new Liquid({
    root: [INCLUDES_DIR, LAYOUTS_DIR],
    extname: '',
    jekyllInclude: true,
    strictFilters: false,
    strictVariables: false,
    fs: customFs,
  });

  // Register Jekyll-compatible filters
  liquid.registerFilter('markdownify', (val) => {
    if (val === undefined || val === null) return '';
    return renderMarkdown(String(val)).trim();
  });
  liquid.registerFilter('strip_html', (val) => stripHtml(val));
  liquid.registerFilter('strip_newlines', (val) => String(val ?? '').replace(/\r?\n|\r/g, ' '));
  liquid.registerFilter('escape_once', (val) => escapeOnce(val));
  liquid.registerFilter('xml_escape', (val) => escapeXml(val));
  liquid.registerFilter('uri_escape', (val) => encodeURIComponent(String(val ?? '')));
  liquid.registerFilter('slugify', (val) => slugify(val));
  liquid.registerFilter('jsonify', (val) => JSON.stringify(val ?? null));
  liquid.registerFilter('number_of_words', (val) => {
    const text = stripHtml(val).trim();
    return text ? text.split(/\s+/).length : 0;
  });
  liquid.registerFilter('date_to_xmlschema', (val) => {
    const d = parseDate(val);
    return d ? d.toISOString() : '';
  });
  liquid.registerFilter('relative_url', (val) => {
    const s = String(val ?? '');
    return s.startsWith('/') ? s : `/${s}`;
  });
  liquid.registerFilter('absolute_url', (val) => String(val ?? ''));
  liquid.registerFilter('push', (arr, item) => {
    const list = Array.isArray(arr) ? arr.slice() : [];
    list.push(item);
    return list;
  });
  liquid.registerFilter('group_by', (arr, prop) => {
    if (!Array.isArray(arr)) return [];
    const map = new Map();
    for (const item of arr) {
      const key = item?.[prop];
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(item);
    }
    return Array.from(map.entries()).map(([name, items]) => ({ name, items }));
  });
  liquid.registerFilter('where', (arr, prop, target) => {
    if (!Array.isArray(arr)) return [];
    return arr.filter((item) => item?.[prop] === target);
  });

  // Override date filter so `"now" | date: ...` and Date objects format cleanly
  const origDate = liquid.filters.date;
  liquid.registerFilter('date', function (val, fmt) {
    let target = val;
    if (val === 'now' || val === 'today') target = new Date();
    else if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val)) {
      target = new Date(`${val}T00:00:00Z`);
    }
    if (origDate) return origDate.call(this, target, fmt);
    const d = parseDate(target);
    return d ? d.toISOString().slice(0, 10) : String(val ?? '');
  });

  return liquid;
}

function getDefaults(configDefaults, collectionType) {
  const merged = {};
  if (!Array.isArray(configDefaults)) return merged;
  for (const rule of configDefaults) {
    if (rule?.scope?.type === collectionType) {
      Object.assign(merged, rule.values || {});
    }
  }
  return merged;
}

function normalizeUrl(url) {
  if (!url) return '/';
  let u = String(url).trim();
  if (!u.startsWith('/')) u = `/${u}`;
  return u;
}

function writeHtmlForUrl(url, html) {
  const cleanUrl = decodeURIComponent(normalizeUrl(url));
  let outFile;
  if (cleanUrl === '/') {
    outFile = path.join(DIST, 'index.html');
  } else if (cleanUrl.endsWith('/')) {
    outFile = path.join(DIST, cleanUrl, 'index.html');
  } else if (/\.[a-zA-Z0-9]+$/.test(path.basename(cleanUrl))) {
    outFile = path.join(DIST, cleanUrl);
  } else {
    outFile = path.join(DIST, cleanUrl, 'index.html');
  }
  ensureDir(path.dirname(outFile));
  fs.writeFileSync(outFile, html, 'utf8');
  return outFile;
}

function loadCollection(dirName, collectionName, config) {
  const fullDir = path.join(ROOT, dirName);
  if (!fs.existsSync(fullDir)) return [];

  const defaults = getDefaults(config.defaults, collectionName);
  const collectionCfg = config.collections?.[collectionName] || {};
  const docs = [];

  for (const entry of fs.readdirSync(fullDir, { withFileTypes: true })) {
    if (!entry.isFile()) continue;
    if (!/\.(md|markdown|mkdown|mkdn|mkd|html?)$/i.test(entry.name)) continue;

    const filePath = path.join(fullDir, entry.name);
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = matter(raw);
    const { dateStr, slug } = extractDateFromFilename(entry.name);
    const isMarkdown = /\.(md|markdown|mkdown|mkdn|mkd)$/i.test(entry.name);

    const data = { ...defaults, ...parsed.data };
    const dateObj = parseDate(data.date, dateStr);
    const categories = Array.isArray(data.categories)
      ? data.categories
      : data.categories
        ? [data.categories]
        : data.category
          ? [data.category]
          : [];
    const tags = Array.isArray(data.tags)
      ? data.tags
      : data.tags
        ? [data.tags]
        : [];

    let url = data.permalink;
    if (!url) {
      if (collectionName === 'posts') {
        const catPart = categories.length ? `/${categories.map(slugify).join('/')}` : '';
        url = `${catPart}/${slug}/`;
      } else if (collectionName === 'pages') {
        url = `/${slug}/`;
      } else if (collectionCfg.permalink) {
        url = collectionCfg.permalink
          .replace(':collection', collectionName)
          .replace(':path', entry.name.replace(/\.(md|markdown|mkdown|mkdn|mkd|html?)$/i, ''));
      } else {
        url = `/${collectionName}/${slug}/`;
      }
    }
    url = normalizeUrl(url);

    let excerpt = data.excerpt;
    if (!excerpt && parsed.content) {
      const firstPara = parsed.content.trim().split(/\n\s*\n/)[0] || '';
      if (!firstPara.trim().startsWith('{%') && !firstPara.trim().startsWith('<')) {
        excerpt = firstPara.trim();
      }
    }

    docs.push({
      ...data,
      id: `${collectionName}:${slug}`,
      slug,
      collection: collectionName,
      isMarkdown,
      rawContent: parsed.content,
      content: parsed.content,
      url,
      date: dateObj ? dateObj.toISOString() : undefined,
      dateMs: dateObj ? dateObj.getTime() : 0,
      categories,
      tags,
      excerpt,
    });
  }

  // Sort chronologically (oldest -> newest) so Jekyll `reversed` produces newest -> oldest
  if (collectionName === 'posts') {
    // Jekyll's site.posts is newest -> oldest
    docs.sort((a, b) => b.dateMs - a.dateMs || a.slug.localeCompare(b.slug));
  } else if (['publications', 'talks', 'teaching'].includes(collectionName)) {
    docs.sort((a, b) => a.dateMs - b.dateMs || a.slug.localeCompare(b.slug));
  } else {
    docs.sort((a, b) => a.slug.localeCompare(b.slug));
  }

  // Link previous / next
  for (let i = 0; i < docs.length; i++) {
    docs[i].previous = i > 0 ? { url: docs[i - 1].url, title: docs[i - 1].title } : null;
    docs[i].next = i < docs.length - 1 ? { url: docs[i + 1].url, title: docs[i + 1].title } : null;
  }

  return docs;
}

async function compileStyles(siteContext, liquid) {
  const cssOutDir = path.join(DIST, 'assets', 'css');
  ensureDir(cssOutDir);

  const sassOpts = {
    loadPaths: [path.join(ROOT, '_sass')],
    style: 'compressed',
    quietDeps: true,
    silenceDeprecations: [
      'import',
      'global-builtin',
      'color-functions',
      'slash-div',
      'if-function',
    ],
  };

  for (const name of ['main', 'fontawesome']) {
    const scssPath = path.join(ROOT, 'assets', 'css', `${name}.scss`);
    if (!fs.existsSync(scssPath)) continue;
    const raw = fs.readFileSync(scssPath, 'utf8');
    const stripped = raw.replace(/^---\r?\n(?:[\s\S]*?\r?\n)?---\r?\n?/, '');
    const liquidRendered = await liquid.parseAndRender(stripped, { site: siteContext });
    const compiled = sass.compileString(liquidRendered, sassOpts);
    fs.writeFileSync(path.join(cssOutDir, `${name}.css`), compiled.css, 'utf8');
  }
}

function bundleScripts() {
  const jsOutDir = path.join(DIST, 'assets', 'js');
  ensureDir(jsOutDir);

  const parts = [
    path.join(ROOT, 'assets', 'js', 'theme.js'),
    path.join(ROOT, 'assets', 'js', 'plugins', 'jquery.greedy-navigation.js'),
    path.join(ROOT, 'assets', 'js', '_main.js'),
  ];

  const combined = parts
    .filter((p) => fs.existsSync(p))
    .map((p) => fs.readFileSync(p, 'utf8'))
    .join('\n;\n');

  // Ensure theme.js exports are usable directly inside the same ES module scope
  fs.writeFileSync(path.join(jsOutDir, 'main.min.js'), combined, 'utf8');
}

async function renderWithLayout(liquid, layoutName, content, context) {
  let currentContent = content;
  let currentLayout = layoutName;
  const visited = new Set();

  while (currentLayout && currentLayout !== 'compress' && currentLayout !== 'none') {
    if (visited.has(currentLayout)) break;
    visited.add(currentLayout);

    const layoutPath = path.join(LAYOUTS_DIR, `${currentLayout}.html`);
    if (!fs.existsSync(layoutPath)) break;

    const raw = fs.readFileSync(layoutPath, 'utf8');
    const parsed = matter(raw);
    const tpl = preprocessJekyllLiquid(parsed.content);
    currentContent = await liquid.parseAndRender(tpl, {
      ...context,
      content: currentContent,
    });
    currentLayout = parsed.data?.layout || null;
  }

  return currentContent;
}

export async function buildSite() {
  const startedAt = Date.now();
  fs.rmSync(DIST, { recursive: true, force: true });
  ensureDir(DIST);

  const rawConfig = loadYamlFile(path.join(ROOT, '_config.yml'));
  const data = loadDataDir(path.join(ROOT, '_data'));

  // For local preview, keep baseurl/url empty unless SITE_URL is explicitly configured
  // so every internal asset/page link resolves against the running server on port 3000.
  const siteUrl = process.env.SITE_URL || '';
  const baseurl = process.env.SITE_BASEURL || '';

  const site = {
    ...rawConfig,
    url: siteUrl,
    baseurl,
    original_url: `${rawConfig.url || ''}${rawConfig.baseurl || ''}`.replace(/\/+$/, ''),
    data,
    time: new Date().toISOString(),
    github: { url: '' },
    related_posts: [],
  };

  const liquid = createLiquidEngine();

  // Load collections
  const pages = loadCollection('_pages', 'pages', rawConfig);
  const posts = loadCollection('_posts', 'posts', rawConfig);
  const publications = loadCollection('_publications', 'publications', rawConfig);
  const talks = loadCollection('_talks', 'talks', rawConfig);
  const teaching = loadCollection('_teaching', 'teaching', rawConfig);
  const portfolio = loadCollection('_portfolio', 'portfolio', rawConfig);

  site.pages = pages;
  site.posts = posts;
  site.publications = publications;
  site.talks = talks;
  site.teaching = teaching;
  site.portfolio = portfolio;
  site.related_posts = posts.slice(0, 4);
  site.collections = [
    { label: 'posts', output: true, docs: posts },
    { label: 'publications', output: true, docs: publications },
    { label: 'talks', output: true, docs: talks },
    { label: 'teaching', output: true, docs: teaching },
    { label: 'portfolio', output: true, docs: portfolio },
  ];

  // Compile styles & scripts and copy static assets
  await compileStyles(site, liquid);
  bundleScripts();
  copyDir(path.join(ROOT, 'images'), path.join(DIST, 'images'));
  copyDir(path.join(ROOT, 'files'), path.join(DIST, 'files'));
  copyDir(path.join(ROOT, 'talkmap'), path.join(DIST, 'talkmap'));
  copyDir(path.join(ROOT, 'assets', 'fonts'), path.join(DIST, 'assets', 'fonts'));
  copyDir(path.join(ROOT, 'assets', 'webfonts'), path.join(DIST, 'assets', 'webfonts'));
  ensureDir(path.join(DIST, 'assets', 'css'));
  for (const cssFile of ['academicons.css', 'academicons.min.css']) {
    const src = path.join(ROOT, 'assets', 'css', cssFile);
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(DIST, 'assets', 'css', cssFile));
  }

  // Render all documents across all collections
  const allDocs = [...pages, ...posts, ...publications, ...talks, ...teaching, ...portfolio];
  const redirects = {};

  for (const doc of allDocs) {
    const ctx = { site, page: doc };
    let body = preprocessJekyllLiquid(doc.rawContent);

    try {
      body = await liquid.parseAndRender(body, ctx);
    } catch (err) {
      console.warn(`[build] Liquid warning on ${doc.id}: ${err.message}`);
    }

    if (doc.isMarkdown) {
      body = renderMarkdown(body);
    }

    doc.content = body;
    const html = await renderWithLayout(liquid, doc.layout || 'single', body, {
      site,
      page: doc,
    });
    writeHtmlForUrl(doc.url, html);

    if (Array.isArray(doc.redirect_from)) {
      for (const fromUrl of doc.redirect_from) {
        const normFrom = normalizeUrl(fromUrl);
        redirects[normFrom] = doc.url;
        const redirectHtml = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=${doc.url}"><link rel="canonical" href="${doc.url}"><title>Redirecting...</title></head><body><p>Redirecting to <a href="${doc.url}">${doc.url}</a></p></body></html>`;
        writeHtmlForUrl(normFrom, redirectHtml);
      }
    }
  }

  // Write redirects manifest for Express server
  fs.writeFileSync(path.join(DIST, '_redirects.json'), JSON.stringify(redirects, null, 2), 'utf8');

  // Generate sitemap.xml
  const sitemapEntries = allDocs
    .filter((d) => d.sitemap !== false)
    .map((d) => `  <url><loc>${escapeXml((site.original_url || '') + d.url)}</loc>${d.date ? `<lastmod>${escapeXml(d.date)}</lastmod>` : ''}</url>`)
    .join('\n');
  fs.writeFileSync(
    path.join(DIST, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapEntries}\n</urlset>\n`,
    'utf8'
  );

  // Generate feed.xml
  const feedEntries = posts
    .slice(0, 20)
    .map(
      (p) => `  <entry>
    <title>${escapeXml(stripHtml(p.title || ''))}</title>
    <link href="${escapeXml((site.original_url || '') + p.url)}"/>
    <id>${escapeXml((site.original_url || '') + p.url)}</id>
    ${p.date ? `<updated>${escapeXml(p.date)}</updated>` : ''}
    <summary type="html">${escapeXml(stripHtml(p.excerpt || ''))}</summary>
  </entry>`
    )
    .join('\n');
  fs.writeFileSync(
    path.join(DIST, 'feed.xml'),
    `<?xml version="1.0" encoding="utf-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom">\n  <title>${escapeXml(site.title || '')}</title>\n  <updated>${new Date().toISOString()}</updated>\n  <id>${escapeXml(site.original_url || '/')}</id>\n${feedEntries}\n</feed>\n`,
    'utf8'
  );

  const ms = Date.now() - startedAt;
  console.log(`[build] Built ${allDocs.length} pages in ${ms}ms -> dist/`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  buildSite().catch((err) => {
    console.error('[build] Failed:', err);
    process.exit(1);
  });
}
