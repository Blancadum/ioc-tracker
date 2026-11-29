import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/components.css";
import "./styles/print.css";
import logoDarkUrl from "./assets/logo.png";
import logoLightUrl from "./assets/logo-light.png";

import { APP_LIMITS, STORAGE_KEYS } from "./config/constants";
import { discoverCatalog, syncCampusData } from "./domain/campusService";
import {
  addClosedModule,
  computeCycleSummary,
  deleteClosedModule,
  extractCurrentModuleStatus,
  getClosedModules,
  replaceClosedModules,
} from "./domain/cycleService";
import {
  clearExpedientSnapshots,
  deleteExpedientSnapshot,
  getExpedientSnapshots,
  saveExpedientSnapshot,
} from "./domain/expedientService";
import { translate, type TranslationKey } from "./i18n";
import { downloadJson } from "./services/export";
import { requestNotificationPermission, sendBrowserNotification } from "./services/notifications";
import { storageService } from "./services/storage";
import { sendTelegramMessage } from "./services/telegram";
import { createStore } from "./state/store";
import type { ClosedModuleEntry, GradeCache, StatusType, TabId } from "./types/app";
import { renderCycleRecord } from "./ui/cycleRenderer";
import { renderExpedient } from "./ui/expedientRenderer";
import { renderCourses } from "./ui/gradesRenderer";
import { renderInfoModalBody } from "./ui/infoModalRenderer";
import { renderNews } from "./ui/newsRenderer";
import { renderSelectorLists } from "./ui/selectorRenderer";
import { renderTodo } from "./ui/todoRenderer";

function getEl<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing required element #${id}`);
  return el as T;
}

