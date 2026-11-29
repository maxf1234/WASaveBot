/**
 * One WhatsApp socket per linked user, supervised.
 *
 * Reused from my contact-saver / whatsapp-filter workers: socket options, the
 * silent logger, the cached signal key store and the reconnect supervision.
 * The pairing-code login is theirs too; what differs is that state lives in Supabase.
 */

import makeWASocket, {
  Browsers,
  DisconnectReason,
  fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore,
} from 'baileys';
import type { AuthenticationState, WAVersion } from 'baileys';
import { useSupabaseAuthState } from './authState.js';
import type { KeyRing } from './crypto.js';
import { errorMessage, log, maskPhone, silentLogger } from './log.js';
import { userPart } from './naming.js';
import { assertShard, describeShard, owns, SINGLE } from './shard.js';
import type { Shard } from './shard.js';
import { ContactSaver } from './saver.js';
import type { IncomingContact, IncomingMessage, WaSocketLike } from './saver.js';
import type { PolicyCache, SessionIntent, Store } from './store.js';

/** The slice of a Baileys socket the manager uses (a fake satisfies it in tests). */
export interface ManagedSocket extends WaSocketLike {
  ev: { on(event: string, listener: (payload: never) => void): void };
  authState: { creds: { me?: unknown } };
  end(error: Error | undefined): void;
  logout(): Promise<void>;
  requestPairingCode(phone: string): Promise<string>;
}

export type SocketFactory = (auth: AuthenticationState) => Promise<ManagedSocket> | ManagedSocket;

interface ConnectionUpdate {
  connection?: 'open' | 'connecting' | 'close';
  qr?: string;
  lastDisconnect?: { error?: unknown };
}

interface Live {
  sock?: ManagedSocket;
  saver: ContactSaver;
  /** Set when we close the socket on purpose, so its close event is ignored. */
  closing: boolean;
  attempts: number;
  connected?: boolean;
  /** When this socket last opened, so a group scan waits for WhatsApp to settle. */
  connectedAt?: number;
  /** A group scan is running for this user. */
  scanning?: boolean;
  /** The number to pair with, until pairing succeeds. Digits only. */
  pairPhone?: string;
  /** The socket a code has already been requested on (one code per socket). */
  codeRequestedOn?: ManagedSocket;
  timer?: NodeJS.Timeout;
}

const BACKOFF_MS = [2_000, 5_000, 15_000, 60_000];
/** How long a socket is open before the automatic group scan. */
export const GROUP_SCAN_SETTLE_MS = 30_000;
/** How often accounts with group saving on are rescanned. */
export const GROUP_RESCAN_MS = 24 * 3_600_000;
export const backoffFor = (attempt: number): number =>
  BACKOFF_MS[Math.min(attempt, BACKOFF_MS.length - 1)] ?? 60_000;

let waVersion: WAVersion | undefined;

/** The real socket. Options beyond the two the product requires are the ones proven in my other bots. */
export const baileysSocketFactory: SocketFactory = async (auth) => {
  waVersion ??= await fetchLatestBaileysVersion()
    .then((r) => r.version)
    .catch((error) => {
      // Falls back to the version bundled with Baileys, which WhatsApp starts
      // refusing once it is old enough. Worth seeing in the logs when linking fails.
      log.warn('could not fetch the current WhatsApp version, using the bundled one', { error: errorMessage(error) });
      return undefined;
    });
  return makeWASocket({
    auth: {
      creds: auth.creds,
      // The key store is hit hard during a handshake; without the cache every
      // pre-key lookup is a round trip to Postgres.
      keys: makeCacheableSignalKeyStore(auth.keys, silentLogger as never),
    },
    version: waVersion,
    logger: silentLogger as never,
    browser: Browsers.ubuntu('Chrome'),
    markOnlineOnConnect: false,
    syncFullHistory: false,
  }) as unknown as ManagedSocket;
};

export class SessionManager {
  #live = new Map<string, Live>();
  #reconcileTimer?: NodeJS.Timeout;
  #reconciling = false;

