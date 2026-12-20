// Builds the app cards, the app pages and the search index from apps.json.
// Used by the admin page, so what it writes is what the site shows.

export const ANDROID_NAMES = {
  21: 'Android 5.0 or later',
  22: 'Android 5.1 or later',
  23: 'Android 6.0 or later',
  24: 'Android 7.0 or later',
  25: 'Android 7.1 or later',
  26: 'Android 8.0 or later',
  27: 'Android 8.1 or later',
  28: 'Android 9 or later',
  29: 'Android 10 or later',
  30: 'Android 11 or later',
  31: 'Android 12 or later',
  32: 'Android 12L or later',
  33: 'Android 13 or later',
  34: 'Android 14 or later',
  35: 'Android 15 or later',
  36: 'Android 16 or later',
};

export function androidName(minSdk) {
  if (ANDROID_NAMES[minSdk]) return ANDROID_NAMES[minSdk];
  if (!minSdk) return 'Android';
  return `Android (API level ${minSdk}) or later`;
}

export function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function mbLabel(bytes) {
  const n = Number(bytes) || 0;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function bytesLabel(bytes) {
  const n = Number(bytes) || 0;
  return n.toLocaleString('en-US');
}

export function sizeWords(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024 * 1024) return mbLabel(n);
  if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${n} bytes`;
}

const NUMBERS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];

export function countWord(n) {
  return NUMBERS[n] || String(n);
}

// ---------- the shared page shell ----------

const HEAD_TOP = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
`;

const HEAD_SCRIPT = `<meta name="google-site-verification" content="6765b1ddEeumHM75c6O1gFdeY_hrrX3iUEdEKha_zXg" />
<link rel="stylesheet" href="style.css">
<script>
try {
  var t = window.localStorage.getItem('bth-text');
  if (t === 'large' || t === 'xlarge') document.documentElement.className = 'text-' + t;
  if (window.localStorage.getItem('bth-dark') === '1') document.documentElement.classList.add('dark');
} catch (e) {}
</script>
</head>
<body>
<a class="skip-link" href="#main">Skip to main content</a>
<header class="site-header">
<p class="site-name">Blind Tech Hub</p>
<nav aria-label="Main">
<ul class="nav">
<li><a href="index.html">Home</a></li>
<li><a href="apps.html">Apps</a></li>
<li><a href="tutorials.html">Tutorials</a></li>
<li><a href="tools.html">Tools</a></li>
<li><a href="about.html">About</a></li>
<li><a href="contact.html">Contact</a></li>
</ul>
</nav>
</header>

<section class="toolbar" aria-labelledby="a11y-label" data-toolbar hidden>
<p class="toolbar-label" id="a11y-label">Reading options</p>
<ul class="toolbar-list" aria-labelledby="a11y-label">
<li><button type="button" data-text-size="up">Bigger text</button></li>
<li><button type="button" data-text-size="down">Smaller text</button></li>
<li><button type="button" data-text-size="reset">Normal text size</button></li>
<li><button type="button" data-theme="toggle" aria-pressed="false">Dark mode</button></li>
<li><button type="button" data-speak="play">Read this page aloud</button></li>
<li><button type="button" data-speak="pause">Pause reading</button></li>
<li><button type="button" data-speak="stop">Stop reading</button></li>
</ul>
<p id="toolbar-status" role="status" aria-live="polite" class="status"></p>
</section>
`;

const FOOTER = `<footer class="site-footer">
<p>Blind Tech Hub by Mezab Ali. Apps for blind and low vision Android users.</p>
<nav class="footer-legal" aria-label="Legal pages">
<ul role="list">
<li><a href="privacy.html">Privacy</a></li>
<li><a href="cookies.html">Cookies</a></li>
<li><a href="terms.html">Terms</a></li>
</ul>
</nav>
<p>&copy; 2026 Blind Tech Hub.</p>
</footer>
<script src="search-index.js" defer></script>
<script src="site.js" defer></script>
</body>
</html>
`;

const INSTALL_PARA = 'Android can refuse a build for a few ordinary reasons: installs from the browser are not allowed yet, the file is still downloading, or an older version with a higher version number is already on the phone. <a href="install.html">The install help page</a> walks through each one in order.';

// ---------- pieces ----------


const SITE_BASE = 'https://blind-tech-hub.github.io/';
const SITE_IMAGE = SITE_BASE + 'og-image.png';
const SITE_NAME = 'Blind Tech Hub';

export function trimDescription(text, limit = 160) {
  const value = String(text || '').trim();
  if (value.length <= limit) return value;
  const head = value.slice(0, limit + 1);
  const sentenceEnd = Math.max(head.lastIndexOf('. '), head.lastIndexOf('! '), head.lastIndexOf('? '));
  if (sentenceEnd >= 80) return head.slice(0, sentenceEnd + 1).trim();
  const clause = Math.max(head.lastIndexOf(', '), head.lastIndexOf('; '), head.lastIndexOf(': '));
  if (clause >= 100) return `${head.slice(0, clause).trim()}.`;
  const space = head.lastIndexOf(' ');
  const cut = (space > 40 ? head.slice(0, space) : head.slice(0, limit)).replace(/[,;:\-]$/, '').trim();
  return `${cut}.`;
}

function seoBlock(title, description, path) {
  const canonical = SITE_BASE + path;
  const safe = (value) => escapeHtml(value);
  return `<!-- seo -->
<link rel="canonical" href="${canonical}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${SITE_NAME}">
<meta property="og:title" content="${safe(title)}">
<meta property="og:description" content="${safe(description)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${SITE_IMAGE}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Blind Tech Hub: apps and tools for blind and low vision Android users">
<meta property="og:locale" content="en_GB">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${safe(title)}">
<meta name="twitter:description" content="${safe(description)}">
<meta name="twitter:image" content="${SITE_IMAGE}">
<!-- /seo -->`;
}

function breadcrumbJsonLd(app) {
  const data = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_BASE },
      { '@type': 'ListItem', position: 2, name: 'Apps', item: `${SITE_BASE}apps.html` },
      { '@type': 'ListItem', position: 3, name: app.name, item: SITE_BASE + appPath(app) },
    ],
  };
  return `<script type="application/ld+json">\n${JSON.stringify(data, null, 2)}\n</script>`;
}