const dom = {
  settingsModal: getEl<HTMLDivElement>("settingsModal"),
  settingsToggleBtn: getEl<HTMLButtonElement>("settingsToggleBtn"),
  closeSettingsBtn: getEl<HTMLButtonElement>("closeSettingsBtn"),
  infoModal: getEl<HTMLDivElement>("infoModal"),
  infoToggleBtn: getEl<HTMLButtonElement>("infoToggleBtn"),
  closeInfoBtn: getEl<HTMLButtonElement>("closeInfoBtn"),
  infoModalBody: getEl<HTMLDivElement>("infoModalBody"),
  infoTabBody: getEl<HTMLDivElement>("infoTabBody"),
  brandLogo: getEl<HTMLImageElement>("brandLogo"),
  refreshTopBtn: getEl<HTMLButtonElement>("refreshTopBtn"),
  tokenInput: getEl<HTMLInputElement>("tokenInput"),
  rememberCheck: getEl<HTMLInputElement>("rememberCheck"),
  autoRefreshCheck: getEl<HTMLInputElement>("autoRefreshCheck"),
  checkBtn: getEl<HTMLButtonElement>("checkBtn"),
  clearBtn: getEl<HTMLButtonElement>("clearBtn"),
  notifyPermBtn: getEl<HTMLButtonElement>("notifyPermBtn"),
  tgBotInput: getEl<HTMLInputElement>("tgBotInput"),
  tgChatInput: getEl<HTMLInputElement>("tgChatInput"),
  tgOptGrades: getEl<HTMLInputElement>("tgOptGrades"),
  tgOptNews: getEl<HTMLInputElement>("tgOptNews"),
  tgOptTodo: getEl<HTMLInputElement>("tgOptTodo"),
  tgTestBtn: getEl<HTMLButtonElement>("tgTestBtn"),
  langBtn: getEl<HTMLButtonElement>("langBtn"),
  themeBtn: getEl<HTMLButtonElement>("themeBtn"),
  statusBar: getEl<HTMLDivElement>("statusBar"),
  statsSection: getEl<HTMLElement>("statsSection"),
  workspaceCard: getEl<HTMLElement>("workspaceCard"),
  statSemesterAvg: getEl<HTMLDivElement>("statSemesterAvg"),
  statCycleAvg: getEl<HTMLDivElement>("statCycleAvg"),
  coursesContainer: getEl<HTMLDivElement>("coursesContainer"),
  cycleContainer: getEl<HTMLDivElement>("cycleContainer"),
  cycleAddForm: getEl<HTMLFormElement>("cycleAddForm"),
  cycleNameInput: getEl<HTMLInputElement>("cycleNameInput"),
  cycleGradeInput: getEl<HTMLInputElement>("cycleGradeInput"),
  cycleHoursInput: getEl<HTMLInputElement>("cycleHoursInput"),
  cycleTermInput: getEl<HTMLInputElement>("cycleTermInput"),
  exportCycleBtn: getEl<HTMLButtonElement>("exportCycleBtn"),
  importCycleBtn: getEl<HTMLButtonElement>("importCycleBtn"),
  importCycleInput: getEl<HTMLInputElement>("importCycleInput"),
  todoContainer: getEl<HTMLDivElement>("todoContainer"),
  newsContainer: getEl<HTMLDivElement>("newsContainer"),
  expedientContainer: getEl<HTMLDivElement>("expedientContainer"),
  selectorSection: getEl<HTMLDivElement>("selectorSection"),
  coursesCheckList: getEl<HTMLDivElement>("coursesCheckList"),
  forumsCheckList: getEl<HTMLDivElement>("forumsCheckList"),
  selectAllCourses: getEl<HTMLInputElement>("selectAllCourses"),
  selectAllForums: getEl<HTMLInputElement>("selectAllForums"),
  applySelectionBtn: getEl<HTMLButtonElement>("applySelectionBtn"),
  filterInput: getEl<HTMLInputElement>("filterInput"),
  onlyGradedCheck: getEl<HTMLInputElement>("onlyGradedCheck"),
  expandAllBtn: getEl<HTMLButtonElement>("expandAllBtn"),
  collapseAllBtn: getEl<HTMLButtonElement>("collapseAllBtn"),
  expandNewsBtn: getEl<HTMLButtonElement>("expandNewsBtn"),
  collapseNewsBtn: getEl<HTMLButtonElement>("collapseNewsBtn"),
  saveExpedientBtn: getEl<HTMLButtonElement>("saveExpedientBtn"),
  exportJsonBtn: getEl<HTMLButtonElement>("exportJsonBtn"),
  exportTodoBtn: getEl<HTMLButtonElement>("exportTodoBtn"),
  printPdfBtn: getEl<HTMLButtonElement>("printPdfBtn"),
  clearExpedientBtn: getEl<HTMLButtonElement>("clearExpedientBtn"),
};

const store = createStore();
let autoTimer: ReturnType<typeof setInterval> | null = null;

function showStatus(message: string, type: StatusType = "info"): void {
  store.setState({ status: message ? { message, type } : null });
}

function applyTheme(theme: "light" | "dark"): void {
  document.documentElement.setAttribute("data-theme", theme);
  dom.themeBtn.textContent = theme === "dark" ? "☀️" : "🌙";
  dom.brandLogo.src = theme === "dark" ? logoDarkUrl : logoLightUrl;
}

function applyLanguage(): void {
  const { lang } = store.getState();
  document.documentElement.lang = lang;
  document.title = translate(lang, "title");
  dom.langBtn.textContent = lang === "ca" ? "ES" : "CA";

  for (const el of document.querySelectorAll<HTMLElement>("[data-i18n]")) {
    const key = el.dataset.i18n as TranslationKey | undefined;
    if (!key) continue;
    const val = translate(lang, key);
    if (typeof val === "string") el.textContent = val;
  }

  for (const el of document.querySelectorAll<HTMLElement>("[data-i18n-html]")) {
    const key = el.dataset.i18nHtml as TranslationKey | undefined;
    if (!key) continue;
    const val = translate(lang, key);
    if (typeof val === "string") el.innerHTML = val;
  }

  dom.tokenInput.placeholder = translate(lang, "tokenPh");
  dom.tgBotInput.placeholder = translate(lang, "tgBotPh");
  dom.tgChatInput.placeholder = translate(lang, "tgChatPh");
  dom.filterInput.placeholder = translate(lang, "filterPh");
  dom.cycleNameInput.placeholder = translate(lang, "cycleNamePh");
  dom.cycleGradeInput.placeholder = translate(lang, "cycleGradePh");
  dom.cycleHoursInput.placeholder = translate(lang, "cycleHoursPh");
  dom.cycleTermInput.placeholder = translate(lang, "cycleTermPh");
  renderInfoModalBody(dom.infoModalBody, lang);
  renderInfoModalBody(dom.infoTabBody, lang);
  renderAllPanels();
}

