import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { JSDOM } from "jsdom";
import nodemailer from "nodemailer";

if (typeof globalThis.DOMParser === "undefined") {
  globalThis.DOMParser = new JSDOM().window.DOMParser;
}

import { diffNewsItems, diffUrgentTodos } from "../src/domain/alertDiff";
import { discoverCatalog, syncCampusData } from "../src/domain/campusService";
import { sendTelegramMessage } from "../src/services/telegram";

const DATA_DIR = process.env.DATA_DIR || "/data";
const DB_FILE = process.env.DB_FILE || path.join(DATA_DIR, "tracker.db");
const LEGACY_STATE_FILE = process.env.STATE_FILE || path.join(DATA_DIR, "state.json");
const PORT = Number(process.env.WORKER_PORT || "8095");
const DEFAULT_POLL_MINUTES = Math.max(5, Number(process.env.POLL_INTERVAL_MINUTES || "15"));
const SESSION_DAYS = 30;
const CONCURRENCY = 3;
const SMTP_USER = (process.env.SMTP_USER || "").trim();
const SMTP_PASS = (process.env.SMTP_PASS || "").trim();
const SMTP_HOST = (process.env.SMTP_HOST || (SMTP_USER ? "smtp.gmail.com" : "")).trim();
const SMTP_PORT = Number(process.env.SMTP_PORT || "587");
const SMTP_FROM = (process.env.SMTP_FROM || SMTP_USER).trim();

function isSmtpConfigured(): boolean {
  return Boolean(SMTP_HOST && SMTP_USER && SMTP_PASS);
}

async function sendEmail(to: string, subject: string, text: string): Promise<void> {
  if (!isSmtpConfigured()) {
    throw new Error("SMTP no configurado en el servidor.");
  }
  const transporter = nodemailer.createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_PORT === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASS },
  });
  await transporter.sendMail({
    from: SMTP_FROM || SMTP_USER,
    to,
    subject,
    text,
  });
}
const AUTH_RATE_LIMIT_MAX = 10;
const AUTH_RATE_LIMIT_WINDOW_MS = 60_000;
const authAttemptsByIp = new Map<string, number[]>();

function getClientIp(req: http.IncomingMessage): string {
  const xff = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return xff || req.socket.remoteAddress || "unknown";
}

function checkAuthRateLimit(req: http.IncomingMessage, scope: string): number {
  const now = Date.now();
  const key = `${scope}:${getClientIp(req)}`;
  const recent = (authAttemptsByIp.get(key) || []).filter((ts) => now - ts < AUTH_RATE_LIMIT_WINDOW_MS);
  if (recent.length >= AUTH_RATE_LIMIT_MAX) {
    authAttemptsByIp.set(key, recent);
    const retryAfterSec = Math.max(1, Math.ceil((AUTH_RATE_LIMIT_WINDOW_MS - (now - recent[0])) / 1000));
    return retryAfterSec;
  }
  recent.push(now);
  authAttemptsByIp.set(key, recent);
  if (authAttemptsByIp.size > 2000) {
    for (const [k, list] of authAttemptsByIp.entries()) {
      if (list.every((ts) => now - ts >= AUTH_RATE_LIMIT_WINDOW_MS)) {
        authAttemptsByIp.delete(k);
      }
    }
  }
  return 0;
}

fs.mkdirSync(DATA_DIR, { recursive: true });

function loadMasterKey(): Buffer {
  const envSecret = (process.env.WORKER_SECRET || "").trim();
  if (envSecret) {
    return crypto.createHash("sha256").update(envSecret).digest();
  }
  const secretFile = path.join(DATA_DIR, ".worker-secret");
  if (fs.existsSync(secretFile)) {
    return crypto.createHash("sha256").update(fs.readFileSync(secretFile, "utf8").trim()).digest();
  }
  const generated = crypto.randomBytes(32).toString("hex");
  fs.writeFileSync(secretFile, generated, { encoding: "utf8", mode: 0o600 });
  return crypto.createHash("sha256").update(generated).digest();
}

const MASTER_KEY = loadMasterKey();

