import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/print.css";

import { initAppShell } from "../components/layout";
import { STORAGE_KEYS } from "../config/constants";
import { discoverCatalog } from "../domain/campusService";
import { translate } from "../i18n";
import { fetchAccountMe, saveAccountProfile, WORKER_API_BASE } from "../services/accountClient";
import { requestNotificationPermission, sendBrowserNotification } from "../services/notifications";
import {
  clearSessionSnapshot,
  getActiveMoodleToken,
  getSessionSnapshot,
  refreshFromCampus,
  setSessionMoodleToken,
} from "../services/sessionCache";
import { storageService } from "../services/storage";
import { detectTelegramChatId, sendTelegramMessage } from "../services/telegram";
import type { DiscoveredForum, Language } from "../types/app";
import type { MoodleCourse } from "../types/moodle";
import { attachPasswordToggle } from "../ui/passwordToggle";
import { renderSelectorLists } from "../ui/selectorRenderer";

const tokenInput = document.getElementById("tokenInput") as HTMLInputElement;
const rememberCheck = document.getElementById("rememberCheck") as HTMLInputElement;
const checkBtn = document.getElementById("checkBtn") as HTMLButtonElement;
const applySelectionBtn = document.getElementById("applySelectionBtn") as HTMLButtonElement;
const selectorSection = document.getElementById("selectorSection") as HTMLDivElement;
const coursesCheckList = document.getElementById("coursesCheckList") as HTMLDivElement;
const forumsCheckList = document.getElementById("forumsCheckList") as HTMLDivElement;
const selectAllCourses = document.getElementById("selectAllCourses") as HTMLInputElement;
const selectAllForums = document.getElementById("selectAllForums") as HTMLInputElement;
const tgBotInput = document.getElementById("tgBotInput") as HTMLInputElement;
const tgTablonBotInput = document.getElementById("tgTablonBotInput") as HTMLInputElement | null;
const tgChatInput = document.getElementById("tgChatInput") as HTMLInputElement;
const aiKeyInput = document.getElementById("aiKeyInput") as HTMLInputElement | null;
const tgServerEnableBtn = document.getElementById("tgServerEnableBtn") as HTMLButtonElement | null;
const tgServerDisableBtn = document.getElementById("tgServerDisableBtn") as HTMLButtonElement | null;
const tgServerStatus = document.getElementById("tgServerStatus") as HTMLParagraphElement | null;

attachPasswordToggle(tokenInput);
attachPasswordToggle(tgBotInput);
if (tgTablonBotInput) attachPasswordToggle(tgTablonBotInput);
if (aiKeyInput) attachPasswordToggle(aiKeyInput);
const tgOptGrades = document.getElementById("tgOptGrades") as HTMLInputElement;
const tgOptNews = document.getElementById("tgOptNews") as HTMLInputElement;
const tgOptTodo = document.getElementById("tgOptTodo") as HTMLInputElement;
const tgTestBtn = document.getElementById("tgTestBtn") as HTMLButtonElement;
const notifyPermBtn = document.getElementById("notifyPermBtn") as HTMLButtonElement;
const clearBtn = document.getElementById("clearBtn") as HTMLButtonElement;

let discoveredCourses: MoodleCourse[] = [];
let discoveredForums: DiscoveredForum[] = [];

function applyPlaceholders(lang: Language): void {
  tokenInput.placeholder = translate(lang, "tokenPh");
  tgBotInput.placeholder = translate(lang, "tgBotPh");
  tgChatInput.placeholder = translate(lang, "tgChatPh");
  if (aiKeyInput) aiKeyInput.placeholder = translate(lang, "aiKeyPh");
}

const shell = initAppShell("settings", {
  onRefresh: async () => {
    const snap = await refreshFromCampus({ lang: shell.getLang() });
    shell.updateStats(snap.courses);
  },
  onLangChange: applyPlaceholders,
});

