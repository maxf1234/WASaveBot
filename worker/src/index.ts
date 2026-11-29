import Stripe from 'stripe';
import { createApp } from './app.js';
import { createTokenVerifier } from './auth.js';
import { Billing, noBilling } from './billing.js';
import type { BillingApi } from './billing.js';
import { keyRing, parseKey } from './crypto.js';
import { createMailer } from './email.js';
import { billingConfigured, loadEnv } from './env.js';
import { errorMessage, log } from './log.js';
import { Maintenance } from './maintenance.js';
import { SessionManager } from './sessions.js';
import { assertShard, describeShard } from './shard.js';
import { createSupabaseStore, PolicyCache } from './store.js';

const env = loadEnv();
const store = createSupabaseStore(env.supabaseUrl, env.supabaseServiceRoleKey);
const policy = new PolicyCache(store);
const mailer = createMailer({
  apiKey: env.resendApiKey,
  from: env.emailFrom,
  appName: env.appName,
  webUrl: env.webUrl,
});
if (!env.resendApiKey || !env.emailFrom) log.warn('RESEND_API_KEY / EMAIL_FROM not set: disconnect emails are off');

// Fails the boot on a shard that would leave customers unowned or owned twice,
// which is the misconfiguration that causes the damage sharding prevents.
const shard = assertShard({ index: env.replicaIndex, count: env.replicaCount });
log.info('worker shard', { shard: describeShard(shard) });

const sessions = new SessionManager(store, policy, undefined, undefined, {
  shard,
  authRing: keyRing(
    parseKey(env.waAuthEncryptionKey),
    env.waAuthEncryptionKeyPrevious
      ? [parseKey(env.waAuthEncryptionKeyPrevious, 'WA_AUTH_ENCRYPTION_KEY_PREVIOUS')]
      : [],
  ),
  onLoggedOut: (userId) => {
    void store
      .getProfile(userId)
      .then((profile) => (profile?.email ? mailer.sendLoggedOut(profile.email) : undefined))
      .catch((error) => log.warn('could not email about logout', { error: errorMessage(error) }));
  },
});
if (env.waAuthEncryptionKeyPrevious) {
  log.warn('WA_AUTH_ENCRYPTION_KEY_PREVIOUS is set: a key rotation is in progress. ' +
    'Remove it once every session has reconnected, so the old key stops being accepted.');
}

// Stripe is optional. Without it nobody can subscribe, every account stays in
// the free preview, and the rest of the product works exactly as before.
const billingEnabled = billingConfigured(env);
const stripe = billingEnabled ? new Stripe(env.stripeSecretKey!) : undefined;
if (!billingEnabled) {
  log.warn('Stripe is not configured: billing is off and every account stays in the free preview');
} else if (!env.stripeWebhookSecret) {
  log.warn('STRIPE_WEBHOOK_SECRET is not set: subscriptions will not update until it is');
}
const billing: BillingApi = !stripe ? noBilling : new Billing(stripe, store, policy, { nudge: () => sessions.nudge() }, {
  priceId: env.stripePriceId!,
  trialDays: env.trialDays,
  webUrl: env.webUrl,
  graceHours: env.paymentGraceHours,
});

const maintenance = new Maintenance(store, { nudge: () => sessions.nudge() }, {
  retentionDays: env.eventRetentionDays,
  freePreviewDays: env.freePreviewDays,
  adminEmails: env.adminEmails,
});

if (env.adminEmails.length === 0) {
  log.info('ADMIN_EMAILS is not set: the admin page is closed to everyone');
}

if (env.webRoot && !env.supabaseAnonKey) {
  log.warn('SUPABASE_ANON_KEY is not set: the dashboard will load but say it is not set up');
}

const app = createApp({
  webUrl: env.webUrl,
  supabaseUrl: env.supabaseUrl,
  supabaseAnonKey: env.supabaseAnonKey,
  webRoot: env.webRoot,
  operatorName: env.operatorName,
  contactEmail: env.contactEmail,
  adminEmails: env.adminEmails,
  verifyToken: createTokenVerifier(env.supabaseUrl, env.supabaseJwtSecret),
  constructEvent:
    stripe && env.stripeWebhookSecret
      ? (body, signature) => stripe.webhooks.constructEvent(body, signature, env.stripeWebhookSecret!)
      : undefined,
  billingEnabled,
  store,
  billing,
  sessions: { count: () => sessions.count(), nudge: () => sessions.nudge() },
});

const server = app.listen(env.port, () => {
  log.info('worker listening', { port: env.port });
  // After the port is open, so the health check passes while sockets come up.
  sessions.bootAll().catch((error) => log.error('boot failed', { error: errorMessage(error) }));
  sessions.startReconciling(env.reconcileSeconds * 1000);
  maintenance.start();
});

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    log.info('shutting down', { signal });
    // Close sockets without logging out: the stored logins are reused on the next boot.
    maintenance.stop();
    sessions.stopReconciling();
    void sessions.stopAll().finally(() => server.close(() => process.exit(0)));
    setTimeout(() => process.exit(0), 5000).unref();
  });
}

// One user's socket misbehaving must not take everyone else down.
process.on('unhandledRejection', (reason) => {
  log.error('unhandled rejection', { error: errorMessage(reason) });
});