function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", MASTER_KEY, iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64")}:${tag.toString("base64")}:${enc.toString("base64")}`;
}

function decryptSecret(payload: string): string {
  const [ivB64, tagB64, encB64] = payload.split(":");
  if (!ivB64 || !tagB64 || !encB64) throw new Error("Invalid encrypted payload");
  const decipher = crypto.createDecipheriv("aes-256-gcm", MASTER_KEY, Buffer.from(ivB64, "base64"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  const dec = Buffer.concat([decipher.update(Buffer.from(encB64, "base64")), decipher.final()]);
  return dec.toString("utf8");
}

function sha256Hex(val: string): string {
  return crypto.createHash("sha256").update(val).digest("hex");
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, hex] = stored.split(":");
  if (!salt || !hex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(hex, "hex");
  return derived.length === expected.length && crypto.timingSafeEqual(derived, expected);
}

const db = new DatabaseSync(DB_FILE);
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL,
    email TEXT,
    email_verified INTEGER NOT NULL DEFAULT 0,
    password_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS email_codes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    purpose TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_profiles (
    user_id TEXT PRIMARY KEY,
    moodle_userid TEXT,
    moodle_token_enc TEXT NOT NULL DEFAULT '',
    tg_bot_token_enc TEXT NOT NULL DEFAULT '',
    tg_chat_id TEXT NOT NULL DEFAULT '',
    watcher_active INTEGER NOT NULL DEFAULT 0,
    poll_interval_min INTEGER NOT NULL DEFAULT 15,
    initialized INTEGER NOT NULL DEFAULT 0,
    state_json TEXT NOT NULL DEFAULT '{}',
    last_checked_at INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS subscriptions (
    moodle_userid TEXT PRIMARY KEY,
    moodle_token_enc TEXT NOT NULL,
    tg_bot_token_enc TEXT NOT NULL,
    tg_chat_id TEXT NOT NULL,
    poll_interval_min INTEGER NOT NULL DEFAULT 15,
    active INTEGER NOT NULL DEFAULT 1,
    initialized INTEGER NOT NULL DEFAULT 0,
    state_json TEXT NOT NULL DEFAULT '{}',
    last_checked_at INTEGER NOT NULL DEFAULT 0,
    last_error TEXT,
    manage_token_hash TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
`);

interface UserRow {
  id: string;
  username: string;
  email?: string | null;
  email_verified?: number;
  password_hash: string;
}

for (const alter of [
  "ALTER TABLE users ADD COLUMN email TEXT",
  "ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0",
]) {
  try {
    db.exec(alter);
  } catch {
    // column already exists
  }
}
try {
  db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email) WHERE email IS NOT NULL AND email != ''");
} catch {
  // index already exists
}

interface ProfileRow {
  user_id: string;
  moodle_userid: string | null;
  moodle_token_enc: string;
  tg_bot_token_enc: string;
  tg_chat_id: string;
  watcher_active: number;
  poll_interval_min: number;
  initialized: number;
  state_json: string;
  last_checked_at: number;
  last_error: string | null;
}

interface SubRow {
  moodle_userid: string;
  moodle_token_enc: string;
  tg_bot_token_enc: string;
  tg_chat_id: string;
  poll_interval_min: number;
  active: number;
  initialized: number;
  state_json: string;
  last_checked_at: number;
  last_error: string | null;
  manage_token_hash: string;
}

async function seedLegacySubscriptionIfNeeded(): Promise<void> {
  const moodleToken = (process.env.IOC_MOODLE_TOKEN || "").trim();
  const tgBotToken = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  const tgChatId = (process.env.TELEGRAM_CHAT_ID || "").trim();
  if (!moodleToken || !tgBotToken || !tgChatId) return;

  const countRow = db.prepare("SELECT COUNT(*) as cnt FROM subscriptions").get() as { cnt: number };
  if (countRow.cnt > 0) return;

  try {
    const catalog = await discoverCatalog(moodleToken);
    const userid = String(catalog.userInfo.userid);
    let legacyCache: Record<string, string> = {};
    let initialized = 0;
    if (fs.existsSync(LEGACY_STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(LEGACY_STATE_FILE, "utf8")) as {
        initialized?: boolean;
        cache?: Record<string, string>;
      };
      if (parsed.cache) legacyCache = parsed.cache;
      if (parsed.initialized) initialized = 1;
    }
    const manageToken = crypto.randomBytes(24).toString("hex");
    db.prepare(`
      INSERT OR IGNORE INTO subscriptions
      (moodle_userid, moodle_token_enc, tg_bot_token_enc, tg_chat_id, poll_interval_min, active, initialized, state_json, last_checked_at, manage_token_hash, created_at)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?, 0, ?, ?)
    `).run(
      userid,
      encryptSecret(moodleToken),
      encryptSecret(tgBotToken),
      tgChatId,
      DEFAULT_POLL_MINUTES,
      initialized,
      JSON.stringify(legacyCache),
      sha256Hex(manageToken),
      Date.now()
    );
    console.log(`[seed] Suscripción inicial migrada para Moodle userid=${userid}`);
  } catch (err) {
    console.warn("[seed] No se pudo migrar suscripción legacy:", err);
  }
}