async function handleDiscover(): Promise<void> {
  const lang = shell.getLang();
  const token = tokenInput.value.trim();
  if (!token) {
    shell.setStatus(translate(lang, "errNoToken"), "error");
    return;
  }
  if (rememberCheck.checked) {
    storageService.setString(STORAGE_KEYS.TOKEN, token);
    setSessionMoodleToken("");
  } else {
    storageService.remove(STORAGE_KEYS.TOKEN);
    setSessionMoodleToken(token);
  }

  checkBtn.disabled = true;
  shell.setStatus(translate(lang, "connecting"), "info");
  try {
    const res = await discoverCatalog(token);
    discoveredCourses = res.courses;
    discoveredForums = res.forums;
    renderSelectorLists({
      courses: discoveredCourses,
      forums: discoveredForums,
      coursesCheckList,
      forumsCheckList,
      selectAllCourses,
      selectAllForums,
      selectorSection,
    });
    shell.setStatus("", "info");
  } catch (err) {
    shell.setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`, "error");
  } finally {
    checkBtn.disabled = false;
  }
}

checkBtn.addEventListener("click", () => void handleDiscover());

selectAllCourses.addEventListener("change", () => {
  coursesCheckList.querySelectorAll<HTMLInputElement>(".course-chk").forEach((b) => (b.checked = selectAllCourses.checked));
});
selectAllForums.addEventListener("change", () => {
  forumsCheckList.querySelectorAll<HTMLInputElement>(".forum-chk").forEach((b) => (b.checked = selectAllForums.checked));
});

applySelectionBtn.addEventListener("click", async () => {
  const lang = shell.getLang();
  const selectedCourseIds = new Set(
    [...document.querySelectorAll<HTMLInputElement>(".course-chk:checked")].map((b) => String(b.value))
  );
  const selectedForumIds = new Set(
    [...document.querySelectorAll<HTMLInputElement>(".forum-chk:checked")].map((b) => String(b.value))
  );
  if (selectedCourseIds.size === 0 && selectedForumIds.size === 0) {
    shell.setStatus(translate(lang, "errNoSelection"), "error");
    return;
  }
  applySelectionBtn.disabled = true;
  shell.setStatus(translate(lang, "connecting"), "info");
  try {
    await refreshFromCampus({ lang, selectedCourseIds, selectedForumIds, discoveredCourses });
    window.location.href = "./grades.html";
  } catch (err) {
    shell.setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`, "error");
  } finally {
    applySelectionBtn.disabled = false;
  }
});

const saveTgPrefs = () => {
  storageService.setJson(STORAGE_KEYS.TG_PREFS, {
    grades: tgOptGrades.checked,
    news: tgOptNews.checked,
    todo: tgOptTodo.checked,
  });
};
tgOptGrades.addEventListener("change", saveTgPrefs);
tgOptNews.addEventListener("change", saveTgPrefs);
tgOptTodo.addEventListener("change", saveTgPrefs);

tgBotInput.addEventListener("input", () => {
  const v = tgBotInput.value.trim();
  if (v) storageService.setString(STORAGE_KEYS.TELEGRAM_BOT, v);
  else storageService.remove(STORAGE_KEYS.TELEGRAM_BOT);
});
tgChatInput.addEventListener("input", () => {
  const v = tgChatInput.value.trim();
  if (v) storageService.setString(STORAGE_KEYS.TELEGRAM_CHAT, v);
  else storageService.remove(STORAGE_KEYS.TELEGRAM_CHAT);
});
tgTablonBotInput?.addEventListener("input", () => {
  const v = tgTablonBotInput.value.trim();
  if (v) storageService.setString(STORAGE_KEYS.TELEGRAM_TABLON_BOT, v);
  else storageService.remove(STORAGE_KEYS.TELEGRAM_TABLON_BOT);
});
aiKeyInput?.addEventListener("input", () => {
  const v = aiKeyInput.value.trim();
  if (v) storageService.setString(STORAGE_KEYS.AI_API_KEY, v);
  else storageService.remove(STORAGE_KEYS.AI_API_KEY);
});

