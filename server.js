const express = require('express');
const fetch = require('node-fetch');

const app = express();
const PORT = 3000;

const GH = 'https://api.github.com';
const ALLOWED_HOSTS = ['api.github.com'];

function isAllowedUrl(url) {
  try {
    return ALLOWED_HOSTS.includes(new URL(url).hostname);
  } catch {
    return false;
  }
}
const HEADERS = (token) => ({
  'Authorization': `Bearer ${token}`,
  'Accept': 'application/vnd.github+json',
  'User-Agent': 'get-proxy/1.0',
  'Content-Type': 'application/json',
  'X-GitHub-Api-Version': '2022-11-28',
});

function decode(s) {
  return decodeURIComponent(s);
}

async function ghGet(token, url) {
  console.log(`  → GET ${url}`);
  const res = await fetch(url, { headers: HEADERS(token) });
  const body = await res.json();
  return { status: res.status, body };
}

async function ghPost(token, url, data) {
  console.log(`  → POST ${url}`, data);
  const res = await fetch(url, {
    method: 'POST',
    headers: HEADERS(token),
    body: JSON.stringify(data),
  });
  const body = await res.json();
  return { status: res.status, body };
}

async function ghPatch(token, url, data) {
  console.log(`  → PATCH ${url}`, data);
  const res = await fetch(url, {
    method: 'PATCH',
    headers: HEADERS(token),
    body: JSON.stringify(data),
  });
  const body = await res.json();
  return { status: res.status, body };
}

// Health check
app.get('/ping', (req, res) => {
  console.log('[ping]');
  res.json({ ok: true });
});

// List repos for a user
app.get('/:token/list-repos/:username', async (req, res) => {
  const { token, username } = req.params;
  console.log(`[list-repos] ${decode(username)}`);
  try {
    const { status, body } = await ghGet(
      token,
      `${GH}/users/${decode(username)}/repos?per_page=20`
    );
    res.status(status).json(body);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// List open issues for a repo
app.get('/:token/list-issues/:owner/:repo', async (req, res) => {
  const { token, owner, repo } = req.params;
  console.log(`[list-issues] ${decode(owner)}/${decode(repo)}`);
  try {
    const { status, body } = await ghGet(
      token,
      `${GH}/repos/${decode(owner)}/${decode(repo)}/issues?state=open`
    );
    res.status(status).json(body);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Get a single issue
app.get('/:token/get-issue/:owner/:repo/:issue_number', async (req, res) => {
  const { token, owner, repo, issue_number } = req.params;
  console.log(`[get-issue] ${decode(owner)}/${decode(repo)}#${issue_number}`);
  try {
    const { status, body } = await ghGet(
      token,
      `${GH}/repos/${decode(owner)}/${decode(repo)}/issues/${issue_number}`
    );
    res.status(status).json(body);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Create issue
app.get('/:token/create-issue/:owner/:repo/:title/:body', async (req, res) => {
  const { token, owner, repo, title, body } = req.params;
  const t = decode(title);
  const b = decode(body);
  console.log(`[create-issue] ${decode(owner)}/${decode(repo)} "${t}"`);
  try {
    const { status, body: ghBody } = await ghPost(
      token,
      `${GH}/repos/${decode(owner)}/${decode(repo)}/issues`,
      { title: t, body: b }
    );
    res.status(status).json(ghBody);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Add comment to issue
app.get('/:token/comment/:owner/:repo/:issue_number/:body', async (req, res) => {
  const { token, owner, repo, issue_number, body } = req.params;
  const b = decode(body);
  console.log(`[comment] ${decode(owner)}/${decode(repo)}#${issue_number}`);
  try {
    const { status, body: ghBody } = await ghPost(
      token,
      `${GH}/repos/${decode(owner)}/${decode(repo)}/issues/${issue_number}/comments`,
      { body: b }
    );
    res.status(status).json(ghBody);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Close an issue (PATCH state=closed)
app.get('/:token/close-issue/:owner/:repo/:issue_number', async (req, res) => {
  const { token, owner, repo, issue_number } = req.params;
  console.log(`[close-issue] ${decode(owner)}/${decode(repo)}#${issue_number}`);
  try {
    const { status, body } = await ghPatch(
      token,
      `${GH}/repos/${decode(owner)}/${decode(repo)}/issues/${issue_number}`,
      { state: 'closed' }
    );
    res.status(status).json(body);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ─── Generic proxy ───────────────────────────────────────────────────────────
//
// Two-step flow for web-chat clients that can't compute base64 themselves:
//
//   Step 1 — build the encoded URL:
//     GET /:token/build?method=POST&url=https://...&body={"key":"val"}
//     → { proxy_url, full_url }
//
//   Step 2 — execute it:
//     GET /:token/x/:b64blob
//     (b64blob = base64url of JSON { method, url, body?, headers? })
//
// Clients that CAN compute base64 can skip step 1 entirely.

// Builder: converts human-readable query params → encoded proxy URL
app.get('/:token/build', (req, res) => {
  const { token } = req.params;
  const { method = 'GET', url, body, headers } = req.query;

  if (!url) {
    return res.status(400).json({ error: '?url= is required' });
  }

  if (!isAllowedUrl(url)) {
    return res.status(403).json({ error: `url must target an allowed host: ${ALLOWED_HOSTS.join(', ')}` });
  }

  const reqObj = { method: method.toUpperCase(), url };

  if (body) {
    try { reqObj.body = JSON.parse(body); }
    catch { reqObj.body = body; }
  }

  if (headers) {
    try { reqObj.headers = JSON.parse(headers); }
    catch { /* ignore malformed headers */ }
  }

  const blob = Buffer.from(JSON.stringify(reqObj)).toString('base64url');
  const proxyPath = `/${token}/x/${blob}`;

  console.log(`[build] ${reqObj.method} ${url}`);
  res.json({
    proxy_url: proxyPath,
    full_url: `http://localhost:${PORT}${proxyPath}`,
    decoded: reqObj,
  });
});

// Executor: decodes the blob and fires the real request
app.get('/:token/x/:blob', async (req, res) => {
  const { token, blob } = req.params;

  let reqObj;
  try {
    reqObj = JSON.parse(Buffer.from(blob, 'base64url').toString('utf8'));
  } catch (e) {
    return res.status(400).json({ error: 'Invalid base64url blob: ' + e.message });
  }

  const { method = 'GET', url, body, headers: extraHeaders = {} } = reqObj;

  if (!url) {
    return res.status(400).json({ error: 'blob must contain a "url" field' });
  }

  if (!isAllowedUrl(url)) {
    return res.status(403).json({ error: `url must target an allowed host: ${ALLOWED_HOSTS.join(', ')}` });
  }

  console.log(`[x] ${method} ${url}`, body || '');

  const options = {
    method: method.toUpperCase(),
    headers: { ...HEADERS(token), ...extraHeaders },
  };

  if (body && !['GET', 'HEAD'].includes(method.toUpperCase())) {
    options.body = JSON.stringify(body);
  }

  try {
    const ghRes = await fetch(url, options);
    let ghBody;
    const ct = ghRes.headers.get('content-type') || '';
    if (ct.includes('application/json')) {
      ghBody = await ghRes.json();
    } else {
      ghBody = { text: await ghRes.text() };
    }
    res.status(ghRes.status).json(ghBody);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.listen(PORT, () => {
  console.log(`GET Proxy running on port ${PORT}`);
  console.log(`Test it: http://localhost:${PORT}/ping`);
  console.log(`For external access: run 'ngrok http ${PORT}' in another terminal`);
});