async function checkTarget(opts: {
  label: string;
  moodleTokenEnc: string;
  tgBotTokenEnc: string;
  tgChatId: string;
  initialized: number;
  stateJson: string;
  onSuccess: (nextStateJson: string, initialized: number, now: number) => void;
  onError: (msg: string, now: number) => void;
}): Promise<void> {
  const now = Date.now();
  try {
    const moodleToken = decryptSecret(opts.moodleTokenEnc);
    const tgBotToken = decryptSecret(opts.tgBotTokenEnc);
    const rawState = JSON.parse(opts.stateJson || "{}") as
      | Record<string, string>
      | { grades?: Record<string, string>; news?: string[]; todos?: string[] };
    const isStructured =
      rawState && typeof rawState === "object" && "grades" in rawState && typeof rawState.grades === "object";
    const prevGrades = isStructured
      ? (rawState as { grades: Record<string, string> }).grades
      : (rawState as Record<string, string>);
    const prevNews = isStructured ? ((rawState as { news?: string[] }).news || []) : [];
    const prevTodos = isStructured ? ((rawState as { todos?: string[] }).todos || []) : [];

    const catalog = await discoverCatalog(moodleToken);
    const selectedCourseIds = new Set(catalog.courses.map((c) => String(c.id)));
    const result = await syncCampusData({
      token: moodleToken,
      userid: catalog.userInfo.userid,
      allCourses: catalog.courses,
      activeCourses: catalog.courses,
      activeForums: catalog.forums,
      selectedCourseIds,
      previousCache: prevGrades,
      importantLabel: "Avisos importantes",
    });

    const newsDiff = diffNewsItems(result.news, prevNews);
    const todoDiff = diffUrgentTodos(result.todos, prevTodos, now);
    const nextStateJson = JSON.stringify({
      grades: result.nextCache,
      news: newsDiff.nextSeenIds,
      todos: todoDiff.nextNotifiedIds,
    });

    if (!opts.initialized) {
      opts.onSuccess(nextStateJson, 1, now);
      return;
    }

    opts.onSuccess(nextStateJson, 1, now);
    const sections: string[] = [];
    if (result.newCount > 0) {
      sections.push(`🔔 Nuevas notas:\n${result.newAlerts.slice(0, 6).join("\n")}`);
    }
    if (newsDiff.newAlerts.length > 0) {
      sections.push(`📢 Nuevos boletines / avisos:\n${newsDiff.newAlerts.slice(0, 6).join("\n")}`);
    }
    if (todoDiff.urgentAlerts.length > 0) {
      sections.push(`⏰ Entregas urgentes (<48h):\n${todoDiff.urgentAlerts.slice(0, 6).join("\n")}`);
    }
    if (sections.length > 0) {
      await sendTelegramMessage(tgBotToken, opts.tgChatId, sections.join("\n\n"));
      console.log(
        `[poll] ${opts.label}: enviadas ${result.newCount} notas, ${newsDiff.newAlerts.length} avisos, ${todoDiff.urgentAlerts.length} entregas.`
      );
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    opts.onError(msg.slice(0, 240), now);
    console.warn(`[poll] Error en ${opts.label}:`, msg);
  }
}

let isTickRunning = false;
async function pollDueSubscriptions(): Promise<void> {
  if (isTickRunning) return;
  isTickRunning = true;
  try {
    const now = Date.now();
    const jobs: Array<() => Promise<void>> = [];
    const activeProfileMoodleIds = new Set<string>();

    const allActiveProfiles = db
      .prepare("SELECT moodle_userid FROM user_profiles WHERE watcher_active = 1 AND moodle_userid IS NOT NULL")
      .all() as unknown as Array<{ moodle_userid: string }>;
    for (const p of allActiveProfiles) {
      if (p.moodle_userid) activeProfileMoodleIds.add(p.moodle_userid);
    }

    const dueProfiles = db
      .prepare(
        `SELECT * FROM user_profiles
         WHERE watcher_active = 1 AND moodle_token_enc != '' AND tg_bot_token_enc != '' AND tg_chat_id != ''
         AND (? - last_checked_at) >= (poll_interval_min * 60000)`
      )
      .all(now) as unknown as ProfileRow[];

    for (const prof of dueProfiles) {
      jobs.push(() =>
        checkTarget({
          label: `user=${prof.user_id}`,
          moodleTokenEnc: prof.moodle_token_enc,
          tgBotTokenEnc: prof.tg_bot_token_enc,
          tgChatId: prof.tg_chat_id,
          initialized: prof.initialized,
          stateJson: prof.state_json,
          onSuccess: (nextStateJson, initialized, ts) => {
            db.prepare(
              "UPDATE user_profiles SET initialized = ?, state_json = ?, last_checked_at = ?, last_error = NULL WHERE user_id = ?"
            ).run(initialized, nextStateJson, ts, prof.user_id);
          },
          onError: (msg, ts) => {
            db.prepare("UPDATE user_profiles SET last_checked_at = ?, last_error = ? WHERE user_id = ?").run(
              ts,
              msg,
              prof.user_id
            );
          },
        })
      );
    }

    const dueSubs = db
      .prepare(`SELECT * FROM subscriptions WHERE active = 1 AND (? - last_checked_at) >= (poll_interval_min * 60000)`)
      .all(now) as unknown as SubRow[];

    for (const sub of dueSubs) {
      if (activeProfileMoodleIds.has(sub.moodle_userid)) continue;
      jobs.push(() =>
        checkTarget({
          label: `sub=${sub.moodle_userid}`,
          moodleTokenEnc: sub.moodle_token_enc,
          tgBotTokenEnc: sub.tg_bot_token_enc,
          tgChatId: sub.tg_chat_id,
          initialized: sub.initialized,
          stateJson: sub.state_json,
          onSuccess: (nextStateJson, initialized, ts) => {
            db.prepare(
              "UPDATE subscriptions SET initialized = ?, state_json = ?, last_checked_at = ?, last_error = NULL WHERE moodle_userid = ?"
            ).run(initialized, nextStateJson, ts, sub.moodle_userid);
          },
          onError: (msg, ts) => {
            db.prepare("UPDATE subscriptions SET last_checked_at = ?, last_error = ? WHERE moodle_userid = ?").run(
              ts,
              msg,
              sub.moodle_userid
            );
          },
        })
      );
    }

    if (jobs.length === 0) return;

    const queue = [...jobs];
    const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
      while (queue.length > 0) {
        const job = queue.shift();
        if (!job) break;
        await job();
        await new Promise((r) => setTimeout(r, 300));
      }
    });
    await Promise.all(workers);
  } finally {
    isTickRunning = false;
  }
}

