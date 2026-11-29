# Record of processing activities

**Organisation:** [OPERATOR_NAME, legal form, registered address]
**Contact for data protection:** [CONTACT_EMAIL]
**Representative in the EU/UK (if established outside):** [name or "not required"]
**Last reviewed:** 29 November 2026

## 1. Running the service for customers (we are processor)

| | |
|---|---|
| Controller | Each customer, for data collected from their own WhatsApp |
| Purpose | Saving people as contacts in the customer's WhatsApp/phone; listing members of the customer's groups |
| People concerned | People who message the customer privately; the customer's existing contacts; members of the customer's groups |
| Data | Phone number, WhatsApp display name, requested name, saved name, WhatsApp internal id (lid), group name, group admin role, save status, decision log (no message content) |
| Source | The customer's linked WhatsApp device |
| Tables | `saved_contacts`, `group_members`, `save_events` |
| Recipients | Sub-processors below |
| Retention | `save_events` 90 days (EVENT_RETENTION_DAYS); `group_members` replaced on each scan (daily); `saved_contacts` until the customer deletes their account or the person asks |
| Security | RLS per customer; service-role key held only by the worker; WhatsApp login keys AES-256-GCM encrypted |

## 2. The combined (master) list (we are controller)

| | |
|---|---|
| Purpose | Customer support; preventing abuse and spam; answering legal requests, including deleting someone everywhere |
| Lawful basis | Legitimate interests, see legitimate-interests-assessment.md |
| People concerned | As in 1, across all customers |
| Data | As in 1, combined: customer email, name, phone (blank if hidden), status, source, groups, lid, date |
| Excluded | Admins' own numbers; anything in an admin's contacts |
| Where | `master_list` view (service role only); CSV download on the admin page |
| Access | Admins named in ADMIN_EMAILS; each download requires a purpose and promise, and is recorded in `admin_audit` |
| Not used for | Marketing, messaging, selling, profiling |
| Retention | Derived live from 1, so it follows 1's retention. Downloaded copies: deleted by the admin when done |

## 3. Customer accounts and billing (we are controller)

| | |
|---|---|
| Purpose | Providing the service; billing; account security |
| Lawful basis | Contract; legal obligation (tax records) |
| Data | Email, subscription status, Stripe customer id, settings, rules, linked phone number, encrypted WhatsApp login keys, responsibility confirmation timestamp |
| Tables | `profiles`, `settings`, `rules`, `wa_sessions`, `wa_auth` |
| Retention | Until account deletion (cascade); billing records at Stripe as tax law requires |

## Sub-processors

| Provider | Role | Location | Safeguard |
|---|---|---|---|
| Supabase | Database, authentication | [project region] | Supabase DPA, SCCs |
| Railway | Hosting the worker and dashboard | [region] | Railway DPA, SCCs |
| Stripe | Payments (when enabled) | US/EU | Stripe DPA, SCCs |
| Resend | Email (when enabled) | US | Resend DPA, SCCs |
| WhatsApp (Meta) | The network the service connects to | Global | n/a: connection is unofficial |
