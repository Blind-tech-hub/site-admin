// Talks to the GitHub REST API straight from the browser, with the token the
// person pasted in. The token is never written into the repo and is sent
// nowhere except api.github.com.
const API = 'https://api.github.com';

export function toBase64(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export function fromBase64(text) {
  const binary = atob(String(text || '').replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function headers(token) {
  return {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

async function api(path, { method = 'GET', token, body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { ...headers(token), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { ok: res.ok, status: res.status, data };
}

function postJsonWithProgress(url, body, token, onProgress) {
  if (typeof XMLHttpRequest === 'undefined') {
    return api(url.replace(API, ''), { method: 'POST', token, body });
  }
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    const h = headers(token);
    Object.keys(h).forEach((key) => xhr.setRequestHeader(key, h[key]));
    xhr.setRequestHeader('Content-Type', 'application/json');
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onProgress) onProgress(event.loaded, event.total);
    };
    xhr.onload = () => {
      let data = null;
      try { data = xhr.responseText ? JSON.parse(xhr.responseText) : null; } catch { data = xhr.responseText; }
      resolve({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, data });
    };
    xhr.onerror = () => reject(new Error('network'));
    xhr.send(JSON.stringify(body));
  });
}

export function createClient({ owner, repo, branch = 'main', token, log }) {
  const base = `/repos/${owner}/${repo}`;
  // The commit this page made last. GitHub's branch ref can lag a few seconds
  // behind a write, so the next write builds on this instead of reading back a
  // branch that has not caught up yet.
  let known = null;
  const say = (line) => { if (log) log(line); };

  return {
    owner,
    repo,
    branch,

    async whoAmI() {
      const res = await api('/user', { token });
      if (res.status === 401) return { ok: false, status: 401, message: 'GitHub refused that token.' };
      if (!res.ok) return { ok: false, status: res.status, message: (res.data && res.data.message) || 'GitHub did not answer.' };
      return { ok: true, login: res.data.login };
    },

    async lastCommit() {
      const res = await api(`${base}/commits?per_page=1&sha=${branch}`, { token });
      if (!res.ok || !Array.isArray(res.data) || !res.data.length) return null;
      const c = res.data[0];
      return {
        sha: c.sha,
        short: String(c.sha || '').slice(0, 7),
        message: (c.commit && c.commit.message) || '',
        date: (c.commit && c.commit.committer && c.commit.committer.date) || '',
      };
    },

    // Read a text file. Returns {ok, text, sha} or {ok:false, missing:true} when
    // the file is not there yet.
    async readFile(path) {
      const res = await api(`${base}/contents/${encodeURI(path)}?ref=${branch}`, { token });
      if (res.status === 404) return { ok: false, missing: true, status: 404 };
      if (!res.ok) return { ok: false, status: res.status, message: (res.data && res.data.message) || `Could not read ${path}.` };
      const bytes = fromBase64(res.data.content);
      return { ok: true, text: new TextDecoder().decode(bytes), sha: res.data.sha, size: res.data.size };
    },

    // One commit for everything, so the site is never half-written. Retries when
    // GitHub says the branch moved under us.
    async commit({ files, deletes = [], message, onProgress }) {
      let lastError = null;
      for (let attempt = 0; attempt < 4; attempt += 1) {
        if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
        let headSha;
        let baseTree;
        if (attempt === 0 && known) {
          headSha = known.sha;
          baseTree = known.tree;
          say(`Using the commit this page just made (${headSha.slice(0, 7)}) as the parent.`);
        } else {
          const head = await api(`${base}/git/ref/heads/${branch}`, { token });
          if (!head.ok) {
            return { ok: false, status: head.status, message: (head.data && head.data.message) || 'Could not read the branch.' };
          }
          headSha = head.data.object.sha;
          say(`Branch ${branch} is at ${headSha.slice(0, 7)}; using it as the parent.`);
          const parent = await api(`${base}/git/commits/${headSha}`, { token });
          if (!parent.ok) {
            return { ok: false, status: parent.status, message: 'Could not read the last commit.' };
          }
          baseTree = parent.data.tree.sha;
        }
        const treeEntries = [];
        for (const file of files) {
          let blob;
          if (file.encoding === 'base64') {
            blob = await postJsonWithProgress(
              `${API}${base}/git/blobs`,
              { content: file.content, encoding: 'base64' },
              token,
              onProgress,
            );
          } else {
            blob = await api(`${base}/git/blobs`, {
              method: 'POST', token, body: { content: file.content, encoding: 'utf-8' },
            });
          }
          if (!blob.ok) {
            return {
              ok: false,
              status: blob.status,
              message: (blob.data && blob.data.message) || 'GitHub refused to store the file.',
            };
          }
          treeEntries.push({ path: file.path, mode: '100644', type: 'blob', sha: blob.data.sha });
        }
        for (const path of deletes) {
          treeEntries.push({ path, mode: '100644', type: 'blob', sha: null });
        }
        const tree = await api(`${base}/git/trees`, {
          method: 'POST', token, body: { base_tree: baseTree, tree: treeEntries },
        });
        if (!tree.ok) {
          lastError = { ok: false, status: tree.status, message: (tree.data && tree.data.message) || 'Could not build the commit.' };
          if (tree.status >= 500 || tree.status === 422 || tree.status === 409) continue;
          return lastError;
        }
        const commit = await api(`${base}/git/commits`, {
          method: 'POST', token, body: { message, tree: tree.data.sha, parents: [headSha] },
        });
        if (!commit.ok) {
          lastError = { ok: false, status: commit.status, message: (commit.data && commit.data.message) || 'Could not create the commit.' };
          if (commit.status >= 500 || commit.status === 422 || commit.status === 409) continue;
          return lastError;
        }
        const moved = await api(`${base}/git/refs/heads/${branch}`, {
          method: 'PATCH', token, body: { sha: commit.data.sha },
        });
        if (moved.ok) {
          known = { sha: commit.data.sha, tree: tree.data.sha };
          say(`Committed ${commit.data.sha.slice(0, 7)} to ${branch}.`);
          return { ok: true, sha: commit.data.sha };
        }
        say(`The branch refused ${commit.data.sha.slice(0, 7)}: ${moved.status} ${(moved.data && moved.data.message) || ''}`.trim());
        known = null;
        lastError = { ok: false, status: moved.status, message: (moved.data && moved.data.message) || 'Could not update the branch.' };
        if (moved.status !== 409 && moved.status !== 422 && moved.status < 500) return lastError;
      }
      return lastError || { ok: false, status: 500, message: 'The change did not go through.' };
    },
  };
}
