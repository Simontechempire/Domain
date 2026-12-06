# Faceless Tech Domain System (FTDS)

A public platform for requesting free subdomains under a base domain you control. Users submit requests; the backend immediately attempts to create a real DNS record through Cloudflare. A request is marked active only after Cloudflare confirms successful creation.

> This is a subdomain manager, not a domain registrar. It cannot register or guarantee ownership of `facelesstech.eu.org`. DNS automation only works after the base domain is approved, delegated to a supported authoritative DNS service, and active in Cloudflare.

## Stack
- Node.js 20+, Express
- PostgreSQL
- HTML/CSS/vanilla JavaScript
- Cloudflare DNS API

## Local setup
1. Copy `.env.example` to `.env`.
2. Create a PostgreSQL database and set `DATABASE_URL`.
3. Set a long random `SESSION_SECRET`, `ADMIN_EMAIL`, and `ADMIN_PASSWORD`.
4. Set `BASE_DOMAIN` to the real, approved domain only after DNS is active.
5. Configure a Cloudflare API token and zone ID after the zone is active.
6. Run `npm install && npm start`; open `http://localhost:3000`.

## Render deployment
Create a Web Service. Build: `npm install`; Start: `npm start`. Attach managed PostgreSQL and set the environment variables. The app listens on `0.0.0.0` and Render's injected `PORT`.

## DNS permissions
Use a Cloudflare API token scoped to this zone with Zone DNS Edit and Zone Read (for the connection test). Never use the Global API Key. Never commit `.env`.

## Public-launch checklist
This MVP needs email verification, CAPTCHA/bot protection, abuse reporting, audit logs, quotas, privacy/terms pages, and tested admin recovery before open public registration. Restrict subdomain names and targets, and review every request.
