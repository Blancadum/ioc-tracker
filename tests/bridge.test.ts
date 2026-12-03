import { describe, expect, it } from "vitest";
import { buildBridgePayload, buildDynamicAiPrompt, type SyncResult } from "../worker/bridge";

const mockSyncResult = {
  courses: [
    {
      name: "DA2 0487 Entorns de desenvolupament",
      directItems: [{ name: "EAC1", grade: "9,13", isNew: false }],
      raItems: [],
      paf1: null,
      paf2: null,
    },
    {
      name: "Secretaria",
      directItems: [{ name: "Tràmit", grade: "-", isNew: false }],
      raItems: [],
      paf1: null,
      paf2: null,
    },
  ],
  todos: [
    {
      id: 1,
      title: "EAC3",
      course: "DAW 0614 Desplegament d'Aplicacions Web",
      dueMs: Date.UTC(2026, 11, 16, 22, 55),
      dueDate: "16/12/2026",
    },
  ],
  news: [],
  newCount: 0,
  newAlerts: [],
  nextCache: {},
  summary: "",
} as unknown as SyncResult;

describe("worker bridge & prompt helpers", () => {
  it("excludes SECR and restricts NotaNueva_bot prompt to grades", () => {
    const prompt = buildDynamicAiPrompt("grades", "hola", mockSyncResult, []);
    expect(prompt).toContain("ENT: EAC1: 9,13");
    expect(prompt).not.toContain("SECR:");
    expect(prompt).toContain("NO ofrezcas entregas ni avisos");
  });

  it("formats MiCampus bridge payload with ISO dates and non-empty grades", () => {
    const payload = buildBridgePayload("blanca@test.local", "blanca", mockSyncResult);
    expect(payload.grades).toEqual([
      { courseName: "DA2 0487 Entorns de desenvolupament", title: "EAC1", grade: "9,13" },
    ]);
    expect(payload.todos).toEqual([
      { courseName: "DAW 0614 Desplegament d'Aplicacions Web", title: "EAC3", dueDate: "2026-12-16" },
    ]);
  });
});
