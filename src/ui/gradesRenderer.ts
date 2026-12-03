import {
  computeDirectNumericStats,
  groupDirectActivities,
  groupRaItems,
} from "../domain/gradeParser";
import { escapeHtml } from "../domain/htmlUtils";
import { translate } from "../i18n";
import type { CourseReport, DirectNumericStats, GradeEntry, Language } from "../types/app";

function renderDirectColumn(
  items: GradeEntry[],
  hasPendingDirect: boolean,
  directNumericStats: DirectNumericStats | null,
  lang: Language
): string {
  if (items.length === 0) {
    return `<div class="empty-col">${escapeHtml(translate(lang, "noDirect"))}</div>`;
  }

  const groups = groupDirectActivities(items);
  const newTag = translate(lang, "newTag");

  const rows = groups
    .map((g) => {
      const pillsHtml = g.subs
        .map((it) => {
          const hasGrade = it.grade !== "-" && it.grade !== "";
          const pillClass = it.isNew
            ? "grade-pill new-grade"
            : hasGrade
              ? "grade-pill has-grade"
              : "grade-pill";
          const shortTag =
            g.subs.length > 1
              ? it.name.split(":")[0].replace(/Qüestionari/i, "Test").trim() + ": "
              : "";
          return `<span class="${pillClass}" title="${escapeHtml(it.name)}">${escapeHtml(shortTag + it.grade)}</span>${
            it.isNew ? `<span class="badge-new">${newTag}</span>` : ""
          }`;
        })
        .join("");

      const label = g.subs.length > 1 ? g.key : g.subs[0].name;
      const feedbacks = g.subs
        .map((s) => (s.feedback ? (g.subs.length > 1 ? `${s.name.split(":")[0].trim()}: ${s.feedback}` : s.feedback) : ""))
        .filter(Boolean);
      const fbHtml =
        feedbacks.length > 0
          ? `<div style="margin-top:0.28rem;font-size:0.8rem;color:var(--muted);white-space:pre-line;">💬 ${escapeHtml(feedbacks.join("\n"))}</div>`
          : "";
      return `
        <tr>
          <td><strong>${escapeHtml(label)}</strong>${fbHtml}</td>
          <td><div class="sub-pills">${pillsHtml}</div></td>
        </tr>
      `;
    })
    .join("");

  const avgValue =
    directNumericStats && directNumericStats.count > 0
      ? `${hasPendingDirect ? "~ " : ""}${directNumericStats.avg.toFixed(2).replace(".", ",")}`
      : "-";
  const avgLabel =
    directNumericStats && directNumericStats.count > 0
      ? translate(lang, "provisionalAvg")(directNumericStats.count, directNumericStats.total)
      : translate(lang, "provisionalAvgEmpty");

  return `
    <table><tbody>${rows}</tbody></table>
    <div class="col-footer">
      <span>${escapeHtml(avgLabel)}</span>
      <span class="grade-pill has-grade">${escapeHtml(avgValue)}</span>
    </div>
  `;
}

function renderRaColumn(items: GradeEntry[], lang: Language): string {
  const visible = items.filter((it) => {
    const isRaPaf = /^RA\s*0*\d+.*PAF/i.test(it.name);
    return !(isRaPaf && (it.grade === "-" || it.grade === ""));
  });

  if (visible.length === 0) {
    return `<div class="empty-col">${escapeHtml(translate(lang, "noRa"))}</div>`;
  }

  const { raGroups, others } = groupRaItems(visible);
  const newTag = translate(lang, "newTag");

  let rows = raGroups
    .map((g) => {
      const pills: string[] = [];
      if (g.ac) {
        const has = g.ac.grade !== "-";
        pills.push(
          `<span class="grade-pill ${g.ac.isNew ? "new-grade" : has ? "ra-grade" : ""}">AC: ${escapeHtml(g.ac.grade)}</span>`
        );
      }
      if (g.fin) {
        const has = g.fin.grade !== "-";
        pills.push(
          `<span class="grade-pill ${g.fin.isNew ? "new-grade" : has ? "has-grade" : ""}">Final: ${escapeHtml(g.fin.grade)}</span>`
        );
      }
      for (const ex of g.extra) {
        const has = ex.grade !== "-";
        pills.push(
          `<span class="grade-pill ${ex.isNew ? "new-grade" : has ? "ra-grade" : ""}">${escapeHtml(ex.grade)}</span>`
        );
      }
      const anyNew = [g.ac, g.fin, ...g.extra].some((x) => x && x.isNew);
      return `
        <tr>
          <td><strong>${escapeHtml(g.key)}</strong>${anyNew ? `<span class="badge-new">${newTag}</span>` : ""}</td>
          <td><div class="sub-pills">${pills.join("")}</div></td>
        </tr>
      `;
    })
    .join("");

  for (const it of others) {
    const has = it.grade !== "-" && it.grade !== "";
    rows += `
      <tr>
        <td>${escapeHtml(it.name)}${it.isNew ? `<span class="badge-new">${newTag}</span>` : ""}</td>
        <td style="text-align:right;"><span class="grade-pill ${it.isNew ? "new-grade" : has ? "ra-grade" : ""}">${escapeHtml(it.grade)}</span></td>
      </tr>
    `;
  }

  return `<table><tbody>${rows}</tbody></table>`;
}

