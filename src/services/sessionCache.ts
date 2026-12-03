import { STORAGE_KEYS } from "../config/constants";
import { diffNewsItems, diffUrgentTodos } from "../domain/alertDiff";
import { discoverCatalog, syncCampusData } from "../domain/campusService";
import { translate } from "../i18n";
import { sendBrowserNotification } from "./notifications";
import { storageService } from "./storage";
import { sendTelegramMessage } from "./telegram";
import type { CourseReport, Language, NewsGroup, TodoItem } from "../types/app";
import type { MoodleCourse, MoodleSiteInfo } from "../types/moodle";

const SESSION_SNAPSHOT_KEY = "ioc_tracker_session_v1";
const SESSION_TOKEN_KEY = "ioc_tracker_session_token_v1";

export function getActiveMoodleToken(): string {
  const persisted = storageService.getString(STORAGE_KEYS.TOKEN)?.trim();
  if (persisted) return persisted;
  try {
    return sessionStorage.getItem(SESSION_TOKEN_KEY)?.trim() || "";
  } catch {
    return "";
  }
}

export function setSessionMoodleToken(token: string): void {
  try {
    if (token.trim()) sessionStorage.setItem(SESSION_TOKEN_KEY, token.trim());
    else sessionStorage.removeItem(SESSION_TOKEN_KEY);
  } catch {
    // ignore
  }
}

export interface SessionSnapshot {
  updatedAt: number;
  userInfo: MoodleSiteInfo | null;
  courses: CourseReport[];
  todos: TodoItem[];
  news: NewsGroup[];
  directGradedCount: number;
  newCount: number;
  newNewsCount: number;
  newTodoCount: number;
}

export function getSessionSnapshot(): SessionSnapshot | null {
  try {
    const raw = sessionStorage.getItem(SESSION_SNAPSHOT_KEY);
    return raw ? (JSON.parse(raw) as SessionSnapshot) : null;
  } catch {
    return null;
  }
}

export function saveSessionSnapshot(data: SessionSnapshot): void {
  try {
    sessionStorage.setItem(SESSION_SNAPSHOT_KEY, JSON.stringify(data));
  } catch {
    // ignore storage quota errors
  }
}

export function clearSessionSnapshot(): void {
  try {
    sessionStorage.removeItem(SESSION_SNAPSHOT_KEY);
    sessionStorage.removeItem(SESSION_TOKEN_KEY);
  } catch {
    // ignore
  }
}

export async function refreshFromCampus(options: {
  lang: Language;
  selectedCourseIds?: Set<string>;
  selectedForumIds?: Set<string>;
  discoveredCourses?: MoodleCourse[];
}): Promise<SessionSnapshot> {
  const token = getActiveMoodleToken();
  if (!token) {
    throw new Error(translate(options.lang, "errNoToken"));
  }

  const catalog = await discoverCatalog(token);
  const selectedCourseIds =
    options.selectedCourseIds ||
    storageService.getSavedSet(STORAGE_KEYS.SEL_COURSES) ||
    new Set(catalog.courses.map((c) => String(c.id)));

  const selectedForumIds =
    options.selectedForumIds ||
    storageService.getSavedSet(STORAGE_KEYS.SEL_FORUMS) ||
    new Set(catalog.forums.map((f) => String(f.id)));

  storageService.saveSet(STORAGE_KEYS.SEL_COURSES, selectedCourseIds);
  storageService.saveSet(STORAGE_KEYS.SEL_FORUMS, selectedForumIds);

  const activeCourses = catalog.courses.filter((c) => selectedCourseIds.has(String(c.id)));
  const activeForums = catalog.forums.filter((f) => selectedForumIds.has(String(f.id)));
  const previousCache = storageService.getJson<Record<string, string>>(STORAGE_KEYS.CACHE, {});

  const result = await syncCampusData({
    token,
    userid: catalog.userInfo.userid,
    allCourses: catalog.courses,
    activeCourses,
    activeForums,
    selectedCourseIds,
    previousCache,
    importantLabel: translate(options.lang, "importantNotices"),
  });

  storageService.setJson(STORAGE_KEYS.CACHE, result.nextCache);

  const prevNewsIds = storageService.getJson<string[]>(STORAGE_KEYS.NEWS_CACHE, []);
  const newsDiff = diffNewsItems(result.news, prevNewsIds);
  storageService.setJson(STORAGE_KEYS.NEWS_CACHE, newsDiff.nextSeenIds);

  const prevTodoIds = storageService.getJson<string[]>(STORAGE_KEYS.TODO_NOTIFIED_CACHE, []);
  const todoDiff = diffUrgentTodos(result.todos, prevTodoIds);
  storageService.setJson(STORAGE_KEYS.TODO_NOTIFIED_CACHE, todoDiff.nextNotifiedIds);

  const snapshot: SessionSnapshot = {
    updatedAt: Date.now(),
    userInfo: catalog.userInfo,
    courses: result.courses,
    todos: result.todos,
    news: result.news,
    directGradedCount: result.directGradedCount,
    newCount: result.newCount,
    newNewsCount: newsDiff.newAlerts.length,
    newTodoCount: todoDiff.urgentAlerts.length,
  };
  saveSessionSnapshot(snapshot);

  if (result.newCount > 0) {
    sendBrowserNotification(
      translate(options.lang, "notifTitle"),
      result.newAlerts.slice(0, 3).join("\n")
    );
  }

  const tgBot = storageService.getString(STORAGE_KEYS.TELEGRAM_BOT)?.trim() || "";
  const tgTablonBot = storageService.getString(STORAGE_KEYS.TELEGRAM_TABLON_BOT)?.trim() || "";
  const tgChat = storageService.getString(STORAGE_KEYS.TELEGRAM_CHAT)?.trim() || "";

  // Sincroniza en segundo plano el token de Moodle y los bots con micampus-java-blanca (8090) y MiCampus Node (3001)
  const syncBody = JSON.stringify({
    moodleToken: token,
    botTokens: [tgBot, tgTablonBot].filter(Boolean),
    chatId: tgChat || undefined,
  });
  for (const url of [
    "http://localhost:8090/api/ioc/orchestrator-sync",
    "http://localhost:3001/api/orchestrator/sync-config",
  ]) {
    void fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: syncBody,
    }).catch(() => {});
  }

  if (tgChat && (tgBot || tgTablonBot)) {
    const tgPrefs = storageService.getJson(STORAGE_KEYS.TG_PREFS, {
      grades: true,
      news: true,
      todo: true,
    });
    if (tgBot && tgPrefs.grades && result.newCount > 0) {
      const msg = `🔔 ${translate(options.lang, "notifTitle")}:\n${result.newAlerts.slice(0, 5).join("\n")}`;
      void sendTelegramMessage(tgBot, tgChat, msg).catch(() => {});
    }
    if (tgTablonBot) {
      const tablonSections: string[] = [];
      if (tgPrefs.news && newsDiff.newAlerts.length > 0) {
        tablonSections.push(`📢 ${translate(options.lang, "tgOptNews")}:\n${newsDiff.newAlerts.slice(0, 5).join("\n")}`);
      }
      if (tgPrefs.todo && todoDiff.urgentAlerts.length > 0) {
        tablonSections.push(`⏰ ${translate(options.lang, "tgOptTodo")}:\n${todoDiff.urgentAlerts.slice(0, 5).join("\n")}`);
      }
      if (tablonSections.length > 0) {
        void sendTelegramMessage(tgTablonBot, tgChat, tablonSections.join("\n\n")).catch(() => {});
      }
    }
  }

  return snapshot;
}
