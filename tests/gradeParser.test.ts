import { describe, expect, it } from "vitest";
import {
  computeDirectNumericStats,
  extractActivityGroup,
  getPafSlot,
  groupDirectActivities,
  groupRaItems,
  isPafItem,
  isRaOrAverageItem,
  parseCourseReports,
  parseNumericGrade,
} from "../src/domain/gradeParser";

describe("gradeParser", () => {
  it("detects PAF items and slots without confusing RA_PAF", () => {
    expect(isPafItem("PAF 1")).toBe(true);
    expect(isPafItem("PAF2")).toBe(true);
    expect(isPafItem("RA01_PAF1")).toBe(false);
    expect(getPafSlot("PAF 1")).toBe(1);
    expect(getPafSlot("PAF 2")).toBe(2);
  });

  it("classifies RA and average items vs direct items", () => {
    expect(isRaOrAverageItem({ itemtype: "mod" }, "EAC1: Tasca")).toBe(false);
    expect(isRaOrAverageItem({ itemtype: "mod" }, "RA01_AC")).toBe(true);
    expect(isRaOrAverageItem({ itemtype: "mod" }, "NOTA_FINAL")).toBe(true);
    expect(isRaOrAverageItem({ itemtype: "category" }, "Categoria")).toBe(true);
    expect(isRaOrAverageItem({ itemtype: "course" }, "Curs")).toBe(true);
  });

  it("extracts and orders EAC/EAF activity groups", () => {
    expect(extractActivityGroup("EAC01: Qüestionari")).toEqual({ key: "EAC1", order: 101 });
    expect(extractActivityGroup("EAF 2 - Pràctica")).toEqual({ key: "EAF2", order: 202 });
    const grouped = groupDirectActivities([
      { name: "EAF1", grade: "8", isNew: false },
      { name: "EAC2: Test", grade: "9", isNew: false },
      { name: "EAC2: Lliurament", grade: "7", isNew: false },
      { name: "EAC1", grade: "6", isNew: false },
    ]);
    expect(grouped.map((g) => g.key)).toEqual(["EAC1", "EAC2", "EAF1"]);
    expect(grouped[1].subs).toHaveLength(2);
  });

  it("groups RA items into AC, Final and extra", () => {
    const { raGroups, others } = groupRaItems([
      { name: "RA02_AC", grade: "8,00", isNew: false },
      { name: "RA01_FINAL", grade: "7,50", isNew: false },
      { name: "RA01_AC", grade: "7,00", isNew: true },
      { name: "NOTA_FINAL", grade: "7,75", isNew: false },
    ]);
    expect(raGroups.map((g) => g.key)).toEqual(["RA01", "RA02"]);
    expect(raGroups[0].ac?.grade).toBe("7,00");
    expect(raGroups[0].fin?.grade).toBe("7,50");
    expect(others.map((o) => o.name)).toEqual(["NOTA_FINAL"]);
  });

  it("parses numeric grades and computes provisional stats", () => {
    expect(parseNumericGrade("✓ 8,50")).toBe(8.5);
    expect(parseNumericGrade("-")).toBeNull();
    const stats = computeDirectNumericStats([
      { name: "EAC1", grade: "8,00", isNew: false },
      { name: "EAC2", grade: "6,00", isNew: false },
      { name: "EAC3", grade: "-", isNew: false },
    ]);
    expect(stats).toEqual({ count: 2, total: 3, avg: 7 });
  });

  it("parses course reports and detects new grades against previous cache", () => {
    const reports = [
      {
        course: { id: 10, fullname: "M06 · Desenvolupament web" },
        rep: {
          usergrades: [
            {
              gradeitems: [
                { id: 1, itemname: "EAC1", itemtype: "mod", gradeformatted: "8,50" },
                { id: 2, itemname: "RA01_AC", itemtype: "mod", gradeformatted: "8,50" },
                { id: 3, itemname: "PAF 1", itemtype: "mod", gradeformatted: "-" },
              ],
            },
          ],
        },
      },
    ];

    const firstRun = parseCourseReports(reports, {});
    expect(firstRun.newCount).toBe(0);
    expect(firstRun.directGradedCount).toBe(1);
    expect(firstRun.courses).toHaveLength(1);
    expect(firstRun.courses[0].paf1?.grade).toBe("-");

    const secondRun = parseCourseReports(reports, { "10::1": "-" });
    expect(secondRun.newCount).toBe(2);
    expect(secondRun.courses[0].directItems[0].isNew).toBe(true);
  });
});
