import { createClient, toBase64 } from './github.js';
import * as B from './build.js';
import { readApkFacts } from './apk.js';

const TOKEN_KEY = 'bth-site-admin-token';
const $ = (id) => document.getElementById(id);
const config = await (await fetch('config.json', { cache: 'no-store' })).json();

let token = '';
let client = null;
let apps = [];
let editing = null;
let apkFile = null;
let apkFacts = null;
let openPage = null;
let openPageHtml = '';

function log(line) {
  const li = document.createElement('li');
  li.textContent = `${new Date().toLocaleTimeString()}  ${line}`;
  $('log').prepend(li);
}

function say(id, text, kind) {
  const el = $(id);
  el.textContent = text;
  el.className = `status${kind ? ` ${kind}` : ''}`;
}

function site(path) {
  return new URL(path, config.siteUrl).href;
}

// ---------- connecting ----------

async function connect({ quiet = false } = {}) {
  if (!token) {
    if (!quiet) say('token-status', 'There is no token on this device yet. Paste one above and choose Save on this device.', 'bad');
    return false;
  }
  client = createClient({ owner: config.owner, repo: config.repo, branch: config.branch, token, log });
  const me = await client.whoAmI();
  if (!me.ok) {
    client = null;
    say('token-status', `${me.message} Nothing was changed.`, 'bad');
    return false;
  }
  say('token-status', `Connected to GitHub as ${me.login}. Changes go to ${config.owner}/${config.repo}.`);
  log(`Connected as ${me.login} to ${config.owner}/${config.repo} on ${config.branch}.`);
  return true;
}

// ---------- what is live ----------

async function checkLive() {
  if (!client) return;
  say('live-status', 'Reading GitHub and the public site...');
  const body = $('live-body');
  const out = [];

  const appsRead = await client.readFile(config.appsFile);
  if (!appsRead.ok) {
    say('live-status', appsRead.missing
      ? `There is no ${config.appsFile} in the repo yet, so the apps cannot be listed.`
      : `GitHub would not give the app list: ${appsRead.message || appsRead.status}`, 'bad');
    body.innerHTML = '';
    return;
  }
  try {
    apps = JSON.parse(appsRead.text).apps.map(B.normaliseApp);
  } catch {
    say('live-status', `The file ${config.appsFile} in the repo is not readable as a list of apps. Nothing was changed.`, 'bad');
    return;
  }

  const home = await fetch(site('index.html'), { method: 'HEAD', cache: 'no-store' }).catch(() => null);
  const homeLine = home && home.ok
    ? `The public home page answers ${home.status}.`
    : `The public home page could not be checked from this page${home ? ` (it answered ${home.status})` : ''}. Open ${config.siteUrl} yourself to be sure.`;
  out.push(`<p>${B.escapeHtml(homeLine)}</p>`);

  const last = await client.lastCommit();
  out.push(last
    ? `<p>Last change on GitHub: ${B.escapeHtml(last.message.split('\n')[0])} (commit ${last.short}, ${B.escapeHtml(last.date.replace('T', ' ').replace('Z', ' UTC'))}).</p>`
    : '<p>The last change on GitHub could not be read.</p>');

  const rows = [];
  for (const app of apps) {
    const pageUrl = site(B.appPath(app));
    const apkUrl = site(app.apk);
    const pageRes = await fetch(pageUrl, { method: 'HEAD', cache: 'no-store' }).catch(() => null);
    const apkRes = await fetch(apkUrl, { method: 'HEAD', cache: 'no-store' }).catch(() => null);
    const pageNote = pageRes && pageRes.ok ? `page answers ${pageRes.status}` : `page ${pageRes ? `answers ${pageRes.status}` : 'could not be checked'}`;
    let apkNote = apkRes && apkRes.ok ? `file answers ${apkRes.status}` : `file ${apkRes ? `answers ${apkRes.status}` : 'could not be checked'}`;
    const length = apkRes && apkRes.ok ? Number(apkRes.headers.get('content-length')) : 0;
    if (length && app.size && length !== app.size) {
      apkNote += `. The page says ${B.bytesLabel(app.size)} bytes and the file is ${B.bytesLabel(length)} bytes, so the page and the file do not agree.`;
    } else if (length && app.size) {
      apkNote += `, ${B.bytesLabel(length)} bytes, the same as the page says`;
    }
    rows.push(`<li><strong>${B.escapeHtml(app.name)}</strong> version ${B.escapeHtml(app.version)} (build ${B.escapeHtml(app.versionCode)}), ${B.sizeWords(app.size)}, ${B.escapeHtml(app.android)}, package <code>${B.escapeHtml(app.package)}</code>.
<p class="meta"><a href="${pageUrl}">${B.escapeHtml(pageUrl)}</a> - ${B.escapeHtml(pageNote)}. <a href="${apkUrl}">${B.escapeHtml(app.apk)}</a> - ${B.escapeHtml(apkNote)}.</p></li>`);
  }
  out.push(`<h3>The ${apps.length === 1 ? 'app' : 'apps'} on the site</h3>`);
  out.push(rows.length ? `<ul>${rows.join('')}</ul>` : '<p class="empty">No apps are listed yet.</p>');

  body.innerHTML = out.join('\n');
  renderAppList();
  say('live-status', `Checked just now: ${apps.length} ${apps.length === 1 ? 'app' : 'apps'} on the site.`);
  log(`Checked the live site: ${apps.map((a) => a.name).join(', ') || 'no apps'}.`);
}

