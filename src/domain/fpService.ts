import { STORAGE_KEYS } from "../config/constants";
import { storageService, type StorageService } from "../services/storage";
import type { ClosedModuleEntry, CourseReport } from "../types/app";
import { computeDirectNumericStats, parseNumericGrade } from "./gradeParser";

export type CurrentModuleGradeSource = "final" | "provisional" | "pending";

export interface CurrentModuleStatus {
  name: string;
  grade: number | null;
  source: CurrentModuleGradeSource;
  newGrades?: Array<{ name: string; grade: string }>;
}

export interface CycleSummary {
  closedModules: ClosedModuleEntry[];
  currentModules: CurrentModuleStatus[];
  gradedCount: number;
  simpleAvg: number | null;
  weightedAvg: number | null;
  hasProvisional: boolean;
}

export function getClosedModules(storage: StorageService = storageService): ClosedModuleEntry[] {
  const list = storage.getJson<ClosedModuleEntry[]>(STORAGE_KEYS.CYCLE_RECORD, []);
  return Array.isArray(list) ? list : [];
}

export function addClosedModule(
  entry: Omit<ClosedModuleEntry, "id">,
  storage: StorageService = storageService
): ClosedModuleEntry[] {
  const list = getClosedModules(storage);
  const next: ClosedModuleEntry[] = [
    ...list,
    {
      ...entry,
      id: `mod_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    },
  ];
  storage.setJson(STORAGE_KEYS.CYCLE_RECORD, next);
  return next;
}

export function deleteClosedModule(
  id: string,
  storage: StorageService = storageService
): ClosedModuleEntry[] {
  const updated = getClosedModules(storage).filter((m) => m.id !== id);
  storage.setJson(STORAGE_KEYS.CYCLE_RECORD, updated);
  return updated;
}

export function replaceClosedModules(
  entries: ClosedModuleEntry[],
  storage: StorageService = storageService
): ClosedModuleEntry[] {
  const sanitized = entries
    .filter((e) => e && typeof e.name === "string" && typeof e.grade === "number" && !Number.isNaN(e.grade))
    .map((e, idx) => ({
      id: typeof e.id === "string" && e.id ? e.id : `imp_${Date.now()}_${idx}`,
      name: e.name.trim(),
      grade: Math.max(0, Math.min(10, e.grade)),
      hours: typeof e.hours === "number" && e.hours > 0 ? e.hours : undefined,
      term: typeof e.term === "string" && e.term.trim() ? e.term.trim() : undefined,
    }))
    .filter((e) => e.name.length > 0);

  storage.setJson(STORAGE_KEYS.CYCLE_RECORD, sanitized);
  return sanitized;
}

export function mergeCampusClosedModules(
  detected: Array<{ name: string; grade: number; term?: string }>,
  storage: StorageService = storageService
): { list: ClosedModuleEntry[]; addedOrUpdated: number } {
  const current = getClosedModules(storage);
  const next = [...current];
  let addedOrUpdated = 0;

  for (const item of detected) {
    const norm = item.name.trim().toLowerCase();
    const existingIdx = next.findIndex((m) => m.name.trim().toLowerCase() === norm);
    if (existingIdx >= 0) {
      const existing = next[existingIdx];
      if (existing.term === "Campus IOC" && existing.grade !== item.grade) {
        next[existingIdx] = { ...existing, grade: item.grade };
        addedOrUpdated++;
      }
    } else {
      next.push({
        id: `ioc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        name: item.name.trim(),
        grade: item.grade,
        term: item.term || "Campus IOC",
      });
      addedOrUpdated++;
    }
  }

  storage.setJson(STORAGE_KEYS.CYCLE_RECORD, next);
  return { list: next, addedOrUpdated };
}

export function extractCurrentModuleStatus(course: CourseReport): CurrentModuleStatus {
  const hasPendingDirect = course.directItems.some((i) => i.grade === "-" || i.grade === "");
  const hasPafSlot = Boolean(course.paf1 || course.paf2);
  const hasPafGrade = [course.paf1, course.paf2].some(
    (p) => p && p.grade !== "-" && p.grade !== ""
  );
  const isOngoing = hasPendingDirect || (hasPafSlot && !hasPafGrade);
  const directStats = computeDirectNumericStats(course.directItems);

  const newGradesMap = new Map<string, { name: string; grade: string }>();
  for (const item of [
    ...course.directItems,
    ...(course.paf1 ? [course.paf1] : []),
    ...(course.paf2 ? [course.paf2] : []),
    ...course.raItems,
  ]) {
    if (item.isNew && item.grade && item.grade !== "-") {
      const key = `${item.name}::${item.grade}`;
      if (!newGradesMap.has(key)) {
        newGradesMap.set(key, { name: item.name, grade: item.grade });
      }
    }
  }
  const newGrades = Array.from(newGradesMap.values());
  const extra = newGrades.length > 0 ? { newGrades } : {};

  const finalItem = course.raItems.find((i) =>
    /^(NOTA[_\s-]*FINAL|Nota final del mòdul)$/i.test(i.name)
  );
  const finalGrade = finalItem ? parseNumericGrade(finalItem.grade) : null;

  if (!isOngoing && finalGrade !== null) {
    return { name: course.name, grade: finalGrade, source: "final", ...extra };
  }

  // Mentre hi hagi activitats o PAF pendents, usem només la mitjana de les notes ja avaluades
  // perquè Moodle pot calcular NOTA_AC / NOTA_FINAL comptant pendents com a 0.
  if (directStats && directStats.count > 0) {
    return { name: course.name, grade: directStats.avg, source: "provisional", ...extra };
  }

  if (finalGrade !== null) {
    return { name: course.name, grade: finalGrade, source: "final", ...extra };
  }

  const acItem = course.raItems.find((i) => /^(NOTA[_\s-]*AC|RA[_\s-]*AC)$/i.test(i.name));
  const acGrade = acItem ? parseNumericGrade(acItem.grade) : null;
  if (acGrade !== null) {
    return { name: course.name, grade: acGrade, source: "provisional", ...extra };
  }

  return { name: course.name, grade: null, source: "pending", ...extra };
}

export function computeCycleSummary(
  closedModules: ClosedModuleEntry[],
  currentCourses: CourseReport[]
): CycleSummary {
  const currentModules = currentCourses.map(extractCurrentModuleStatus);
  const gradedCurrent = currentModules.filter((m): m is CurrentModuleStatus & { grade: number } => m.grade !== null);
  const hasProvisional = gradedCurrent.some((m) => m.source === "provisional");

  const allGrades: number[] = [
    ...closedModules.map((m) => m.grade),
    ...gradedCurrent.map((m) => m.grade),
  ];

  const simpleAvg =
    allGrades.length > 0 ? allGrades.reduce((acc, g) => acc + g, 0) / allGrades.length : null;

  const weightedEntries = closedModules.filter(
    (m): m is ClosedModuleEntry & { hours: number } => typeof m.hours === "number" && m.hours > 0
  );
  const totalHours = weightedEntries.reduce((acc, m) => acc + m.hours, 0);
  const weightedAvg =
    totalHours > 0
      ? weightedEntries.reduce((acc, m) => acc + m.grade * m.hours, 0) / totalHours
      : null;

  return {
    closedModules,
    currentModules,
    gradedCount: allGrades.length,
    simpleAvg,
    weightedAvg,
    hasProvisional,
  };
}
