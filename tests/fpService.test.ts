import { beforeEach, describe, expect, it } from "vitest";
import {
  addClosedModule,
  computeCycleSummary,
  deleteClosedModule,
  extractCurrentModuleStatus,
  getClosedModules,
  replaceClosedModules,
} from "../src/domain/fpService";
import { StorageService } from "../src/services/storage";
import type { CourseReport } from "../src/types/app";

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
  };
}

describe("fpService", () => {
  let storage: StorageService;

  beforeEach(() => {
    storage = new StorageService(createMemoryStorage());
  });

  it("uses evaluated direct average while pending items exist, and final when all direct items are graded", () => {
    const withFinalAndAllGraded: CourseReport = {
      name: "M06",
      directItems: [{ name: "EAC1", grade: "7,00", isNew: false }],
      raItems: [{ name: "NOTA_FINAL", grade: "8,50", isNew: false }],
      paf1: null,
      paf2: null,
    };
    expect(extractCurrentModuleStatus(withFinalAndAllGraded)).toEqual({
      name: "M06",
      grade: 8.5,
      source: "final",
    });

    const withNewGrade: CourseReport = {
      name: "M08",
      directItems: [
        { name: "EAC1", grade: "8,00", isNew: false },
        { name: "EAC2", grade: "9,50", isNew: true },
      ],
      raItems: [],
      paf1: null,
      paf2: null,
    };
    expect(extractCurrentModuleStatus(withNewGrade)).toEqual({
      name: "M08",
      grade: 8.75,
      source: "provisional",
      newGrades: [{ name: "EAC2", grade: "9,50" }],
    });

    const withPendingAndLowMoodleAc: CourseReport = {
      name: "M07",
      directItems: [
        { name: "EAC1", grade: "9,00", isNew: false },
        { name: "EAC2", grade: "-", isNew: false },
      ],
      raItems: [{ name: "NOTA_AC", grade: "3,65", isNew: false }],
      paf1: null,
      paf2: null,
    };
    expect(extractCurrentModuleStatus(withPendingAndLowMoodleAc)).toEqual({
      name: "M07",
      grade: 9,
      source: "provisional",
    });

    const withAllEacGradedButPendingPaf: CourseReport = {
      name: "M07_PAF",
      directItems: [{ name: "EAC1", grade: "9,13", isNew: false }],
      raItems: [{ name: "NOTA_FINAL", grade: "1,00", isNew: false }],
      paf1: { name: "PAF 1", grade: "-", isNew: false },
      paf2: { name: "PAF 2", grade: "-", isNew: false },
    };
    expect(extractCurrentModuleStatus(withAllEacGradedButPendingPaf)).toEqual({
      name: "M07_PAF",
      grade: 9.13,
      source: "provisional",
    });

    const withAcOnlyNoDirect: CourseReport = {
      name: "M07b",
      directItems: [],
      raItems: [{ name: "NOTA_AC", grade: "7,25", isNew: false }],
      paf1: null,
      paf2: null,
    };
    expect(extractCurrentModuleStatus(withAcOnlyNoDirect)).toEqual({
      name: "M07b",
      grade: 7.25,
      source: "provisional",
    });

    const withDirectOnly: CourseReport = {
      name: "M08",
      directItems: [
        { name: "EAC1", grade: "8,00", isNew: false },
        { name: "EAC2", grade: "6,00", isNew: false },
      ],
      raItems: [],
      paf1: null,
      paf2: null,
    };
    expect(extractCurrentModuleStatus(withDirectOnly)).toEqual({
      name: "M08",
      grade: 7,
      source: "provisional",
    });

    const pending: CourseReport = {
      name: "M09",
      directItems: [{ name: "EAC1", grade: "-", isNew: false }],
      raItems: [],
      paf1: null,
      paf2: null,
    };
    expect(extractCurrentModuleStatus(pending)).toEqual({
      name: "M09",
      grade: null,
      source: "pending",
    });
  });

  it("computes cycle simple and weighted averages combining closed and current modules", () => {
    const summary = computeCycleSummary(
      [
        { id: "1", name: "M01", grade: 9, hours: 100 },
        { id: "2", name: "M02", grade: 7, hours: 200 },
      ],
      [
        {
          name: "M03",
          directItems: [],
          raItems: [{ name: "NOTA_FINAL", grade: "8,00", isNew: false }],
          paf1: null,
          paf2: null,
        },
        {
          name: "M04",
          directItems: [{ name: "EAC1", grade: "6,00", isNew: false }],
          raItems: [],
          paf1: null,
          paf2: null,
        },
      ]
    );

    expect(summary.gradedCount).toBe(4);
    expect(summary.simpleAvg).toBeCloseTo(7.5, 5);
    expect(summary.weightedAvg).toBeCloseTo((9 * 100 + 7 * 200) / 300, 5);
    expect(summary.hasProvisional).toBe(true);
  });

  it("adds, deletes, and replaces closed modules in storage", () => {
    addClosedModule({ name: "M01", grade: 8.5, hours: 99, term: "2025 S1" }, storage);
    expect(getClosedModules(storage)).toHaveLength(1);

    const id = getClosedModules(storage)[0].id;
    deleteClosedModule(id, storage);
    expect(getClosedModules(storage)).toHaveLength(0);

    replaceClosedModules(
      [
        { id: "", name: "M02", grade: 12, hours: 150 },
        { id: "", name: "  ", grade: 5 },
      ],
      storage
    );
    const saved = getClosedModules(storage);
    expect(saved).toHaveLength(1);
    expect(saved[0].grade).toBe(10);
  });
});