// ---------- the app list ----------

function renderAppList() {
  const list = $('app-list');
  list.innerHTML = '';
  if (!apps.length) {
    list.innerHTML = '<li class="empty">No apps are listed yet.</li>';
    return;
  }
  for (const app of apps) {
    const li = document.createElement('li');
    const text = document.createElement('p');
    text.innerHTML = `<strong>${B.escapeHtml(app.name)}</strong> version ${B.escapeHtml(app.version)} (build ${B.escapeHtml(app.versionCode)}), ${B.sizeWords(app.size)}, ${B.escapeHtml(app.android)}.
<span class="meta">Page ${B.escapeHtml(B.appPath(app))}, file ${B.escapeHtml(app.apk)}.</span>`;
    const actions = document.createElement('p');
    actions.className = 'actions';
    const change = document.createElement('button');
    change.type = 'button';
    change.textContent = `Change ${app.name}`;
    change.addEventListener('click', () => fillForm(app));
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'secondary';
    del.textContent = `Delete ${app.name}`;
    del.addEventListener('click', () => askDelete(app));
    actions.append(change, del);
    li.append(text, actions);
    list.append(li);
  }
}

// ---------- the app form ----------

function factsHtml(app) {
  return `<dl class="facts">
<dt>Version</dt><dd>${B.escapeHtml(app.version)} (build ${B.escapeHtml(app.versionCode)})</dd>
<dt>Size</dt><dd>${B.sizeWords(app.size)} (${B.bytesLabel(app.size)} bytes)</dd>
<dt>Works on</dt><dd>${B.escapeHtml(app.android)}</dd>
<dt>Package name</dt><dd><code>${B.escapeHtml(app.package)}</code></dd>
</dl>`;
}

function fillForm(app) {
  editing = app || null;
  apkFile = null;
  apkFacts = null;
  $('app-apk').value = '';
  $('form-heading').textContent = app ? `Change ${app.name}` : 'Add an app';
  $('form-intro').textContent = app
    ? `You are changing ${app.name}. Its page address, ${B.appPath(app)}, stays the same. Leave the file empty to keep the build that is on the site now.`
    : 'The version, the version code, the package name and the size are read from the APK file itself, never typed. The page address is made from the name and stays the same afterwards, so links keep working.';
  $('app-name').value = app ? app.name : '';
  $('app-what').value = app ? app.what : '';
  $('app-who').value = app ? app.who : '';
  $('app-does').value = app ? (app.does || []).join('\n') : '';
  $('app-news').value = app ? (app.news || []).join('\n') : '';
  $('app-want').value = app ? app.want : '';
  $('app-warn').value = app ? (app.warn || '') : '';
  $('cancel-edit').hidden = !app;
  $('apk-facts').textContent = app
    ? `On the site now: version ${app.version} (build ${app.versionCode}), ${B.sizeWords(app.size)}, package ${app.package}.`
    : 'Choose an APK and this page reads its version, package and size out of the file.';
  $('apk-facts-body').innerHTML = app ? factsHtml(app) : '';
  say('form-status', '');
  $('app-name').focus();
}

