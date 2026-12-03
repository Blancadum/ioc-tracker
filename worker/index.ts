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
import { extractCurrentModuleStatus } from "../src/domain/fpService";
import { abbreviateCourseName, escapeHtml } from "../src/domain/htmlUtils";
import { sendTelegramMessage } from "../src/services/telegram";

const DATA_DIR = process.env.DATA_DIR || "/data";
const DB_FILE = process.env.DB_FILE || path.join(DATA_DIR, "tracker.db");
const LEGACY_STATE_FILE = process.env.STATE_FILE || path.join(DATA_DIR, "state.json");
const PORT = Number(process.env.WORKER_PORT || "8095");
const PUBLIC_BASE_URL = (process.env.PUBLIC_BASE_URL || "").trim().replace(/\/+$/, "");
const DEFAULT_POLL_MINUTES = Math.max(5, Number(process.env.POLL_INTERVAL_MINUTES || "10"));
const SESSION_DAYS = 30;
const CONCURRENCY = 3;
const SMTP_USER = (process.env.SMTP_USER || "").trim();
const SMTP_PASS = (process.env.SMTP_PASS || "").trim();
const SMTP_HOST = (process.env.SMTP_HOST || (SMTP_USER ? "smtp.gmail.com" : "")).trim();
const SMTP_PORT = Number(process.env.SMTP_PORT || "587");
const SMTP_FROM = (process.env.SMTP_FROM || SMTP_USER).trim();
const MICAMPUS_BRIDGE_URL = (process.env.MICAMPUS_BRIDGE_URL || "").trim();
const MICAMPUS_BRIDGE_SECRET = (process.env.MICAMPUS_BRIDGE_SECRET || "").trim();
const MICAMPUS_AI_CHAT_URL =
  (process.env.MICAMPUS_AI_CHAT_URL || "").trim() ||
  (MICAMPUS_BRIDGE_URL ? MICAMPUS_BRIDGE_URL.replace(/\/ioc-bridge\/?$/, "/ai-chat") : "");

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

function makeWebhookSecret(botToken: string): string {
  return crypto.createHmac("sha256", MASTER_KEY).update(botToken).digest("hex").slice(0, 24);
}