function updateTopStats(): void {
  const state = store.getState();
  const semesterGrades = state.courses
    .map((c) => extractCurrentModuleStatus(c).grade)
    .filter((v): v is number => v !== null);
  const semesterAvg =
    semesterGrades.length > 0
      ? semesterGrades.reduce((a, b) => a + b, 0) / semesterGrades.length
      : null;

  const cycleSummary = computeCycleSummary(getClosedModules(), state.courses);

  dom.statSemesterAvg.textContent =
    semesterAvg !== null ? semesterAvg.toFixed(2).replace(".", ",") : "—";
  dom.statCycleAvg.textContent =
    cycleSummary.simpleAvg !== null ? cycleSummary.simpleAvg.toFixed(2).replace(".", ",") : "—";
}

function renderAllPanels(): void {
  const state = store.getState();
  if (state.courses.length > 0) {
    renderCourses(dom.coursesContainer, state.courses, {
      query: dom.filterInput.value,
      onlyGraded: dom.onlyGradedCheck.checked,
      lang: state.lang,
    });
  }
  renderCycleRecord(
    dom.cycleContainer,
    getClosedModules(),
    state.courses,
    state.lang,
    (id) => {
      deleteClosedModule(id);
      renderAllPanels();
    }
  );
  renderTodo(dom.todoContainer, state.todos, state.lang);
  renderNews(dom.newsContainer, state.news, state.lang);
  renderExpedient(
    dom.expedientContainer,
    getExpedientSnapshots(),
    state.lang,
    (id) => {
      deleteExpedientSnapshot(id);
      renderAllPanels();
    }
  );
  updateTopStats();
}

store.subscribe((state) => {
  dom.settingsModal.classList.toggle("open", state.settingsOpen);
  dom.settingsToggleBtn.classList.toggle("active", state.settingsOpen);

  if (state.status) {
    dom.statusBar.textContent = state.status.message;
    dom.statusBar.className = `status-bar show ${state.status.type}`;
  } else {
    dom.statusBar.className = "status-bar";
  }

  dom.statsSection.style.display = state.hasWorkspaceData ? "grid" : "none";
  dom.workspaceCard.style.display = state.hasWorkspaceData ? "block" : "none";

  updateTopStats();
  applyTheme(state.theme);
});

async function handleDiscoverCatalog(): Promise<boolean> {
  const { lang } = store.getState();
  const token = dom.tokenInput.value.trim();
  if (!token) {
    store.setState({ settingsOpen: true });
    showStatus(translate(lang, "errNoToken"), "error");
    return false;
  }

  if (dom.rememberCheck.checked) storageService.setString(STORAGE_KEYS.TOKEN, token);
  else storageService.remove(STORAGE_KEYS.TOKEN);

  dom.checkBtn.disabled = true;
  dom.refreshTopBtn.disabled = true;
  showStatus(translate(lang, "connecting"), "info");

  try {
    const { userInfo, courses, forums } = await discoverCatalog(token);
    store.setState({
      userInfo,
      discoveredCourses: courses,
      discoveredForums: forums,
      status: null,
    });
    renderSelectorLists({
      courses,
      forums,
      coursesCheckList: dom.coursesCheckList,
      forumsCheckList: dom.forumsCheckList,
      selectAllCourses: dom.selectAllCourses,
      selectAllForums: dom.selectAllForums,
      selectorSection: dom.selectorSection,
    });
    return true;
  } catch (err) {
    store.setState({ settingsOpen: true });
    const message = err instanceof Error ? err.message : String(err);
    showStatus(`Error: ${message}`, "error");
    return false;
  } finally {
    dom.checkBtn.disabled = false;
    dom.refreshTopBtn.disabled = false;
  }
}