$('app-apk').addEventListener('change', async () => {
  apkFile = $('app-apk').files[0] || null;
  apkFacts = null;
  $('apk-facts-body').innerHTML = '';
  if (!apkFile) return;
  if (apkFile.size > 100 * 1024 * 1024) {
    say('apk-facts', `That file is ${B.sizeWords(apkFile.size)}. GitHub refuses a single file over 100 MB, so nothing was read and nothing will be sent.`, 'bad');
    $('app-apk').value = '';
    apkFile = null;
    return;
  }
  say('apk-facts', `Reading the version and package out of ${apkFile.name}...`);
  try {
    apkFacts = await readApkFacts(apkFile);
    say('apk-facts', `Read from the file itself: version ${apkFacts.versionName} (build ${apkFacts.versionCode}), package ${apkFacts.package}, ${B.sizeWords(apkFacts.size)}, ${B.androidName(apkFacts.minSdk)}.`);
    $('apk-facts-body').innerHTML = factsHtml({ ...apkFacts, version: apkFacts.versionName, versionCode: apkFacts.versionCode, android: B.androidName(apkFacts.minSdk) });
  } catch (err) {
    say('apk-facts', `${err.message} Without the version from the file this page will not publish the app, because the page and the file have to agree.`, 'bad');
    log(`Could not read ${apkFile.name}: ${err.message}`);
  }
});

$('cancel-edit').addEventListener('click', () => fillForm(null));

function formApp() {
  const name = $('app-name').value.trim();
  const record = B.normaliseApp({
    slug: editing ? editing.slug : B.makeSlug(name),
    name,
    what: $('app-what').value.trim(),
    who: $('app-who').value.trim(),
    want: $('app-want').value.trim(),
    warn: $('app-warn').value.trim(),
    does: $('app-does').value.split('\n'),
    news: $('app-news').value.split('\n'),
    apk: editing ? editing.apk : undefined,
    version: editing ? editing.version : '',
    versionCode: editing ? editing.versionCode : 0,
    package: editing ? editing.package : '',
    size: editing ? editing.size : 0,
    minSdk: editing ? editing.minSdk : 0,
    android: editing ? editing.android : '',
  });
  if (apkFacts) {
    record.version = apkFacts.versionName;
    record.versionCode = apkFacts.versionCode;
    record.package = apkFacts.package;
    record.size = apkFacts.size;
    record.minSdk = apkFacts.minSdk;
    record.android = B.androidName(apkFacts.minSdk);
  }
  return record;
}

