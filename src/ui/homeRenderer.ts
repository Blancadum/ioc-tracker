import { escapeHtml } from "../domain/htmlUtils";
import { translate } from "../i18n";
import type { HomeSummaryBoard, Language } from "../types/app";

export function renderHomeBoard(
  container: HTMLElement,
  board: HomeSummaryBoard | null,
  lang: Language,
  onDeleteItem: (id: string) => void
): void {
  if (!board || board.items.length === 0) {
    container.innerHTML = `<div class="home-board-empty">${escapeHtml(translate(lang, "homeBoardEmpty"))}</div>`;
    return;
  }

  const locale = lang === "ca" ? "ca-ES" : "es-ES";
  const timeStr = new Date(board.generatedAt).toLocaleString(locale, {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
  const providerLabel =
    board.provider === "local"
      ? translate(lang, "homeProviderLocal")
      : `${translate(lang, "homeProviderAi")} · ${board.provider === "gemini" ? "Gemini" : "OpenAI"}`;

  const rowsHtml = board.items
    .map(
      (item) => `
      <article class="home-board-row">
        <div class="home-board-content">
          <div class="home-board-meta">
            <span class="grade-pill ra-grade">${escapeHtml(item.course)}</span>
          </div>
          <h3 class="home-board-item-title">${escapeHtml(item.title)}</h3>
          <p class="home-board-item-text">${escapeHtml(item.summary)}</p>
          <a class="home-board-link" href="./news.html#${escapeHtml(item.targetAnchor)}">${escapeHtml(translate(lang, "homeOpenOriginal"))}</a>
        </div>
        <div class="home-board-delete">
          <button type="button" class="btn-danger home-del-btn" data-id="${escapeHtml(item.id)}" title="${escapeHtml(translate(lang, "homeDeleteItem"))}">
            🗑️ ${escapeHtml(translate(lang, "homeDeleteItem"))}
          </button>
        </div>
      </article>`
    )
    .join("");

  container.innerHTML = `
    <div class="home-board">
      <div class="home-board-header">
        <div>
          <strong>📌 ${escapeHtml(translate(lang, "homeBoardTitle"))}</strong>
        </div>
        <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
          <span class="badge-new" style="margin-left:0;background:var(--ioc-blue-soft);color:var(--ioc-blue);border-color:var(--border);">${escapeHtml(providerLabel)}</span>
          <span style="font-size:0.8rem;color:var(--muted);">${escapeHtml(timeStr)}</span>
        </div>
      </div>
      <div class="home-board-list">${rowsHtml}</div>
    </div>
  `;

  container.querySelectorAll<HTMLButtonElement>(".home-del-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.id;
      if (id) onDeleteItem(id);
    });
  });
}
