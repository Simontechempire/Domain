# Faceless Tech Internet Infrastructure

## Mission

Build a first-party DNS hosting platform and registrar platform. The customer portal, control-plane backend, customer API, billing, domain lifecycle, and DNS provisioning are Faceless Tech software. DNS queries are answered by Faceless Tech-operated authoritative nameservers.

This project does not call Cloudflare, Route 53, or another DNS provider's management API.

## Honest service boundary

- DNS hosting can be operated on Faceless Tech servers using authoritative DNS software and a database backend.
- The DNS server software is an open-source infrastructure component, not a DNS provider API. Faceless Tech owns the customer experience, control plane, zones, records, nameserver fleet, operations, and service policy.
- Domain registration is different from DNS hosting. Registries control each TLD. For gTLD registrations, Faceless Tech must obtain ICANN accreditation and separate registry agreements, or operate transparently as a reseller through an authorised registrar. The software includes an EPP integration boundary, but registration must remain disabled until real registry credentials, contracts, certification and production approval exist.
- A domain name used for Faceless Tech's own nameservers must be registered and delegated to Faceless Tech. facelesstech.eu.org is not assumed to be an independently registrable domain or an approved nameserver domain.

## Target architecture

1. Web portal: customer accounts, domain search, cart, checkout, renewals, transfers, DNS zone editor, API key management, invoices, support and abuse reporting.
2. First-party API: versioned REST API under /api/v1; customer API keys are scoped, hashed at rest, rate-limited, revocable and audited.
3. Application control plane: authentication, authorisation, domain inventory, DNS zone lifecycle, registration lifecycle, billing ledger, notifications, audit trail and background jobs.
4. Application PostgreSQL database: users, sessions, customer domains, DNS ownership, orders, invoices, API keys, registrar transactions and audit records.
5. Authoritative DNS plane: PowerDNS Authoritative Server with its PostgreSQL backend; primary and at least two geographically separate secondary authoritative nodes. The DNS service is reachable over UDP/TCP 53. DNSSEC is enabled only after key lifecycle, DS publication and recovery procedures are tested.
6. Registrar plane: EPP client over mutually authenticated TLS to each contracted registry, with command queues, idempotency, transaction logging, retries and reconciliation. EPP is a registry protocol, not a third-party DNS API.
7. Operations: metrics, alerting, central logs, encrypted backups, restore drills, DDoS mitigation, firewalling, key rotation and incident response.

## DNS record provisioning

The application validates ownership and record syntax, then writes a zone and record changes through a controlled internal provisioning service. The authoritative server reads its own PowerDNS database backend. The public internet queries the authoritative nameservers directly; customer queries do not pass through the web application.

Supported record types are planned as A, AAAA, CNAME, MX, TXT, NS, SRV, CAA, PTR (reverse zones only when delegated), and DNSSEC records managed by the DNS engine. Enforce zone apex rules, CNAME exclusivity, TTL limits, record quotas, and ownership checks.

## Registrar lifecycle

The registrar module must support availability checks, create, renew, transfer-in, transfer-out, update contacts, nameserver changes, status/lock operations, expiry notifications, grace periods and registry reconciliation. Each TLD is enabled only through a configured registry adapter and production credentials. Never report a domain as registered until the registry confirms the transaction.

## Deployment topology

- Public web/API nodes behind a TLS reverse proxy.
- Dedicated authoritative DNS nodes with static public IPv4 and IPv6 addresses, UDP/TCP 53 open, and no public access to the DNS database.
- PostgreSQL on a private network with restricted roles and tested backups.
- Separate primary and secondary DNS sites; do not put all authoritative nameservers on one VPS or one network.
- Registrar EPP workers in a private network; registry credentials are secrets and never stored in Git.
- Development uses isolated local containers and test data. Production must not be presented as live until public DNS delegation and external tests pass.

## Environment configuration

Configuration is loaded from deployment secrets or a protected environment file. No credentials belong in source control. Production configuration must include database connection details, session signing secret, administrator bootstrap identity, DNS database connection, public base URL, mail transport, payment configuration and per-registry EPP connection details. Do not keep Cloudflare token or zone settings.

## Delivery stages

### Stage 1 — self-hosted DNS foundation
- Replace Cloudflare integration with PowerDNS PostgreSQL backend.
- Build account and zone ownership model.
- Build DNS record CRUD with validation, audit history and rate limits.
- Add Docker-based local infrastructure and automated tests.
- Add DNS health checks that query the authoritative service, not a fake status flag.

### Stage 2 — nameserver operations
- Provision primary and secondary nodes.
- Configure AXFR/IXFR with TSIG and firewall allowlists.
- Configure DNSSEC, key backup and DS publication workflow.
- Delegate a domain actually controlled by Faceless Tech and verify from independent resolvers.

### Stage 3 — registrar control plane
- Implement EPP protocol client and registry adapter interface.
- Add registrar operations, transaction journal and reconciliation.
- Keep production registration disabled until accreditation/contracts and registry certification are complete.

### Stage 4 — customer operations
- Add billing, email verification, password recovery, customer support, abuse handling, privacy/terms and operational monitoring.
- Complete penetration testing, disaster recovery and restore drills before public launch.

## Non-negotiable production rules

- Never claim a DNS record is live based only on a database write; verify authoritative answers externally.
- Never claim a domain is registered without a successful registry response.
- Never expose PowerDNS database credentials or EPP credentials to browsers.
- Never use a single VPS as the only authoritative DNS server.
- Never commit .env, private keys, API secrets, registry passwords or customer data.
- Fail closed when production secrets or required infrastructure are missing.