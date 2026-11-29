import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/print.css";

import { initAppShell } from "../components/layout";
import {
  clearExpedientSnapshots,
  deleteExpedientSnapshot,
  getExpedientSnapshots,
} from "../domain/expedientService";
import { translate } from "../i18n";
import { downloadJson } from "../services/export";
import { getSessionSnapshot, refreshFromCampus } from "../services/sessionCache";
import type { Language } from "../types/app";
import { renderExpedient } from "../ui/expedientRenderer";

const expedientContainer = document.getElementById("expedientContainer") as HTMLDivElement;

function render(lang: Language): void {
  renderExpedient(expedientContainer, getExpedientSnapshots(), lang, (id) => {
    deleteExpedientSnapshot(id);
    render(shell.getLang());
  });
}

const shell = initAppShell("expedient", {
  onRefresh: async () => {
    const snap = await refreshFromCampus({ lang: shell.getLang() });
    shell.updateStats(snap.courses);
  },
  onLangChange: (lang) => render(lang),
});

document.getElementById("exportJsonBtn")?.addEventListener("click", () => {
  const cached = getSessionSnapshot();
  if (!cached || cached.courses.length === 0) return;
  downloadJson(
    {
      exportedAt: new Date().toISOString(),
      student: cached.userInfo?.fullname || "IOC",
      courses: cached.courses,
    },
    `expedient_ioc_${new Date().toISOString().slice(0, 10)}.json`
  );
});

document.getElementById("clearExpedientBtn")?.addEventListener("click", () => {
  clearExpedientSnapshots();
  render(shell.getLang());
  shell.setStatus(translate(shell.getLang(), "expCleared"), "info");
});

const cached = getSessionSnapshot();
if (cached) shell.updateStats(cached.courses);
render(shell.getLang());