async function registerBotWebhook(botToken: string, kind: "grades" | "tablon"): Promise<void> {
  if (!PUBLIC_BASE_URL || !botToken) return;
  const secret = makeWebhookSecret(botToken);
  const webhookUrl = `${PUBLIC_BASE_URL}/api/worker/tg-webhook/${kind}/${secret}`;
  try {
    await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/setWebhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: webhookUrl, allowed_updates: ["message", "callback_query"] }),
    });
    const commands =
      kind === "grades"
        ? [
            { command: "notas", description: "Ver tus notas actuales y feedback" },
            { command: "media", description: "Ver tu media provisional del semestre" },
            { command: "forzar", description: "Forzar comprobación inmediata ahora" },
            { command: "estado", description: "Estado del vigilante 24/7" },
            { command: "ayuda", description: "Mostrar comandos disponibles" },
          ]
        : [
            { command: "avisos", description: "Últimos boletines y mensajes de foros" },
            { command: "todo", description: "Próximas entregas y urgentes (<48h)" },
            { command: "resumen", description: "Resumen rápido de tablones y foros" },
            { command: "estado", description: "Estado del vigilante 24/7" },
            { command: "ayuda", description: "Mostrar comandos disponibles" },
          ];
    await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/setMyCommands`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ commands }),
    });
  } catch (err) {
    console.warn(`[tg-webhook] Error registrando webhook (${kind}):`, err);
  }
}

async function syncAllWebhooks(): Promise<void> {
  if (!PUBLIC_BASE_URL) return;
  const profiles = db
    .prepare("SELECT tg_bot_token_enc, tg_tablon_bot_token_enc FROM user_profiles WHERE watcher_active = 1")
    .all() as unknown as Array<{ tg_bot_token_enc: string; tg_tablon_bot_token_enc?: string }>;
  for (const p of profiles) {
    try {
      if (p.tg_bot_token_enc) await registerBotWebhook(decryptSecret(p.tg_bot_token_enc), "grades");
      if (p.tg_tablon_bot_token_enc) await registerBotWebhook(decryptSecret(p.tg_tablon_bot_token_enc), "tablon");
    } catch {
      // ignore invalid encrypted row
    }
  }
  const subs = db
    .prepare("SELECT tg_bot_token_enc FROM subscriptions WHERE active = 1")
    .all() as unknown as Array<{ tg_bot_token_enc: string }>;
  for (const s of subs) {
    try {
      if (s.tg_bot_token_enc) await registerBotWebhook(decryptSecret(s.tg_bot_token_enc), "grades");
    } catch {
      // ignore
    }
  }
}

interface MatchedTgTarget {
  botToken: string;
  moodleToken: string;
  chatId: string;
  pollIntervalMin: number;
  lastCheckedAt: number;
  lastError: string | null;
  stateJson: string;
  userId?: string;
  moodleUserId?: string;
}

function findTgTarget(kind: "grades" | "tablon", secret: string, chatId: string): MatchedTgTarget | null {
  const profiles = db
    .prepare("SELECT * FROM user_profiles WHERE tg_chat_id = ? AND moodle_token_enc != ''")
    .all(chatId) as unknown as ProfileRow[];
  for (const p of profiles) {
    try {
      const enc = kind === "grades" ? p.tg_bot_token_enc : p.tg_tablon_bot_token_enc || "";
      if (!enc) continue;
      const botToken = decryptSecret(enc);
      if (makeWebhookSecret(botToken) === secret) {
        return {
          botToken,
          moodleToken: decryptSecret(p.moodle_token_enc),
          chatId,
          pollIntervalMin: p.poll_interval_min,
          lastCheckedAt: p.last_checked_at,
          lastError: p.last_error,
          stateJson: p.state_json,
          userId: p.user_id,
        };
      }
    } catch {
      // ignore
    }
  }
  if (kind === "grades") {
    const subs = db
      .prepare("SELECT * FROM subscriptions WHERE tg_chat_id = ? AND active = 1 AND moodle_token_enc != ''")
      .all(chatId) as unknown as SubRow[];
    for (const s of subs) {
      try {
        const botToken = decryptSecret(s.tg_bot_token_enc);
        if (makeWebhookSecret(botToken) === secret) {
          return {
            botToken,
            moodleToken: decryptSecret(s.moodle_token_enc),
            chatId,
            pollIntervalMin: s.poll_interval_min,
            lastCheckedAt: s.last_checked_at,
            lastError: s.last_error,
            stateJson: s.state_json,
            moodleUserId: s.moodle_userid,
          };
        }
      } catch {
        // ignore
      }
    }
  }
  return null;
}

const tgChatHistory = new Map<string, string[]>();
const tgCampusCache = new Map<string, { ts: number; data: Awaited<ReturnType<typeof syncCampusData>> }>();
const TG_CACHE_TTL_MS = 5 * 60_000;

async function replyWithDynamicAi(
  kind: "grades" | "tablon",
  chatId: string,
  userMessage: string,
  data: Awaited<ReturnType<typeof syncCampusData>>,
  userId?: string | null
): Promise<string | null> {
  if (!MICAMPUS_AI_CHAT_URL || !MICAMPUS_BRIDGE_SECRET) return null;
  try {
    const now = Date.now();
    const fmtDate = (ms: number) =>
      ms > 0
        ? new Date(ms).toLocaleString("es-ES", {
            timeZone: "Europe/Madrid",
            day: "2-digit",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          })
        : "";

    const ctxLines: string[] = [
      `Fecha actual: ${new Date(now).toLocaleString("es-ES", { timeZone: "Europe/Madrid" })}`,
    ];

    if (kind === "tablon") {
      const upcoming = data.todos.filter((t) => t.dueMs >= now - 3600_000).slice(0, 12);
      ctxLines.push("\nENTREGAS PRÓXIMAS (To-Do IOC):");
      if (upcoming.length === 0) {
        ctxLines.push("- No hay entregas próximas.");
      } else {
        for (const t of upcoming) {
          const endStr = t.endMs ? ` (cierre: ${fmtDate(t.endMs)})` : "";
          ctxLines.push(`- [${abbreviateCourseName(t.course)}] ${t.title} — ${fmtDate(t.dueMs)}${endStr}`);
        }
      }

      const flatNews = data.news
        .flatMap((g) => g.items.map((it) => ({ ...it, group: g.course })))
        .sort((a, b) => b.timeMs - a.timeMs)
        .slice(0, 8);
      ctxLines.push("\nÚLTIMOS AVISOS Y MENSAJES DE TABLONES/FOROS:");
      if (flatNews.length === 0) {
        ctxLines.push("- No hay avisos recientes.");
      } else {
        for (const it of flatNews) {
          const snippet = String(it.message || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 220);
          ctxLines.push(
            `- [${abbreviateCourseName(it.group)}] (${fmtDate(it.timeMs)}) ${it.forum}: "${it.subject}" por ${it.author || "profesor"} -> ${snippet}`
          );
        }
      }
    } else {
      ctxLines.push("\nNOTAS ACTUALES DEL CAMPUS IOC:");
      const gradeCourses = data.courses.filter(
        (c) =>
          abbreviateCourseName(c.name) !== "SECR" &&
          (c.directItems.length > 0 || c.raItems.length > 0 || Boolean(c.paf1 || c.paf2))
      );
      for (const c of gradeCourses) {
        const items = [...c.directItems, ...c.raItems];
        if (c.paf1 && c.paf1.grade !== "-") items.push(c.paf1);
        if (c.paf2 && c.paf2.grade !== "-") items.push(c.paf2);
        const summary = items.map((i) => `${i.name}: ${i.grade}`).join(", ");
        ctxLines.push(`- ${abbreviateCourseName(c.name)}: ${summary || "Sin notas aún"}`);
      }
    }

    const histKey = `${kind}:${chatId}`;
    const history = loadTgChatHistory(histKey);
    const roleDesc =
      kind === "tablon"
        ? "Eres @Tablon_bot, el asistente cercano y práctico de avisos, tablones, foros y entregas del Campus IOC."
        : "Eres @NotaNueva_bot, el asistente cercano y práctico de notas y medias del Campus IOC.";
    const commandsHint =
      kind === "tablon" ? "/avisos, /todo, /resumen, /estado" : "/notas, /media, /forzar, /estado";

    const scopeHint =
      kind === "tablon"
        ? "avisos, tablones, foros y entregas del To-Do (NO hables de notas ni medias)"
        : "notas, medias provisionales y feedback de calificaciones (NO ofrezcas entregas ni avisos, eso es de otro bot)";

    const prompt = [
      roleDesc,
      "Responde en español de forma natural, amable, clara y directa (máximo 1200 caracteres).",
      `Si el usuario saluda, salúdalo con naturalidad y ofrécele ayuda exclusivamente con ${scopeHint}, o usando los comandos rápidos (${commandsHint}).`,
      `Si pregunta algo sobre ${scopeHint}, responde usando EXCLUSIVAMENTE los datos reales de abajo; si un dato no aparece, dilo claramente sin inventarlo.`,
      "FORMATO VISUAL: Cuando listes entregas, fechas o notas, usa líneas compactas y visuales con este patrón: '**SIGLA** Tarea — 📅 fecha' (ej: '**DES** EAC3 — 📅 16 dic') o '**SIGLA** Tarea — 🏆 nota'. Usa emojis (📅, ⏰, 🏆, 📢, ✅) y evita párrafos largos.",
      `Comandos rápidos disponibles: ${commandsHint}.`,
      "No uses HTML ni Markdown complejo (usa texto limpio con viñetas simples si hace falta).",
      "",
      ctxLines.join("\n"),
      history.length > 0 ? `\nHISTORIAL RECIENTE:\n${history.join("\n")}` : "",
      `\nMENSAJE DEL USUARIO:\n${userMessage}`,
    ]
      .filter(Boolean)
      .join("\n");

    let email = "";
    let username = "";
    if (userId) {
      const u = db
        .prepare("SELECT email, username FROM users WHERE id = ?")
        .get(userId) as { email?: string; username?: string } | undefined;
      email = String(u?.email || "").trim();
      username = String(u?.username || "").trim();
    }

    const res = await fetch(MICAMPUS_AI_CHAT_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Bridge-Secret": MICAMPUS_BRIDGE_SECRET,
      },
      body: JSON.stringify({ email, username, prompt }),
      signal: AbortSignal.timeout(45000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { reply?: string };
    const reply = (json.reply || "").trim();
    if (!reply) return null;

    const nextHist = [...history, `Usuario: ${userMessage}`, `Bot: ${reply.slice(0, 400)}`].slice(-6);
    saveTgChatHistory(histKey, nextHist);
    return reply;
  } catch (err) {
    console.warn("[tg-ai] Error consultando IA interna:", err instanceof Error ? err.message : String(err));
    return null;
  }
}

async function tgApiCall(botToken: string, method: string, body: Record<string, unknown>): Promise<void> {
  const res = await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken.trim())}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    console.warn(`[tg-api] ${method} HTTP ${res.status}: ${txt.slice(0, 200)}`);
  }
}

async function handleTelegramUpdate(
  kind: "grades" | "tablon",
  secret: string,
  update: Record<string, unknown>
): Promise<void> {
  const cb = update.callback_query as
    | { id?: string; data?: string; message?: { chat?: { id?: number | string }; message_id?: number } }
    | undefined;
  const msg = update.message as { chat?: { id?: number | string }; text?: string } | undefined;
  const chatId = cb?.message?.chat?.id !== undefined
    ? String(cb.message.chat.id)
    : msg?.chat?.id !== undefined
      ? String(msg.chat.id)
      : "";
  const rawText = String(msg?.text || "").trim();
  const cbData = String(cb?.data || "").trim();
  if (!chatId || (!rawText && !cbData)) return;

  const target = findTgTarget(kind, secret, chatId);
  if (!target) return;

  if (cb?.id) {
    void tgApiCall(target.botToken, "answerCallbackQuery", { callback_query_id: cb.id });
  }

  const rawCmd = rawText.split(/\s+/)[0].split("@")[0].toLowerCase();
  const normText = rawText
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
  let cmd = rawCmd;
  if (!rawText.startsWith("/")) {
    if (/\b(estado|vigilante|ultima revision|ultima comprobacion|estas activo)\b/.test(normText)) {
      cmd = "/estado";
    } else if (kind === "grades") {
      if (/\b(actualiz\w*|forzar|comprueba|comprobar|refresca\w*|sincroniza\w*|busca\w*)\b/.test(normText)) {
        cmd = "/forzar";
      } else if (/\b(media|promedio)\b/.test(normText) && !/\b(como|explica|por que|calcula)\b/.test(normText)) {
        cmd = "/media";
      } else if (/^(notas|mis notas|dime (mis |las )?notas|ver (mis |las )?notas|ensename (las )?notas)$/.test(normText)) {
        cmd = "/notas";
      }
    } else {
      if (/^(avisos|ultimos avisos|dime (los )?avisos|ver (los )?avisos|tablon|tablones|novedades)$/.test(normText)) {
        cmd = "/avisos";
      } else if (/^(todo|entregas|proximas entregas|dime (las )?entregas|que entregas tengo|deberes)$/.test(normText)) {
        cmd = "/todo";
      } else if (/^(resumen|resumeme|resumen (de )?(tablones|foros|avisos))$/.test(normText)) {
        cmd = "/resumen";
      }
    }
  }
  const formatReply = (s: string) => (s.length > 3900 ? `${s.slice(0, 3897)}...` : s);
  const markdownToTelegramHtml = (md: string): string => {
    const placeholders: string[] = [];
    let text = md.replace(/```(?:[a-zA-Z0-9_-]+)?\r?\n?([\s\S]*?)```/g, (_m, code) => {
      const token = `\u0000CODE${placeholders.length}\u0000`;
      placeholders.push(`<pre><code>${escapeHtml(String(code).trimEnd())}</code></pre>`);
      return token;
    });
    text = text.replace(/`([^`\n]+)`/g, (_m, code) => {
      const token = `\u0000CODE${placeholders.length}\u0000`;
      placeholders.push(`<code>${escapeHtml(String(code))}</code>`);
      return token;
    });
    let s = escapeHtml(text);
    s = s.replace(/^#{1,6}\s+(.+)$/gm, "<b>$1</b>");
    s = s.replace(/^\s*[*-]\s+/gm, "• ");
    s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>');
    s = s.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
    s = s.replace(/__(.+?)__/g, "<b>$1</b>");
    s = s.replace(/\*([^\n*]+?)\*/g, "<i>$1</i>");
    for (let i = 0; i < placeholders.length; i++) {
      s = s.replace(`\u0000CODE${i}\u0000`, placeholders[i]);
    }
    return formatReply(s);
  };
  const sendAiTelegramReply = async (botToken: string, destChatId: string, rawAiText: string) => {
    const html = markdownToTelegramHtml(rawAiText);
    try {
      await sendTelegramMessage(botToken, destChatId, html, fetch, "HTML");
    } catch {
      await sendTelegramMessage(botToken, destChatId, formatReply(rawAiText));
    }
  };
  const formatTelegramBody = (raw: string, maxLen: number) => {
    const trimmed = raw.replace(/\n{3,}/g, "\n\n").trim();
    const sliced = trimmed.length > maxLen ? `${trimmed.slice(0, maxLen).trim()}…` : trimmed;
    return escapeHtml(sliced).replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s<)]+)\)/g,
      '<a href="$2">$1</a>'
    );
  };
  const sendHtmlChunks = async (header: string, blocks: string[]) => {
    let current = header;
    for (const block of blocks) {
      const candidate = `${current}\n\n${block}`;
      if (candidate.length > 3850 && current !== header) {
        await sendTelegramMessage(target.botToken, chatId, current, fetch, "HTML");
        current = block.length > 3900 ? `${block.slice(0, 3897)}...` : block;
      } else {
        current = candidate.length > 3900 ? `${candidate.slice(0, 3897)}...` : candidate;
      }
    }
    if (current) {
      await sendTelegramMessage(target.botToken, chatId, current, fetch, "HTML");
    }
  };

  try {
    if (cmd === "/start" || cmd === "/ayuda" || cmd === "/help") {
      const helpText =
        kind === "grades"
          ? "🎓 <b>Bot de Notas · IOC Tracker</b>\n\nComandos disponibles:\n• /notas — Ver tus notas actuales y feedback\n• /media — Ver tu media provisional del semestre\n• /forzar — Forzar comprobación inmediata ahora\n• /estado — Estado del vigilante 24/7"
          : "📢 <b>Bot de Tablón / Foros / Urgentes · IOC Tracker</b>\n\nComandos disponibles:\n• /avisos — Últimos boletines y mensajes de foros\n• /todo — Próximas entregas y urgentes (&lt;48h)\n• /resumen — Resumen rápido de tablones y foros\n• /estado — Estado del vigilante 24/7";
      await sendTelegramMessage(target.botToken, chatId, helpText, fetch, "HTML");
      return;
    }

    if (cmd === "/estado") {
      const when = target.lastCheckedAt
        ? new Date(target.lastCheckedAt).toLocaleString("es-ES")
        : "pendiente";
      const errLine = target.lastError ? `\n⚠️ Último error: <code>${escapeHtml(target.lastError)}</code>` : "";
      await sendTelegramMessage(
        target.botToken,
        chatId,
        `✅ <b>Vigilante 24/7 activo</b> (${kind === "grades" ? "Notas" : "Tablón / Foros"})\n⏱️ Intervalo: cada <b>${target.pollIntervalMin} min</b>\n🕒 Última revisión: <code>${escapeHtml(when)}</code>${errLine}`,
        fetch,
        "HTML"
      );
      return;
    }

    const cached = tgCampusCache.get(target.moodleToken);
    let data: Awaited<ReturnType<typeof syncCampusData>>;
    if (cmd !== "/forzar" && cached && Date.now() - cached.ts < TG_CACHE_TTL_MS) {
      data = cached.data;
    } else {
      const catalog = await discoverCatalog(target.moodleToken);
      const selectedCourseIds = new Set(catalog.courses.map((c) => String(c.id)));
      let prevCache: Record<string, string> = {};
      if (cmd === "/forzar") {
        try {
          const parsed = JSON.parse(target.stateJson || "{}") as { grades?: Record<string, string> } | Record<string, string>;
          prevCache =
            parsed && typeof parsed === "object" && "grades" in parsed && parsed.grades
              ? (parsed.grades as Record<string, string>)
              : (parsed as Record<string, string>);
        } catch {
          prevCache = {};
        }
      }
      data = await syncCampusData({
        token: target.moodleToken,
        userid: catalog.userInfo.userid,
        allCourses: catalog.courses,
        activeCourses: catalog.courses,
        activeForums: catalog.forums,
        selectedCourseIds,
        previousCache: prevCache,
        importantLabel: "Avisos importantes",
      });
      tgCampusCache.set(target.moodleToken, { ts: Date.now(), data });
    }

    if (kind === "grades") {
      const gradeCourses = data.courses.filter(
        (c) =>
          abbreviateCourseName(c.name) !== "SECR" &&
          (c.directItems.length > 0 || c.raItems.length > 0 || Boolean(c.paf1 || c.paf2))
      );

      const buildNotasMenu = () => {
        const rows: Array<Array<{ text: string; callback_data: string }>> = [];
        for (let i = 0; i < gradeCourses.length; i += 2) {
          const row = gradeCourses.slice(i, i + 2).map((c) => {
            const abbr = abbreviateCourseName(c.name);
            const st = extractCurrentModuleStatus(c);
            const avg = st.grade !== null ? st.grade.toFixed(2).replace(".", ",") : "-";
            return { text: `📚 ${abbr} (${avg})`, callback_data: `notas:sub:${abbr}` };
          });
          rows.push(row);
        }
        rows.push([{ text: "📋 Ver todas juntas", callback_data: "notas:all" }]);
        return {
          text: "📝 <b>Elige una asignatura para ver sus notas:</b>",
          reply_markup: { inline_keyboard: rows },
        };
      };

      const formatSingleCourseHtml = (c: (typeof gradeCourses)[number]) => {
        const abbr = escapeHtml(abbreviateCourseName(c.name));
        const graded = c.directItems.filter((i) => i.grade && i.grade !== "-");
        const status = extractCurrentModuleStatus(c);
        const avgStr = status.grade !== null ? status.grade.toFixed(2).replace(".", ",") : "-";
        const itemLines = graded.map((i) => {
          const fb = i.feedback ? `\n💬 ${escapeHtml(i.feedback)}` : "";
          return `📌 <b>${escapeHtml(i.name)}</b> — 🏆 <code>${escapeHtml(i.grade)}</code>${fb}`;
        });
        if (c.paf1 && c.paf1.grade !== "-") {
          itemLines.push(`📌 <b>PAF 1</b> — 🏆 <code>${escapeHtml(c.paf1.grade)}</code>`);
        }
        if (c.paf2 && c.paf2.grade !== "-") {
          itemLines.push(`📌 <b>PAF 2</b> — 🏆 <code>${escapeHtml(c.paf2.grade)}</code>`);
        }
        const body = itemLines.length > 0 ? itemLines.join("\n\n") : "• Sin notas aún";
        return `📚 <b>${abbr}</b> — 🏆 <b>${escapeHtml(avgStr)}</b> (${escapeHtml(status.source)})\n\n${body}`;
      };

      if (cbData) {
        const msgId = cb?.message?.message_id;
        if (cbData === "notas:menu" && msgId) {
          const menu = buildNotasMenu();
          await tgApiCall(target.botToken, "editMessageText", {
            chat_id: chatId,
            message_id: msgId,
            parse_mode: "HTML",
            ...menu,
          });
          return;
        }
        if (cbData === "notas:all") {
          const blocks = ["📝 <b>Notas actuales</b>", ...gradeCourses.map(formatSingleCourseHtml)];
          await sendHtmlChunks(blocks[0], blocks.slice(1));
          const menu = buildNotasMenu();
          await tgApiCall(target.botToken, "sendMessage", {
            chat_id: chatId,
            parse_mode: "HTML",
            ...menu,
          });
          return;
        }
        if (cbData.startsWith("notas:sub:") && msgId) {
          const subAbbr = cbData.slice("notas:sub:".length);
          const course = gradeCourses.find((c) => abbreviateCourseName(c.name) === subAbbr);
          if (course) {
            const otherRows: Array<Array<{ text: string; callback_data: string }>> = [
              [{ text: "⬅️ Volver a asignaturas", callback_data: "notas:menu" }],
            ];
            const others = gradeCourses.filter((c) => abbreviateCourseName(c.name) !== subAbbr);
            for (let i = 0; i < others.length; i += 3) {
              otherRows.push(
                others.slice(i, i + 3).map((c) => {
                  const ab = abbreviateCourseName(c.name);
                  return { text: `📚 ${ab}`, callback_data: `notas:sub:${ab}` };
                })
              );
            }
            const fullHtml = formatSingleCourseHtml(course);
            if (fullHtml.length <= 3900) {
              await tgApiCall(target.botToken, "editMessageText", {
                chat_id: chatId,
                message_id: msgId,
                parse_mode: "HTML",
                text: fullHtml,
                reply_markup: { inline_keyboard: otherRows },
              });
            } else {
              const abbr = escapeHtml(abbreviateCourseName(course.name));
              const status = extractCurrentModuleStatus(course);
              const avgStr = status.grade !== null ? status.grade.toFixed(2).replace(".", ",") : "-";
              await tgApiCall(target.botToken, "editMessageText", {
                chat_id: chatId,
                message_id: msgId,
                parse_mode: "HTML",
                text: `📚 <b>${abbr}</b> — 🏆 <b>${escapeHtml(avgStr)}</b> (${escapeHtml(status.source)})`,
              });
              const items = course.directItems.filter((i) => i.grade && i.grade !== "-");
              for (let idx = 0; idx < items.length; idx++) {
                const it = items[idx];
                const header = `📌 <b>${escapeHtml(it.name)}</b> — 🏆 <code>${escapeHtml(it.grade)}</code>`;
                const fbRaw = it.feedback || "";
                if (!fbRaw) {
                  await tgApiCall(target.botToken, "sendMessage", {
                    chat_id: chatId,
                    parse_mode: "HTML",
                    text: header,
                    ...(idx === items.length - 1 ? { reply_markup: { inline_keyboard: otherRows } } : {}),
                  });
                  continue;
                }
                const chunks: string[] = [];
                for (let pos = 0; pos < fbRaw.length; pos += 3400) {
                  chunks.push(fbRaw.slice(pos, pos + 3400));
                }
                for (let cIdx = 0; cIdx < chunks.length; cIdx++) {
                  const prefix = cIdx === 0 ? `${header}\n\n💬 ` : "💬 ";
                  const isVeryLast = idx === items.length - 1 && cIdx === chunks.length - 1;
                  await tgApiCall(target.botToken, "sendMessage", {
                    chat_id: chatId,
                    parse_mode: "HTML",
                    text: `${prefix}${escapeHtml(chunks[cIdx])}`,
                    ...(isVeryLast ? { reply_markup: { inline_keyboard: otherRows } } : {}),
                  });
                }
              }
            }
            return;
          }
        }
        return;
      }
      if (cmd === "/forzar") {
        const now = Date.now();
        let prevStateObj: Record<string, unknown> = {};
        try {
          prevStateObj = JSON.parse(target.stateJson || "{}") as Record<string, unknown>;
        } catch {
          prevStateObj = {};
        }
        const nextStateJson = JSON.stringify({ ...prevStateObj, grades: data.nextCache });
        if (target.userId) {
          db.prepare("UPDATE user_profiles SET state_json = ?, last_checked_at = ?, last_error = NULL WHERE user_id = ?").run(
            nextStateJson,
            now,
            target.userId
          );
        } else if (target.moodleUserId) {
          db.prepare("UPDATE subscriptions SET state_json = ?, last_checked_at = ?, last_error = NULL WHERE moodle_userid = ?").run(
            nextStateJson,
            now,
            target.moodleUserId
          );
        }
        if (data.newCount > 0) {
          await sendTelegramMessage(
            target.botToken,
            chatId,
            formatReply(`🔔 <b>${data.newCount} nota(s) nueva(s):</b>\n\n${data.newAlerts.map((a) => escapeHtml(a)).join("\n\n")}`),
            fetch,
            "HTML"
          );
        } else {
          await sendTelegramMessage(
            target.botToken,
            chatId,
            "✅ <b>Revisión forzada completada.</b>\nNo hay notas nuevas en el calificador de Moodle respecto a la última revisión.",
            fetch,
            "HTML"
          );
        }
        return;
      }
      if (cmd === "/notas") {
        const menu = buildNotasMenu();
        await tgApiCall(target.botToken, "sendMessage", {
          chat_id: chatId,
          parse_mode: "HTML",
          ...menu,
        });
        return;
      }
      if (cmd === "/media") {
        const statuses = gradeCourses.map(extractCurrentModuleStatus);
        const vals = statuses.map((s) => s.grade).filter((v): v is number => v !== null);
        const semAvg = vals.length > 0 ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(2).replace(".", ",") : "-";
        const lines = [
          `📊 <b>Media provisional del semestre:</b> <code>${escapeHtml(semAvg)}</code>`,
          "",
          ...statuses.map(
            (s) =>
              `▫️ <b>${escapeHtml(abbreviateCourseName(s.name))}</b> — <code>${escapeHtml(s.grade !== null ? s.grade.toFixed(2).replace(".", ",") : "-")}</code> <i>(${escapeHtml(s.source)})</i>`
          ),
        ];
        await sendTelegramMessage(target.botToken, chatId, formatReply(lines.join("\n")), fetch, "HTML");
        return;
      }
      if (cmd === "/start" || cmd === "/help") {
        await sendTelegramMessage(
          target.botToken,
          chatId,
          "¡Hola! Soy tu bot de <b>Notas</b>. Puedes preguntarme cualquier duda con tus palabras o usar /notas, /media, /forzar o /estado.",
          fetch,
          "HTML"
        );
        return;
      }
      if (!rawText.startsWith("/")) {
        const aiReply = await replyWithDynamicAi(kind, chatId, rawText, data, target.userId);
        if (aiReply) {
          await sendAiTelegramReply(target.botToken, chatId, aiReply);
          return;
        }
      }
      await sendTelegramMessage(
        target.botToken,
        chatId,
        "Este bot es de <b>Notas</b>. Puedes preguntarme con tus palabras o usar /notas, /media, /forzar o /estado.",
        fetch,
        "HTML"
      );
      return;
    }

    // kind === "tablon"
    if (cmd === "/avisos" || cmd === "/resumen") {
      const flat = data.news
        .flatMap((g) => g.items.map((it) => ({ ...it, group: g.course })))
        .sort((a, b) => b.timeMs - a.timeMs)
        .slice(0, cmd === "/resumen" ? 7 : 5);
      if (flat.length === 0) {
        await sendTelegramMessage(target.botToken, chatId, "📢 No hay avisos ni mensajes recientes.");
        return;
      }
      const maxLen = cmd === "/resumen" ? 600 : 1800;
      const blocks = flat.map((it) => {
        const dateStr = it.timeMs
          ? new Date(it.timeMs).toLocaleDateString("es-ES", {
              timeZone: "Europe/Madrid",
              day: "2-digit",
              month: "short",
            })
          : "";
        const abbr = escapeHtml(abbreviateCourseName(it.group));
        const body = formatTelegramBody(it.message, maxLen);
        return `▫️ <b>${abbr}</b> · <b>${escapeHtml(it.subject)}</b>${dateStr ? ` <i>(${escapeHtml(dateStr)})</i>` : ""}\n${body}`;
      });
      const header = cmd === "/resumen" ? "📌 <b>Resumen de tablones y foros</b>" : "📢 <b>Últimos avisos y mensajes</b>";
      await sendHtmlChunks(header, blocks);
      return;
    }

    if (cmd === "/todo") {
      const now = Date.now();
      const upcoming = data.todos.filter((t) => t.dueMs >= now - 3600_000).slice(0, 15);
      if (upcoming.length === 0) {
        await sendTelegramMessage(target.botToken, chatId, "✅ No tienes entregas próximas en el To-Do.");
        return;
      }
      const fmtDate = (ms: number) =>
        new Date(ms).toLocaleString("es-ES", {
          timeZone: "Europe/Madrid",
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        });
      const lines = upcoming.map((t) => {
        const urgent = t.dueMs - now <= 48 * 3600_000 ? "⏰ " : "📌 ";
        const abbr = escapeHtml(abbreviateCourseName(t.course));
        const endPart = t.endMs ? ` → <code>${escapeHtml(fmtDate(t.endMs))}</code>` : "";
        return `${urgent}<b>${abbr}</b> ${escapeHtml(t.title)} — 📅 <code>${escapeHtml(fmtDate(t.dueMs))}</code>${endPart}`;
      });
      await sendTelegramMessage(target.botToken, chatId, formatReply(`📅 <b>Próximas entregas</b>\n\n${lines.join("\n")}`), fetch, "HTML");
      return;
    }

    if (cmd === "/start" || cmd === "/help") {
      await sendTelegramMessage(
        target.botToken,
        chatId,
        "¡Hola! Soy tu bot de <b>Tablón y Avisos</b>. Puedes hablarme de forma natural para preguntarme por avisos, foros o entregas, o usar /avisos, /todo, /resumen y /estado.",
        fetch,
        "HTML"
      );
      return;
    }

    if (!rawText.startsWith("/")) {
      const aiReply = await replyWithDynamicAi(kind, chatId, rawText, data, target.userId);
      if (aiReply) {
        await sendAiTelegramReply(target.botToken, chatId, aiReply);
        return;
      }
    }

    await sendTelegramMessage(
      target.botToken,
      chatId,
      "Puedes preguntarme lo que necesites sobre tus tablones, foros o entregas, o usar /avisos, /todo, /resumen o /estado."
    );
  } catch (err) {
    console.warn(`[tg-webhook] Error procesando ${cmd}:`, err);
    await sendTelegramMessage(
      target.botToken,
      chatId,
      `⚠️ Error consultando el Campus IOC: ${err instanceof Error ? err.message : String(err)}`
    ).catch(() => {});
  }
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

  CREATE TABLE IF NOT EXISTS tg_chat_history (
    chat_key TEXT PRIMARY KEY,
    history_json TEXT NOT NULL DEFAULT '[]',
    updated_at INTEGER NOT NULL
  );
