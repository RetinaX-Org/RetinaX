# Emergency Contacts

This document lists the key personnel and escalation paths for security incidents affecting the RetinaX platform. Keep this file up to date — review it at least quarterly.

> **No personal contact details belong in this file.** The repository is public. Names, phone numbers, email addresses, the on-call rota and admin key custodians must be kept somewhere private that every maintainer can reach.

---

## Report a Problem

| What | Where |
| ---- | ----- |
| Security vulnerability | Privately, as described in the [Security Policy](../SECURITY.md#reporting-a-vulnerability). Never in a public issue. |
| Anything else | [GitHub issues](https://github.com/RetinaX-Org/RetinaX/issues) |

---

## Incident Roles

| Role | Responsibility |
| ---- | -------------- |
| Incident Commander | Owns P0 and P1 incidents and decides on emergency contract actions |
| Contract Engineer | Diagnoses the affected contract and prepares the fix |
| Security Analyst | Handles vulnerability reports and assesses the impact |
| Communications Lead | Informs users and publishes advisories |

Who may pause, revoke or upgrade the contracts, and how, is described in the [Incident Response Plan](incident-response-plan.md).

---

## Escalation Path

Follow this order when escalating a confirmed incident:

1. **Primary On-Call Maintainer** — initial triage and severity classification.
2. **Secondary On-Call Maintainer** — if primary is unreachable within 15 minutes.
3. **Incident Commander** — takes ownership for P0/P1 incidents.
4. **All Core Maintainers** — notified for any P0 incident.
5. **External Security Contact** (if one is engaged) — third-party audit firm.

---

## How to Update This Document

1. Open a PR against `main` modifying this file.
2. Have at least one other core maintainer review and approve.
3. **Do not** include contact details, private keys, seed phrases, or passwords in this file.

---

## Related Documents

- [Incident Response Plan](incident-response-plan.md) — Step-by-step runbook for handling security incidents.
- [Emergency Access Protocol](emergency-protocol.md) — On-chain emergency access mechanism and `EmergencyAccess` types.
- [Security Scanning](security/overview.md) — CI-based security scanning and vulnerability management.
- [Contract Upgrade Procedures](upgrade_procedures.md) — How to deploy patched contracts.
