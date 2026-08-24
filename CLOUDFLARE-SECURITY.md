# StackShield — Cloudflare Security Configuration

This document covers the Cloudflare dashboard configurations needed to complete
the security hardening checklist. These are **dashboard-level settings**, not code changes.

---

## 1. Rate Limiting Rules

Go to **Cloudflare Dashboard → Security → WAF → Rate limiting rules**.

### Rule 1: Auth endpoint protection
```
Field: URI Path
Operator: starts with
Value: /login or /signup or /forgot-password or /reset-password

Action: Block
Rate: 5 requests
Period: 1 minute
Counting expression: ip.src
Mitigation timeout: 600 seconds (10 min ban)
```

### Rule 2: Scan endpoint protection
```
Field: URI Path
Operator: starts with
Value: /scan or /api/

Action: Challenge (CAPTCHA)
Rate: 20 requests
Period: 5 minutes
Counting expression: cf.edge.user_agent
Mitigation timeout: 0 (challenge only, no ban)
```

### Rule 3: API brute force protection
```
Field: URI Path
Operator: contains
Value: /functions/

Action: Block
Rate: 30 requests
Period: 1 minute
Counting expression: ip.src
Mitigation timeout: 300 seconds
```

---

## 2. WAF Custom Rules

Go to **Cloudflare Dashboard → Security → WAF → Custom rules**.

### Rule 1: Block credential stuffing patterns
```
(http.request.uri.path contains "/login" or http.request.uri.path contains "/signup")
and http.request.method eq "POST"
and cf.threat_score gt 14

Action: Block
```

### Rule 2: Block rapid repeated scans
```
(http.request.uri.path contains "/scan" or http.request.uri.path contains "/api/")
and http.request.method eq "POST"
and cf.bot_management.score lt 10

Action: Managed Challenge
```

### Rule 3: Block suspicious User-Agents
```
(http.user_agent contains "sqlmap" or http.user_agent contains "nikto"
or http.user_agent contains "masscan" or http.user_agent contains "nmap"
or http.user_agent eq "")

Action: Block
```

### Rule 4: Block known bad IPs (add as needed)
```
(ip.src in {LIST_OF_BAD_IPS})

Action: Block
```

---

## 3. Security Headers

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

## 4. Bot Management

Go to **Cloudflare Dashboard → Security → Bots**.

- Enable **Bot Fight Mode** (free tier available)
- Set **Definitely Automated** → Block
- Set **Likely Automated** → Managed Challenge

---

## 5. Turnstile (CAPTCHA)

Already configured in code (signup + login pages). Ensure in Cloudflare Dashboard:

1. Go to **Cloudflare Dashboard → Turnstile**
2. Create a new site for `stackshield.org`
3. Copy the **Site Key** and add as `VITE_TURNSTILE_SITE_KEY` in Lovable Cloud env
4. Copy the **Secret Key** and add as `TURNSTILE_SECRET_KEY` in Lovable Cloud env
5. Set mode to **Managed** (auto-challenges suspicious traffic, invisible for humans)

---

## 6. IP Access Rules

Go to **Cloudflare Dashboard → Security → WAF → Tools**.

- Add your own IP to **Allow** list (avoids being blocked by your own rules)
- Add any known scanning IPs (your Jarvis monitor, uptime checks) to **Allow** list

---

## 7. Challenge Passage

Go to **Cloudflare Dashboard → Security → Settings**.

- Set **Challenge Passage** to **30 minutes** (default is fine)
- Enable **Security Level: Medium** (or High during active attacks)

---

## Quick Setup Checklist

- [ ] Rate limiting rules configured (3 rules above)
- [ ] WAF custom rules configured (4 rules above)
- [ ] Security headers added via Transform Rules
- [ ] Bot Fight Mode enabled
- [ ] Turnstile site created and env vars set
- [ ] Own IP added to Allow list
- [ ] Jarvis monitor IP added to Allow list
