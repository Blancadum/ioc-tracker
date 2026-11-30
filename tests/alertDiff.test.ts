import { describe, expect, it } from "vitest";
import { diffNewsItems, diffUrgentTodos } from "../src/domain/alertDiff";
import type { NewsGroup, TodoItem } from "../src/types/app";

describe("alertDiff", () => {
  it("initializes news cache on first run without alerts, then detects new bulletins", () => {
    const groups: NewsGroup[] = [
      {
        course: "★ Avisos importants",
        pinned: true,
        latestMs: 1000,
        items: [
          {
            courseId: 840,
            course: "★ Avisos importants",
            pinned: true,
            forum: "Butlletins",
            subject: "Butlletí 1",
            author: "Tutoria",
            message: "Hola",
            timeMs: 1000,
          },
        ],
      },
    ];

    const first = diffNewsItems(groups, []);
    expect(first.newAlerts).toEqual([]);
    expect(first.nextSeenIds).toHaveLength(1);

    const updatedGroups: NewsGroup[] = [
      {
        ...groups[0],
        items: [
          ...groups[0].items,
          {
            ...groups[0].items[0],
            subject: "Butlletí 2",
            timeMs: 2000,
          },
        ],
      },
    ];

    const second = diffNewsItems(updatedGroups, first.nextSeenIds);
    expect(second.newAlerts).toEqual(["• ★ Avisos importants — Butlletí 2"]);
  });

  it("detects urgent todos within 48h only once", () => {
    const now = 1_700_000_000_000;
    const todos: TodoItem[] = [
      { id: 1, title: "EAC2", course: "M06", dueMs: now + 12 * 3600_000, dueDate: "2026-11-30" },
      { id: 2, title: "EAC3", course: "M06", dueMs: now + 96 * 3600_000, dueDate: "2026-12-04" },
    ];

    const first = diffUrgentTodos(todos, [], now);
    expect(first.urgentAlerts).toEqual(["• EAC2 (M06 · 2026-11-30)"]);

    const second = diffUrgentTodos(todos, first.nextNotifiedIds, now);
    expect(second.urgentAlerts).toEqual([]);
  });
});