tgTestBtn.addEventListener("click", async () => {
  const lang = shell.getLang();
  const bot = tgBotInput.value.trim();
  const tablonBot = tgTablonBotInput?.value.trim() || "";
  let chat = tgChatInput.value.trim();
  if (!bot && !tablonBot) {
    shell.setStatus(translate(lang, "tgMissing"), "error");
    return;
  }
  tgTestBtn.disabled = true;
  try {
    if (!chat) {
      const detected = await detectTelegramChatId(bot || tablonBot);
      if (!detected) {
        shell.setStatus(translate(lang, "tgChatAutoMissing"), "error");
        return;
      }
      chat = detected;
      tgChatInput.value = chat;
      storageService.setString(STORAGE_KEYS.TELEGRAM_CHAT, chat);
    }
    if (bot) {
      await sendTelegramMessage(bot, chat, `${translate(lang, "tgTestMsg")} (Notas)`);
    }
    if (tablonBot) {
      await sendTelegramMessage(tablonBot, chat, `${translate(lang, "tgTestMsg")} (Tablón / Foros / Urgentes)`);
    }
    shell.setStatus(translate(lang, "tgTestOk"), "success");
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const hint = /chat not found/i.test(msg) ? ` — ${translate(lang, "tgChatAutoMissing")}` : "";
    shell.setStatus(`Error: ${msg}${hint}`, "error");
  } finally {
    tgTestBtn.disabled = false;
  }
});

const WORKER_SUB_KEY = "ioc_tracker_worker_sub_v1";

interface WorkerSubLocal {
  userid: string;
  manageToken: string;
}

