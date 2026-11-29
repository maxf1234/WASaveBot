import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { APP_NAME } from '../brand';
import { Card } from '../components/ui';
import { contactEmail, operatorName } from '../lib/config';

/**
 * Terms, Privacy and Data Processing.
 *
 * These describe what the product actually does, feature by feature, because a
 * notice that understates the processing is a problem in its own right. When
 * a feature changes what is collected, this file changes with it.
 *
 * Who runs the service and where to write come from OPERATOR_NAME and
 * CONTACT_EMAIL on the worker, so they are set in Railway rather than here.
 * Drafted for review by a lawyer; not legal advice.
 */

const UPDATED = '29 November 2026';

/** Who "we" are. Falls back loudly so a missing variable is noticed. */
const OPERATOR = operatorName || `the operator of ${APP_NAME}`;

function Contact() {
  return contactEmail ? (
    <a className="underline" href={`mailto:${contactEmail}`}>
      {contactEmail}
    </a>
  ) : (
    <span className="font-medium text-red-700">[contact email not set: CONTACT_EMAIL]</span>
  );
}

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <h1 className="mb-1 text-2xl font-semibold">{title}</h1>
      <p className="mb-4 text-xs text-slate-500">Last updated {UPDATED}</p>
      <div className="space-y-3 text-sm leading-relaxed text-slate-700">{children}</div>
    </Card>
  );
}

function H({ children }: { children: ReactNode }) {
  return <h2 className="pt-2 text-base font-semibold text-slate-900">{children}</h2>;
}

