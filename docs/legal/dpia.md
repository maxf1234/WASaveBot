# Data protection impact assessment (DPIA)

**Last reviewed:** 29 November 2026. Draft for legal review.

A DPIA is likely required: the service processes, at scale, the data of
people who are not its customers and do not know about it, combined across
customers (the master list).

## Description

A customer links their WhatsApp as a device. The worker:

1. saves private senders as contacts (rules, cap, opt-out);
2. reads member lists of the customer's groups after connecting and daily;
3. optionally saves group members as contacts;
4. pools all of it into a combined list for admins.

Message text is read in memory for phrases and never stored. Nothing is sent
from the customer's account.

## Risks and measures

| # | Risk to the people concerned | Likelihood | Severity | Measures in place | Further measures (not yet done) | Residual |
|---|---|---|---|---|---|---|
| 1 | Their number is used to spam them | Medium | Medium | Terms forbid spam; customer confirms responsibility at connect; per-day cap; opt-out phrase; never sends messages | Abuse review using the master list | Medium |
| 2 | Pooled list is misused or leaked by an admin | Low | High | Admin-only; purpose + promise per download; `admin_audit`; service-role key only on the worker | Replace CSV with search; shorter retention | Medium |
| 3 | Group names reveal sensitive affiliations | Medium | High | Data stays per customer under RLS; list access logged | Drop group names from the master list, or limit to admins on request | Medium–High |
| 4 | People WhatsApp hides are identified | Low | Medium | Hidden numbers are never saved; only the internal id is kept | Leave hidden members out of the master list | Medium |
| 5 | People cannot find out or object | High | Medium | Public Privacy notice; email route; opt-out phrase per customer | Self-service removal page with suppression list | Medium–High |
| 6 | Data kept too long | Medium | Low | Activity 90 days; group lists replaced daily; cascade on account deletion | Retention limit for contacts of inactive accounts | Low–Medium |
| 7 | Breach of the database | Low | High | RLS; encrypted WhatsApp keys; provider security | Breach response plan (72-hour notification) | Medium |
| 8 | Accounts banned by WhatsApp | Medium | Medium (for customers) | Disclosed in Terms and Privacy | None possible without the official API | Medium |

## Outcome

Residual risk is **medium to high** for risks 3 and 5 without the further
measures. GDPR requires consulting the supervisory authority before
processing when high risk remains (Art. 36). Recommended: implement the further
measures for 3, 4 and 5, re-run this assessment, and get legal sign-off before
taking customers in the EU or UK.
