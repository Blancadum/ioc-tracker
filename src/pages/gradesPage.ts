import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/print.css";

import { initAppShell } from "../components/layout";
import { saveExpedientSnapshot } from "../domain/expedientService";
import { translate } from "../i18n";
import { getActiveMoodleToken, getSessionSnapshot, refreshFromCampus } from "../services/sessionCache";
import type { CourseReport, Language } from "../types/app";
import { renderCourses } from "../ui/gradesRenderer";

const filterInput = document.getElementById("filterInput") as HTMLInputElement;
const onlyGradedCheck = document.getElementById("onlyGradedCheck") as HTMLInputElement;
const coursesContainer = document.getElementById("coursesContainer") as HTMLDivElement;
const syncNowBtn = document.getElementById("syncNowBtn") as HTMLButtonElement | null;

let currentCourses: CourseReport[] = [];
let currentStudent = "IOC";

function render(lang: Language, isLoading = false): void {
  filterInput.placeholder = translate(lang, "filterPh");
  if (syncNowBtn) {
    syncNowBtn.textContent = lang === "es" ? "🔄 Sincronizar" : "🔄 Sincronitzar";
    syncNowBtn.disabled = isLoading;
  }
  if (currentCourses.length > 0) {
    renderCourses(coursesContainer, currentCourses, {
      query: filterInput.value,
      onlyGraded: onlyGradedCheck.checked,
      lang,
    });
  } else {
    const msg = isLoading
      ? translate(lang, "connecting")
      : getActiveMoodleToken()
        ? translate(lang, "noResults")
        : translate(lang, "errNoToken");
    coursesContainer.innerHTML = `<p style="color: var(--muted);">${msg}</p>`;
  }
}

async function sync(): Promise<void> {
  const lang = shell.getLang();
  if (!getActiveMoodleToken()) {
    window.location.href = "./settings.html";
    return;
  }
  shell.setStatus(translate(lang, "connecting"), "info");
  render(lang, true);
  try {
    const snap = await refreshFromCampus({ lang });
    currentCourses = snap.courses;
    currentStudent = snap.userInfo?.fullname || "IOC";
    shell.updateStats(currentCourses);
    render(lang, false);
    const nowStr = new Date().toLocaleTimeString(lang === "ca" ? "ca-ES" : "es-ES", {
      hour: "2-digit",
      minute: "2-digit",
    });
    shell.setStatus(
      snap.newCount > 0 ? translate(lang, "foundNew")(snap.newCount, nowStr) : translate(lang, "noNew")(nowStr),
      snap.newCount > 0 ? "success" : "info"
    );
  } catch (err) {
    shell.setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`, "error");
    render(lang, false);
  }
}

const shell = initAppShell("grades", {
  onRefresh: sync,
  onLangChange: (lang) => render(lang),
});

filterInput.addEventListener("input", () => render(shell.getLang()));
onlyGradedCheck.addEventListener("change", () => render(shell.getLang()));

document.getElementById("expandAllBtn")?.addEventListener("click", () => {
  coursesContainer.querySelectorAll<HTMLDetailsElement>("details.course-accordion").forEach((d) => (d.open = true));
});
document.getElementById("collapseAllBtn")?.addEventListener("click", () => {
  coursesContainer.querySelectorAll<HTMLDetailsElement>("details.course-accordion").forEach((d) => (d.open = false));
});
document.getElementById("printPdfBtn")?.addEventListener("click", () => window.print());
document.getElementById("saveExpedientBtn")?.addEventListener("click", () => {
  if (currentCourses.length === 0) return;
  const lang = shell.getLang();
  saveExpedientSnapshot(currentStudent, currentCourses, lang === "ca" ? "ca-ES" : "es-ES");
  shell.setStatus(translate(lang, "expSaved"), "success");
});

syncNowBtn?.addEventListener("click", () => {
  void sync();
});

const cached = getSessionSnapshot();
if (cached) {
  currentCourses = cached.courses;
  currentStudent = cached.userInfo?.fullname || "IOC";
  shell.updateStats(currentCourses);
  const lang = shell.getLang();
  render(lang);
  const cachedTime = new Date(cached.updatedAt).toLocaleTimeString(lang === "ca" ? "ca-ES" : "es-ES", {
    hour: "2-digit",
    minute: "2-digit",
  });
  shell.setStatus(
    cached.newCount > 0 ? translate(lang, "foundNew")(cached.newCount, cachedTime) : translate(lang, "noNew")(cachedTime),
    cached.newCount > 0 ? "success" : "info"
  );
  if (getActiveMoodleToken() && Date.now() - cached.updatedAt > 5 * 60 * 1000) {
    void sync();
  }
} else if (getActiveMoodleToken()) {
  void sync();
}
