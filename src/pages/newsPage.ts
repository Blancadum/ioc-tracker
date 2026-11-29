import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/print.css";

import { initAppShell } from "../components/layout";
import { STORAGE_KEYS } from "../config/constants";
import { translate } from "../i18n";
import { getSessionSnapshot, refreshFromCampus } from "../services/sessionCache";
import { storageService } from "../services/storage";
import type { Language, NewsGroup } from "../types/app";
import { renderNews } from "../ui/newsRenderer";

const newsContainer = document.getElementById("newsContainer") as HTMLDivElement;

let currentNews: NewsGroup[] = [];

function render(lang: Language): void {
  renderNews(newsContainer, currentNews, lang);
}

async function sync(): Promise<void> {
  const lang = shell.getLang();
  if (!storageService.getString(STORAGE_KEYS.TOKEN)) {
    shell.setStatus(translate(lang, "errNoToken"), "error");
    return;
  }
  shell.setStatus(translate(lang, "connecting"), "info");
  try {
    const snap = await refreshFromCampus({ lang });
    currentNews = snap.news;
    shell.updateStats(snap.courses);
    render(lang);
    shell.setStatus("", "info");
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
  render(shell.getLang());
} else if (storageService.getString(STORAGE_KEYS.TOKEN)) {
  void sync();
} else {
  render(shell.getLang());
}
