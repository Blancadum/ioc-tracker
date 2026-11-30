import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/print.css";

import { initAppShell } from "../components/layout";
import { STORAGE_KEYS } from "../config/constants";
import { translate } from "../i18n";
import {
  clearHomeBoard,
  deleteHomeBoardItem,
  generateHomeSummary,
  getSavedHomeBoard,
} from "../services/aiSummary";
import { getActiveMoodleToken, getSessionSnapshot, refreshFromCampus } from "../services/sessionCache";
import { storageService } from "../services/storage";
import type { HomeSummaryBoard, Language } from "../types/app";
import { renderHomeBoard } from "../ui/homeRenderer";

const refreshGradesBtn = document.getElementById("refreshGradesBtn") as HTMLButtonElement;
const refreshForumsBtn = document.getElementById("refreshForumsBtn") as HTMLButtonElement;
const generateAiBtn = document.getElementById("generateAiBtn") as HTMLButtonElement;
const clearBoardBtn = document.getElementById("clearBoardBtn") as HTMLButtonElement;
const homeBoardContainer = document.getElementById("homeBoardContainer") as HTMLDivElement;

let currentBoard: HomeSummaryBoard | null = getSavedHomeBoard();

function render(lang: Language): void {
  renderHomeBoard(homeBoardContainer, currentBoard, lang, (id) => {
    currentBoard = deleteHomeBoardItem(id);
    render(shell.getLang());
  });
}

function setBusy(busy: boolean): void {
  refreshGradesBtn.disabled = busy;
  refreshForumsBtn.disabled = busy;
  generateAiBtn.disabled = busy;
}

async function runGenerateSummary(newsGroups: ReturnType<typeof getSessionSnapshot> extends infer S ? S extends { news: infer N } ? N : never : never, lang: Language): Promise<void> {
  shell.setStatus(translate(lang, "homeGenerating"), "info");
  const apiKey = storageService.getString(STORAGE_KEYS.AI_API_KEY) || "";
  currentBoard = await generateHomeSummary(newsGroups, lang, apiKey);
  render(lang);
}

async function handleRefreshGrades(): Promise<void> {
  const lang = shell.getLang();
  if (!getActiveMoodleToken()) {
    shell.setStatus(translate(lang, "errNoToken"), "error");
    return;
  }
  setBusy(true);
  shell.setStatus(translate(lang, "connecting"), "info");
  try {
    const snap = await refreshFromCampus({ lang });
    shell.updateStats(snap.courses);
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
  } finally {
    setBusy(false);
  }
}

async function handleRefreshForums(forceGenerate: boolean): Promise<void> {
  const lang = shell.getLang();
  if (!getActiveMoodleToken()) {
    shell.setStatus(translate(lang, "errNoToken"), "error");
    return;
  }
  setBusy(true);
  shell.setStatus(translate(lang, "connecting"), "info");
  try {
    const snap = await refreshFromCampus({ lang });
    shell.updateStats(snap.courses);
    if (forceGenerate || !currentBoard || snap.newNewsCount > 0) {
      await runGenerateSummary(snap.news, lang);
    }
    const nowStr = new Date().toLocaleTimeString(lang === "ca" ? "ca-ES" : "es-ES", {
      hour: "2-digit",
      minute: "2-digit",
    });
    shell.setStatus(
      snap.newNewsCount > 0
        ? translate(lang, "foundNewNews")(snap.newNewsCount, nowStr)
        : translate(lang, "noNew")(nowStr),
      snap.newNewsCount > 0 ? "success" : "info"
    );
  } catch (err) {
    shell.setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`, "error");
  } finally {
    setBusy(false);
  }
}

const shell = initAppShell("home", {
  onRefresh: () => handleRefreshForums(false),
  onLangChange: (lang) => render(lang),
});

refreshGradesBtn.addEventListener("click", () => void handleRefreshGrades());
refreshForumsBtn.addEventListener("click", () => void handleRefreshForums(false));
generateAiBtn.addEventListener("click", async () => {
  const lang = shell.getLang();
  const snap = getSessionSnapshot();
  if (snap && snap.news.length > 0) {
    setBusy(true);
    try {
      await runGenerateSummary(snap.news, lang);
      const nowStr = new Date().toLocaleTimeString(lang === "ca" ? "ca-ES" : "es-ES", {
        hour: "2-digit",
        minute: "2-digit",
      });
      shell.setStatus(translate(lang, "noNew")(nowStr), "info");
    } finally {
      setBusy(false);
    }
  } else {
    await handleRefreshForums(true);
  }
});
clearBoardBtn.addEventListener("click", () => {
  clearHomeBoard();
  currentBoard = null;
  render(shell.getLang());
});

const cached = getSessionSnapshot();
if (cached) {
  shell.updateStats(cached.courses);
  render(shell.getLang());
  if (!currentBoard && cached.news.length > 0) {
    void runGenerateSummary(cached.news, shell.getLang()).then(() => {
      shell.setStatus("", "info");
    });
  } else if (!currentBoard && getActiveMoodleToken()) {
    void handleRefreshForums(true);
  }
} else {
  render(shell.getLang());
  if (!currentBoard && getActiveMoodleToken()) {
    void handleRefreshForums(true);
  }
}
