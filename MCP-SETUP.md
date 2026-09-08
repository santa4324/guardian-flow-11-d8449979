# StackShield MCP Server — Setup Guide

StackShield exposes a Model Context Protocol (MCP) server at `/api/mcp` so AI
assistants (Claude Code, Cursor, etc.) can run scans and read findings for your
connected projects.

## What you need

1. **A StackShield API key** — generated in the dashboard:
   Settings → **MCP Keys** (`/settings/mcp-keys`) → *Generate key*.
   - The raw key starts with `ss_` and is shown **only once** — save it
     somewhere safe. Keys are stored hashed (SHA-256) and can be revoked from
     the same page at any time.
2. **A connected project** — connect Supabase / GitHub / Vercel and pick a
   project/repo on the Scan page (`/scan`). The project reference is:
   - **Supabase:** the 20-char project ref (from `app.supabase.com/project/<ref>`)
   - **GitHub:** `owner/repo` (e.g. `acme/web-app`)
   - **Vercel:** the project ID (e.g. `prj_xxxxxxxx`)
   - You can list all of your connected projects with the
     `stackshield_list_projects` tool.

## Server endpoint

```
POST https://stackshield.org/api/mcp
Authorization: Bearer ss_your_api_key_here
Content-Type: application/json
```

If an MCP client cannot forward custom headers, use the equivalent query form:

```
POST https://stackshield.org/api/mcp?api_key=ss_your_api_key_here
```

The server speaks JSON-RPC 2.0 and implements the MCP `initialize`,
`tools/list`, and `tools/call` methods.

## Exposed tools

| Tool | Description |
| --- | --- |
| `stackshield_scan(provider, project_ref)` | Runs a real scan on the project and returns findings (severity, path, suggested fixes). Each run is saved to scan history. |
| `stackshield_get_findings(provider, project_ref)` | Returns the latest saved scan results without running a new scan. |
| `stackshield_list_projects()` | Lists your connected providers, project refs, and scan schedules. |
| `stackshield_account_status()` | Shows the authenticated plan and monthly fix entitlement without exposing secrets. |
| `stackshield_apply_fix(project_ref, provider, finding_id, fix_option_id, confirm)` | Re-scans, validates the selected option, enforces the monthly fix quota, and applies the approved fix. GitHub changes open a PR. |

## Quick test with curl

```bash
# 1. List tools
curl -X POST https://stackshield.org/api/mcp \
  -H "Authorization: Bearer ss_your_api_key_here" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","method":"tools/list","id":1}'

# 2. Run a scan on a connected GitHub repo
curl -X POST https://stackshield.org/api/mcp \
  -H "Authorization: Bearer ss_your_api_key_here" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","method":"tools/call","id":2,"params":{"name":"stackshield_scan","arguments":{"provider":"github","project_ref":"acme/web-app"}}}'

# 3. Read the latest saved findings
curl -X POST https://stackshield.org/api/mcp \
  -H "Authorization: Bearer ss_your_api_key_here" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","method":"tools/call","id":3,"params":{"name":"stackshield_get_findings","arguments":{"provider":"github","project_ref":"acme/web-app"}}}'
```

## Connecting Claude Code / Cursor

Claude Code supports remote MCP servers that speak HTTP + JSON-RPC. Register
StackShield as an MCP server with the endpoint URL and your API key as an
Authorization header:

```bash
claude mcp add stackshield \
  --transport http \
  --url https://stackshield.org/api/mcp \
  --header "Authorization: Bearer ss_your_api_key_here"
```

(If your MCP client only supports SSE or stdio transports, point it at a small
proxy that forwards POSTs to the endpoint above — the protocol messages are
standard MCP.)

Once connected, ask your assistant something like:

> Run a StackShield scan on my GitHub repo `acme/web-app` and summarize any
> critical findings.

To apply a fix through MCP, explicitly ask the assistant to show the finding
and fix option first, then confirm the exact option you want applied. MCP
requires `confirm: true`; GitHub changes are opened as pull requests, while
Supabase and Vercel changes are applied through their provider APIs. Free
accounts cannot create or use MCP keys. Starter includes 20 fixes per month;
Pro includes 200 fixes per month. Scanning remains unlimited on both plans.

## Security notes

- API keys are scoped to your account: scans and reads run as **you**, so only
  projects you own are visible.
- Revoke a key from `/settings/mcp-keys` if it leaks — revocation is immediate
  because only the hash is stored.
- Scans opened via MCP use your stored OAuth connections and respect the same
  per-user scan rate limits as the dashboard.