`);

function loadTgChatHistory(chatKey: string): string[] {
  const mem = tgChatHistory.get(chatKey);
  if (mem) return mem;
  try {
    const row = db
      .prepare("SELECT history_json FROM tg_chat_history WHERE chat_key = ?")
      .get(chatKey) as { history_json?: string } | undefined;
    if (row?.history_json) {
      const parsed = JSON.parse(row.history_json);
      if (Array.isArray(parsed)) {
        const list = parsed.map((x) => String(x)).slice(-6);
        tgChatHistory.set(chatKey, list);
        return list;
      }
    }
  } catch {
    // ignore
  }
  return [];
}

function saveTgChatHistory(chatKey: string, history: string[]): void {
  tgChatHistory.set(chatKey, history);
  try {
    db.prepare(
      `INSERT INTO tg_chat_history (chat_key, history_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(chat_key) DO UPDATE SET history_json = excluded.history_json, updated_at = excluded.updated_at`
    ).run(chatKey, JSON.stringify(history), Date.now());
  } catch {
    // ignore
  }
}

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
  "ALTER TABLE user_profiles ADD COLUMN tg_tablon_bot_token_enc TEXT NOT NULL DEFAULT ''",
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
  tg_tablon_bot_token_enc?: string;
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

async function pushToMicampusBridge(
  userId: number,
  result: Awaited<ReturnType<typeof syncCampusData>>
): Promise<void> {
  if (!MICAMPUS_BRIDGE_URL || !MICAMPUS_BRIDGE_SECRET) return;
  try {
    const user = db
      .prepare("SELECT email, username FROM users WHERE id = ?")
      .get(userId) as unknown as { email?: string; username?: string } | undefined;
    if (!user || (!user.email && !user.username)) return;

    const grades: Array<{ courseName: string; title: string; grade: string }> = [];
    for (const c of result.courses) {
      const items = [...c.directItems, ...c.raItems];
      if (c.paf1) items.push(c.paf1);
      if (c.paf2) items.push(c.paf2);
      for (const item of items) {
        const g = (item.grade || "").trim();
        if (!g || g === "-") continue;
        grades.push({ courseName: c.name, title: item.name, grade: g });
      }
    }

    const todos = result.todos.map((t) => ({
      courseName: t.course,
      title: t.title,
      dueDate: t.dueMs > 0 ? new Date(t.dueMs).toISOString().slice(0, 10) : t.dueDate || "",
    }));

    const res = await fetch(MICAMPUS_BRIDGE_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Bridge-Secret": MICAMPUS_BRIDGE_SECRET,
      },
      body: JSON.stringify({
        email: user.email || "",
        username: user.username || "",
        grades,
        todos,
      }),
    });
    if (!res.ok) {
      console.warn(`[bridge] MiCampus respondió HTTP ${res.status} para user=${userId}`);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[bridge] Error enviando a MiCampus (user=${userId}):`, msg);
  }
}

