import { computeCycleSummary } from "../domain/fpService";
import { escapeHtml } from "../domain/htmlUtils";
import { translate } from "../i18n";
import type { ClosedModuleEntry, CourseReport, Language } from "../types/app";

function formatGrade(val: number | null): string {
  return val === null ? "-" : val.toFixed(2).replace(".", ",");
}

export function renderCycleRecord(
  container: HTMLElement,
  closedModules: ClosedModuleEntry[],
  currentCourses: CourseReport[],
  lang: Language,
  onDeleteClosed: (id: string) => void
): void {
  const summary = computeCycleSummary(closedModules, currentCourses);
  const provBadge =
    summary.simpleAvg !== null && summary.hasProvisional
      ? `<span class="badge-new" style="background:var(--pill-bg);color:var(--muted);border-color:var(--border);">${escapeHtml(translate(lang, "provisionalTag"))}</span>`
      : "";

  const closedRows =
    summary.closedModules.length === 0
      ? `<div class="empty-col">${escapeHtml(translate(lang, "cycleNoClosed"))}</div>`
      : `<table>
          <thead>
            <tr>
              <th>${escapeHtml(translate(lang, "cycleColModule"))}</th>
              <th>${escapeHtml(translate(lang, "cycleColTerm"))}</th>
              <th>${escapeHtml(translate(lang, "cycleColHours"))}</th>
              <th style="text-align:right;">${escapeHtml(translate(lang, "cycleColGrade"))}</th>
              <th style="width:1%;"></th>
            </tr>
          </thead>
          <tbody>
            ${summary.closedModules
              .map(
                (m) => `
                <tr>
                  <td><strong>${escapeHtml(m.name)}</strong></td>
                  <td style="color:var(--muted);">${escapeHtml(m.term || "—")}</td>
                  <td style="color:var(--muted);">${m.hours ? `${m.hours} h` : "—"}</td>
                  <td style="text-align:right;"><span class="grade-pill has-grade">${escapeHtml(formatGrade(m.grade))}</span></td>
                  <td style="text-align:right;">
                    <button type="button" class="btn-danger cycle-del-btn" data-id="${escapeHtml(m.id)}" style="padding:0.24rem 0.6rem;font-size:0.76rem;">
                      ${escapeHtml(translate(lang, "expDeleteOne"))}
                    </button>
                  </td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>`;

  const currentRows =
    summary.currentModules.length === 0
      ? `<div class="empty-col">${escapeHtml(translate(lang, "cycleNoCurrent"))}</div>`
      : `<table>
          <thead>
            <tr>
              <th>${escapeHtml(translate(lang, "cycleColModule"))}</th>
              <th>${escapeHtml(translate(lang, "cycleColNewGrade"))}</th>
              <th>${escapeHtml(translate(lang, "cycleColSource"))}</th>
              <th style="text-align:right;">${escapeHtml(translate(lang, "cycleColGrade"))}</th>
            </tr>
          </thead>
          <tbody>
            ${summary.currentModules
              .map((m) => {
                const sourceLabel =
                  m.source === "final"
                    ? translate(lang, "cycleSourceFinal")
                    : m.source === "provisional"
                      ? translate(lang, "cycleSourceProvisional")
                      : translate(lang, "cycleSourcePending");
                const pillClass =
                  m.source === "final"
                    ? "grade-pill has-grade"
                    : m.source === "provisional"
                      ? "grade-pill ra-grade"
                      : "grade-pill";
                const newGradeHtml =
                  m.newGrades && m.newGrades.length > 0
                    ? `<div style="display:flex;flex-wrap:wrap;gap:0.3rem;">${m.newGrades
                        .map(
                          (g) =>
                            `<span class="grade-pill new-grade" style="font-size:0.78rem;">★ ${escapeHtml(g.name)}: ${escapeHtml(g.grade)}</span>`
                        )
                        .join("")}</div>`
                    : `<span style="color:var(--muted);">—</span>`;
                return `
                  <tr>
                    <td><strong>${escapeHtml(m.name)}</strong></td>
                    <td>${newGradeHtml}</td>
                    <td><span class="grade-pill ${m.source === "provisional" ? "ra-grade" : ""}">${escapeHtml(sourceLabel)}</span></td>
                    <td style="text-align:right;"><span class="${pillClass}">${escapeHtml(formatGrade(m.grade))}</span></td>
                  </tr>`;
              })
              .join("")}
          </tbody>
        </table>`;

  container.innerHTML = `
    <div class="cycle-kpis">
      <div class="summary-card">
        <div class="summary-card-title">${escapeHtml(translate(lang, "cycleAvgLabel"))} ${provBadge}</div>
        <div class="stat-val" style="font-size:1.55rem;">${escapeHtml(formatGrade(summary.simpleAvg))}</div>
      </div>
      <div class="summary-card">
        <div class="summary-card-title">${escapeHtml(translate(lang, "cycleWeightedLabel"))}</div>
        <div class="stat-val" style="font-size:1.55rem;">${escapeHtml(formatGrade(summary.weightedAvg))}</div>
      </div>
      <div class="summary-card">
        <div class="summary-card-title">${escapeHtml(translate(lang, "cycleModulesCount"))}</div>
        <div style="font-weight:700;font-size:1.05rem;color:var(--text);margin-top:0.25rem;">
          ${escapeHtml(translate(lang, "cycleModulesSummary")(summary.closedModules.length, summary.currentModules.length))}
        </div>
      </div>
    </div>

    <div class="col-box" style="margin-bottom:1rem;">
      <div class="col-title">${escapeHtml(translate(lang, "cycleClosedTitle"))}</div>
      ${closedRows}
    </div>

    <div class="col-box">
      <div class="col-title ra-col">${escapeHtml(translate(lang, "cycleCurrentTitle"))}</div>
      ${currentRows}
    </div>
  `;

  container.querySelectorAll<HTMLButtonElement>(".cycle-del-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.id;
      if (id) onDeleteClosed(id);
    });
  });
}
