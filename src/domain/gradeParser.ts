import type {
  CourseReport,
  DirectNumericStats,
  GradeCache,
  GradeEntry,
} from "../types/app";
import type { MoodleCourse, MoodleGradeItem, MoodleGradeReport } from "../types/moodle";
import { cleanMoodleGrade, cleanMoodleText } from "./htmlUtils";

export interface ActivityGroup {
  key: string;
  order: number;
  subs: GradeEntry[];
}

export interface RaGroup {
  key: string;
  ac: GradeEntry | null;
  fin: GradeEntry | null;
  extra: GradeEntry[];
}

export function isPafItem(cleanName: string): boolean {
  if (/^RA\s*0*\d+/i.test(cleanName)) return false;
  return /(?:^|[\s_.-])PAF\s*[12]?\b/i.test(cleanName);
}

export function getPafSlot(cleanName: string): 1 | 2 {
  return /(?:^|[\s_.-])PAF\s*2\b/i.test(cleanName) ? 2 : 1;
}

/**
 * Nomenclatura IOC:
 * - Notes directes (columna esquerra): EAC1, EAF1, Tasca, Qüestionari, Fet/No fet...
 * - Mitjanes i RA (columna dreta): RA01_AC, RA01_FINAL, NOTA_AC, NOTA_FINAL, Mitjana, Total...
 */
export function isRaOrAverageItem(gi: Pick<MoodleGradeItem, "itemtype">, cleanName: string): boolean {
  if (isPafItem(cleanName)) return false;
  if (gi.itemtype === "category" || gi.itemtype === "course") return true;
  return /(?:^|[\s_.-])(RA\s*\d*|RA\s*[-_.]?\s*AC|NOTA[_\s-]*AC|NOTA[_\s-]*FINAL|MITJANA|MEDIA|QUALIFICACI[OÓ][_\s-]*FINAL|TOTAL|AC)(?:$|[\s_.-])/i.test(
    cleanName
  );
}

export function sortRaItems(items: GradeEntry[]): GradeEntry[] {
  return [...items].sort((a, b) => {
    const summaryRe = /^(NOTA[_\s-]*(AC|FINAL)|RA[_\s-]*AC|MITJANA|MEDIA|TOTAL|Nota final)/i;
    const isSummaryA = summaryRe.test(a.name);
    const isSummaryB = summaryRe.test(b.name);
    if (isSummaryA !== isSummaryB) return isSummaryA ? 1 : -1;
    return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" });
  });
}

export function parseNumericGrade(gradeStr: string): number | null {
  const m = String(gradeStr || "").replace(",", ".").match(/-?\d+(?:\.\d+)?/);
  return m ? parseFloat(m[0]) : null;
}

export function extractActivityGroup(name: string): { key: string; order: number } {
  const m = String(name || "").match(/\b(EAC|EAF)\s*0*(\d+)\b/i);
  if (m) {
    const prefix = m[1].toUpperCase();
    const num = parseInt(m[2], 10);
    return { key: `${prefix}${num}`, order: (prefix === "EAC" ? 100 : 200) + num };
  }
  return { key: name, order: 900 };
}

export function groupDirectActivities(items: GradeEntry[]): ActivityGroup[] {
  const groupsMap = new Map<string, ActivityGroup>();
  for (const it of items) {
    const grp = extractActivityGroup(it.name);
    if (!groupsMap.has(grp.key)) {
      groupsMap.set(grp.key, { key: grp.key, order: grp.order, subs: [] });
    }
    groupsMap.get(grp.key)!.subs.push(it);
  }
  return Array.from(groupsMap.values()).sort((a, b) => a.order - b.order);
}

