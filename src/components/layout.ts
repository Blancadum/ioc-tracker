import logoDarkUrl from "../assets/logo.png";
import logoLightUrl from "../assets/logo-light.png";
import { STORAGE_KEYS } from "../config/constants";
import { computeCycleSummary, extractCurrentModuleStatus, getClosedModules } from "../domain/fpService";
import { translate, type TranslationKey } from "../i18n";
import { authAccount, fetchAccountMe, forgotPassword, logoutAccount, resetPassword, verifyEmailCode } from "../services/accountClient";
import { clearSessionSnapshot, getActiveMoodleToken, setSessionMoodleToken } from "../services/sessionCache";
import { storageService } from "../services/storage";
import { attachPasswordToggle } from "../ui/passwordToggle";
import type { CourseReport, Language, StatusType, TabId, Theme } from "../types/app";

export interface AppShellContext {
  getLang: () => Language;
  setStatus: (msg: string, type?: StatusType) => void;
  updateStats: (courses: CourseReport[]) => void;
  onRefresh: () => Promise<void>;
  onLangChange: (lang: Language) => void;
}

const NAV_ITEMS: Array<{ id: TabId; href: string; i18n: TranslationKey }> = [
  { id: "home", href: "./index.html", i18n: "tabHome" },
  { id: "grades", href: "./grades.html", i18n: "tabGrades" },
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
          <button id="accountBtn" class="header-btn" type="button" title="Cuenta">👤 Entrar</button>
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
    footerEl.innerHTML = `
      <div data-i18n-html="footer"></div>
      <div style="margin-top:0.45rem;font-size:0.84rem;">
        <a href="./support.html">Asistencia / Soporte</a> · <a href="./privacy.html">Privacidad</a>
      </div>
      <div class="bmc-footer-wrap">
        <a
          class="bmc-btn"
          href="https://www.buymeacoffee.com/blancadumj"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Buy me a coffee"
        >
          <span class="bmc-icon" aria-hidden="true">☕</span>
          <span>Buy me a coffee</span>
        </a>
      </div>
    `;
  }

  const brandLogo = document.getElementById("brandLogo") as HTMLImageElement | null;
  const themeBtn = document.getElementById("themeBtn") as HTMLButtonElement | null;
  const langBtn = document.getElementById("langBtn") as HTMLButtonElement | null;
  const refreshTopBtn = document.getElementById("refreshTopBtn") as HTMLButtonElement | null;
  const accountBtn = document.getElementById("accountBtn") as HTMLButtonElement | null;

  let currentAccountUser: { id: string; username: string } | null = null;

  function ensureAuthDialog(): HTMLDialogElement {
    let dlg = document.getElementById("iocAuthDialog") as HTMLDialogElement | null;
    if (dlg) return dlg;
    dlg = document.createElement("dialog");
    dlg.id = "iocAuthDialog";
    dlg.style.cssText = "border:1px solid var(--border);border-radius:14px;padding:1.25rem;max-width:360px;width:90%;background:var(--card);color:var(--text);box-shadow:0 20px 50px rgba(0,0,0,.3);";
    dlg.innerHTML = `
      <form id="iocAuthForm" method="dialog" style="display:flex;flex-direction:column;gap:.75rem;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong id="iocAuthTitle" style="font-size:1.05rem;">Iniciar sesión / Registro</strong>
          <button type="button" id="iocAuthClose" style="border:1px solid var(--border);background:var(--pill-bg);color:var(--text);border-radius:8px;padding:.2rem .55rem;cursor:pointer;font-weight:700;">✕</button>
        </div>
        <p style="margin:0;font-size:.82rem;color:var(--muted);">Guarda tu token del IOC y bot de Telegram cifrados en tu cuenta para usarlos desde cualquier dispositivo.</p>
        <input id="iocAuthUser" type="text" placeholder="Usuario (ej. blanca)" autocomplete="username" required style="padding:.55rem .7rem;border-radius:8px;border:1px solid var(--border);background:var(--bg);color:var(--text);" />
        <input id="iocAuthPass" type="password" placeholder="Contraseña (mín. 6 caracteres)" autocomplete="current-password" required style="padding:.55rem .7rem;border-radius:8px;border:1px solid var(--border);background:var(--bg);color:var(--text);" />
        <p id="iocAuthErr" style="margin:0;font-size:.82rem;color:#dc2626;display:none;"></p>
        <div style="display:flex;gap:.5rem;">
          <button type="submit" data-mode="login" class="btn-primary" style="flex:1;">Entrar</button>
          <button type="button" id="iocRegisterBtn" class="btn-secondary" style="flex:1;">Crear cuenta</button>
        </div>
      </form>
    `;
    document.body.appendChild(dlg);

    const form = dlg.querySelector("#iocAuthForm") as HTMLFormElement;
    const userIn = dlg.querySelector("#iocAuthUser") as HTMLInputElement;
    const passIn = dlg.querySelector("#iocAuthPass") as HTMLInputElement;
    attachPasswordToggle(passIn);
    const errEl = dlg.querySelector("#iocAuthErr") as HTMLParagraphElement;
    const closeBtn = dlg.querySelector("#iocAuthClose") as HTMLButtonElement;
    const regBtn = dlg.querySelector("#iocRegisterBtn") as HTMLButtonElement;

    closeBtn.addEventListener("click", () => dlg?.close());

    const submitAuth = async (mode: "login" | "register") => {
      errEl.style.display = "none";
      try {
        const res = await authAccount(mode, userIn.value.trim(), passIn.value);
        if (res.profile?.moodleToken) {
          setSessionMoodleToken(res.profile.moodleToken);
        }
        dlg?.close();
        window.location.reload();
      } catch (err) {
        errEl.textContent = err instanceof Error ? err.message : String(err);
        errEl.style.display = "block";
      }
    };

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      void submitAuth("login");
    });
    regBtn.addEventListener("click", () => {
      void submitAuth("register");
    });

    return dlg;
  }

  const mainEl = document.querySelector("main") as HTMLElement | null;
  const isWebApp = typeof window !== "undefined" && (window.location.protocol === "http:" || window.location.protocol === "https:");
  if (mainEl && isWebApp) {
    mainEl.style.display = "none";
  }

  function showAuthGate(): void {
    const existing = document.getElementById("iocAuthGate");
    if (existing) return;
    const gate = document.createElement("section");
    gate.id = "iocAuthGate";
    gate.className = "card";
    gate.style.cssText = "max-width:420px;margin:2rem auto;padding:1.5rem;background:var(--card);color:var(--text);border:1px solid var(--border);border-radius:14px;box-shadow:var(--shadow);";
    gate.innerHTML = `
      <form id="iocGateForm" style="display:flex;flex-direction:column;gap:.8rem;">
        <h2 style="margin:0;font-size:1.2rem;">🔐 Inicia sesión en IOC Tracker</h2>
        <p style="margin:0;font-size:.85rem;color:var(--muted);">Crea tu cuenta o entra para acceder a tus notas y guardar tus tokens de forma segura en el servidor.</p>
        <input id="iocGateUser" name="username" type="text" placeholder="Usuario o correo" autocomplete="username" required style="padding:.6rem .75rem;border-radius:8px;border:1px solid var(--border);background:var(--bg);color:var(--text);" />
        <input id="iocGateEmail" name="email" type="email" placeholder="Correo electrónico (para crear cuenta)" autocomplete="email" style="display:none;padding:.6rem .75rem;border-radius:8px;border:1px solid var(--border);background:var(--bg);color:var(--text);" />
        <input id="iocGatePass" name="password" type="password" placeholder="Contraseña (mín. 6 caracteres)" autocomplete="current-password" required style="padding:.6rem .75rem;border-radius:8px;border:1px solid var(--border);background:var(--bg);color:var(--text);" />
        <input id="iocGateCode" name="otp" type="text" placeholder="Código de 6 dígitos" inputmode="numeric" autocomplete="one-time-code" style="display:none;padding:.6rem .75rem;border-radius:8px;border:1px solid var(--border);background:var(--bg);color:var(--text);" />
        <p id="iocGateMsg" style="margin:0;font-size:.82rem;color:var(--success);display:none;"></p>
        <p id="iocGateErr" style="margin:0;font-size:.82rem;color:var(--danger);display:none;"></p>
        <div id="iocGateMainBtns" style="display:flex;gap:.6rem;">
          <button type="submit" class="btn-primary" style="flex:1;">Entrar</button>
          <button type="button" id="iocGateRegBtn" class="btn-secondary" style="flex:1;">Crear cuenta</button>
        </div>
        <div id="iocGateSubBtns" style="display:none;gap:.6rem;">
          <button type="button" id="iocGateConfirmBtn" class="btn-primary" style="flex:1;">Confirmar</button>
          <button type="button" id="iocGateBackBtn" class="btn-secondary">Volver</button>
        </div>
        <button type="button" id="iocGateForgotBtn" style="background:none;border:none;color:var(--ioc-blue);cursor:pointer;font-size:.82rem;text-align:left;padding:0;">¿Olvidaste tu contraseña?</button>
      </form>
    `;
    mainEl?.parentNode?.insertBefore(gate, mainEl);

    const form = gate.querySelector("#iocGateForm") as HTMLFormElement;
    const userIn = gate.querySelector("#iocGateUser") as HTMLInputElement;
    const emailIn = gate.querySelector("#iocGateEmail") as HTMLInputElement;
    const passIn = gate.querySelector("#iocGatePass") as HTMLInputElement;
    attachPasswordToggle(passIn);
    const codeIn = gate.querySelector("#iocGateCode") as HTMLInputElement;
    const msgEl = gate.querySelector("#iocGateMsg") as HTMLParagraphElement;
    const errEl = gate.querySelector("#iocGateErr") as HTMLParagraphElement;
    const mainBtns = gate.querySelector("#iocGateMainBtns") as HTMLDivElement;
    const subBtns = gate.querySelector("#iocGateSubBtns") as HTMLDivElement;
    const regBtn = gate.querySelector("#iocGateRegBtn") as HTMLButtonElement;
    const confirmBtn = gate.querySelector("#iocGateConfirmBtn") as HTMLButtonElement;
    const backBtn = gate.querySelector("#iocGateBackBtn") as HTMLButtonElement;
    const forgotBtn = gate.querySelector("#iocGateForgotBtn") as HTMLButtonElement;

    let viewMode: "login" | "register" | "verify" | "forgot" | "reset" = "login";
    let pendingEmail = "";

    const setView = (next: typeof viewMode) => {
      viewMode = next;
      errEl.style.display = "none";
      msgEl.style.display = "none";
      userIn.style.display = next === "login" || next === "register" ? "" : "none";
      userIn.required = next === "login" || next === "register";
      emailIn.style.display = next === "register" || next === "forgot" ? "" : "none";
      passIn.style.display = next === "login" || next === "register" || next === "reset" ? "" : "none";
      passIn.autocomplete = next === "register" || next === "reset" ? "new-password" : "current-password";
      passIn.placeholder = next === "reset" ? "Nueva contraseña (mín. 6 caracteres)" : "Contraseña (mín. 6 caracteres)";
      codeIn.style.display = next === "verify" || next === "reset" ? "" : "none";
      if (next === "reset" || next === "verify") {
        codeIn.value = "";
        passIn.value = "";
      }
      mainBtns.style.display = next === "login" || next === "register" ? "flex" : "none";
      subBtns.style.display = next === "verify" || next === "forgot" || next === "reset" ? "flex" : "none";
      forgotBtn.style.display = next === "login" ? "" : "none";
    };

    const showErr = (m: string) => {
      errEl.textContent = m;
      errEl.style.display = "block";
    };
    const showOk = (m: string) => {
      msgEl.textContent = m;
      msgEl.style.display = "block";
    };

    const submitGate = async (mode: "login" | "register") => {
      errEl.style.display = "none";
      if (mode === "register" && emailIn.style.display === "none") {
        setView("register");
        emailIn.focus();
        return;
      }
      try {
        const res = await authAccount(mode, userIn.value.trim(), passIn.value, emailIn.value.trim());
        if (res.requiresVerification && res.email) {
          pendingEmail = res.email;
          setView("verify");
          showOk(res.message || "Revisa tu correo e introduce el código.");
          return;
        }
        if (res.profile?.moodleToken) {
          setSessionMoodleToken(res.profile.moodleToken);
        }
        window.location.reload();
      } catch (err) {
        const anyErr = err as Error & { requiresVerification?: boolean; email?: string };
        if (anyErr.requiresVerification && anyErr.email) {
          pendingEmail = anyErr.email;
          setView("verify");
          showErr(anyErr.message);
          return;
        }
        showErr(err instanceof Error ? err.message : String(err));
      }
    };

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (viewMode === "verify" || viewMode === "forgot" || viewMode === "reset") {
        confirmBtn.click();
        return;
      }
      void submitGate(viewMode === "register" ? "register" : "login");
    });
    regBtn.addEventListener("click", () => {
      void submitGate("register");
    });
    forgotBtn.addEventListener("click", () => {
      setView("forgot");
      emailIn.focus();
    });
    backBtn.addEventListener("click", () => setView("login"));

    confirmBtn.addEventListener("click", async () => {
      errEl.style.display = "none";
      try {
        if (viewMode === "verify") {
          const res = await verifyEmailCode(pendingEmail, codeIn.value.trim());
          if (res.profile?.moodleToken) setSessionMoodleToken(res.profile.moodleToken);
          window.location.reload();
        } else if (viewMode === "forgot") {
          pendingEmail = emailIn.value.trim().toLowerCase();
          const m = await forgotPassword(pendingEmail);
          setView("reset");
          showOk(m);
        } else if (viewMode === "reset") {
          const m = await resetPassword(pendingEmail, codeIn.value.trim(), passIn.value);
          setView("login");
          showOk(m);
        }
      } catch (err) {
        showErr(err instanceof Error ? err.message : String(err));
      }
    });
  }

  void fetchAccountMe().then((me) => {
    if (me.authenticated && me.user) {
      currentAccountUser = me.user;
      if (mainEl) mainEl.style.display = "";
      if (accountBtn) {
        accountBtn.textContent = `👤 @${me.user.username} · Salir`;
        accountBtn.title = "Cerrar sesión";
      }
      if (me.profile?.moodleToken && !getActiveMoodleToken()) {
        setSessionMoodleToken(me.profile.moodleToken);
        if (options?.onRefresh) {
          void options.onRefresh();
        }
      }
    } else {
      currentAccountUser = null;
      if (accountBtn) {
        accountBtn.textContent = "👤 Entrar";
        accountBtn.title = "Iniciar sesión o registrarse";
      }
      if (isWebApp) {
        showAuthGate();
      } else if (mainEl) {
        mainEl.style.display = "";
      }
    }
  });

  accountBtn?.addEventListener("click", async () => {
    if (currentAccountUser) {
      await logoutAccount();
      clearSessionSnapshot();
      window.location.reload();
      return;
    }
    ensureAuthDialog().showModal();
  });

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