export function renderCourses(
  container: HTMLElement,
  courses: CourseReport[],
  options: { query: string; onlyGraded: boolean; lang: Language }
): void {
  const q = options.query.trim().toLowerCase();
  const { onlyGraded, lang } = options;
  const newTag = translate(lang, "newTag");
  container.innerHTML = "";

  courses.forEach((course) => {
    const filterFn = (it: GradeEntry) => {
      const hasGrade = it.grade !== "-" && it.grade !== "";
      if (onlyGraded && !hasGrade) return false;
      if (!q) return true;
      return course.name.toLowerCase().includes(q) || it.name.toLowerCase().includes(q);
    };

    const directFiltered = course.directItems.filter(filterFn);
    const raAllFiltered = course.raItems.filter(filterFn);
    const paf1 = course.paf1 || { name: "PAF 1", grade: "-", isNew: false };
    const paf2 = course.paf2 || { name: "PAF 2", grade: "-", isNew: false };
    if (directFiltered.length === 0 && raAllFiltered.length === 0) return;

    const summaryAc =
      raAllFiltered.find((i) => /^(NOTA[_\s-]*AC|RA[_\s-]*AC)$/i.test(i.name)) || null;
    const summaryFinal =
      raAllFiltered.find((i) => /^(NOTA[_\s-]*FINAL|Nota final del mòdul)$/i.test(i.name)) || null;
    const raOnlyFiltered = raAllFiltered.filter((i) => i !== summaryAc && i !== summaryFinal);

    const gradedDirect = directFiltered.filter((i) => i.grade !== "-" && i.grade !== "").length;
    const hasPendingDirect = course.directItems.some((i) => i.grade === "-" || i.grade === "");
    const hasPafSlot = Boolean(course.paf1 || course.paf2);
    const hasPafGrade = [course.paf1, course.paf2].some(
      (p) => p && p.grade !== "-" && p.grade !== ""
    );
    const isFinalProvisional = hasPendingDirect || (hasPafSlot && !hasPafGrade);
    const directNumericStats = computeDirectNumericStats(course.directItems);
    const hasNewInCourse = [...directFiltered, ...raAllFiltered, paf1, paf2].some((i) => i.isNew);

    const det = document.createElement("details");
    det.className = "course-accordion";
    if (q) det.open = true;

    const summary = document.createElement("summary");
    summary.innerHTML = `
      <span class="summary-left">
        <span class="chevron">&#9654;</span>
        <span>${escapeHtml(course.name)}</span>
        ${hasNewInCourse ? `<span class="badge-new">${newTag}</span>` : ""}
      </span>
      <span class="summary-meta">${escapeHtml(translate(lang, "notesRatio")(gradedDirect, directFiltered.length))}</span>
    `;
    det.appendChild(summary);

    const split = document.createElement("div");
    split.className = "split-grid";
    split.innerHTML = `
      <div class="col-box">
        <div class="col-title">${escapeHtml(translate(lang, "colDirect"))}</div>
        ${renderDirectColumn(directFiltered, hasPendingDirect, directNumericStats, lang)}
      </div>
      <div class="col-box">
        <div class="col-title ra-col">${escapeHtml(translate(lang, "colRa"))}</div>
        ${renderRaColumn(raOnlyFiltered, lang)}
      </div>
    `;
    det.appendChild(split);

    const pillOf = (item: GradeEntry | null, extraClass = "has-grade") => {
      const val = item ? item.grade : "-";
      const has = val !== "-" && val !== "";
      const nw = item && item.isNew ? `<span class="badge-new">${newTag}</span>` : "";
      return `<span class="grade-pill ${item?.isNew ? "new-grade" : has ? extraClass : ""}">${escapeHtml(val)}</span>${nw}`;
    };

    const provBadgeHtml = `<span class="badge-new" style="background:var(--pill-bg);color:var(--muted);border-color:var(--border);">${escapeHtml(translate(lang, "provisionalTag"))}</span>`;

    const provisionalAvgStr =
      directNumericStats && directNumericStats.count > 0
        ? `~ ${directNumericStats.avg.toFixed(2).replace(".", ",")}`
        : null;

    const displayedAc: GradeEntry | null =
      hasPendingDirect && provisionalAvgStr
        ? { name: "NOTA_AC", grade: provisionalAvgStr, isNew: summaryAc?.isNew ?? false }
        : summaryAc;

    const displayedFinal: GradeEntry | null = isFinalProvisional
      ? { name: "NOTA_FINAL", grade: "-", isNew: false }
      : summaryFinal;

    const acProvTag = hasPendingDirect && displayedAc && displayedAc.grade !== "-" ? provBadgeHtml : "";
    const finalProvTag =
      isFinalProvisional && displayedFinal && displayedFinal.grade !== "-" ? provBadgeHtml : "";

    const summary3 = document.createElement("div");
    summary3.className = "summary-3col";
    summary3.innerHTML = `
      <div class="summary-card">
        <div class="summary-card-title">${escapeHtml(translate(lang, "finalRaTitle"))} ${acProvTag}</div>
        <div class="summary-card-row"><span>NOTA_AC</span><span>${pillOf(displayedAc, "ra-grade")}</span></div>
      </div>
      <div class="summary-card">
        <div class="summary-card-title">PAF</div>
        <div class="summary-card-row"><span>PAF 1</span><span>${pillOf(paf1)}</span></div>
        <div class="summary-card-row"><span>PAF 2</span><span>${pillOf(paf2)}</span></div>
      </div>
      <div class="summary-card">
        <div class="summary-card-title">${escapeHtml(translate(lang, "finalAvgTitle"))} ${finalProvTag}</div>
        <div class="summary-card-row"><span>NOTA_FINAL</span><span>${pillOf(displayedFinal, "has-grade")}</span></div>
      </div>
    `;
    det.appendChild(summary3);
    container.appendChild(det);
  });

  if (!container.hasChildNodes()) {
    container.innerHTML = `<p style="color: var(--muted);">${escapeHtml(translate(lang, "noResults"))}</p>`;
  }
}