export function appPath(app) {
  return `app-${app.slug}.html`;
}

export function cardHtml(app) {
  const mb = sizeWords(app.size);
  return `<li class="card">
<h3><a href="${appPath(app)}">${escapeHtml(app.name)}</a></h3>
<p>${escapeHtml(app.what)}</p>
<p class="meta">Version ${escapeHtml(app.version)}, ${mb}, ${escapeHtml(app.android)}</p>
<p><a class="button" href="${escapeHtml(app.apk)}" download>Download ${escapeHtml(app.name)} (${mb})</a> <a class="more" href="${appPath(app)}">What it does</a></p>
</li>`;
}

export function cardsHtml(apps) {
  const cards = apps.map(cardHtml).join('\n');
  return `<ul class="cards">
${cards}
</ul>`;
}

export function whichHtml(apps) {
  const lines = apps.map((app) => `<li>${escapeHtml(app.want)}: <a href="${appPath(app)}">${escapeHtml(app.name)}</a>.</li>`);
  return `<ul>
${lines.join('\n')}
</ul>`;
}

export function appsLedeHtml(apps) {
  const n = apps.length;
  const word = countWord(n);
  return `<p class="lede">${word.charAt(0).toUpperCase()}${word.slice(1)} app${n === 1 ? '' : 's'}, all for Android, all built with a screen reader running. Each has its own page with the exact version, size and package name, and a download.</p>`;
}

