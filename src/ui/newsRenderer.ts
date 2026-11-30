import { escapeHtml, formatMessageWithLinks, getNewsItemAnchor } from "../domain/htmlUtils";
import { translate } from "../i18n";
import type { Language, NewsGroup } from "../types/app";

export function renderNews(container: HTMLElement, groups: NewsGroup[], lang: Language): void {
  container.innerHTML = "";
  if (groups.length === 0) {
    container.innerHTML = `<p style="color: var(--muted);">${escapeHtml(translate(lang, "noNews"))}</p>`;
    return;
  }

  const locale = lang === "ca" ? "ca-ES" : "es-ES";

  groups.forEach((group) => {
    const det = document.createElement("details");
    det.className = "course-accordion";

    const summary = document.createElement("summary");
    summary.innerHTML = `
      <span class="summary-left">
        <span class="chevron">&#9654;</span>
        <span>${escapeHtml(group.course)}</span>
      </span>
      <span class="summary-meta">${escapeHtml(translate(lang, "newsCount")(group.items.length))}</span>
    `;
    det.appendChild(summary);

    const body = document.createElement("div");
    body.style.padding = "0.85rem 1.15rem";
    body.style.display = "grid";
    body.style.gap = "0.75rem";

    for (const n of group.items) {
      const dateStr = n.timeMs
        ? new Date(n.timeMs).toLocaleString(locale, {
            day: "2-digit",
            month: "short",
            hour: "2-digit",
            minute: "2-digit",
          })
        : "";
      const post = document.createElement("details");
      post.id = getNewsItemAnchor(n.courseId, n.subject, n.timeMs);
      post.className = "exp-item";
      post.style.marginBottom = "0";
      post.innerHTML = `
        <summary>
          <span>${escapeHtml(n.subject)}</span>
          <span style="font-size:0.78rem; color: var(--muted); font-weight:600;">${escapeHtml(dateStr)}</span>
        </summary>
        <div style="margin-top:0.6rem; font-size:0.88rem;">
          <div style="color: var(--muted); margin-bottom:0.35rem;">${escapeHtml(n.forum)}${n.author ? ` · ${escapeHtml(n.author)}` : ""}</div>
          <div style="white-space: pre-line;">${formatMessageWithLinks(n.message)}</div>
        </div>
      `;
      body.appendChild(post);
    }

    det.appendChild(body);
    container.appendChild(det);
  });
}