async function handleCheckGrades(fromPopupApply = false): Promise<void> {
  const { lang } = store.getState();
  const token = dom.tokenInput.value.trim();
  if (!token) {
    store.setState({ settingsOpen: true });
    showStatus(translate(lang, "errNoToken"), "error");
    return;
  }

  if (store.getState().discoveredCourses.length === 0) {
    const ok = await handleDiscoverCatalog();
    if (!ok) return;
  }

  const { discoveredCourses, discoveredForums, userInfo } = store.getState();

  const selectedCourseIds = fromPopupApply
    ? new Set(
        [...document.querySelectorAll<HTMLInputElement>(".course-chk:checked")].map((b) =>
          String(b.value)
        )
      )
    : storageService.getSavedSet(STORAGE_KEYS.SEL_COURSES) ||
      new Set(discoveredCourses.map((c) => String(c.id)));

  const selectedForumIds = fromPopupApply
    ? new Set(
        [...document.querySelectorAll<HTMLInputElement>(".forum-chk:checked")].map((b) =>
          String(b.value)
        )
      )
    : storageService.getSavedSet(STORAGE_KEYS.SEL_FORUMS) ||
      new Set(discoveredForums.map((f) => String(f.id)));

  if (selectedCourseIds.size === 0 && selectedForumIds.size === 0) {
    showStatus(translate(lang, "errNoSelection"), "error");
    return;
  }

  storageService.saveSet(STORAGE_KEYS.SEL_COURSES, selectedCourseIds);
  storageService.saveSet(STORAGE_KEYS.SEL_FORUMS, selectedForumIds);

  const activeCourses = discoveredCourses.filter((c) => selectedCourseIds.has(String(c.id)));
  const activeForums = discoveredForums.filter((f) => selectedForumIds.has(String(f.id)));

  dom.applySelectionBtn.disabled = true;
  dom.refreshTopBtn.disabled = true;
  showStatus(translate(lang, "connecting"), "info");

  try {
    const previousCache = storageService.getJson<GradeCache>(STORAGE_KEYS.CACHE, {});
    const result = await syncCampusData({
      token,
      userid: userInfo!.userid,
      allCourses: discoveredCourses,
      activeCourses,
      activeForums,
      selectedCourseIds,
      previousCache,
      importantLabel: translate(lang, "importantNotices"),
    });

    storageService.setJson(STORAGE_KEYS.CACHE, result.nextCache);

    store.setState({
      courses: result.courses,
      todos: result.todos,
      news: result.news,
      directGradedCount: result.directGradedCount,
      newCount: result.newCount,
      hasWorkspaceData: true,
      settingsOpen: false,
    });

    renderAllPanels();

    const nowStr = new Date().toLocaleTimeString(lang === "ca" ? "ca-ES" : "es-ES", {
      hour: "2-digit",
      minute: "2-digit",
    });

    const tgBot = dom.tgBotInput.value.trim();
    const tgChat = dom.tgChatInput.value.trim();
    const tgReady = Boolean(tgBot && tgChat);

    if (result.newCount > 0) {
      showStatus(translate(lang, "foundNew")(result.newCount, nowStr), "success");
      if (dom.tgOptGrades.checked) {
        const alertSummary = result.newAlerts.slice(0, 5).join("\n");
        sendBrowserNotification(
          translate(lang, "notifTitle"),
          result.newAlerts.slice(0, 3).join("\n")
        );
        if (tgReady) {
          void sendTelegramMessage(
            tgBot,
            tgChat,
            `🔔 ${translate(lang, "notifTitle")}:\n${alertSummary}`
          ).catch(() => {});
        }
      }
    } else {
      showStatus(translate(lang, "noNew")(nowStr), "info");
    }

    // Avisos / Boletines nuevos
    const currentNewsKeys: string[] = [];
    const newNewsAlerts: string[] = [];
    const prevNewsKeys = storageService.getJson<string[]>(STORAGE_KEYS.NEWS_CACHE, []);
    const hasPrevNews = prevNewsKeys.length > 0;
    const prevNewsSet = new Set(prevNewsKeys);
    for (const grp of result.news) {
      for (const item of grp.items) {
        const key = `${grp.course}::${item.subject}::${item.timeMs}`;
        currentNewsKeys.push(key);
        if (hasPrevNews && !prevNewsSet.has(key)) {
          newNewsAlerts.push(`${grp.course}: ${item.subject}`);
        }
      }
    }
    storageService.setJson(STORAGE_KEYS.NEWS_CACHE, currentNewsKeys.slice(0, 100));
    if (newNewsAlerts.length > 0 && dom.tgOptNews.checked) {
      const newsText = newNewsAlerts.slice(0, 4).join("\n");
      sendBrowserNotification(translate(lang, "tgNewsTitle"), newsText);
      if (tgReady) {
        void sendTelegramMessage(
          tgBot,
          tgChat,
          `📢 ${translate(lang, "tgNewsTitle")}:\n${newsText}`
        ).catch(() => {});
      }
    }

    // Entregas urgentes (< 48h)
    const nowMs = Date.now();
    const maxUrgentMs = 48 * 60 * 60 * 1000;
    const prevNotifiedTodos = new Set(
      storageService.getJson<string[]>(STORAGE_KEYS.TODO_NOTIFIED_CACHE, [])
    );
    const urgentAlerts: string[] = [];
    for (const ev of result.todos) {
      const diff = ev.dueMs - nowMs;
      if (diff >= 0 && diff <= maxUrgentMs) {
        const key = `${ev.id}::${ev.dueDate}`;
        if (!prevNotifiedTodos.has(key)) {
          prevNotifiedTodos.add(key);
          const hours = Math.max(1, Math.round(diff / (60 * 60 * 1000)));
          urgentAlerts.push(`${ev.course} - ${ev.title} (${hours}h)`);
        }
      }
    }
    storageService.setJson(STORAGE_KEYS.TODO_NOTIFIED_CACHE, [...prevNotifiedTodos].slice(-100));
    if (urgentAlerts.length > 0 && dom.tgOptTodo.checked) {
      const todoText = urgentAlerts.slice(0, 4).join("\n");
      sendBrowserNotification(translate(lang, "tgTodoTitle"), todoText);
      if (tgReady) {
        void sendTelegramMessage(
          tgBot,
          tgChat,
          `⏰ ${translate(lang, "tgTodoTitle")}:\n${todoText}`
        ).catch(() => {});
      }
    }
  } catch (err) {
    store.setState({ settingsOpen: true });
    const message = err instanceof Error ? err.message : String(err);
    showStatus(`Error: ${message}`, "error");
  } finally {
    dom.applySelectionBtn.disabled = false;
    dom.refreshTopBtn.disabled = false;
  }
}

