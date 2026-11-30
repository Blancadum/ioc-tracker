import type { NewsGroup, TodoItem } from "../types/app";

const MAX_CACHE_ENTRIES = 200;
const URGENT_WINDOW_MS = 48 * 60 * 60 * 1000;

export function diffNewsItems(
  newsGroups: NewsGroup[],
  previousSeenIds: string[]
): { nextSeenIds: string[]; newAlerts: string[] } {
  const isFirstRun = previousSeenIds.length === 0;
  const prevSet = new Set(previousSeenIds);
  const nextSet = new Set<string>(previousSeenIds);
  const newAlerts: string[] = [];

  for (const group of newsGroups) {
    for (const item of group.items) {
      const key = `${item.courseId}::${item.subject}::${item.timeMs}`;
      nextSet.add(key);
      if (!isFirstRun && !prevSet.has(key)) {
        newAlerts.push(`• ${group.course} — ${item.subject}`);
      }
    }
  }

  return {
    nextSeenIds: Array.from(nextSet).slice(-MAX_CACHE_ENTRIES),
    newAlerts,
  };
}

export function diffUrgentTodos(
  todos: TodoItem[],
  previousNotifiedIds: string[],
  nowMs: number = Date.now()
): { nextNotifiedIds: string[]; urgentAlerts: string[] } {
  const prevSet = new Set(previousNotifiedIds);
  const nextSet = new Set<string>(previousNotifiedIds);
  const urgentAlerts: string[] = [];

  for (const ev of todos) {
    const diffMs = ev.dueMs - nowMs;
    if (diffMs >= 0 && diffMs <= URGENT_WINDOW_MS) {
      const key = `${ev.id}::${ev.dueDate}`;
      nextSet.add(key);
      if (!prevSet.has(key)) {
        urgentAlerts.push(`• ${ev.title} (${ev.course} · ${ev.dueDate})`);
      }
    }
  }

  return {
    nextNotifiedIds: Array.from(nextSet).slice(-MAX_CACHE_ENTRIES),
    urgentAlerts,
  };
}
