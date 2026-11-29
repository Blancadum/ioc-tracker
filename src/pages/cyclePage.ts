import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/print.css";

import { initAppShell } from "../components/layout";
import { STORAGE_KEYS } from "../config/constants";
import {
  addClosedModule,
  deleteClosedModule,
  getClosedModules,
  replaceClosedModules,
} from "../domain/cycleService";
import { translate } from "../i18n";
import { downloadJson } from "../services/export";
import { getSessionSnapshot, refreshFromCampus } from "../services/sessionCache";
import { storageService } from "../services/storage";
import type { ClosedModuleEntry, CourseReport, Language } from "../types/app";
import { renderCycleRecord } from "../ui/cycleRenderer";

const cycleContainer = document.getElementById("cycleContainer") as HTMLDivElement;
const cycleAddForm = document.getElementById("cycleAddForm") as HTMLFormElement;
const cycleNameInput = document.getElementById("cycleNameInput") as HTMLInputElement;
const cycleGradeInput = document.getElementById("cycleGradeInput") as HTMLInputElement;
const cycleHoursInput = document.getElementById("cycleHoursInput") as HTMLInputElement;
const cycleTermInput = document.getElementById("cycleTermInput") as HTMLInputElement;
const importCycleInput = document.getElementById("importCycleInput") as HTMLInputElement;

let currentCourses: CourseReport[] = getSessionSnapshot()?.courses || [];

function render(lang: Language): void {
  cycleNameInput.placeholder = translate(lang, "cycleNamePh");
  cycleGradeInput.placeholder = translate(lang, "cycleGradePh");
  cycleHoursInput.placeholder = translate(lang, "cycleHoursPh");
  cycleTermInput.placeholder = translate(lang, "cycleTermPh");
  shell.updateStats(currentCourses);
  renderCycleRecord(cycleContainer, getClosedModules(), currentCourses, lang, (id) => {
    deleteClosedModule(id);
    render(shell.getLang());
  });
}

async function sync(): Promise<void> {
  const lang = shell.getLang();
  if (!storageService.getString(STORAGE_KEYS.TOKEN)) return;
  shell.setStatus(translate(lang, "connecting"), "info");
  try {
    const snap = await refreshFromCampus({ lang });
    currentCourses = snap.courses;
    render(lang);
    shell.setStatus("", "info");
  } catch (err) {
    shell.setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`, "error");
  }
}

const shell = initAppShell("cycle", {
  onRefresh: sync,
  onLangChange: (lang) => render(lang),
});

cycleAddForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const name = cycleNameInput.value.trim();
  const grade = parseFloat(cycleGradeInput.value.replace(",", "."));
  if (!name || Number.isNaN(grade)) return;
  const hoursRaw = parseInt(cycleHoursInput.value, 10);
  const hours = !Number.isNaN(hoursRaw) && hoursRaw > 0 ? hoursRaw : undefined;
  const term = cycleTermInput.value.trim() || undefined;
  addClosedModule({ name, grade: Math.max(0, Math.min(10, grade)), hours, term });
  cycleAddForm.reset();
  render(shell.getLang());
});

document.getElementById("exportCycleBtn")?.addEventListener("click", () => {
  downloadJson(getClosedModules(), `expedient_cicle_ioc_${new Date().toISOString().slice(0, 10)}.json`);
});

document.getElementById("importCycleBtn")?.addEventListener("click", () => importCycleInput.click());
importCycleInput.addEventListener("change", async () => {
  const file = importCycleInput.files?.[0];
  if (!file) return;
  const lang = shell.getLang();
  try {
    const parsed = JSON.parse(await file.text()) as ClosedModuleEntry[];
    if (!Array.isArray(parsed)) throw new Error("Invalid JSON");
    replaceClosedModules(parsed);
    render(lang);
    shell.setStatus(translate(lang, "cycleImportOk"), "success");
  } catch {
    shell.setStatus(translate(lang, "cycleImportErr"), "error");
  } finally {
    importCycleInput.value = "";
  }
});

render(shell.getLang());
if (currentCourses.length === 0 && storageService.getString(STORAGE_KEYS.TOKEN)) {
  void sync();
}
