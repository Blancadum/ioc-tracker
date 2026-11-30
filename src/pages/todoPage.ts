import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/print.css";

import { initAppShell } from "../components/layout";
import { translate } from "../i18n";
import { downloadJson } from "../services/export";
import { getActiveMoodleToken, getSessionSnapshot, refreshFromCampus } from "../services/sessionCache";
import type { Language, TodoItem } from "../types/app";
import { renderTodo } from "../ui/todoRenderer";

const todoContainer = document.getElementById("todoContainer") as HTMLDivElement;

let currentTodos: TodoItem[] = [];

function render(lang: Language): void {
  renderTodo(todoContainer, currentTodos, lang);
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
    currentTodos = snap.todos;
    shell.updateStats(snap.courses);
    render(lang);
    const nowStr = new Date().toLocaleTimeString(lang === "ca" ? "ca-ES" : "es-ES", {
      hour: "2-digit",
      minute: "2-digit",
    });
    shell.setStatus(
      snap.newTodoCount > 0 ? translate(lang, "foundNewTodos")(snap.newTodoCount, nowStr) : translate(lang, "noNew")(nowStr),
      snap.newTodoCount > 0 ? "success" : "info"
    );
  } catch (err) {
    shell.setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`, "error");
  }
}

const shell = initAppShell("todo", {
  onRefresh: sync,
  onLangChange: (lang) => render(lang),
});

document.getElementById("exportTodoBtn")?.addEventListener("click", () => {
  const tasks = currentTodos.map((ev) => ({
    id: `ioc_${ev.id}`,
    course: ev.course,
    task: ev.title,
    date: ev.dueDate,
    done: false,
  }));
  downloadJson(tasks, `ioc_todo_micampus_${new Date().toISOString().slice(0, 10)}.json`);
});

const cached = getSessionSnapshot();
if (cached) {
  currentTodos = cached.todos;
  shell.updateStats(cached.courses);
  const lang = shell.getLang();
  render(lang);
  const cachedTime = new Date(cached.updatedAt).toLocaleTimeString(lang === "ca" ? "ca-ES" : "es-ES", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const count = cached.newTodoCount ?? 0;
  shell.setStatus(
    count > 0 ? translate(lang, "foundNewTodos")(count, cachedTime) : translate(lang, "noNew")(cachedTime),
    count > 0 ? "success" : "info"
  );
} else if (getActiveMoodleToken()) {
  void sync();
} else {
  render(shell.getLang());
}
