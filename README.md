# GET Proxy

A local proxy server that lets an AI web client make authenticated API calls
using only HTTP GET requests. Parameters are encoded into URL path segments;
the proxy reconstructs and forwards the real request.

## Status

Working locally. External access blocked by Charter/Spectrum's CUJO security
service intercepting ngrok traffic (both HTTP and HTTPS). Not yet tested
end-to-end from web client.

**Next session:** disable CUJO on router or switch to Cloudflare Tunnel, then
run the full test from the web chat.

---

## Setup

```powershell
cd C:\projects\get-proxy
node server.js
```

In a second terminal, expose it publicly. Pick one:

**Option A: Cloudflare Tunnel (recommended — bypasses Charter/CUJO)**
```powershell
# Install once
winget install Cloudflare.cloudflared

# Run each session
cloudflared tunnel --url http://localhost:3000
```

**Option B: ngrok (blocked by Charter CUJO on current network)**
```powershell
ngrok http 3000
```

**Option C: serveo.net (SSH-based, bypasses ISP filtering)**
```bash
ssh -R 80:localhost:3000 serveo.net
```

Verify the server is reachable:
```
GET https://YOUR_PUBLIC_URL/ping
→ {"ok":true}
```

## Shutdown

```powershell
Stop-Process -Name "node","ngrok" -Force
# or for cloudflared:
Stop-Process -Name "node","cloudflared" -Force
```

---

## Routes

### Health check
```
GET /ping
```

### GitHub shortcuts
```
GET /:token/list-repos/:username
GET /:token/list-issues/:owner/:repo
GET /:token/get-issue/:owner/:repo/:issue_number
GET /:token/create-issue/:owner/:repo/:title/:body
GET /:token/comment/:owner/:repo/:issue_number/:body
GET /:token/close-issue/:owner/:repo/:issue_number
```

### Generic proxy (any HTTP request to an allowed host)

Restricted to `api.github.com` — requests to any other host are rejected
with `403`. Edit `ALLOWED_HOSTS` in `server.js` to widen this.

**Step 1 — build the encoded URL:**
```
GET /:token/build?method=POST&url=TARGET_URL&body={"key":"val"}
→ { proxy_url, full_url, decoded }
```

**Step 2 — execute it:**
```
GET /:token/x/:b64blob
→ target API response, same status code
```

The blob is `base64url(JSON.stringify({ method, url, body?, headers? }))`.
Clients that can compute base64 can skip step 1.

---

## GitHub Token

Create a **Fine-grained PAT** scoped to the target repo with **Issues: Read and Write**.

Settings → Developer settings → Personal access tokens → Fine-grained tokens

Token goes in the `:token` path segment.

**⚠️ The token lives in the URL, not a header.** Any tunnel provider,
proxy, or browser in the request path can capture it in access logs or
history — treat every full proxy URL as a credential. Prefer short-lived,
narrowly-scoped fine-grained PATs, and rotate/revoke the token when you're
done with a session.

---

## Web Chat Prompt

Paste this into the web chat (fill in your values):

```
You have access to a GET proxy at https://YOUR_PUBLIC_URL.
Your GitHub token is YOUR_TOKEN.

To make any HTTP request:
  1. GET /YOUR_TOKEN/build?method=POST&url=TARGET&body={...}
     → returns { full_url }
  2. GET {full_url}
     → returns the real API response

GitHub shortcuts (no build step needed):
  /YOUR_TOKEN/list-repos/USERNAME
  /YOUR_TOKEN/list-issues/OWNER/REPO
  /YOUR_TOKEN/create-issue/OWNER/REPO/TITLE/BODY
  /YOUR_TOKEN/comment/OWNER/REPO/NUMBER/BODY
  /YOUR_TOKEN/close-issue/OWNER/REPO/NUMBER

Start by fetching /ping to confirm the proxy is reachable.
```

---

## Testing

Local sanity check (no public URL needed):
```bash
node test.js YOUR_GITHUB_TOKEN YOUR_GITHUB_USERNAME
```

Tests ping → list repos → list issues → create issue → comment on issue.
Prints the URL of the created issue so you can close it manually.
Only touches your own repos.
```