async function checkTarget(opts: {
  label: string;
  moodleTokenEnc: string;
  tgBotTokenEnc: string;
  tgTablonBotTokenEnc?: string;
  tgChatId: string;
  initialized: number;
  stateJson: string;
  prevError?: string | null;
  onSuccess: (nextStateJson: string, initialized: number, now: number) => void;
  onSyncBridge?: (result: Awaited<ReturnType<typeof syncCampusData>>) => Promise<void>;
  onError: (msg: string, now: number) => void;
}): Promise<void> {
  const now = Date.now();
  try {
    const moodleToken = decryptSecret(opts.moodleTokenEnc);
    const tgBotToken = decryptSecret(opts.tgBotTokenEnc);
    const tgTablonToken = opts.tgTablonBotTokenEnc ? decryptSecret(opts.tgTablonBotTokenEnc) : "";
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
    tgCampusCache.set(moodleToken, { ts: now, data: result });

    const newsDiff = diffNewsItems(result.news, prevNews);
    const todoDiff = diffUrgentTodos(result.todos, prevTodos, now);
    const nextStateJson = JSON.stringify({
      grades: result.nextCache,
      news: newsDiff.nextSeenIds,
      todos: todoDiff.nextNotifiedIds,
    });

    if (!opts.initialized) {
      opts.onSuccess(nextStateJson, 1, now);
      if (opts.onSyncBridge) await opts.onSyncBridge(result);
      return;
    }

    opts.onSuccess(nextStateJson, 1, now);
    if (opts.onSyncBridge) await opts.onSyncBridge(result);
    const gradeSections: string[] = [];
    const tablonSections: string[] = [];
    if (result.newCount > 0) {
      gradeSections.push(`🔔 Nuevas notas:\n${result.newAlerts.slice(0, 6).join("\n")}`);
    }
    if (newsDiff.newAlerts.length > 0) {
      tablonSections.push(`📢 Nuevos boletines / avisos:\n${newsDiff.newAlerts.slice(0, 6).join("\n")}`);
    }
    if (todoDiff.urgentAlerts.length > 0) {
      tablonSections.push(`⏰ Entregas urgentes (<48h):\n${todoDiff.urgentAlerts.slice(0, 6).join("\n")}`);
    }
    if (tgBotToken && gradeSections.length > 0) {
      await sendTelegramMessage(tgBotToken, opts.tgChatId, gradeSections.join("\n\n"));
    }
    if (tgTablonToken && tablonSections.length > 0) {
      await sendTelegramMessage(tgTablonToken, opts.tgChatId, tablonSections.join("\n\n"));
    }
    if (gradeSections.length > 0 || tablonSections.length > 0) {
      console.log(
        `[poll] ${opts.label}: enviadas ${result.newCount} notas, ${newsDiff.newAlerts.length} avisos, ${todoDiff.urgentAlerts.length} entregas.`
      );
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    opts.onError(msg.slice(0, 240), now);
    console.warn(`[poll] Error en ${opts.label}:`, msg);
    const isTokenErr = /invalidtoken|token.*expir|accessexception|401|no autoriz/i.test(msg);
    const wasTokenErr = opts.prevError ? /invalidtoken|token.*expir|accessexception|401|no autoriz/i.test(opts.prevError) : false;
    if (isTokenErr && !wasTokenErr && opts.tgChatId) {
      try {
        const notifyTok = decryptSecret(opts.tgBotTokenEnc) || (opts.tgTablonBotTokenEnc ? decryptSecret(opts.tgTablonBotTokenEnc) : "");
        if (notifyTok) {
          await sendTelegramMessage(
            notifyTok,
            opts.tgChatId,
            "⚠️ <b>Tu token de Moodle IOC ha caducado o no es válido.</b>\nEntra en IOC Tracker (<code>ioc.82.70.94.32.sslip.io</code>) → Ajustes para pegarlo de nuevo.",
            fetch,
            "HTML"
          );
        }
      } catch {
        // ignore notification errors
      }
    }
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
         WHERE watcher_active = 1 AND moodle_token_enc != '' AND (tg_bot_token_enc != '' OR tg_tablon_bot_token_enc != '') AND tg_chat_id != ''
         AND (? - last_checked_at) >= (poll_interval_min * 60000)`
      )
      .all(now) as unknown as ProfileRow[];

    for (const prof of dueProfiles) {
      jobs.push(() =>
        checkTarget({
          label: `user=${prof.user_id}`,
          moodleTokenEnc: prof.moodle_token_enc,
          tgBotTokenEnc: prof.tg_bot_token_enc,
          tgTablonBotTokenEnc: prof.tg_tablon_bot_token_enc || "",
          tgChatId: prof.tg_chat_id,
          initialized: prof.initialized,
          stateJson: prof.state_json,
          prevError: prof.last_error,
          onSuccess: (nextStateJson, initialized, ts) => {
            db.prepare(
              "UPDATE user_profiles SET initialized = ?, state_json = ?, last_checked_at = ?, last_error = NULL WHERE user_id = ?"
            ).run(initialized, nextStateJson, ts, prof.user_id);
          },
          onSyncBridge: (result) => pushToMicampusBridge(prof.user_id, result),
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
    hasTgTablonBotToken: Boolean(prof.tg_tablon_bot_token_enc),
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
    const webhookMatch = url.pathname.match(/^\/api\/worker\/tg-webhook\/(grades|tablon)\/([a-f0-9]{24})$/);
    if (req.method === "POST" && webhookMatch) {
      const kind = webhookMatch[1] as "grades" | "tablon";
      const secret = webhookMatch[2];
      const update = await readJsonBody(req);
      void handleTelegramUpdate(kind, secret, update);
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === "GET" && url.pathname === "/api/worker/health") {
      const cntSubs = (db.prepare("SELECT COUNT(*) as cnt FROM subscriptions WHERE active = 1").get() as { cnt: number }).cnt;
      const cntProf = (db.prepare("SELECT COUNT(*) as cnt FROM user_profiles WHERE watcher_active = 1").get() as { cnt: number }).cnt;
      return sendJson(res, 200, { ok: true, activeSubscriptions: cntSubs + cntProf });
    }

    if (req.method === "POST" && url.pathname === "/api/worker/support") {
      const retrySec = checkAuthRateLimit(req, "support");
      if (retrySec > 0) {
        return sendJson(res, 429, { error: `Espera ${retrySec}s antes de enviar otra consulta.` });
      }
      const body = await readJsonBody(req);
      const name = String(body.name || "").trim().slice(0, 80);
      const email = String(body.email || "").trim().slice(0, 120);
      const topic = String(body.topic || "Consulta").trim().slice(0, 80);
      const message = String(body.message || "").trim().slice(0, 2000);
      if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !message) {
        return sendJson(res, 400, { error: "Completa nombre, correo válido y mensaje." });
      }
      if (!isSmtpConfigured()) {
        return sendJson(res, 503, { error: "Envío por correo no disponible temporalmente." });
      }
      const to = SMTP_USER || "blancadum@gmail.com";
      await sendEmail(
        to,
        `[IOC Tracker Soporte] ${topic} — ${name}`,
        `Nombre: ${name}\nCorreo de respuesta: ${email}\nMotivo: ${topic}\n\nMensaje:\n${message}`
      );
      return sendJson(res, 200, { ok: true });
    }

function isValidBridgeSecret(req: http.IncomingMessage): boolean {
  const provided = String(req.headers["x-bridge-secret"] || "").trim();
  return Boolean(
    MICAMPUS_BRIDGE_SECRET &&
      provided &&
      provided.length === MICAMPUS_BRIDGE_SECRET.length &&
      crypto.timingSafeEqual(Buffer.from(provided), Buffer.from(MICAMPUS_BRIDGE_SECRET))
  );
}

    if (req.method === "POST" && url.pathname === "/api/worker/internal/ioc-snapshot") {
      if (!isValidBridgeSecret(req)) {
        return sendJson(res, 401, { error: "Invalid bridge secret" });
      }
      const body = await readJsonBody(req);
      const email = String(body.email || "").trim().toLowerCase();
      const username = String(body.username || "").trim().toLowerCase();
      const userRow = (
        email || username
          ? db
              .prepare(
                "SELECT id FROM users WHERE (? != '' AND LOWER(email) = ?) OR (? != '' AND LOWER(username) = ?) LIMIT 1"
              )
              .get(email, email, username, username)
          : db.prepare("SELECT user_id as id FROM user_profiles WHERE moodle_token_enc != '' LIMIT 1").get()
      ) as { id?: string } | undefined;
      if (!userRow?.id) {
        return sendJson(res, 200, { status: "skipped", reason: "no_matching_user" });
      }
      const prof = db
        .prepare("SELECT moodle_token_enc FROM user_profiles WHERE user_id = ?")
        .get(userRow.id) as { moodle_token_enc?: string } | undefined;
      if (!prof?.moodle_token_enc) {
        return sendJson(res, 200, { status: "skipped", reason: "no_moodle_token" });
      }
      const moodleToken = decryptSecret(prof.moodle_token_enc);
      const cached = tgCampusCache.get(moodleToken);
      let data: Awaited<ReturnType<typeof syncCampusData>>;
      if (cached && Date.now() - cached.ts < TG_CACHE_TTL_MS) {
        data = cached.data;
      } else {
        const catalog = await discoverCatalog(moodleToken);
        const selectedCourseIds = new Set(catalog.courses.map((c) => String(c.id)));
        data = await syncCampusData({
          token: moodleToken,
          userid: catalog.userInfo.userid,
          allCourses: catalog.courses,
          activeCourses: catalog.courses,
          activeForums: catalog.forums,
          selectedCourseIds,
          previousCache: {},
          importantLabel: "Avisos importantes",
        });
        tgCampusCache.set(moodleToken, { ts: Date.now(), data });
      }
      const now = Date.now();
      const grades = data.courses
        .filter((c) => abbreviateCourseName(c.name) !== "SECR")
        .map((c) => {
          const st = extractCurrentModuleStatus(c);
          const items = c.directItems
            .filter((i) => i.grade && i.grade !== "-")
            .map((i) => ({ name: i.name, grade: i.grade }));
          return {
            courseAbbr: abbreviateCourseName(c.name),
            courseName: c.name,
            provisionalAvg: st.grade !== null ? Number(st.grade.toFixed(2)) : null,
            source: st.source,
            items,
          };
        })
        .filter((g) => g.items.length > 0 || g.provisionalAvg !== null);
      const todos = data.todos
        .filter((t) => t.dueMs >= now - 3600_000)
        .slice(0, 15)
        .map((t) => ({
          courseAbbr: abbreviateCourseName(t.course),
          title: t.title,
          dueDate: t.dueMs > 0 ? new Date(t.dueMs).toISOString().slice(0, 10) : t.dueDate || "",
        }));
      const news = data.news
        .flatMap((g) => g.items.map((it) => ({ ...it, group: g.course })))
        .sort((a, b) => b.timeMs - a.timeMs)
        .slice(0, 8)
        .map((it) => ({
          courseAbbr: abbreviateCourseName(it.group),
          subject: it.subject,
          author: it.author || "",
          message: String(it.message || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 220),
        }));
      return sendJson(res, 200, { status: "ok", grades, todos, news });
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
      let tgTablonBotTokenEnc = existing?.tg_tablon_bot_token_enc || "";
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

      const newTgTablon = String(body.tgTablonBotToken || "").trim();
      let plainTgTablonForCheck = "";
      if (body.tgTablonBotToken !== undefined && newTgTablon === "") {
        tgTablonBotTokenEnc = "";
      } else if (newTgTablon) {
        plainTgTablonForCheck = newTgTablon;
        tgTablonBotTokenEnc = encryptSecret(newTgTablon);
      } else if (tgTablonBotTokenEnc) {
        plainTgTablonForCheck = decryptSecret(tgTablonBotTokenEnc);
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
        if ((!plainTgForCheck && !plainTgTablonForCheck) || !tgChatId) {
          return sendJson(res, 400, { error: "Guarda el token de al menos un bot de Telegram y tu Chat ID." });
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
          if (plainTgForCheck) {
            const confirmMsg = `✅ Vigilante de Notas 24/7 activado para @${user.username}.\n📚 Cursos: ${initialSync.courses.length} | 📝 Notas actuales: ${initialSync.directGradedCount}\nTe avisaré cada ${pollIntervalMin} min si salen notas nuevas.`;
            await sendTelegramMessage(plainTgForCheck, tgChatId, confirmMsg);
          }
        }
        if (plainTgTablonForCheck && newTgTablon) {
          await sendTelegramMessage(
            plainTgTablonForCheck,
            tgChatId,
            `📢 Bot de Tablón / Foros / Entregas urgentes conectado para @${user.username}.`
          );
        }
      }

      db.prepare(`
        INSERT INTO user_profiles
        (user_id, moodle_userid, moodle_token_enc, tg_bot_token_enc, tg_tablon_bot_token_enc, tg_chat_id, watcher_active, poll_interval_min, initialized, state_json, last_checked_at, last_error, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          moodle_userid = excluded.moodle_userid,
          moodle_token_enc = excluded.moodle_token_enc,
          tg_bot_token_enc = excluded.tg_bot_token_enc,
          tg_tablon_bot_token_enc = excluded.tg_tablon_bot_token_enc,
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
        tgTablonBotTokenEnc,
        tgChatId,
        watcherActive ? 1 : 0,
        pollIntervalMin,
        initialized,
        stateJson,
        lastCheckedAt,
        now
      );

      if (watcherActive) {
        if (tgBotTokenEnc) {
          try {
            void registerBotWebhook(decryptSecret(tgBotTokenEnc), "grades");
          } catch {
            // ignore
          }
        }
        if (tgTablonBotTokenEnc) {
          try {
            void registerBotWebhook(decryptSecret(tgTablonBotTokenEnc), "tablon");
          } catch {
            // ignore
          }
        }
      }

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
  void syncAllWebhooks();
  await pollDueSubscriptions();
  setInterval(() => {
    void pollDueSubscriptions();
  }, 60_000);
}

void main();
