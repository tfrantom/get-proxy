// Usage: node test.js YOUR_GITHUB_TOKEN YOUR_GITHUB_USERNAME
const fetch = require('node-fetch');

const BASE = 'http://localhost:3000';
const [,, TOKEN, USERNAME] = process.argv;

if (!TOKEN || !USERNAME) {
  console.error('Usage: node test.js YOUR_GITHUB_TOKEN YOUR_GITHUB_USERNAME');
  process.exit(1);
}

async function get(path) {
  const url = `${BASE}${path}`;
  const res = await fetch(url);
  const body = await res.json();
  return { status: res.status, body };
}

async function run() {
  let ok = true;

  // 1. Ping
  try {
    const { body } = await get('/ping');
    if (body.ok) {
      console.log('[ping] ok');
    } else {
      console.error('[ping] FAILED', body);
      ok = false;
    }
  } catch (e) {
    console.error('[ping] ERROR — is the server running?', e.message);
    process.exit(1);
  }

  // 2. Find a repo with issues enabled
  let testRepo = null;
  try {
    const { body: repos } = await get(`/${TOKEN}/list-repos/${USERNAME}`);
    if (!Array.isArray(repos)) {
      console.error('[list-repos] FAILED', repos);
      ok = false;
    } else {
      const candidate = repos.find(r => r.has_issues && !r.fork && !r.archived);
      if (!candidate) {
        console.error('[list-repos] No suitable repo found (needs issues enabled, not a fork, not archived)');
        ok = false;
      } else {
        testRepo = candidate.name;
        console.log(`[list-repos] Found repo to test against: ${USERNAME}/${testRepo}`);
      }
    }
  } catch (e) {
    console.error('[list-repos] ERROR', e.message);
    ok = false;
  }

  if (!testRepo) {
    console.error('\nCannot continue without a test repo.');
    process.exit(1);
  }

  // 3. List up to 3 open issues (read only)
  try {
    const { body: issues } = await get(`/${TOKEN}/list-issues/${USERNAME}/${testRepo}`);
    if (!Array.isArray(issues)) {
      console.error('[list-issues] FAILED', issues);
      ok = false;
    } else {
      const preview = issues.slice(0, 3).map(i => `#${i.number} ${i.title}`).join(', ') || '(none)';
      console.log(`[list-issues] ${USERNAME}/${testRepo} → ${issues.length} open issue(s): ${preview}`);
    }
  } catch (e) {
    console.error('[list-issues] ERROR', e.message);
    ok = false;
  }

  // 4. Create a test issue on the user's own repo
  let issueNumber = null;
  let issueUrl = null;
  const title = 'proxy-test';
  const body = 'This+is+a+test+issue+from+the+GET+proxy.+Safe+to+close.';
  try {
    const { status, body: issue } = await get(
      `/${TOKEN}/create-issue/${USERNAME}/${testRepo}/${title}/${body}`
    );
    if (status === 201 && issue.number) {
      issueNumber = issue.number;
      issueUrl = issue.html_url;
      console.log(`[create-issue] Created: ${issueUrl}`);
    } else {
      console.error(`[create-issue] FAILED (${status})`, issue);
      ok = false;
    }
  } catch (e) {
    console.error('[create-issue] ERROR', e.message);
    ok = false;
  }

  if (!issueNumber) {
    console.error('\nCannot continue without a created issue.');
    process.exit(1);
  }

  // 5. Add a comment to the new issue
  const comment = 'Proxy+confirmed+working.+Closing+this.';
  try {
    const { status, body: c } = await get(
      `/${TOKEN}/comment/${USERNAME}/${testRepo}/${issueNumber}/${comment}`
    );
    if (status === 201) {
      console.log(`[comment] Comment added: "${c.body}"`);
    } else {
      console.error(`[comment] FAILED (${status})`, c);
      ok = false;
    }
  } catch (e) {
    console.error('[comment] ERROR', e.message);
    ok = false;
  }

  // Summary
  console.log('');
  if (ok) {
    console.log('✅ All checks passed.');
  } else {
    console.log('⚠️  Some checks failed — review output above.');
  }
  console.log(`👉 Go close ${issueUrl}`);
  console.log(`👉 Then paste your ngrok/public URL into the web chat to proceed.`);
  console.log('');
  console.log('⚠️  Do NOT point this at third-party repos until confirmed in web chat.');
}

run().catch(e => {
  console.error('Unexpected error:', e);
  process.exit(1);
});
