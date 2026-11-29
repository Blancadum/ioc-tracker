import logoDarkUrl from "../assets/logo.png";
import logoLightUrl from "../assets/logo-light.png";
import { STORAGE_KEYS } from "../config/constants";
import { computeCycleSummary, extractCurrentModuleStatus, getClosedModules } from "../domain/cycleService";
import { translate, type TranslationKey } from "../i18n";
import { storageService } from "../services/storage";
import type { CourseReport, Language, StatusType, TabId, Theme } from "../types/app";

export interface AppShellContext {
  getLang: () => Language;
  setStatus: (msg: string, type?: StatusType) => void;
  updateStats: (courses: CourseReport[]) => void;
  onRefresh: () => Promise<void>;
  onLangChange: (lang: Language) => void;
}

const NAV_ITEMS: Array<{ id: TabId; href: string; i18n: TranslationKey }> = [
  { id: "grades", href: "./index.html", i18n: "tabGrades" },
  { id: "cycle", href: "./cycle.html", i18n: "tabCycle" },
  { id: "todo", href: "./todo.html", i18n: "tabTodo" },
  { id: "news", href: "./news.html", i18n: "tabNews" },
  { id: "expedient", href: "./expedient.html", i18n: "tabExpedient" },
  { id: "info", href: "./info.html", i18n: "tabInfo" },
  { id: "settings", href: "./settings.html", i18n: "tabSettings" },
];

export function initAppShell(activeTab: TabId, options?: {
  onRefresh?: () => Promise<void>;
  onLangChange?: (lang: Language) => void;
}): AppShellContext {
  let currentLang: Language = storageService.getString(STORAGE_KEYS.LANG) === "es" ? "es" : "ca";
  let currentTheme: Theme = storageService.getString(STORAGE_KEYS.THEME) === "dark" ? "dark" : "light";

  const headerEl = document.getElementById("appHeader");
  const navEl = document.getElementById("appNav");
  const statsEl = document.getElementById("statsSection");
  const footerEl = document.getElementById("appFooter");
  const statusEl = document.getElementById("statusBar");

  if (headerEl) {
    headerEl.innerHTML = `
      <div class="header-inner">
        <a class="brand" href="./index.html" style="text-decoration:none;color:inherit;">
          <img id="brandLogo" class="brand-logo" alt="IOC Tracker" />
          <div>
            <h1 data-i18n="title">IOC Tracker</h1>
            <p data-i18n="subtitle"></p>
          </div>
        </a>
        <div class="header-actions">
          <button id="refreshTopBtn" class="header-btn" type="button" title="Actualitzar">↻</button>
          <a class="header-btn ${activeTab === "info" ? "active" : ""}" href="./info.html" title="Informació / Manual">ℹ️</a>
          <a class="header-btn ${activeTab === "settings" ? "active" : ""}" href="./settings.html" title="Configuració">⚙️</a>
          <button id="langBtn" class="header-btn" type="button">ES</button>
          <button id="themeBtn" class="header-btn" type="button">🌙</button>
        </div>
      </div>
    `;
  }

  if (navEl) {
    navEl.className = "tabs";
    navEl.setAttribute("role", "navigation");
    navEl.innerHTML = NAV_ITEMS.map(
      (item) =>
        `<a class="tab-btn ${item.id === activeTab ? "active" : ""}" href="${item.href}" data-i18n="${item.i18n}"></a>`
    ).join("");
  }

  if (statsEl) {
    statsEl.className = "stats";
    statsEl.innerHTML = `
      <div class="stat-box">
        <div class="stat-label" data-i18n="statSemesterAvg"></div>
        <div id="statSemesterAvg" class="stat-val">—</div>
      </div>
      <div class="stat-box">
        <div class="stat-label" data-i18n="statCycleAvg"></div>
        <div id="statCycleAvg" class="stat-val">—</div>
      </div>
    `;
  }

  if (footerEl) {
    footerEl.setAttribute("data-i18n-html", "footer");
  }

  const brandLogo = document.getElementById("brandLogo") as HTMLImageElement | null;
  const themeBtn = document.getElementById("themeBtn") as HTMLButtonElement | null;
  const langBtn = document.getElementById("langBtn") as HTMLButtonElement | null;
  const refreshTopBtn = document.getElementById("refreshTopBtn") as HTMLButtonElement | null;

  function applyTheme(theme: Theme): void {
    document.documentElement.setAttribute("data-theme", theme);
    if (themeBtn) themeBtn.textContent = theme === "dark" ? "☀️" : "🌙";
    if (brandLogo) brandLogo.src = theme === "dark" ? logoDarkUrl : logoLightUrl;
  }

  function applyTranslations(lang: Language): void {
    document.documentElement.lang = lang;
    document.title = translate(lang, "title");
    if (langBtn) langBtn.textContent = lang === "ca" ? "ES" : "CA";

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
  }

  function setStatus(msg: string, type: StatusType = "info"): void {
    if (!statusEl) return;
    if (!msg) {
      statusEl.className = "status-bar";
      statusEl.textContent = "";
      return;
    }
    statusEl.textContent = msg;
    statusEl.className = `status-bar show ${type}`;
  }

  function updateStats(courses: CourseReport[]): void {
    const semEl = document.getElementById("statSemesterAvg");
    const cycEl = document.getElementById("statCycleAvg");
    if (!semEl || !cycEl) return;

    const semesterGrades = courses
      .map((c) => extractCurrentModuleStatus(c).grade)
      .filter((v): v is number => v !== null);
    const semesterAvg =
      semesterGrades.length > 0
        ? semesterGrades.reduce((a, b) => a + b, 0) / semesterGrades.length
        : null;
    const cycleSummary = computeCycleSummary(getClosedModules(), courses);

    semEl.textContent = semesterAvg !== null ? semesterAvg.toFixed(2).replace(".", ",") : "—";
    cycEl.textContent =
      cycleSummary.simpleAvg !== null ? cycleSummary.simpleAvg.toFixed(2).replace(".", ",") : "—";
  }

  themeBtn?.addEventListener("click", () => {
    currentTheme = currentTheme === "light" ? "dark" : "light";
    storageService.setString(STORAGE_KEYS.THEME, currentTheme);
    applyTheme(currentTheme);
  });

  langBtn?.addEventListener("click", () => {
    currentLang = currentLang === "ca" ? "es" : "ca";
    storageService.setString(STORAGE_KEYS.LANG, currentLang);
    applyTranslations(currentLang);
    options?.onLangChange?.(currentLang);
  });

  refreshTopBtn?.addEventListener("click", async () => {
    if (!options?.onRefresh) return;
    refreshTopBtn.disabled = true;
    try {
      await options.onRefresh();
    } finally {
      refreshTopBtn.disabled = false;
    }
  });

  if (
    "serviceWorker" in navigator &&
    window.location.protocol !== "chrome-extension:"
  ) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  applyTheme(currentTheme);
  applyTranslations(currentLang);

  return {
    getLang: () => currentLang,
    setStatus,
    updateStats,
    onRefresh: async () => {
      if (options?.onRefresh) await options.onRefresh();
    },
    onLangChange: (lang) => options?.onLangChange?.(lang),
  };
}