function sendJson(res: http.ServerResponse, status: number, body: unknown, extraHeaders?: Record<string, string>): void {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...(extraHeaders || {}) });
  res.end(JSON.stringify(body));
}

function parseCookies(req: http.IncomingMessage): Record<string, string> {
  const out: Record<string, string> = {};
  const header = req.headers.cookie || "";
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function buildSessionCookie(req: http.IncomingMessage, token: string, maxAgeSec: number): string {
  const proto = String(req.headers["x-forwarded-proto"] || "").toLowerCase();
  const secure = proto === "https" ? "; Secure" : "";
  return `ioc_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secure}`;
}

function resolveSessionUser(req: http.IncomingMessage): UserRow | null {
  const cookies = parseCookies(req);
  const rawToken = cookies["ioc_session"];
  if (!rawToken) return null;
  const row = db
    .prepare(
      `SELECT u.id, u.username, u.password_hash
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`
    )
    .get(sha256Hex(rawToken), Date.now()) as UserRow | undefined;
  return row || null;
}

function createSessionForUser(req: http.IncomingMessage, userId: string): string {
  const rawToken = crypto.randomBytes(32).toString("hex");
  const expiresAt = Date.now() + SESSION_DAYS * 86_400_000;
  db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(
    sha256Hex(rawToken),
    userId,
    expiresAt
  );
  return buildSessionCookie(req, rawToken, SESSION_DAYS * 86_400);
}

function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk: Buffer) => {
      raw += chunk.toString("utf8");
      if (raw.length > 32_768) reject(new Error("Body too large"));
    });
    req.on("end", () => {
      try {
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

function buildProfileResponse(userId: string): Record<string, unknown> {
  const prof = db.prepare("SELECT * FROM user_profiles WHERE user_id = ?").get(userId) as ProfileRow | undefined;
  if (!prof) {
    return {
      moodleToken: "",
      hasMoodleToken: false,
      hasTgBotToken: false,
      tgChatId: "",
      watcherActive: false,
      pollIntervalMin: DEFAULT_POLL_MINUTES,
      lastCheckedAt: 0,
      lastError: null,
    };
  }
  let moodleToken = "";
  if (prof.moodle_token_enc) {
    try {
      moodleToken = decryptSecret(prof.moodle_token_enc);
    } catch {
      moodleToken = "";
    }
  }
  return {
    moodleToken,
    hasMoodleToken: Boolean(moodleToken),
    hasTgBotToken: Boolean(prof.tg_bot_token_enc),
    tgChatId: prof.tg_chat_id || "",
    watcherActive: prof.watcher_active === 1,
    pollIntervalMin: prof.poll_interval_min || DEFAULT_POLL_MINUTES,
    lastCheckedAt: prof.last_checked_at || 0,
    lastError: prof.last_error || null,
  };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  try {
    if (req.method === "GET" && url.pathname === "/api/worker/health") {
      const cntSubs = (db.prepare("SELECT COUNT(*) as cnt FROM subscriptions WHERE active = 1").get() as { cnt: number }).cnt;
      const cntProf = (db.prepare("SELECT COUNT(*) as cnt FROM user_profiles WHERE watcher_active = 1").get() as { cnt: number }).cnt;
      return sendJson(res, 200, { ok: true, activeSubscriptions: cntSubs + cntProf });
    }

    if (req.method === "GET" && url.pathname === "/api/worker/auth/me") {
      const user = resolveSessionUser(req);
      if (!user) return sendJson(res, 200, { authenticated: false, smtpEnabled: isSmtpConfigured() });
      return sendJson(res, 200, {
        authenticated: true,
        smtpEnabled: isSmtpConfigured(),
        user: { id: user.id, username: user.username },
        profile: buildProfileResponse(user.id),
      });
    }

    if (req.method === "POST" && url.pathname === "/api/worker/auth/register") {
      const retryAfter = checkAuthRateLimit(req, "register");
      if (retryAfter > 0) {
        return sendJson(
          res,
          429,
          { error: `Demasiados intentos. Espera ${retryAfter} s.` },
          { "Retry-After": String(retryAfter) }
        );
      }
      const body = await readJsonBody(req);
      const username = String(body.username || "").trim().toLowerCase();
      const email = String(body.email || "").trim().toLowerCase();
      const password = String(body.password || "");
      if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
        return sendJson(res, 400, { error: "El usuario debe tener 3-32 caracteres (letras, números, . _ -)." });
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return sendJson(res, 400, { error: "Introduce un correo electrónico válido." });
      }
      if (password.length < 6) {
        return sendJson(res, 400, { error: "La contraseña debe tener al menos 6 caracteres." });
      }
      const existing = db.prepare("SELECT id FROM users WHERE username = ?").get(username);
      if (existing) {
        return sendJson(res, 409, { error: "Ese nombre de usuario ya existe." });
      }
      const existingEmail = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
      if (existingEmail) {
        return sendJson(res, 409, { error: "Ese correo ya está registrado." });
      }

      const userId = crypto.randomUUID();
      const smtpOn = isSmtpConfigured();
      db.prepare("INSERT INTO users (id, username, email, email_verified, password_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)").run(
        userId,
        username,
        email,
        smtpOn ? 0 : 1,
        hashPassword(password),
        Date.now()
      );

      if (smtpOn) {
        const code = String(crypto.randomInt(100000, 1000000));
        db.prepare("DELETE FROM email_codes WHERE user_id = ? AND purpose = 'verify'").run(userId);
        db.prepare("INSERT INTO email_codes (id, user_id, purpose, code_hash, expires_at) VALUES (?, ?, 'verify', ?, ?)").run(
          crypto.randomUUID(),
          userId,
          sha256Hex(code),
          Date.now() + 15 * 60_000
        );
        await sendEmail(
          email,
          "Confirma tu cuenta en IOC Tracker",
          `Hola @${username},\n\nTu código de confirmación es: ${code}\nCaduca en 15 minutos.`
        );
        return sendJson(res, 200, {
          authenticated: false,
          requiresVerification: true,
          email,
          message: "Te hemos enviado un código de 6 dígitos a tu correo.",
        });
      }

      const cookie = createSessionForUser(req, userId);
      return sendJson(
        res,
        200,
        { authenticated: true, user: { id: userId, username }, profile: buildProfileResponse(userId) },
        { "Set-Cookie": cookie }
      );
    }

    if (req.method === "POST" && url.pathname === "/api/worker/auth/verify-email") {
      const retryAfter = checkAuthRateLimit(req, "verify");
      if (retryAfter > 0) {
        return sendJson(res, 429, { error: `Demasiados intentos. Espera ${retryAfter} s.` }, { "Retry-After": String(retryAfter) });
      }
      const body = await readJsonBody(req);
      const email = String(body.email || "").trim().toLowerCase();
      const code = String(body.code || "").trim();
      const user = db.prepare("SELECT id, username, email, email_verified, password_hash FROM users WHERE email = ?").get(email) as
        | UserRow
        | undefined;
      if (!user) return sendJson(res, 400, { error: "Código inválido o caducado." });

      const codeRow = db
        .prepare("SELECT id FROM email_codes WHERE user_id = ? AND purpose = 'verify' AND code_hash = ? AND expires_at > ?")
        .get(user.id, sha256Hex(code), Date.now()) as { id: string } | undefined;
      if (!codeRow) {
        return sendJson(res, 400, { error: "Código inválido o caducado." });
      }

      db.prepare("UPDATE users SET email_verified = 1 WHERE id = ?").run(user.id);
      db.prepare("DELETE FROM email_codes WHERE user_id = ? AND purpose = 'verify'").run(user.id);
      const cookie = createSessionForUser(req, user.id);
      return sendJson(
        res,
        200,
        { authenticated: true, user: { id: user.id, username: user.username }, profile: buildProfileResponse(user.id) },
        { "Set-Cookie": cookie }
      );
    }

    if (req.method === "POST" && url.pathname === "/api/worker/auth/forgot-password") {
      const retryAfter = checkAuthRateLimit(req, "forgot");
      if (retryAfter > 0) {
        return sendJson(res, 429, { error: `Demasiados intentos. Espera ${retryAfter} s.` }, { "Retry-After": String(retryAfter) });
      }
      const isLocalDev = DATA_DIR !== "/data" && process.env.NODE_ENV !== "production";
      if (!isSmtpConfigured() && !isLocalDev) {
        return sendJson(res, 503, { error: "El envío de correos aún no está configurado en el servidor." });
      }
      const body = await readJsonBody(req);
      const email = String(body.email || "").trim().toLowerCase();
      const user = db.prepare("SELECT id, username, email FROM users WHERE email = ?").get(email) as UserRow | undefined;
      if (user && user.email) {
        const code = String(crypto.randomInt(100000, 1000000));
        db.prepare("DELETE FROM email_codes WHERE user_id = ? AND purpose = 'reset'").run(user.id);
        db.prepare("INSERT INTO email_codes (id, user_id, purpose, code_hash, expires_at) VALUES (?, ?, 'reset', ?, ?)").run(
          crypto.randomUUID(),
          user.id,
          sha256Hex(code),
          Date.now() + 15 * 60_000
        );
        if (isSmtpConfigured()) {
          await sendEmail(
            user.email,
            "Recuperar contraseña en IOC Tracker",
            `Hola @${user.username},\n\nTu código para cambiar la contraseña es: ${code}\nCaduca en 15 minutos.`
          );
        } else {
          console.log(`[local-dev] Código de recuperación para ${user.email}: ${code}`);
          return sendJson(res, 200, {
            ok: true,
            message: `Modo local sin SMTP: tu código es ${code}`,
          });
        }
      }
      return sendJson(res, 200, { ok: true, message: "Si el correo existe, te hemos enviado un código de 6 dígitos." });
    }

    if (req.method === "POST" && url.pathname === "/api/worker/auth/reset-password") {
      const retryAfter = checkAuthRateLimit(req, "reset");
      if (retryAfter > 0) {
        return sendJson(res, 429, { error: `Demasiados intentos. Espera ${retryAfter} s.` }, { "Retry-After": String(retryAfter) });
      }
      const body = await readJsonBody(req);
      const email = String(body.email || "").trim().toLowerCase();
      const code = String(body.code || "").trim();
      const newPassword = String(body.newPassword || "");
      if (newPassword.length < 6) {
        return sendJson(res, 400, { error: "La nueva contraseña debe tener al menos 6 caracteres." });
      }
      const user = db.prepare("SELECT id, username FROM users WHERE email = ?").get(email) as UserRow | undefined;
      if (!user) return sendJson(res, 400, { error: "Código inválido o caducado." });

      const codeRow = db
        .prepare("SELECT id FROM email_codes WHERE user_id = ? AND purpose = 'reset' AND code_hash = ? AND expires_at > ?")
        .get(user.id, sha256Hex(code), Date.now()) as { id: string } | undefined;
      if (!codeRow) {
        return sendJson(res, 400, { error: "Código inválido o caducado." });
      }

      db.prepare("UPDATE users SET password_hash = ?, email_verified = 1 WHERE id = ?").run(hashPassword(newPassword), user.id);
      db.prepare("DELETE FROM email_codes WHERE user_id = ? AND purpose = 'reset'").run(user.id);
      db.prepare("DELETE FROM sessions WHERE user_id = ?").run(user.id);
      return sendJson(res, 200, { ok: true, message: "Contraseña actualizada. Ya puedes iniciar sesión." });
    }

    if (req.method === "POST" && url.pathname === "/api/worker/auth/login") {
      const retryAfter = checkAuthRateLimit(req, "login");
      if (retryAfter > 0) {
        return sendJson(
          res,
          429,
          { error: `Demasiados intentos de inicio de sesión. Espera ${retryAfter} s.` },
          { "Retry-After": String(retryAfter) }
        );
      }
      const body = await readJsonBody(req);
      const username = String(body.username || "").trim().toLowerCase();
      const password = String(body.password || "");
      const user = db.prepare("SELECT id, username, email, email_verified, password_hash FROM users WHERE username = ? OR email = ?").get(username, username) as
        | UserRow
        | undefined;
      if (!user || !verifyPassword(password, user.password_hash)) {
        return sendJson(res, 401, { error: "Usuario o contraseña incorrectos." });
      }
      if (isSmtpConfigured() && user.email && user.email_verified === 0) {
        return sendJson(res, 403, {
          error: "Verifica tu correo primero.",
          requiresVerification: true,
          email: user.email,
        });
      }
      const cookie = createSessionForUser(req, user.id);
      return sendJson(
        res,
        200,
        { authenticated: true, user: { id: user.id, username: user.username }, profile: buildProfileResponse(user.id) },
        { "Set-Cookie": cookie }
      );
    }

    if (req.method === "POST" && url.pathname === "/api/worker/auth/logout") {
      const cookies = parseCookies(req);
      const rawToken = cookies["ioc_session"];
      if (rawToken) {
        db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha256Hex(rawToken));
      }
      return sendJson(res, 200, { ok: true }, { "Set-Cookie": buildSessionCookie(req, "", 0) });
    }

    if (req.method === "PUT" && url.pathname === "/api/worker/profile") {
      const user = resolveSessionUser(req);
      if (!user) return sendJson(res, 401, { error: "Inicia sesión primero." });

      const body = await readJsonBody(req);
      const existing = db.prepare("SELECT * FROM user_profiles WHERE user_id = ?").get(user.id) as ProfileRow | undefined;

      let moodleTokenEnc = existing?.moodle_token_enc || "";
      let moodleUserId = existing?.moodle_userid || null;
      let tgBotTokenEnc = existing?.tg_bot_token_enc || "";
      let tgChatId = body.tgChatId !== undefined ? String(body.tgChatId || "").trim() : existing?.tg_chat_id || "";
      const watcherActive = body.watcherActive !== undefined ? Boolean(body.watcherActive) : existing?.watcher_active === 1;
      const pollIntervalMin = Math.min(60, Math.max(5, Number(body.pollIntervalMin || existing?.poll_interval_min || DEFAULT_POLL_MINUTES)));

      const newMoodle = String(body.moodleToken || "").trim();
      let plainMoodleForCheck = "";
      if (newMoodle) {
        plainMoodleForCheck = newMoodle;
        moodleTokenEnc = encryptSecret(newMoodle);
      } else if (moodleTokenEnc) {
        plainMoodleForCheck = decryptSecret(moodleTokenEnc);
      }

      const newTg = String(body.tgBotToken || "").trim();
      let plainTgForCheck = "";
      if (newTg) {
        plainTgForCheck = newTg;
        tgBotTokenEnc = encryptSecret(newTg);
      } else if (tgBotTokenEnc) {
        plainTgForCheck = decryptSecret(tgBotTokenEnc);
      }

      let stateJson = existing?.state_json || "{}";
      let initialized = existing?.initialized || 0;
      let lastCheckedAt = existing?.last_checked_at || 0;
      const now = Date.now();

      if (plainMoodleForCheck && (newMoodle || !moodleUserId)) {
        const catalog = await discoverCatalog(plainMoodleForCheck);
        moodleUserId = String(catalog.userInfo.userid);
      }

      if (watcherActive) {
        if (!plainMoodleForCheck) {
          return sendJson(res, 400, { error: "Guarda primero tu token de Moodle del IOC." });
        }
        if (!plainTgForCheck || !tgChatId) {
          return sendJson(res, 400, { error: "Guarda el token de tu bot de Telegram y tu Chat ID." });
        }
        if (!initialized || existing?.watcher_active !== 1 || newMoodle) {
          const catalog = await discoverCatalog(plainMoodleForCheck);
          moodleUserId = String(catalog.userInfo.userid);
          const selectedCourseIds = new Set(catalog.courses.map((c) => String(c.id)));
          const initialSync = await syncCampusData({
            token: plainMoodleForCheck,
            userid: catalog.userInfo.userid,
            allCourses: catalog.courses,
            activeCourses: catalog.courses,
            activeForums: catalog.forums,
            selectedCourseIds,
            previousCache: {},
            importantLabel: "Avisos importantes",
          });
          stateJson = JSON.stringify(initialSync.nextCache);
          initialized = 1;
          lastCheckedAt = now;
          const confirmMsg = `✅ Vigilante 24/7 activado para @${user.username}.\n📚 Cursos: ${initialSync.courses.length} | 📝 Notas actuales: ${initialSync.directGradedCount}\nTe avisaré cada ${pollIntervalMin} min si hay novedades.`;
          await sendTelegramMessage(plainTgForCheck, tgChatId, confirmMsg);
        }
      }

      db.prepare(`
        INSERT INTO user_profiles
        (user_id, moodle_userid, moodle_token_enc, tg_bot_token_enc, tg_chat_id, watcher_active, poll_interval_min, initialized, state_json, last_checked_at, last_error, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          moodle_userid = excluded.moodle_userid,
          moodle_token_enc = excluded.moodle_token_enc,
          tg_bot_token_enc = excluded.tg_bot_token_enc,
          tg_chat_id = excluded.tg_chat_id,
          watcher_active = excluded.watcher_active,
          poll_interval_min = excluded.poll_interval_min,
          initialized = excluded.initialized,
          state_json = excluded.state_json,
          last_checked_at = excluded.last_checked_at,
          last_error = NULL,
          updated_at = excluded.updated_at
      `).run(
        user.id,
        moodleUserId,
        moodleTokenEnc,
        tgBotTokenEnc,
        tgChatId,
        watcherActive ? 1 : 0,
        pollIntervalMin,
        initialized,
        stateJson,
        lastCheckedAt,
        now
      );

      return sendJson(res, 200, { ok: true, profile: buildProfileResponse(user.id) });
    }

    if (req.method === "POST" && url.pathname === "/api/worker/subscribe") {
      const body = await readJsonBody(req);
      const moodleToken = String(body.moodleToken || "").trim();
      const tgBotToken = String(body.tgBotToken || "").trim();
      const tgChatId = String(body.tgChatId || "").trim();
      const pollIntervalMin = Math.min(60, Math.max(5, Number(body.pollIntervalMin || DEFAULT_POLL_MINUTES)));

      if (!moodleToken || !tgBotToken || !tgChatId) {
        return sendJson(res, 400, { error: "Faltan moodleToken, tgBotToken o tgChatId" });
      }

      const catalog = await discoverCatalog(moodleToken);
      const userid = String(catalog.userInfo.userid);
      const selectedCourseIds = new Set(catalog.courses.map((c) => String(c.id)));
      const initialSync = await syncCampusData({
        token: moodleToken,
        userid: catalog.userInfo.userid,
        allCourses: catalog.courses,
        activeCourses: catalog.courses,
        activeForums: catalog.forums,
        selectedCourseIds,
        previousCache: {},
        importantLabel: "Avisos importantes",
      });

      const confirmMsg = `✅ Vigilante 24/7 de IOC Tracker activado.\n📚 Cursos: ${initialSync.courses.length} | 📝 Notas actuales: ${initialSync.directGradedCount}\nTe avisaré cada ${pollIntervalMin} min si hay novedades.`;
      await sendTelegramMessage(tgBotToken, tgChatId, confirmMsg);

      const manageToken = crypto.randomBytes(24).toString("hex");
      const now = Date.now();
      db.prepare(`
        INSERT INTO subscriptions
        (moodle_userid, moodle_token_enc, tg_bot_token_enc, tg_chat_id, poll_interval_min, active, initialized, state_json, last_checked_at, last_error, manage_token_hash, created_at)
        VALUES (?, ?, ?, ?, ?, 1, 1, ?, ?, NULL, ?, ?)
        ON CONFLICT(moodle_userid) DO UPDATE SET
          moodle_token_enc = excluded.moodle_token_enc,
          tg_bot_token_enc = excluded.tg_bot_token_enc,
          tg_chat_id = excluded.tg_chat_id,
          poll_interval_min = excluded.poll_interval_min,
          active = 1,
          initialized = 1,
          state_json = excluded.state_json,
          last_checked_at = excluded.last_checked_at,
          last_error = NULL,
          manage_token_hash = excluded.manage_token_hash
      `).run(
        userid,
        encryptSecret(moodleToken),
        encryptSecret(tgBotToken),
        tgChatId,
        pollIntervalMin,
        JSON.stringify(initialSync.nextCache),
        now,
        sha256Hex(manageToken),
        now
      );

      return sendJson(res, 200, {
        ok: true,
        moodleUserId: userid,
        manageToken,
        pollIntervalMin,
        lastCheckedAt: now,
      });
    }

    if (req.method === "GET" && url.pathname === "/api/worker/status") {
      const userid = (url.searchParams.get("userid") || "").trim();
      const manageToken = (url.searchParams.get("manageToken") || "").trim();
      if (!userid || !manageToken) {
        return sendJson(res, 400, { error: "Faltan userid o manageToken" });
      }
      const row = db
        .prepare("SELECT active, poll_interval_min, last_checked_at, last_error, manage_token_hash FROM subscriptions WHERE moodle_userid = ?")
        .get(userid) as Pick<SubRow, "active" | "poll_interval_min" | "last_checked_at" | "last_error" | "manage_token_hash"> | undefined;
      if (!row || row.manage_token_hash !== sha256Hex(manageToken)) {
        return sendJson(res, 404, { active: false });
      }
      return sendJson(res, 200, {
        active: row.active === 1,
        pollIntervalMin: row.poll_interval_min,
        lastCheckedAt: row.last_checked_at,
        lastError: row.last_error,
      });
    }

    if (req.method === "DELETE" && url.pathname === "/api/worker/subscribe") {
      const body = await readJsonBody(req);
      const userid = String(body.userid || "").trim();
      const manageToken = String(body.manageToken || "").trim();
      if (!userid || !manageToken) {
        return sendJson(res, 400, { error: "Faltan userid o manageToken" });
      }
      const row = db
        .prepare("SELECT manage_token_hash FROM subscriptions WHERE moodle_userid = ?")
        .get(userid) as { manage_token_hash: string } | undefined;
      if (!row || row.manage_token_hash !== sha256Hex(manageToken)) {
        return sendJson(res, 403, { error: "No autorizado" });
      }
      db.prepare("DELETE FROM subscriptions WHERE moodle_userid = ?").run(userid);
      return sendJson(res, 200, { ok: true, active: false });
    }

    return sendJson(res, 404, { error: "Not found" });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return sendJson(res, 400, { error: msg });
  }
});

async function main(): Promise<void> {
  await seedLegacySubscriptionIfNeeded();
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`[worker] API multiusuario con cuentas escuchando en :${PORT}`);
  });
  await pollDueSubscriptions();
  setInterval(() => {
    void pollDueSubscriptions();
  }, 60_000);
}

void main();