  constructor(
    private store: Store,
    private policy: PolicyCache,
    private makeSocket: SocketFactory = baileysSocketFactory,
    private setTimer: (fn: () => void, ms: number) => NodeJS.Timeout = setTimeout,
    private options: {
      /** Encrypts wa_auth: the first key writes, the rest only read. Only tests leave it out. */
      authRing?: KeyRing;
      /** Which slice of the customers this replica owns. Defaults to all of them. */
      shard?: Shard;
      /** Called when WhatsApp ends a login the user did not end themselves. */
      onLoggedOut?: (userId: string) => void;
      /** The clock, for tests of the daily group rescan. */
      now?: () => number;
    } = {},
  ) {}

  private now(): number {
    return this.options.now?.() ?? Date.now();
  }

  /** The user's saver, only while their WhatsApp is actually connected. */
  connectedSaver(userId: string): ContactSaver | undefined {
    const live = this.#live.get(userId);
    return live?.sock && live.connected ? live.saver : undefined;
  }

  /** Sockets that exist right now (connected or on their way). */
  count(): number {
    return [...this.#live.values()].filter((l) => l.sock).length;
  }

  has(userId: string): boolean {
    return this.#live.has(userId);
  }

  /** Reconcile on a timer. One tick runs at a time; a slow one is not stacked. */
  startReconciling(intervalMs: number): void {
    const tick = () => {
      if (this.#reconciling) return;
      this.#reconciling = true;
      void this.reconcile()
        .catch((error) => log.error('reconcile failed', { error: errorMessage(error) }))
        .finally(() => {
          this.#reconciling = false;
        });
    };
    this.#reconcileTimer = setInterval(tick, intervalMs);
    this.#reconcileTimer.unref?.();
  }

  stopReconciling(): void {
    if (this.#reconcileTimer) clearInterval(this.#reconcileTimer);
    this.#reconcileTimer = undefined;
  }

  /**
   * Run a reconcile shortly, after an intent row was written.
   *
   * Without this a customer would wait up to a full tick for their pairing
   * code. It is a nudge rather than an await because the request that wrote
   * the intent has no reason to wait for WhatsApp.
   */
  nudge(): void {
    setTimeout(() => {
      if (this.#reconciling) return;
      this.#reconciling = true;
      void this.reconcile()
        .catch((error) => log.error('nudged reconcile failed', { error: errorMessage(error) }))
        .finally(() => {
          this.#reconciling = false;
        });
    }, 250).unref?.();
  }

  get shard(): Shard {
    return this.options.shard ?? SINGLE;
  }

  /** True when this replica is responsible for the user. */
  ownsUser(userId: string): boolean {
    return owns(this.shard, userId);
  }

  /** On boot: every user this replica owns who has a stored login. */
  async bootAll(): Promise<void> {
    assertShard(this.shard);
    const users = (await this.store.usersToBoot()).filter((id) => this.ownsUser(id));
    log.info('starting sessions', { count: users.length, shard: describeShard(this.shard) });
    for (const userId of users) {
      await this.start(userId).catch((error) => {
        log.error('could not start session', { userId, error: errorMessage(error) });
      });
    }
  }

  /**
   * Bring this replica's sockets in line with what customers have asked for.
   *
   * The HTTP layer no longer opens sockets — it writes intent and returns —
   * so this is what actually makes linking happen. Safe to call on a timer and
   * safe to call twice: `start` and `stop` are both idempotent, and every row
   * not owned by this replica is skipped, which is what keeps two workers from
   * fighting over one WhatsApp login.
   */
  async reconcile(): Promise<void> {
    let intents;
    try {
      intents = await this.store.sessionsToReconcile();
    } catch (error) {
      log.error('could not read session intent', { error: errorMessage(error) });
      return;
    }

    for (const intent of intents) {
      if (!this.ownsUser(intent.user_id)) continue;
      try {
        if (intent.logout_requested_at) {
          await this.logout(intent.user_id);
          continue;
        }
        if (intent.desired === 'off') {
          if (this.#live.has(intent.user_id)) await this.stop(intent.user_id);
          continue;
        }
        // Wanted up. Passing pair_phone every tick is harmless: `start`
        // returns early unless it is a genuinely different number than the one
        // the live session is pairing with.
        await this.start(intent.user_id, intent.pair_phone ?? undefined);
      } catch (error) {
        log.error('could not reconcile session', {
          userId: intent.user_id,
          error: errorMessage(error),
        });
      }
    }

    await this.#drainQueueRequests();
    await this.#scanGroups(intents);
  }

  /**
   * Group scans: the ones customers asked for, and the automatic one every
   * connected account gets shortly after connecting and then daily, which
   * keeps the master list full without anyone pressing a button. Scanning
   * only reads; whether anyone is saved is still `save_groups`.
   *
   * The daily rescan is also what makes group saving finish: each scan queues only
   * as many people as the day's cap has room for, so a large group is saved
   * over several days rather than in one burst. It waits until a socket has
   * been open a little while, because WhatsApp fills in the number behind
   * hidden member ids shortly after connecting.
   */
  async #scanGroups(intents: readonly SessionIntent[]): Promise<void> {
    const now = this.now();
    for (const intent of intents) {
      if (!this.ownsUser(intent.user_id)) continue;
      const live = this.#live.get(intent.user_id);
      const asked = Boolean(intent.groups_requested_at);
      try {
        const saver = this.connectedSaver(intent.user_id);
        if (!saver || !live || live.scanning) {
          // Nobody to scan with. A request is cleared rather than left to fire
          // hours later, the same as the save-now button.
          if (asked && !saver) {
            await this.store.updateSession(intent.user_id, { groups_requested_at: null });
          }
          continue;
        }
        if (!asked) {
          if (now - (live.connectedAt ?? now) < GROUP_SCAN_SETTLE_MS) continue;
          const last = intent.groups_scanned_at ? Date.parse(intent.groups_scanned_at) : 0;
          if (now - last < GROUP_RESCAN_MS) continue;
        }
        live.scanning = true;
        try {
          await saver.importGroups();
        } finally {
          live.scanning = false;
        }
        await this.store.updateSession(intent.user_id, {
          groups_requested_at: null,
          groups_scanned_at: new Date(now).toISOString(),
        });
      } catch (error) {
        log.error('group scan failed', { userId: intent.user_id, error: errorMessage(error) });
      }
    }
  }

  /**
   * People the customer has asked to have saved now — the backfill button and
   * the retry button, which are the same request from here.
   *
   * The flag is cleared whether or not the saver could take them, so a
   * customer pressing the button while WhatsApp is down gets nothing queued
   * rather than a request that fires unexpectedly hours later.
   */
  async #drainQueueRequests(): Promise<void> {
    let rows;
    try {
      rows = await this.store.queuedContacts();
    } catch (error) {
      log.error('could not read queue requests', { error: errorMessage(error) });
      return;
    }

    const byUser = new Map<string, string[]>();
    for (const row of rows) {
      if (!this.ownsUser(row.user_id)) continue;
      const list = byUser.get(row.user_id) ?? [];
      list.push(row.phone);
      byUser.set(row.user_id, list);
    }

    for (const [userId, phones] of byUser) {
      try {
        const saver = this.connectedSaver(userId);
        if (saver) {
          const queued = await saver.queuePhones(phones);
          log.info('queued on request', { userId, asked: phones.length, queued });
        }
        await this.store.clearQueueRequest(userId, phones);
      } catch (error) {
        log.error('could not queue requested contacts', { userId, error: errorMessage(error) });
      }
    }
  }

  /**
   * Start (or keep) a user's socket. Safe to call twice.
   *
   * `pairPhone` is the user's own WhatsApp number (digits, with country code).
   * It is only needed the first time: with a stored login the socket just
   * reconnects and no code is involved.
   */
  async start(userId: string, pairPhone?: string): Promise<void> {
    const existing = this.#live.get(userId);
    if (existing) {
      // Pressing Connect again with a corrected number restarts the pairing.
      const paired = Boolean(existing.sock?.authState.creds.me);
      if (!pairPhone || paired || existing.pairPhone === pairPhone) return;
      this.#drop(userId, existing);
      await this.store.deleteAuth(userId);
    }
    const live: Live = {
      saver: new ContactSaver(userId, this.store, this.policy, () => this.#live.get(userId)?.sock),
      closing: false,
      attempts: 0,
      pairPhone,
    };
    this.#live.set(userId, live);
    try {
      await live.saver.load();
      await this.store.updateSession(userId, { status: 'connecting', pairing_code: null });
      await this.#open(userId, live);
    } catch (error) {
      this.#drop(userId, live);
      await this.store.updateSession(userId, { status: 'disconnected', pairing_code: null }).catch(() => {});
      throw error;
    }
  }

  /** Close the socket but keep the login, e.g. when a subscription lapses. */
  async stop(userId: string): Promise<void> {
    const live = this.#live.get(userId);
    if (live) this.#drop(userId, live);
    await this.store.updateSession(userId, { status: 'disconnected', pairing_code: null });
  }

  /** Unlink this device from the user's WhatsApp and forget the login. */
  async logout(userId: string): Promise<void> {
    const live = this.#live.get(userId);
    if (live) {
      live.closing = true;
      await live.sock?.logout().catch((error) => {
        log.warn('logout call failed', { userId, error: errorMessage(error) });
      });
      this.#drop(userId, live);
    }
    await this.store.deleteAuth(userId);
    await this.store.updateSession(userId, { status: 'disconnected', pairing_code: null, phone: null });
  }

  async stopAll(): Promise<void> {
    for (const [userId, live] of this.#live) this.#drop(userId, live);
  }

  #drop(userId: string, live: Live): void {
    live.closing = true;
    if (live.timer) clearTimeout(live.timer);
    if (this.#live.get(userId) === live) this.#live.delete(userId);
    try {
      live.sock?.end(undefined);
    } catch {
      // Already gone, which is what we wanted.
    }
    live.sock = undefined;
    live.connected = false;
  }

  async #open(userId: string, live: Live): Promise<void> {
    const { state, saveCreds } = await useSupabaseAuthState(this.store, userId, this.options.authRing);
    const sock = await this.makeSocket(state);
    if (live.closing) {
      sock.end(undefined);
      return;
    }
    live.sock = sock;
    const current = () => this.#live.get(userId) === live && live.sock === sock && !live.closing;
    const guard = (what: string, work: () => Promise<void>) => {
      work().catch((error) => log.error(what, { userId, error: errorMessage(error) }));
    };

    sock.ev.on('creds.update', (() => guard('could not save creds', saveCreds)) as never);

    sock.ev.on('connection.update', ((update: ConnectionUpdate) => {
      if (current()) guard('connection update failed', () => this.#onConnection(userId, live, sock, update));
    }) as never);

    sock.ev.on('messages.upsert', ((upsert: { type: string; messages: IncomingMessage[] }) => {
      if (upsert.type === 'notify' && current()) void live.saver.onMessages(upsert.messages);
    }) as never);

    const onContacts = ((contacts: IncomingContact[]) => {
      if (current()) void live.saver.onContacts(contacts);
    }) as never;
    sock.ev.on('contacts.upsert', onContacts);
    sock.ev.on('contacts.update', onContacts);
    // The contact list WhatsApp sends right after linking arrives here.
    sock.ev.on('messaging-history.set', ((sync: { contacts?: IncomingContact[] }) => {
      if (current() && sync.contacts?.length) void live.saver.onHistory(sync.contacts);
    }) as never);
  }

  async #onConnection(
    userId: string,
    live: Live,
    sock: ManagedSocket,
    update: ConnectionUpdate,
  ): Promise<void> {
    // Baileys signals "ready to link a new device" by offering a QR. We do not
    // show it: we ask for a pairing code for the user's number instead.
    if (update.qr && live.codeRequestedOn !== sock) {
      live.codeRequestedOn = sock;
      if (!live.pairPhone) {
        // A stored login that WhatsApp no longer accepts, and no number to pair with.
        this.#drop(userId, live);
        await this.store.deleteAuth(userId);
        await this.store.updateSession(userId, { status: 'logged_out', pairing_code: null });
        this.options.onLoggedOut?.(userId);
        return;
      }
      try {
        const code = await sock.requestPairingCode(live.pairPhone);
        if (this.#live.get(userId) !== live || live.sock !== sock) return;
        await this.store.updateSession(userId, { status: 'pairing', pairing_code: code });
        log.info('pairing code issued', { userId, phone: maskPhone(live.pairPhone) });
      } catch (error) {
        log.error('WhatsApp refused a pairing code', { userId, error: errorMessage(error) });
        this.#drop(userId, live);
        await this.store.deleteAuth(userId);
        await this.store.updateSession(userId, { status: 'disconnected', pairing_code: null });
      }
      return;
    }

    if (update.connection === 'open') {
      live.attempts = 0;
      live.pairPhone = undefined;
      live.connected = true;
      live.connectedAt = this.now();
      const phone = userPart(sock.user?.id ?? '') || null;
      await this.store.updateSession(userId, {
        status: 'connected',
        pairing_code: null,
        // Linked: the number has done its job. Left behind, it would make every
        // later reconcile look like a request to pair again.
        pair_phone: null,
        phone,
        last_connected_at: new Date().toISOString(),
      });
      log.info('WhatsApp connected', { userId, phone: maskPhone(phone) });
      return;
    }

    if (update.connection !== 'close') return;

    // Baileys wraps the cause in a Boom error; read the status structurally.
    const code = (update.lastDisconnect?.error as { output?: { statusCode?: number } } | undefined)
      ?.output?.statusCode;
    live.sock = undefined;
    live.connected = false;

    if (code === DisconnectReason.loggedOut) {
      // Removed from Linked Devices. The login is dead; reconnecting would loop.
      this.#drop(userId, live);
      await this.store.deleteAuth(userId);
      await this.store.updateSession(userId, { status: 'logged_out', pairing_code: null });
      log.warn('logged out by WhatsApp', { userId });
      this.options.onLoggedOut?.(userId);
      return;
    }

    const paired = Boolean(sock.authState.creds.me);
    if (!paired && code !== DisconnectReason.restartRequired) {
      // Nobody entered the code before WhatsApp gave up, or WhatsApp refused
      // the link. Stop, and stop *wanting* it: with desired left 'on' the
      // reconcile loop would open a new socket seconds later and replace the
      // code on screen while the person was still typing the old one. They
      // press Connect again when they are ready.
      log.warn('pairing ended without linking', { userId, code });
      this.#drop(userId, live);
      await this.store.deleteAuth(userId);
      await this.store.updateSession(userId, {
        status: 'disconnected',
        pairing_code: null,
        desired: 'off',
        pair_phone: null,
      });
      return;
    }

    if (code === DisconnectReason.restartRequired) {
      // Expected right after a code is entered: WhatsApp drops the pairing
      // connection and wants a fresh one with the new login. Do it at once —
      // no backoff, and it is not a failure.
      log.info('WhatsApp linked, restarting connection', { userId });
      await this.store.updateSession(userId, { status: 'connecting', pairing_code: null });
      live.timer = this.setTimer(() => {
        if (this.#live.get(userId) !== live || live.closing) return;
        void this.#open(userId, live).catch((error) => {
          log.error('reconnect failed', { userId, error: errorMessage(error) });
          if (this.#live.get(userId) === live && !live.closing) this.#scheduleReconnect(userId, live);
        });
      }, 0);
      return;
    }

    await this.store.updateSession(userId, { status: 'connecting', pairing_code: null });
    log.warn('WhatsApp disconnected, reconnecting', { userId, code });
    this.#scheduleReconnect(userId, live);
  }

  /** Backoff: 2s, 5s, 15s, 60s, then every 60s until it works. */
  #scheduleReconnect(userId: string, live: Live): void {
    const delay = backoffFor(live.attempts);
    live.attempts += 1;
    live.timer = this.setTimer(() => {
      void (async () => {
        if (this.#live.get(userId) !== live || live.closing) return;
        // No subscription check here. An unsubscribed account is previewing
        // and needs its socket like anyone else; it used to be stopped on the
        // very restart WhatsApp asks for after pairing, so a free account
        // could never finish linking. Whether a socket should exist at all is
        // `desired`, which the reconcile loop enforces.
        await this.#open(userId, live);
      })().catch((error) => {
        log.error('reconnect failed', { userId, error: errorMessage(error) });
        if (this.#live.get(userId) === live && !live.closing) this.#scheduleReconnect(userId, live);
      });
    }, delay);
  }
}