export function appsHeadingHtml(apps) {
  return `<h2>${apps.length === 1 ? 'The app' : `The ${countWord(apps.length)} apps`}</h2>`;
}

export function appsDescription(apps) {
  return `The ${countWord(apps.length)} Blind Tech Hub apps for Android: what each one does, its version, size and package name.`;
}

export function indexDescription(apps) {
  const names = apps.map((a) => a.name);
  let list;
  if (names.length <= 1) list = names.join('');
  else if (names.length === 2) list = `${names[0]} and ${names[1]}`;
  else list = `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `Android apps for blind and low vision users: ${list}. Download, install, and read the guides.`;
}

export function appPageHtml(app) {
  const mb = sizeWords(app.size);
  const does = (app.does || []).map((line) => `<li>${escapeHtml(line)}</li>`).join('\n');
  const news = (app.news || []).map((line) => `<li>${escapeHtml(line)}</li>`).join('\n');
  const warn = app.warn ? `<p class="warn"><strong>Before you install:</strong> ${escapeHtml(app.warn)}</p>` : '';
  const pageTitle = `${app.name} ${app.version} - download for Android - Blind Tech Hub`;
  const description = trimDescription(`${app.name} ${app.version}, ${mb}, ${app.android}. ${app.what}`);
  const seo = seoBlock(pageTitle, description, appPath(app));
  const jsonLd = breadcrumbJsonLd(app);
  return `${HEAD_TOP}<title>${escapeHtml(pageTitle)}</title>
<meta name="description" content="${escapeHtml(description)}">
${seo}
${HEAD_SCRIPT.replace('</head>', jsonLd + '\n</head>')}<main id="main" tabindex="-1">
<h1>${escapeHtml(app.name)}</h1>
<p class="lede">${escapeHtml(app.what)}</p>
<dl class="facts">
<dt>Version</dt><dd>${escapeHtml(app.version)} (build ${escapeHtml(app.versionCode)})</dd>
<dt>Size</dt><dd>${mb} (${bytesLabel(app.size)} bytes)</dd>
<dt>Works on</dt><dd>${escapeHtml(app.android)}</dd>
<dt>Package name</dt><dd><code>${escapeHtml(app.package)}</code></dd>
</dl>
<p><a class="button" href="${escapeHtml(app.apk)}" download>Download ${escapeHtml(app.apk)} (${mb})</a></p>
<p class="meta">The file installs straight from this page. <a href="install.html">Step-by-step install help</a>, including what to do if Android refuses it.</p>
${warn}
<h2>What it does</h2>
<ul>
${does}
</ul>
<h2>Who it is for</h2>
<p>${escapeHtml(app.who)}</p>
<h2>What is new in ${escapeHtml(app.version)}</h2>
<ul>
${news}
</ul>
<h2>If it will not install</h2>
<p>${INSTALL_PARA}</p>
<p><a href="apps.html">All apps</a>, <a href="index.html">Home</a></p>
</main>
${FOOTER}`;
}

// The search index: keep the hand-written entries for the fixed pages, replace
// the app entries with what apps.json says.
export function searchIndexSource(apps, currentText) {
  let entries = [];
  if (currentText) {
    try {
      const win = {};
      // eslint-disable-next-line no-new-func
      new Function('window', currentText)(win);
      if (Array.isArray(win.BTH_SEARCH)) entries = win.BTH_SEARCH;
    } catch { entries = []; }
  }
  const fixed = entries.filter((entry) => !String(entry.url || '').startsWith('app-'));
  const appEntries = apps.map((app) => ({
    title: app.name,
    url: appPath(app),
    text: `${app.name} ${app.version} ${mbLabel(app.size)} ${String(app.android).replace(' or later', '')} ${app.package} ${app.what} download install`,
  }));
  const homeAt = fixed.findIndex((entry) => entry.url === 'index.html');
  const all = fixed.slice();
  all.splice(homeAt >= 0 ? homeAt + 1 : 0, 0, ...appEntries);
  return `window.BTH_SEARCH = ${JSON.stringify(all, null, 2)};\n`;
}

// ---------- regions inside the hand-written pages ----------

export function replaceRegion(html, name, content) {
  const start = `<!-- bth:${name} start -->`;
  const end = `<!-- bth:${name} end -->`;
  const from = html.indexOf(start);
  const to = html.indexOf(end);
  if (from === -1 || to === -1 || to < from) return null;
  return `${html.slice(0, from + start.length)}\n${content}\n${html.slice(to)}`;
}

// ---------- editable text ----------

export function editFields(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const fields = [];
  doc.querySelectorAll('[data-edit]').forEach((el) => {
    fields.push({
      key: el.getAttribute('data-edit'),
      label: el.getAttribute('data-edit-label') || el.getAttribute('data-edit'),
      value: el.textContent.trim(),
      tag: el.tagName.toLowerCase(),
    });
  });
  return fields;
}

// Replace only the text inside one marked element, then check the rest of the
// page came through unchanged. Returns {ok, html} or {ok:false, message}.
export function applyEdits(html, edits) {
  const before = new DOMParser().parseFromString(html, 'text/html');
  let out = html;
  for (const [key, value] of Object.entries(edits)) {
    const needle = `data-edit="${key}"`;
    const at = out.indexOf(needle);
    if (at === -1) return { ok: false, message: `The page no longer has a field called ${key}. Nothing was saved.` };
    const tagEnd = out.indexOf('>', at);
    const tagStart = out.lastIndexOf('<', at);
    const tag = out.slice(tagStart + 1, tagEnd).split(/\s/)[0];
    const close = `</${tag}>`;
    const closeAt = out.indexOf(close, tagEnd);
    if (tagEnd === -1 || closeAt === -1) return { ok: false, message: `Could not find the end of the field ${key}. Nothing was saved.` };
    out = `${out.slice(0, tagEnd + 1)}${escapeHtml(value)}${out.slice(closeAt)}`;
  }
  const after = new DOMParser().parseFromString(out, 'text/html');
  const beforeCount = before.querySelectorAll('*').length;
  const afterCount = after.querySelectorAll('*').length;
  if (beforeCount !== afterCount) {
    return { ok: false, message: 'The page did not come back the same shape after the change, so nothing was saved. This is a fault in the admin page, not in your text.' };
  }
  for (const [key, value] of Object.entries(edits)) {
    const el = after.querySelector(`[data-edit="${key}"]`);
    if (!el || el.textContent.trim() !== String(value).trim()) {
      return { ok: false, message: `The change to ${key} did not read back correctly, so nothing was saved.` };
    }
  }
  return { ok: true, html: out };
}

// ---------- the app record itself ----------

export function makeSlug(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export function normaliseApp(input) {
  const app = {
    slug: input.slug || makeSlug(input.name),
    name: String(input.name || '').trim(),
    what: String(input.what || '').trim(),
    who: String(input.who || '').trim(),
    want: String(input.want || '').trim(),
    version: String(input.version || '').trim(),
    versionCode: Number(input.versionCode) || 0,
    package: String(input.package || '').trim(),
    size: Number(input.size) || 0,
    minSdk: Number(input.minSdk) || 0,
    android: input.android || androidName(Number(input.minSdk) || 0),
    apk: input.apk,
    does: (input.does || []).map((line) => String(line).trim()).filter(Boolean),
    news: (input.news || []).map((line) => String(line).trim()).filter(Boolean),
    warn: String(input.warn || '').trim(),
  };
  if (!app.want) app.want = `You want ${app.what.charAt(0).toLowerCase()}${app.what.slice(1)}`.replace(/\.$/, '');
  if (!app.apk) app.apk = `${app.name.replace(/[^A-Za-z0-9]+/g, '')}.apk`;
  return app;
}