async function saveApp() {
  if (!client) return say('form-status', 'Save a token first: nothing can be sent to GitHub without one. Nothing was changed.', 'bad');
  const record = formApp();
  if (!record.name) return say('form-status', 'Give the app a name first. Nothing was sent.', 'bad');
  if (!record.what) return say('form-status', 'Write the one line about what the app does: it is used on the cards and on the app page. Nothing was sent.', 'bad');
  if (!record.who) return say('form-status', 'Write who the app is for. Nothing was sent.', 'bad');
  if (!editing && !apkFacts) return say('form-status', 'Choose the APK file first. The version, package and size come from the file, not from typing. Nothing was sent.', 'bad');
  if (!record.version || !record.package) return say('form-status', 'This app has no version or package name yet, and both come from the APK. Choose the file first. Nothing was sent.', 'bad');
  if (!editing && apps.some((a) => a.slug === record.slug)) {
    return say('form-status', `There is already an app whose page is ${B.appPath(record)}. Give this one a different name. Nothing was sent.`, 'bad');
  }

  const ordered = editing
    ? apps.map((a) => (a.slug === editing.slug ? record : a))
    : apps.concat([record]);

  say('form-status', 'Reading the pages that have to change...');
  const indexFile = await client.readFile('index.html');
  const appsFile = await client.readFile('apps.html');
  if (!indexFile.ok || !appsFile.ok) {
    return say('form-status', 'The home page or the apps page could not be read from GitHub, so nothing was changed.', 'bad');
  }
  let idx = B.replaceRegion(indexFile.text, 'cards', B.cardsHtml(ordered));
  if (idx) idx = B.replaceRegion(idx, 'meta', `<meta name="description" content="${B.escapeHtml(B.indexDescription(ordered))}">`);
  let ap = B.replaceRegion(appsFile.text, 'appslede', B.appsLedeHtml(ordered));
  if (ap) ap = B.replaceRegion(ap, 'appsheading', B.appsHeadingHtml(ordered));
  if (ap) ap = B.replaceRegion(ap, 'cards', B.cardsHtml(ordered));
  if (ap) ap = B.replaceRegion(ap, 'which', B.whichHtml(ordered));
  if (ap) ap = B.replaceRegion(ap, 'meta', `<meta name="description" content="${B.escapeHtml(B.appsDescription(ordered))}">`);
  if (!idx || !ap) {
    return say('form-status', 'The home page or the apps page has no marker where the app cards go, so nothing was changed. That is a fault in the site files, not in what you typed.', 'bad');
  }

  const files = [
    { path: config.appsFile, content: `${JSON.stringify({ apps: ordered }, null, 2)}\n` },
    { path: B.appPath(record), content: B.appPageHtml(record) },
    { path: 'index.html', content: idx },
    { path: 'apps.html', content: ap },
  ];
  const searchRead = await client.readFile(config.searchIndex);
  files.push({ path: config.searchIndex, content: B.searchIndexSource(ordered, searchRead.ok ? searchRead.text : '') });
  if (apkFile && apkFacts) {
    say('form-status', 'Sending the APK to GitHub. Large files take a moment...');
    files.push({ path: record.apk, content: toBase64(new Uint8Array(await apkFile.arrayBuffer())), encoding: 'base64' });
  }

  const result = await client.commit({
    files,
    message: `${editing ? 'Change' : 'Add'} ${record.name} ${record.version}`,
    onProgress: (loaded, total) => say('form-status', `Sending the APK: ${Math.round((loaded / total) * 100)} percent.`),
  });
  if (!result.ok) {
    return say('form-status', `GitHub refused the change: ${result.message} Nothing was changed.`, 'bad');
  }
  apps = ordered;
  renderAppList();
  say('form-status', `Saved. ${record.name} ${record.version} is in the repo as commit ${result.sha.slice(0, 7)}. The public pages rebuild in about a minute, then ${site(B.appPath(record))} is live.`, 'ok');
  log(`Saved ${record.name} ${record.version} in commit ${result.sha.slice(0, 7)}.`);
  fillForm(null);
  setTimeout(() => checkLive(), 45000);
}

$('save-app').addEventListener('click', saveApp);

// ---------- deleting ----------