function List({ items }: { items: ReactNode[] }) {
  return (
    <ul className="list-disc space-y-1 pl-5">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

/** The statements every page must make. */
function Disclosures() {
  return (
    <>
      <p>
        <strong>Not affiliated with WhatsApp.</strong> {APP_NAME} is an independent service. It is not affiliated with,
        endorsed by or sponsored by WhatsApp or Meta.
      </p>
      <p>
        <strong>Unofficial connection.</strong> {APP_NAME} connects to your account as a linked device using an
        unofficial connection, not an official WhatsApp API. This is against WhatsApp’s terms, and WhatsApp may
        restrict, suspend or ban accounts that use it.
      </p>
    </>
  );
}

// ---------------------------------------------------------------- Terms

export function Terms() {
  return (
    <Page title="Terms">
      <p>
        These terms are an agreement between you and {OPERATOR} (“we”) for the use of {APP_NAME}. By connecting your
        WhatsApp you accept them, together with the <Link className="underline" to="/privacy">Privacy notice</Link> and
        the <Link className="underline" to="/data-processing">Data Processing terms</Link>.
      </p>
      <Disclosures />

      <H>The service</H>
      <List
        items={[
          'Saves people who message you privately as contacts in your WhatsApp (and, if you choose, your phone’s address book), following your settings and rules.',
          'Reads the member lists of the WhatsApp groups you are in, shortly after you connect and then daily, so you can see and download them. If you turn on group saving, it also saves group members as contacts, within your daily cap.',
          'Never sends messages, read receipts or online status from your account, and nobody in a chat or group is told.',
          'Without a paid plan (or Pro given by us), it runs as a preview: it shows who would be saved and saves nobody.',
        ]}
      />

      <H>Your responsibilities</H>
      <p>
        You decide what is collected from your WhatsApp, so you are responsible for it. In particular, you confirm that:
      </p>
      <List
        items={[
          'you have a lawful reason to keep the contact details of the people who message you and of the members of your groups, and you tell them where the law requires it;',
          'you will not use the contacts or lists for spam, unsolicited marketing, harassment, or anything else unlawful, and you will not sell them;',
          'you accept the risk that WhatsApp restricts or bans your account because of the unofficial connection;',
          'you are at least 16 years old and, if you use the service for a business, you have authority to accept these terms for it.',
        ]}
      />

      <H>Your data and ours</H>
      <p>
        We process the contacts and group members collected from your WhatsApp on your behalf, as set out in the{' '}
        <Link className="underline" to="/data-processing">Data Processing terms</Link>, which form part of these terms.
        We also keep a combined list across all accounts, used only for support, safety and legal requests; the{' '}
        <Link className="underline" to="/privacy">Privacy notice</Link> explains it.
      </p>

      <H>Billing</H>
      <p>
        A paid subscription renews monthly until you cancel. You can cancel at any time from the Billing page; saving
        stops when the subscription ends, and the preview continues.
      </p>

      <H>Ending the service</H>
      <p>
        You can disconnect WhatsApp or delete your account at any time from Settings. We may suspend or end an account
        that breaks these terms or the law, or puts the service or other people at risk.
      </p>

      <H>No warranty, and limits on liability</H>
      <p>
        The service is provided “as is”, without any guarantee that every contact will be saved or that the connection
        will stay available. To the extent the law allows, we are not liable for indirect or consequential loss,
        including the loss of a WhatsApp account, and our total liability is limited to the amount you paid us in the
        12 months before the claim. Nothing in these terms limits liability that cannot be limited by law.
      </p>

      <H>Changes and contact</H>
      <p>
        We may update these terms; the date above shows when. Material changes will be shown in the app. Questions:{' '}
        <Contact />.
      </p>
    </Page>
  );
}

// ---------------------------------------------------------------- Privacy

export function Privacy() {
  return (
    <Page title="Privacy notice">
      <p>
        This notice explains what {APP_NAME} collects, why, and what you can do about it. It covers our customers and
        the people whose details reach us through a customer’s WhatsApp: people who message a customer, people in a
        customer’s contacts, and members of a customer’s groups. {OPERATOR} runs the service. Contact: <Contact />.
      </p>
      <Disclosures />

      <H>What we collect</H>
      <p>
        <strong>About customers:</strong> email address, subscription and billing status, settings and rules, the
        phone number of the linked WhatsApp, and the encrypted login keys for the linked device. Card details are
        handled by Stripe and never reach us.
      </p>
      <p>
        <strong>About other people, from a customer’s WhatsApp:</strong>
      </p>
      <List
        items={[
          'People who message the customer privately: phone number, WhatsApp display name, any name they ask to be saved as, whether they were saved, and a log of what the service decided (never the message text).',
          'The customer’s existing contacts: number and the name the customer saved, so they are never overwritten.',
          'Members of the customer’s groups: group name, member’s phone number, display name where known, whether they are a group admin, and WhatsApp’s internal id for members whose number WhatsApp hides.',
        ]}
      />
      <p>
        Message text is read only in memory, to spot the save and remove phrases, and is never stored.
      </p>

      <H>Why, and on what basis</H>
      <List
        items={[
          <>
            <strong>Running the service for a customer</strong> (saving contacts, listing group members): we act on the
            customer’s behalf, and the customer is responsible for having a lawful reason to collect it. For the
            customer’s own account details, the basis is our contract with them.
          </>,
          <>
            <strong>The combined list</strong> across all accounts, which we keep ourselves: our legitimate interests
            in supporting customers, preventing abuse and spam, and answering legal requests, including requests to
            delete someone everywhere. It is never used for marketing, messaging or selling. Each use is recorded with
            its reason. Our own numbers and contacts are left out of it.
          </>,
          <>
            <strong>Billing and tax records:</strong> legal obligation.
          </>,
        ]}
      />

      <H>Who it is shared with</H>
      <p>
        Only the providers that run the service for us: Supabase (database), Railway (hosting), Stripe (payments) and
        Resend (email, if used). The service connects to WhatsApp (Meta) as a linked device. Some of these providers
        process data outside your country, including in the United States, under their standard data protection
        terms. We do not sell personal data.
      </p>

      <H>How long it is kept</H>
      <List
        items={[
          'Activity logs: 90 days.',
          'Group member lists: replaced on every scan, so people who leave a group drop off at the next one.',
          'Contacts and everything else about an account: until the customer deletes their account, or the person asks us to delete them.',
          'Billing records: as long as tax law requires.',
        ]}
      />

      <H>Your rights</H>
      <p>
        You can ask for a copy of your data, its correction or deletion, or object to its use, and you can complain to
        your data protection authority. Write to <Contact />.
      </p>
      <List
        items={[
          <>
            <strong>If you are not a customer</strong> and want to be removed: send “remove my number” to the person who
            saved you on WhatsApp to be taken out of their contacts, or write to us to be removed from everything we
            hold, including the combined list.
          </>,
          <>
            <strong>Customers</strong> can delete everything held about them from Settings. Contacts already saved in
            WhatsApp or on their phone stay there until they delete them.
          </>,
        ]}
      />
      <p>
        We answer within one month. We may need to confirm the request comes from the number concerned.
      </p>

      <H>Security</H>
      <p>
        Each customer can only reach their own data. WhatsApp login keys are encrypted. Access to the combined list is
        limited to named administrators and every download is recorded.
      </p>

      <H>Children</H>
      <p>The service is not for anyone under 16.</p>

      <H>Changes</H>
      <p>We will update this notice when what we collect changes; the date above shows when.</p>
    </Page>
  );
}

// ---------------------------------------------------------------- Data processing

export function DataProcessing() {
  return (
    <Page title="Data Processing terms">
      <p>
        These terms form part of the <Link className="underline" to="/terms">Terms</Link> between the customer (“you”)
        and {OPERATOR} (“we”). They apply to personal data we process on your behalf, and are meant to meet Article 28
        of the GDPR and equivalent laws.
      </p>

      <H>Roles</H>
      <p>
        You are the controller of the personal data collected from your WhatsApp, and we are your processor. The
        exception is the combined list described in the{' '}
        <Link className="underline" to="/privacy">Privacy notice</Link>, which we keep as an independent controller,
        only for support, safety and legal requests.
      </p>

      <H>What is processed</H>
      <List
        items={[
          'Subject matter and purpose: saving contacts to your WhatsApp and listing the members of your groups, as you configure.',
          'People concerned: people who message you, your existing contacts, and members of your groups.',
          'Data: phone numbers, WhatsApp display names, names you or they choose, group names and roles, WhatsApp internal ids, and decision logs. Not message content.',
          'Duration: for as long as you use the service, then deleted as below.',
        ]}
      />

      <H>What we commit to</H>
      <List
        items={[
          'Process the data only on your documented instructions, which are your settings and these terms, unless the law requires otherwise, in which case we tell you unless we may not.',
          'Make sure anyone with access is bound by confidentiality.',
          'Keep appropriate security, including isolating each customer’s data, encrypting WhatsApp login keys, and limiting and recording administrator access.',
          'Use only the sub-processors listed in the Privacy notice (Supabase, Railway, Stripe, Resend), impose equivalent terms on them, and tell you in the app before adding or replacing one, so you can object or stop using the service.',
          'Help you answer requests from the people concerned, and with security, breach notification and impact assessments, as far as we reasonably can.',
          'Tell you without undue delay after becoming aware of a personal data breach affecting your data.',
          'Delete the data when you delete your account, except where the law requires us to keep it.',
          'Make available the information needed to show we meet these terms, and allow reasonable audits on notice.',
          'Where data is transferred outside your country, rely on an approved safeguard such as standard contractual clauses.',
        ]}
      />

      <H>What you commit to</H>
      <p>
        You have a lawful basis for the data collected from your WhatsApp and give the people concerned any notice the
        law requires. Your instructions comply with the law.
      </p>

      <H>Contact</H>
      <p>
        Questions about these terms: <Contact />.
      </p>
    </Page>
  );
}
