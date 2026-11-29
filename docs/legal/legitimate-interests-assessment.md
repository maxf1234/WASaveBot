# Legitimate interests assessment: the combined (master) list

**Last reviewed:** 29 November 2026. Draft for legal review.

## 1. Purpose test: what is the interest?

Operating a service that touches many people who are not customers creates
three needs that only a cross-customer view meets:

1. **Deletion everywhere.** Someone who asks to be removed must be found in
   every customer's data, not just one.
2. **Abuse and spam.** Spotting a customer misusing the service, for example
   collecting very large group lists for spam.
3. **Support.** Diagnosing why a contact was or was not saved.

These are legitimate interests of the operator and of the people concerned.

## 2. Necessity test: is the list needed for it?

- Deletion everywhere and abuse detection need a cross-customer lookup. A
  per-customer view cannot answer "where is this number held".
- The list is a view over existing data, not a second copy, so it adds no
  storage and follows the source's retention.
- **Weaker points:**
  - Including members whose number WhatsApp hides is hard to call necessary.
    Their WhatsApp id is only useful for deletion requests that quote it.
  - A downloadable CSV is more than a lookup needs.
  - Recommended: drop hidden-number members from the list, and replace the
    full download with a search by number.

## 3. Balancing test: do the people's interests override it?

| Factor | Assessment |
|---|---|
| Reasonable expectations | Low. Group members do not expect a third-party service to hold their number. Messaging someone directly is closer to expected. |
| Nature of data | Phone numbers and names; not special-category data. Group names can reveal affiliations (religion, health, politics), which raises the risk. |
| Scale | Potentially large: every member of every group of every customer. |
| Impact | Unwanted contact if misused; loss of control. |
| Safeguards in place | Admin-only access; stated purpose and promise per download; every download recorded in `admin_audit`; never used for marketing, messaging or selling; admins' own data excluded; group lists refreshed daily so leavers drop off; public Privacy notice. |
| Safeguards not yet in place | A self-service removal page and suppression list; a retention limit independent of the customer's account; opt-in (not automatic) group scanning; leaving hidden-number members out. |

## 4. Transparency (Art. 14)

The people concerned are not told individually: we have no channel to them
except their phone numbers, and messaging them is exactly what the service
promises not to do. We rely on the disproportionate-effort exemption
(Art. 14(5)(b)), and publish the Privacy notice. That exemption requires
strong safeguards, which is why the items in "not yet in place" matter.

## 5. Conclusion

The interest is legitimate and the list helps meet it. The balance is
**defensible only with the safeguards above**, and is weakest for hidden-number
members and for automatic group scanning. Recommended before scaling:
implement the four missing safeguards, then review this assessment.
