# StackShield — Cloudflare Security Configuration

This document covers the Cloudflare dashboard configurations needed to complete
the security hardening checklist. These are **dashboard-level settings**, not code changes.

**Important:** Cloudflare Free plan limitations:
- WAF Custom Rules: **5 rules max** (no regex support)
- Rate Limiting: **1 rule only**, 10-second window, IP-based counting
- Bot Fight Mode: **Free but no exceptions** (can't whitelist specific bots)

If you need more rules, Pro is $20/month. The free plan is enough to get started.

---

## 1. Rate Limiting (Free Plan — 1 Rule)

Go to **Cloudflare Dashboard → Security → WAF → Rate limiting rules**.

Since you only get 1 rule on free, use this one for auth protection:

### Auth endpoint protection (the only rule you get)
```
Rule name: Auth brute force protection

When:
  URI Path starts with /login OR /signup OR /forgot-password OR /reset-password
  
Then:
  Action: Block
  Rate: 5 requests
  Period: 10 seconds (free plan limitation)
  Counting expression: ip.src
  Mitigation timeout: 600 seconds (10 min ban)
```

**Note:** If you upgrade to Pro, you can add scan endpoint protection and API brute force rules too.

---

## 2. WAF Custom Rules (Free Plan — 5 Rules)

Go to **Cloudflare Dashboard → Security → WAF → Custom rules**.

You have 5 rules. Use them wisely:

### Rule 1: Block credential stuffing
```
(http.request.uri.path contains "/login" or http.request.uri.path contains "/signup")
and http.request.method eq "POST"
and cf.threat_score gt 14

Action: Block
```

### Rule 2: Block suspicious User-Agents
```
(http.user_agent contains "sqlmap" or http.user_agent contains "nikto"
or http.user_agent contains "masscan" or http.user_agent contains "nmap"
or http.user_agent eq "")

Action: Block
```

### Rule 3: Block known bad bots
```
(cf.bot_management.score lt 10)

Action: Managed Challenge
```

### Rule 4: Block rapid scanning
```
(http.request.uri.path contains "/scan" or http.request.uri.path contains "/api/")
and http.request.method eq "POST"
and not starts_with(http.request.uri.path, "/api/public/webhooks/")

Action: Managed Challenge
```

**⚠️ Do not challenge webhook paths.** The `not starts_with(...)` exclusion above is
critical: Telegram delivers updates as server-to-server `POST /api/public/webhooks/telegram/<secret>`
calls with no browser characteristics — a Managed Challenge (or Bot Fight Mode) returns
403 to Telegram and silently breaks notifications. The same applies to the Polar webhook
and cron endpoints.

### Rule 5: Reserved for future use
Keep this empty for now — you might need it for specific threats later.

---

## 3. Security Headers (Free)

Go to **Cloudflare Dashboard → Rules → Transform Rules → Modify Response Header**.

### Add security headers
```
Add Header: Strict-Transport-Security
Value: max-age=31536000; includeSubDomains; preload

Add Header: X-Content-Type-Options
Value: nosniff

Add Header: X-Frame-Options
Value: DENY

Add Header: Referrer-Policy
Value: strict-origin-when-cross-origin

Add Header: Permissions-Policy
Value: camera=(), microphone=(), geolocation=()
```

---

## 4. Bot Fight Mode (Free)

Go to **Cloudflare Dashboard → Security → Bots**.

- Enable **Bot Fight Mode** (free, but no exceptions — if it blocks your Jarvis monitor, you'll need to disable it or upgrade to Pro for Super Bot Fight Mode)

---

## 5. Turnstile CAPTCHA (Free)

Already configured in code (signup + login pages). Steps:

1. Go to **Cloudflare Dashboard → Turnstile**
2. Create a new site for `stackshield.org`
3. Copy the **Site Key** → add as `VITE_TURNSTILE_SITE_KEY` in the Cloudflare Pages env (guardian-flow-11-d8449979)
4. Copy the **Secret Key** → add as `TURNSTILE_SECRET_KEY` in the Cloudflare Pages env (guardian-flow-11-d8449979)
5. Set mode to **Managed** (auto-challenges suspicious traffic, invisible for humans)

---

## 6. IP Access Rules (Free)

Go to **Cloudflare Dashboard → Security → WAF → Tools**.

- Add your own IP to **Allow** list (avoids being blocked by your own rules)
- Add any known scanning IPs (your Jarvis monitor, uptime checks) to **Allow** list

---

## 7. Challenge Passage (Free)

Go to **Cloudflare Dashboard → Security → Settings**.

- Set **Challenge Passage** to **30 minutes** (default is fine)
- Enable **Security Level: Medium** (or High during active attacks)

---

## Quick Setup Checklist

- [ ] Rate limiting rule configured (1 rule — auth brute force)
- [ ] WAF custom rules configured (5 rules above)
- [ ] Security headers added via Transform Rules
- [ ] Bot Fight Mode enabled
- [ ] Turnstile site created and env vars set
- [ ] Own IP added to Allow list
- [ ] Jarvis monitor IP added to Allow list

---

## Upgrade Path (Optional)

If you need more protection later:
- **Pro ($20/mo):** 20 custom rules, 2 rate limiting rules, Super Bot Fight Mode (with exceptions), OWASP ruleset
- **Business ($200/mo):** 100 rules, regex support, 5 rate limiting rules, NAT support
- **Enterprise:** 1,000 rules, account-level management, Bot Management module