function setupEventListeners(): void {
  dom.settingsToggleBtn.addEventListener("click", async () => {
    const opening = !store.getState().settingsOpen;
    store.setState({ settingsOpen: opening });
    if (
      opening &&
      dom.tokenInput.value.trim() &&
      store.getState().discoveredCourses.length === 0
    ) {
      await handleDiscoverCatalog();
    }
  });

  dom.closeSettingsBtn.addEventListener("click", () => store.setState({ settingsOpen: false }));
  dom.settingsModal.addEventListener("click", (e) => {
    if (e.target === dom.settingsModal) store.setState({ settingsOpen: false });
  });

  const setInfoOpen = (open: boolean) => {
    dom.infoModal.classList.toggle("open", open);
    dom.infoToggleBtn.classList.toggle("active", open);
  };
  dom.infoToggleBtn.addEventListener("click", () => {
    setInfoOpen(!dom.infoModal.classList.contains("open"));
  });
  dom.closeInfoBtn.addEventListener("click", () => setInfoOpen(false));
  dom.infoModal.addEventListener("click", (e) => {
    if (e.target === dom.infoModal) setInfoOpen(false);
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (store.getState().settingsOpen) store.setState({ settingsOpen: false });
      if (dom.infoModal.classList.contains("open")) setInfoOpen(false);
    }
  });

  dom.refreshTopBtn.addEventListener("click", () => void handleCheckGrades(false));

  dom.selectAllCourses.addEventListener("change", () => {
    dom.coursesCheckList
      .querySelectorAll<HTMLInputElement>(".course-chk")
      .forEach((b) => (b.checked = dom.selectAllCourses.checked));
  });
  dom.selectAllForums.addEventListener("change", () => {
    dom.forumsCheckList
      .querySelectorAll<HTMLInputElement>(".forum-chk")
      .forEach((b) => (b.checked = dom.selectAllForums.checked));
  });
  dom.applySelectionBtn.addEventListener("click", () => void handleCheckGrades(true));

  document.querySelectorAll<HTMLButtonElement>(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      const tab = btn.dataset.tab as TabId;
      store.setState({ activeTab: tab });
      getEl(`panel-${tab}`).classList.add("active");
    });
  });

  dom.expandAllBtn.addEventListener("click", () => {
    dom.coursesContainer
      .querySelectorAll<HTMLDetailsElement>("details.course-accordion")
      .forEach((d) => (d.open = true));
  });
  dom.collapseAllBtn.addEventListener("click", () => {
    dom.coursesContainer
      .querySelectorAll<HTMLDetailsElement>("details.course-accordion")
      .forEach((d) => (d.open = false));
  });
  dom.expandNewsBtn.addEventListener("click", () => {
    dom.newsContainer
      .querySelectorAll<HTMLDetailsElement>("details.course-accordion")
      .forEach((d) => (d.open = true));
  });
  dom.collapseNewsBtn.addEventListener("click", () => {
    dom.newsContainer
      .querySelectorAll<HTMLDetailsElement>("details.course-accordion")
      .forEach((d) => (d.open = false));
  });

  dom.langBtn.addEventListener("click", () => {
    const nextLang = store.getState().lang === "ca" ? "es" : "ca";
    storageService.setString(STORAGE_KEYS.LANG, nextLang);
    store.setState({ lang: nextLang });
    applyLanguage();
  });

  dom.themeBtn.addEventListener("click", () => {
    const nextTheme = store.getState().theme === "light" ? "dark" : "light";
    storageService.setString(STORAGE_KEYS.THEME, nextTheme);
    store.setState({ theme: nextTheme });
  });

  dom.checkBtn.addEventListener("click", () => void handleDiscoverCatalog());
  dom.filterInput.addEventListener("input", () => {
    const state = store.getState();
    renderCourses(dom.coursesContainer, state.courses, {
      query: dom.filterInput.value,
      onlyGraded: dom.onlyGradedCheck.checked,
      lang: state.lang,
    });
  });
  dom.onlyGradedCheck.addEventListener("change", () => {
    const state = store.getState();
    renderCourses(dom.coursesContainer, state.courses, {
      query: dom.filterInput.value,
      onlyGraded: dom.onlyGradedCheck.checked,
      lang: state.lang,
    });
  });

  dom.saveExpedientBtn.addEventListener("click", () => {
    const state = store.getState();
    if (state.courses.length === 0) return;
    const locale = state.lang === "ca" ? "ca-ES" : "es-ES";
    saveExpedientSnapshot(state.userInfo?.fullname || "IOC", state.courses, locale);
    renderAllPanels();
    showStatus(translate(state.lang, "expSaved"), "success");
  });

  dom.exportJsonBtn.addEventListener("click", () => {
    const state = store.getState();
    if (state.courses.length === 0) return;
    downloadJson(
      {
        exportedAt: new Date().toISOString(),
        student: state.userInfo?.fullname || "IOC",
        courses: state.courses,
      },
      `expedient_ioc_${new Date().toISOString().slice(0, 10)}.json`
    );
  });

  dom.exportTodoBtn.addEventListener("click", () => {
    const tasks = store.getState().todos.map((ev) => ({
      id: `ioc_${ev.id}`,
      course: ev.course,
      task: ev.title,
      date: ev.dueDate,
      done: false,
    }));
    downloadJson(tasks, `ioc_todo_micampus_${new Date().toISOString().slice(0, 10)}.json`);
  });

  dom.printPdfBtn.addEventListener("click", () => window.print());

  dom.clearExpedientBtn.addEventListener("click", () => {
    clearExpedientSnapshots();
    renderAllPanels();
    showStatus(translate(store.getState().lang, "expCleared"), "info");
  });

  dom.cycleAddForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = dom.cycleNameInput.value.trim();
    const grade = parseFloat(dom.cycleGradeInput.value.replace(",", "."));
    if (!name || Number.isNaN(grade)) return;
    const hoursRaw = parseInt(dom.cycleHoursInput.value, 10);
    const hours = !Number.isNaN(hoursRaw) && hoursRaw > 0 ? hoursRaw : undefined;
    const term = dom.cycleTermInput.value.trim() || undefined;
    addClosedModule({
      name,
      grade: Math.max(0, Math.min(10, grade)),
      hours,
      term,
    });
    dom.cycleAddForm.reset();
    renderAllPanels();
  });

  dom.exportCycleBtn.addEventListener("click", () => {
    downloadJson(
      getClosedModules(),
      `expedient_cicle_ioc_${new Date().toISOString().slice(0, 10)}.json`
    );
  });

  dom.importCycleBtn.addEventListener("click", () => dom.importCycleInput.click());
  dom.importCycleInput.addEventListener("change", async () => {
    const file = dom.importCycleInput.files?.[0];
    if (!file) return;
    const { lang } = store.getState();
    try {
      const parsed = JSON.parse(await file.text()) as ClosedModuleEntry[];
      if (!Array.isArray(parsed)) throw new Error("Invalid JSON");
      replaceClosedModules(parsed);
      renderAllPanels();
      showStatus(translate(lang, "cycleImportOk"), "success");
    } catch {
      showStatus(translate(lang, "cycleImportErr"), "error");
    } finally {
      dom.importCycleInput.value = "";
    }
  });

  dom.clearBtn.addEventListener("click", () => {
    storageService.remove(STORAGE_KEYS.TOKEN);
    storageService.remove(STORAGE_KEYS.CACHE);
    storageService.remove(STORAGE_KEYS.SEL_COURSES);
    storageService.remove(STORAGE_KEYS.SEL_FORUMS);
    storageService.remove(STORAGE_KEYS.TELEGRAM_BOT);
    storageService.remove(STORAGE_KEYS.TELEGRAM_CHAT);
    storageService.remove(STORAGE_KEYS.TG_PREFS);
    storageService.remove(STORAGE_KEYS.NEWS_CACHE);
    storageService.remove(STORAGE_KEYS.TODO_NOTIFIED_CACHE);
    dom.tokenInput.value = "";
    dom.tgBotInput.value = "";
    dom.tgChatInput.value = "";
    dom.selectorSection.classList.remove("show");
    store.setState({
      discoveredCourses: [],
      discoveredForums: [],
      userInfo: null,
      courses: [],
      todos: [],
      news: [],
      hasWorkspaceData: false,
      settingsOpen: true,
    });
    showStatus(translate(store.getState().lang, "cleared"), "info");
  });

  dom.notifyPermBtn.addEventListener("click", async () => {
    const { lang } = store.getState();
    const perm = await requestNotificationPermission();
    if (perm === "unsupported") {
      showStatus(translate(lang, "notifUnsupported"), "error");
    } else if (perm === "granted") {
      showStatus(translate(lang, "notifGranted"), "success");
    } else {
      showStatus(translate(lang, "notifDenied"), "info");
    }
  });

  dom.tgBotInput.addEventListener("input", () => {
    const val = dom.tgBotInput.value.trim();
    if (val) storageService.setString(STORAGE_KEYS.TELEGRAM_BOT, val);
    else storageService.remove(STORAGE_KEYS.TELEGRAM_BOT);
  });

  dom.tgChatInput.addEventListener("input", () => {
    const val = dom.tgChatInput.value.trim();
    if (val) storageService.setString(STORAGE_KEYS.TELEGRAM_CHAT, val);
    else storageService.remove(STORAGE_KEYS.TELEGRAM_CHAT);
  });

  const saveTgPrefs = () => {
    storageService.setJson(STORAGE_KEYS.TG_PREFS, {
      grades: dom.tgOptGrades.checked,
      news: dom.tgOptNews.checked,
      todo: dom.tgOptTodo.checked,
    });
  };
  dom.tgOptGrades.addEventListener("change", saveTgPrefs);
  dom.tgOptNews.addEventListener("change", saveTgPrefs);
  dom.tgOptTodo.addEventListener("change", saveTgPrefs);

  dom.tgTestBtn.addEventListener("click", async () => {
    const { lang } = store.getState();
    const bot = dom.tgBotInput.value.trim();
    const chat = dom.tgChatInput.value.trim();
    if (!bot || !chat) {
      showStatus(translate(lang, "tgMissing"), "error");
      return;
    }
    storageService.setString(STORAGE_KEYS.TELEGRAM_BOT, bot);
    storageService.setString(STORAGE_KEYS.TELEGRAM_CHAT, chat);
    dom.tgTestBtn.disabled = true;
    try {
      await sendTelegramMessage(bot, chat, translate(lang, "tgTestMsg"));
      showStatus(translate(lang, "tgTestOk"), "success");
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      showStatus(`Error: ${message}`, "error");
    } finally {
      dom.tgTestBtn.disabled = false;
    }
  });

  dom.autoRefreshCheck.addEventListener("change", () => {
    if (autoTimer) {
      clearInterval(autoTimer);
      autoTimer = null;
    }
    if (dom.autoRefreshCheck.checked) {
      autoTimer = setInterval(() => void handleCheckGrades(false), APP_LIMITS.AUTO_REFRESH_INTERVAL_MS);
      showStatus(translate(store.getState().lang, "autoOn"), "info");
    }
  });
}

