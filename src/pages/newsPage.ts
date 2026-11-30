import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/print.css";

import { initAppShell } from "../components/layout";
import { translate } from "../i18n";
import { getActiveMoodleToken, getSessionSnapshot, refreshFromCampus } from "../services/sessionCache";
import type { Language, NewsGroup } from "../types/app";
import { renderNews } from "../ui/newsRenderer";

const newsContainer = document.getElementById("newsContainer") as HTMLDivElement;

let currentNews: NewsGroup[] = [];

function focusHashTarget(): void {
  const hash = window.location.hash.replace(/^#/, "");
  if (!hash) return;
  const target = document.getElementById(hash);
  if (!target) return;
  const parentAccordion = target.closest<HTMLDetailsElement>("details.course-accordion");
  if (parentAccordion) parentAccordion.open = true;
  if (target instanceof HTMLDetailsElement) target.open = true;
  target.style.outline = "2px solid var(--ioc-blue)";
  target.scrollIntoView({ behavior: "smooth", block: "center" });
}

function render(lang: Language): void {
  renderNews(newsContainer, currentNews, lang);
  focusHashTarget();
}

async function sync(): Promise<void> {
  const lang = shell.getLang();
  if (!getActiveMoodleToken()) {
    shell.setStatus(translate(lang, "errNoToken"), "error");
    return;
  }
  shell.setStatus(translate(lang, "connecting"), "info");
  try {
    const snap = await refreshFromCampus({ lang });
    currentNews = snap.news;
    shell.updateStats(snap.courses);
    render(lang);
    const nowStr = new Date().toLocaleTimeString(lang === "ca" ? "ca-ES" : "es-ES", {
      hour: "2-digit",
      minute: "2-digit",
    });
    shell.setStatus(
      snap.newNewsCount > 0 ? translate(lang, "foundNewNews")(snap.newNewsCount, nowStr) : translate(lang, "noNew")(nowStr),
      snap.newNewsCount > 0 ? "success" : "info"
    );
  } catch (err) {
    shell.setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`, "error");
  }
}

const shell = initAppShell("news", {
  onRefresh: sync,
  onLangChange: (lang) => render(lang),
});

document.getElementById("expandNewsBtn")?.addEventListener("click", () => {
  newsContainer.querySelectorAll<HTMLDetailsElement>("details.course-accordion").forEach((d) => (d.open = true));
});
document.getElementById("collapseNewsBtn")?.addEventListener("click", () => {
  newsContainer.querySelectorAll<HTMLDetailsElement>("details.course-accordion").forEach((d) => (d.open = false));
});

const cached = getSessionSnapshot();
if (cached) {
  currentNews = cached.news;
  shell.updateStats(cached.courses);
  const lang = shell.getLang();
  render(lang);
  const cachedTime = new Date(cached.updatedAt).toLocaleTimeString(lang === "ca" ? "ca-ES" : "es-ES", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const count = cached.newNewsCount ?? 0;
  shell.setStatus(
    count > 0 ? translate(lang, "foundNewNews")(count, cachedTime) : translate(lang, "noNew")(cachedTime),
    count > 0 ? "success" : "info"
  );
} else if (getActiveMoodleToken()) {
  void sync();
} else {
  render(shell.getLang());
}
