import { escapeHtml } from "../domain/htmlUtils";
import { translate } from "../i18n";
import type { Language, TodoItem } from "../types/app";

export function renderTodo(container: HTMLElement, items: TodoItem[], lang: Language): void {
  container.innerHTML = "";
  if (items.length === 0) {
    container.innerHTML = `<p style="color: var(--muted);">${escapeHtml(translate(lang, "noTodo"))}</p>`;
    return;
  }

  const now = Date.now();
  const locale = lang === "ca" ? "ca-ES" : "es-ES";

  for (const ev of items) {
    const diffDays = Math.ceil((ev.dueMs - now) / (1000 * 60 * 60 * 24));
    let pillText = "";
    let pillClass = "due-pill";

    if (diffDays < 0) {
      pillText = translate(lang, "duePast");
      pillClass += " urgent";
    } else if (diffDays === 0) {
      pillText = translate(lang, "dueToday");
      pillClass += " urgent";
    } else if (diffDays === 1) {
      pillText = translate(lang, "dueTomorrow");
      pillClass += " soon";
    } else {
      pillText = translate(lang, "dueInDays")(diffDays);
      if (diffDays <= 4) pillClass += " soon";
    }

    const dateStr = new Date(ev.dueMs).toLocaleString(locale, {
      day: "2-digit",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    });
    const endStr = ev.endMs
      ? ` → ${new Date(ev.endMs).toLocaleString(locale, {
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        })}`
      : "";

    const row = document.createElement("div");
    row.className = "todo-item";
    row.innerHTML = `
      <div>
        <div class="todo-title">${escapeHtml(ev.title)}</div>
        <div class="todo-course">${escapeHtml(ev.course)} · ${escapeHtml(dateStr + endStr)}</div>
      </div>
      <span class="${pillClass}">${escapeHtml(pillText)}</span>
    `;
    container.appendChild(row);
  }
}
