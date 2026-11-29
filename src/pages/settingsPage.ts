import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/print.css";

import { initAppShell } from "../components/layout";
import { STORAGE_KEYS } from "../config/constants";
import { discoverCatalog } from "../domain/campusService";
import { translate } from "../i18n";
import { requestNotificationPermission } from "../services/notifications";
import {
  clearSessionSnapshot,
  getActiveMoodleToken,
  getSessionSnapshot,
  refreshFromCampus,
  setSessionMoodleToken,
} from "../services/sessionCache";
import { storageService } from "../services/storage";
import { sendTelegramMessage } from "../services/telegram";
import type { DiscoveredForum, Language } from "../types/app";
import type { MoodleCourse } from "../types/moodle";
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
const tgChatInput = document.getElementById("tgChatInput") as HTMLInputElement;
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
    window.location.href = "./index.html";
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

tgTestBtn.addEventListener("click", async () => {
  const lang = shell.getLang();
  const bot = tgBotInput.value.trim();
  const chat = tgChatInput.value.trim();
  if (!bot || !chat) {
    shell.setStatus(translate(lang, "tgMissing"), "error");
    return;
  }
  tgTestBtn.disabled = true;
  try {
    await sendTelegramMessage(bot, chat, translate(lang, "tgTestMsg"));
    shell.setStatus(translate(lang, "tgTestOk"), "success");
  } catch (err) {
    shell.setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`, "error");
  } finally {
    tgTestBtn.disabled = false;
  }
});

notifyPermBtn.addEventListener("click", async () => {
  const lang = shell.getLang();
  const perm = await requestNotificationPermission();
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
  storageService.remove(STORAGE_KEYS.TELEGRAM_CHAT);
  storageService.remove(STORAGE_KEYS.TG_PREFS);
  storageService.remove(STORAGE_KEYS.NEWS_CACHE);
  storageService.remove(STORAGE_KEYS.TODO_NOTIFIED_CACHE);
  clearSessionSnapshot();
  tokenInput.value = "";
  tgBotInput.value = "";
  tgChatInput.value = "";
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
tgChatInput.value = storageService.getString(STORAGE_KEYS.TELEGRAM_CHAT) || "";
const prefs = storageService.getJson(STORAGE_KEYS.TG_PREFS, { grades: true, news: true, todo: true });
tgOptGrades.checked = prefs.grades ?? true;
tgOptNews.checked = prefs.news ?? true;
tgOptTodo.checked = prefs.todo ?? true;

const cached = getSessionSnapshot();
if (cached) shell.updateStats(cached.courses);