export function groupRaItems(items: GradeEntry[]): { raGroups: RaGroup[]; others: GradeEntry[] } {
  const raMap = new Map<string, RaGroup>();
  const others: GradeEntry[] = [];

  for (const it of items) {
    const m = it.name.match(/^RA\s*0*(\d+)(?:[_\s-]+(AC|FINAL))?/i);
    if (m) {
      const num = m[1].padStart(2, "0");
      const key = `RA${num}`;
      if (!raMap.has(key)) raMap.set(key, { key, ac: null, fin: null, extra: [] });
      const group = raMap.get(key)!;
      const kind = (m[2] || "").toUpperCase();
      if (kind === "AC") group.ac = it;
      else if (kind === "FINAL") group.fin = it;
      else group.extra.push(it);
    } else {
      others.push(it);
    }
  }

  const raGroups = Array.from(raMap.values()).sort((a, b) =>
    a.key.localeCompare(b.key, undefined, { numeric: true })
  );
  return { raGroups, others: sortRaItems(others) };
}

export function computeDirectNumericStats(directItems: GradeEntry[]): DirectNumericStats | null {
  const numericValues = directItems
    .map((i) => parseNumericGrade(i.grade))
    .filter((v): v is number => v !== null);
  if (numericValues.length === 0) return null;

  const numericTotalSlots = directItems.filter(
    (i) => i.grade === "-" || parseNumericGrade(i.grade) !== null
  ).length;

  return {
    count: numericValues.length,
    total: numericTotalSlots,
    avg: numericValues.reduce((a, b) => a + b, 0) / numericValues.length,
  };
}

export interface ParsedReportsResult {
  courses: CourseReport[];
  nextCache: GradeCache;
  directGradedCount: number;
  newCount: number;
  newAlerts: string[];
}

export function parseCourseReports(
  reports: Array<{ course: MoodleCourse; rep: MoodleGradeReport | null }>,
  previousCache: GradeCache
): ParsedReportsResult {
  const isFirstRun = Object.keys(previousCache).length === 0;
  const nextCache: GradeCache = {};
  const courses: CourseReport[] = [];
  let directGradedCount = 0;
  let newCount = 0;
  const newAlerts: string[] = [];

  for (const { course, rep } of reports) {
    if (!rep || !rep.usergrades) continue;
    const cname = course.fullname || course.shortname || `Curs ${course.id}`;
    const directItems: GradeEntry[] = [];
    const raItems: GradeEntry[] = [];
    let paf1: GradeEntry | null = null;
    let paf2: GradeEntry | null = null;

    for (const ug of rep.usergrades) {
      for (const gi of ug.gradeitems || []) {
        let name = cleanMoodleText(gi.itemname);
        if (!name && gi.itemtype === "course") name = "Nota final del mòdul";
        if (!name) continue;

        const grade = cleanMoodleGrade(gi.gradeformatted);
        const feedback = gi.feedback ? cleanMoodleText(gi.feedback, true) : "";
        const key = `${course.id}::${gi.id}`;
        nextCache[key] = grade;

        const hasGrade = grade !== "-";
        const prevGrade = previousCache[key] || "-";
        const isNew = !isFirstRun && hasGrade && grade !== prevGrade;
        if (isNew) {
          newCount++;
          const fbSuffix = feedback ? `\n  💬 ${feedback.slice(0, 300)}${feedback.length > 300 ? "…" : ""}` : "";
          newAlerts.push(`${cname} - ${name}: ${grade}${fbSuffix}`);
        }

        const entry: GradeEntry = { name, grade, isNew, ...(feedback ? { feedback } : {}) };
        if (isPafItem(name)) {
          if (getPafSlot(name) === 2) paf2 = entry;
          else paf1 = entry;
        } else if (isRaOrAverageItem(gi, name)) {
          raItems.push(entry);
        } else {
          if (hasGrade) directGradedCount++;
          directItems.push(entry);
        }
      }
    }

    if (directItems.length > 0 || raItems.length > 0) {
      courses.push({ name: cname, directItems, raItems, paf1, paf2 });
    }
  }

  return { courses, nextCache, directGradedCount, newCount, newAlerts };
}