function getLocalWorkerSub(): WorkerSubLocal | null {
  try {
    const raw = localStorage.getItem(WORKER_SUB_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WorkerSubLocal;
    return parsed?.userid && parsed?.manageToken ? parsed : null;
  } catch {
    return null;
  }
}

async function refreshWorkerServerStatus(): Promise<void> {
  if (!tgServerStatus || !tgServerDisableBtn) return;
  const me = await fetchAccountMe();
  if (me.authenticated && me.user && me.profile) {
    if (me.profile.moodleToken && !tokenInput.value.trim()) {
      tokenInput.value = me.profile.moodleToken;
      setSessionMoodleToken(me.profile.moodleToken);
    }
    if (me.profile.tgChatId && !tgChatInput.value.trim()) {
      tgChatInput.value = me.profile.tgChatId;
    }
    if (me.profile.hasTgBotToken && !tgBotInput.value.trim()) {
      tgBotInput.placeholder = "•••••••• (guardado en tu cuenta)";
    }
    if (tgTablonBotInput && me.profile.hasTgTablonBotToken && !tgTablonBotInput.value.trim()) {
      tgTablonBotInput.placeholder = "•••••••• (bot de tablón guardado)";
    }
    if (me.profile.watcherActive) {
      const when = me.profile.lastCheckedAt ? new Date(me.profile.lastCheckedAt).toLocaleString() : "pendiente";
      tgServerStatus.textContent = `✅ Cuenta @${me.user.username} · Vigilancia 24/7 activa (cada ${me.profile.pollIntervalMin} min) · Última revisión: ${when}${me.profile.lastError ? ` · ⚠️ ${me.profile.lastError}` : ""}`;
      tgServerDisableBtn.style.display = "inline-flex";
    } else {
      tgServerStatus.textContent = `👤 Cuenta @${me.user.username} conectada · Pulsa "Activar 24/7 en servidor" para guardar tus tokens en tu cuenta.`;
      tgServerDisableBtn.style.display = "none";
    }
    return;
  }

  const sub = getLocalWorkerSub();
  if (!sub) {
    tgServerStatus.textContent = "Alertas 24/7 en servidor: desactivadas (inicia sesión arriba o activa para este navegador).";
    tgServerDisableBtn.style.display = "none";
    return;
  }
  try {
    const res = await fetch(`${WORKER_API_BASE}/api/worker/status?userid=${encodeURIComponent(sub.userid)}&manageToken=${encodeURIComponent(sub.manageToken)}`);
    if (!res.ok) {
      tgServerStatus.textContent = "Alertas 24/7 en servidor: no activas.";
      tgServerDisableBtn.style.display = "none";
      return;
    }
    const data = (await res.json()) as { active?: boolean; pollIntervalMin?: number; lastCheckedAt?: number; lastError?: string | null };
    if (data.active) {
      const when = data.lastCheckedAt ? new Date(data.lastCheckedAt).toLocaleString() : "pendiente";
      tgServerStatus.textContent = `✅ Vigilancia 24/7 activa (cada ${data.pollIntervalMin || 15} min) · Última revisión: ${when}${data.lastError ? ` · ⚠️ ${data.lastError}` : ""}`;
      tgServerDisableBtn.style.display = "inline-flex";
    } else {
      tgServerStatus.textContent = "Alertas 24/7 en servidor: desactivadas.";
      tgServerDisableBtn.style.display = "none";
    }
  } catch {
    tgServerStatus.textContent = "";
    tgServerDisableBtn.style.display = "none";
  }
}

void refreshWorkerServerStatus();

tgServerEnableBtn?.addEventListener("click", async () => {
  const moodleToken = tokenInput.value.trim() || getActiveMoodleToken() || "";
  const tgBotToken = tgBotInput.value.trim();
  let tgChatId = tgChatInput.value.trim();
  tgServerEnableBtn.disabled = true;
  try {
    const me = await fetchAccountMe();
    if (!tgChatId && tgBotToken) {
      const detected = await detectTelegramChatId(tgBotToken);
      if (detected) {
        tgChatId = detected;
        tgChatInput.value = tgChatId;
        storageService.setString(STORAGE_KEYS.TELEGRAM_CHAT, tgChatId);
      }
    }

    if (me.authenticated && me.user) {
      await saveAccountProfile({
        moodleToken: moodleToken || undefined,
        tgBotToken: tgBotToken || undefined,
        tgTablonBotToken: tgTablonBotInput?.value.trim() || undefined,
        tgChatId: tgChatId || undefined,
        watcherActive: true,
        pollIntervalMin: 10,
      });
      if (moodleToken) setSessionMoodleToken(moodleToken);
      shell.setStatus("✅ Guardado en tu cuenta y vigilancia 24/7 activada.", "success");
      await refreshWorkerServerStatus();
      return;
    }

    if (!moodleToken) {
      shell.setStatus("Introduce primero tu token de Moodle arriba.", "error");
      return;
    }
    if (!tgBotToken) {
      shell.setStatus("Introduce primero el token de tu bot de Telegram (@BotFather).", "error");
      return;
    }
    if (!tgChatId) {
      shell.setStatus("Envía /start a tu bot en Telegram primero para detectar tu Chat ID.", "error");
      return;
    }
    const res = await fetch(`${WORKER_API_BASE}/api/worker/subscribe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ moodleToken, tgBotToken, tgChatId, pollIntervalMin: 15 }),
    });
    const data = (await res.json()) as { ok?: boolean; moodleUserId?: string; manageToken?: string; error?: string };
    if (!res.ok || !data.ok || !data.moodleUserId || !data.manageToken) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    localStorage.setItem(WORKER_SUB_KEY, JSON.stringify({ userid: data.moodleUserId, manageToken: data.manageToken }));
    shell.setStatus("✅ Alertas 24/7 activadas en el servidor. Revisa tu Telegram.", "success");
    await refreshWorkerServerStatus();
  } catch (err) {
    shell.setStatus(`Error activando 24/7: ${err instanceof Error ? err.message : String(err)}`, "error");
  } finally {
    tgServerEnableBtn.disabled = false;
  }
});

tgServerDisableBtn?.addEventListener("click", async () => {
  tgServerDisableBtn.disabled = true;
  try {
    const me = await fetchAccountMe();
    if (me.authenticated && me.user) {
      await saveAccountProfile({ watcherActive: false });
      shell.setStatus("Vigilancia 24/7 pausada en tu cuenta.", "info");
      await refreshWorkerServerStatus();
      return;
    }
    const sub = getLocalWorkerSub();
    if (!sub) return;
    await fetch(`${WORKER_API_BASE}/api/worker/subscribe`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sub),
    });
    localStorage.removeItem(WORKER_SUB_KEY);
    shell.setStatus("Vigilancia 24/7 desactivada en el servidor.", "info");
    await refreshWorkerServerStatus();
  } catch (err) {
    shell.setStatus(`Error desactivando 24/7: ${err instanceof Error ? err.message : String(err)}`, "error");
  } finally {
    tgServerDisableBtn.disabled = false;
  }
});

notifyPermBtn.addEventListener("click", async () => {
  const lang = shell.getLang();
  const perm = await requestNotificationPermission();
  if (perm === "granted") {
    sendBrowserNotification("IOC Tracker", translate(lang, "notifGranted"));
  }
  shell.setStatus(
    perm === "unsupported"
      ? translate(lang, "notifUnsupported")
      : perm === "granted"
        ? translate(lang, "notifGranted")
        : translate(lang, "notifDenied"),
    perm === "granted" ? "success" : "info"
  );
});

clearBtn.addEventListener("click", () => {
  storageService.remove(STORAGE_KEYS.TOKEN);
  storageService.remove(STORAGE_KEYS.CACHE);
  storageService.remove(STORAGE_KEYS.SEL_COURSES);
  storageService.remove(STORAGE_KEYS.SEL_FORUMS);
  storageService.remove(STORAGE_KEYS.TELEGRAM_BOT);
  storageService.remove(STORAGE_KEYS.TELEGRAM_TABLON_BOT);
  storageService.remove(STORAGE_KEYS.TELEGRAM_CHAT);
  storageService.remove(STORAGE_KEYS.TG_PREFS);
  storageService.remove(STORAGE_KEYS.NEWS_CACHE);
  storageService.remove(STORAGE_KEYS.TODO_NOTIFIED_CACHE);
  storageService.remove(STORAGE_KEYS.AI_API_KEY);
  storageService.remove(STORAGE_KEYS.HOME_SUMMARY);
  clearSessionSnapshot();
  tokenInput.value = "";
  tgBotInput.value = "";
  if (tgTablonBotInput) tgTablonBotInput.value = "";
  tgChatInput.value = "";
  if (aiKeyInput) aiKeyInput.value = "";
  selectorSection.classList.remove("show");
  shell.updateStats([]);
  shell.setStatus(translate(shell.getLang(), "cleared"), "info");
});

applyPlaceholders(shell.getLang());
const savedToken = getActiveMoodleToken();
if (savedToken) {
  tokenInput.value = savedToken;
  rememberCheck.checked = Boolean(storageService.getString(STORAGE_KEYS.TOKEN));
  void handleDiscover();
}
tgBotInput.value = storageService.getString(STORAGE_KEYS.TELEGRAM_BOT) || "";
if (tgTablonBotInput) tgTablonBotInput.value = storageService.getString(STORAGE_KEYS.TELEGRAM_TABLON_BOT) || "";
tgChatInput.value = storageService.getString(STORAGE_KEYS.TELEGRAM_CHAT) || "";
if (aiKeyInput) aiKeyInput.value = storageService.getString(STORAGE_KEYS.AI_API_KEY) || "";
const prefs = storageService.getJson(STORAGE_KEYS.TG_PREFS, { grades: true, news: true, todo: true });
tgOptGrades.checked = prefs.grades ?? true;
tgOptNews.checked = prefs.news ?? true;
tgOptTodo.checked = prefs.todo ?? true;

const cached = getSessionSnapshot();
if (cached) shell.updateStats(cached.courses);
