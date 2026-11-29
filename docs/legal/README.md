# Legal records

Internal documents a regulator, customer or auditor may ask to see. They are
drafts written from what the code does on 29 November 2026, for review by a
lawyer in the countries you operate in. They are not legal advice.

| File | What it is | GDPR |
|---|---|---|
| [records-of-processing.md](records-of-processing.md) | What personal data is processed, why, where and for how long | Art. 30 |
| [legitimate-interests-assessment.md](legitimate-interests-assessment.md) | Why the combined (master) list is justified, and its limits | Art. 6(1)(f) |
| [dpia.md](dpia.md) | Risks to the people concerned, and what reduces them | Art. 35 |

The public documents are in the app: `/terms`, `/privacy`, `/data-processing`
(`web/src/pages/Legal.tsx`). Set `OPERATOR_NAME` and `CONTACT_EMAIL` on the
worker so they say who you are and where to write.

Review these whenever a feature changes what is collected, and at least once
a year. Fill in every `[placeholder]`.