function bootstrap(): void {
  applyTheme(store.getState().theme);
  applyLanguage();
  setupEventListeners();

  const savedTgBot = storageService.getString(STORAGE_KEYS.TELEGRAM_BOT);
  const savedTgChat = storageService.getString(STORAGE_KEYS.TELEGRAM_CHAT);
  if (savedTgBot) dom.tgBotInput.value = savedTgBot;
  if (savedTgChat) dom.tgChatInput.value = savedTgChat;

  const savedTgPrefs = storageService.getJson<{ grades?: boolean; news?: boolean; todo?: boolean }>(
    STORAGE_KEYS.TG_PREFS,
    {}
  );
  dom.tgOptGrades.checked = savedTgPrefs.grades ?? true;
  dom.tgOptNews.checked = savedTgPrefs.news ?? true;
  dom.tgOptTodo.checked = savedTgPrefs.todo ?? true;

  const savedToken = storageService.getString(STORAGE_KEYS.TOKEN);
  if (savedToken) {
    dom.tokenInput.value = savedToken;
    store.setState({ settingsOpen: false });
    void handleCheckGrades(false);
  } else {
    store.setState({ settingsOpen: true });
  }

  if (
    "serviceWorker" in navigator &&
    window.location.protocol !== "chrome-extension:"
  ) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
}

bootstrap();