function askDelete(app) {
  $('delete-section').hidden = false;
  const users = apps.filter((a) => a.apk === app.apk && a.slug !== app.slug);
  const body = $('delete-body');
  body.innerHTML = `<p><strong>Delete ${B.escapeHtml(app.name)}?</strong> These things disappear from the site:</p>
<ul>
<li>its page, ${B.escapeHtml(B.appPath(app))}</li>
<li>its card on the home page and on the apps page</li>
<li>its line in the search index</li>
<li>${users.length ? `nothing of its file, because ${B.escapeHtml(users.map((a) => a.name).join(', '))} uses ${B.escapeHtml(app.apk)} too` : `its file, ${B.escapeHtml(app.apk)} (${B.sizeWords(app.size)})`}</li>
</ul>
<p>Every other page and file stays exactly as it is. The public pages rebuild in about a minute, and the address ${B.escapeHtml(B.appPath(app))} then answers that the page is not there.</p>
<p class="actions"><button type="button" id="confirm-delete">Yes, delete ${B.escapeHtml(app.name)}</button> <button type="button" id="cancel-delete" class="secondary">Keep it</button></p>`;
  say('delete-status', '');
  $('confirm-delete').addEventListener('click', () => doDelete(app, users.length === 0));
  $('cancel-delete').addEventListener('click', () => {
    $('delete-section').hidden = true;
    $('delete-body').innerHTML = '';
    say('delete-status', `${app.name} was not deleted. Nothing was changed.`);
  });
  $('confirm-delete').focus();
}

async function doDelete(app, removeFile) {
  if (!client) return say('delete-status', 'Save a token first. Nothing was changed.', 'bad');
  say('delete-status', `Deleting ${app.name}...`);
  const ordered = apps.filter((a) => a.slug !== app.slug);
  const indexFile = await client.readFile('index.html');
  const appsFile = await client.readFile('apps.html');
  if (!indexFile.ok || !appsFile.ok) return say('delete-status', 'The home page or the apps page could not be read from GitHub, so nothing was changed.', 'bad');
  let idx = B.replaceRegion(indexFile.text, 'cards', B.cardsHtml(ordered));
  if (idx) idx = B.replaceRegion(idx, 'meta', `<meta name="description" content="${B.escapeHtml(B.indexDescription(ordered))}">`);
  let ap = B.replaceRegion(appsFile.text, 'appslede', B.appsLedeHtml(ordered));
  if (ap) ap = B.replaceRegion(ap, 'appsheading', B.appsHeadingHtml(ordered));
  if (ap) ap = B.replaceRegion(ap, 'cards', B.cardsHtml(ordered));
  if (ap) ap = B.replaceRegion(ap, 'which', B.whichHtml(ordered));
  if (ap) ap = B.replaceRegion(ap, 'meta', `<meta name="description" content="${B.escapeHtml(B.appsDescription(ordered))}">`);
  if (!idx || !ap) return say('delete-status', 'The home page or the apps page has no marker where the app cards go, so nothing was changed.', 'bad');
  const searchRead = await client.readFile(config.searchIndex);
  const files = [
    { path: config.appsFile, content: `${JSON.stringify({ apps: ordered }, null, 2)}\n` },
    { path: 'index.html', content: idx },
    { path: 'apps.html', content: ap },
    { path: config.searchIndex, content: B.searchIndexSource(ordered, searchRead.ok ? searchRead.text : '') },
  ];
  const deletes = [B.appPath(app)];
  if (removeFile) deletes.push(app.apk);
  const result = await client.commit({ files, deletes, message: `Delete ${app.name}` });
  if (!result.ok) return say('delete-status', `GitHub refused the delete: ${result.message} Nothing was changed.`, 'bad');
  apps = ordered;
  renderAppList();
  $('delete-body').innerHTML = '';
  $('delete-section').hidden = true;
  say('delete-status', `Deleted ${app.name} in commit ${result.sha.slice(0, 7)}. Its page, card and search line are gone${removeFile ? ', and its file is gone' : ''}. The public pages rebuild in about a minute.`, 'ok');
  log(`Deleted ${app.name} in commit ${result.sha.slice(0, 7)}.`);
  setTimeout(() => checkLive(), 45000);
}

// ---------- page text ----------

const choose = $('page-choose');
for (const page of config.pages) {
  const option = document.createElement('option');
  option.value = page.path;
  option.textContent = page.title;
  choose.append(option);
}

