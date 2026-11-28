import { escapeHtml } from "../domain/htmlUtils";
import { translate } from "../i18n";
import type { ExpedientSnapshot, Language } from "../types/app";

export function renderExpedient(
  container: HTMLElement,
  list: ExpedientSnapshot[],
  lang: Language,
  onDelete: (id: number) => void
): void {
  container.innerHTML = "";
  if (list.length === 0) {
    container.innerHTML = `<p style="color: var(--muted);">${escapeHtml(translate(lang, "noExpedient"))}</p>`;
    return;
  }

  list.forEach((snap, idx) => {
    const det = document.createElement("details");
    det.className = "exp-item";
    if (idx === 0) det.open = true;

    const summary = document.createElement("summary");
    summary.innerHTML = `
      <span>${escapeHtml(snap.date)} · ${escapeHtml(snap.student)} (${snap.courses.length} ${translate(lang, "expCourses")}, ${snap.gradedCount} ${translate(lang, "expGraded")})</span>
    `;

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn-danger";
    delBtn.style.padding = "0.24rem 0.6rem";
    delBtn.style.fontSize = "0.76rem";
    delBtn.textContent = translate(lang, "expDeleteOne");
    delBtn.addEventListener("click", (e) => {
      e.preventDefault();
      onDelete(snap.id);
    });
    summary.appendChild(delBtn);
    det.appendChild(summary);

    const wrap = document.createElement("div");
    wrap.style.marginTop = "0.85rem";
    for (const c of snap.courses) {
      const allGraded = [...(c.directItems || []), ...(c.raItems || [])].filter(
        (i) => i.grade !== "-" && i.grade !== ""
      );
      if (allGraded.length === 0) continue;
      const p = document.createElement("div");
      p.style.marginBottom = "0.55rem";
      p.innerHTML =
        `<strong>${escapeHtml(c.name)}</strong>: ` +
        allGraded.map((i) => `${escapeHtml(i.name)} (<strong>${escapeHtml(i.grade)}</strong>)`).join(" · ");
      wrap.appendChild(p);
    }
    det.appendChild(wrap);
    container.appendChild(det);
  });
}