async function loadPage(path) {
  if (!client) return say('pages-status', 'Save a token first: the page is read from GitHub. Nothing was changed.', 'bad');
  if (!path) {
    $('page-fields').innerHTML = '';
    openPage = null;
    return;
  }
  say('pages-status', `Reading ${path} from GitHub...`);
  const read = await client.readFile(path);
  if (!read.ok) return say('pages-status', `${path} could not be read from GitHub, so nothing was changed.`, 'bad');
  openPage = path;
  openPageHtml = read.text;
  const fields = B.editFields(openPageHtml);
  const wrap = $('page-fields');
  wrap.innerHTML = '';
  if (!fields.length) {
    say('pages-status', `${path} has no editable text marked yet.`);
    return;
  }
  const title = (config.pages.find((p) => p.path === path) || {}).title || path;
  const legend = document.createElement('h3');
  legend.textContent = `${title}: ${fields.length} pieces of text`;
  wrap.append(legend);
  for (const field of fields) {
    const div = document.createElement('div');
    div.className = 'field';
    const label = document.createElement('label');
    label.setAttribute('for', `edit-${field.key}`);
    label.textContent = `${field.label}`;
    const area = document.createElement('textarea');
    area.id = `edit-${field.key}`;
    area.dataset.key = field.key;
    area.rows = Math.min(8, Math.max(2, Math.ceil(field.value.length / 70)));
    area.value = field.value;
    div.append(label, area);
    wrap.append(div);
  }
  say('pages-status', `${title} is ready to edit. ${fields.length} pieces of text. Change what you want, then choose Save this page.`);
}

choose.addEventListener('change', () => loadPage(choose.value));

$('save-page').addEventListener('click', async () => {
  if (!client || !openPage) return say('pages-status', 'Choose a page first. Nothing was saved.', 'bad');
  const edits = {};
  for (const area of $('page-fields').querySelectorAll('textarea[data-key]')) {
    const key = area.dataset.key;
    const original = B.editFields(openPageHtml).find((f) => f.key === key);
    if (!original) continue;
    if (area.value.trim() !== original.value) edits[key] = area.value.trim();
  }
  if (!Object.keys(edits).length) return say('pages-status', 'Nothing was changed, so nothing was sent.');
  const applied = B.applyEdits(openPageHtml, edits);
  if (!applied.ok) return say('pages-status', applied.message, 'bad');
  const title = (config.pages.find((p) => p.path === openPage) || {}).title || openPage;
  const result = await client.commit({
    files: [{ path: openPage, content: applied.html }],
    message: `Change the words on ${title}`,
  });
  if (!result.ok) return say('pages-status', `GitHub refused the change: ${result.message} Nothing was changed.`, 'bad');
  openPageHtml = applied.html;
  say('pages-status', `Saved. The words on ${title} changed in commit ${result.sha.slice(0, 7)}. The public page rebuilds in about a minute, then ${site(openPage)} shows them.`, 'ok');
  log(`Saved text on ${openPage} in commit ${result.sha.slice(0, 7)}.`);
  setTimeout(() => checkLive(), 45000);
});

// ---------- token ----------

$('save-token').addEventListener('click', async () => {
  const value = $('token').value.trim();
  if (!value) return say('token-status', 'Paste a token first.', 'bad');
  token = value;
  localStorage.setItem(TOKEN_KEY, token);
  $('token').value = '';
  const ok = await connect();
  if (ok) {
    fillForm(null);
    await checkLive();
  }
});

$('forget-token').addEventListener('click', () => {
  localStorage.removeItem(TOKEN_KEY);
  token = '';
  client = null;
  apps = [];
  $('live-body').innerHTML = '<p class="empty">Nothing read yet. Save a token above.</p>';
  $('app-list').innerHTML = '<li class="empty">Nothing read yet.</li>';
  say('token-status', 'The token is gone from this browser. Nothing on the site changed.');
});

$('refresh-live').addEventListener('click', checkLive);

// ---------- start ----------

const saved = localStorage.getItem(TOKEN_KEY);
if (saved) {
  token = saved;
  say('token-status', 'Using the token saved on this device.');
  const ok = await connect();
  if (ok) {
    fillForm(null);
    await checkLive();
  }
} else {
  say('token-status', 'Paste a GitHub token above and choose Save on this device to begin.');
  fillForm(null);
}
