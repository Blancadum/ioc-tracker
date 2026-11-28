import { APP_LIMITS, STORAGE_KEYS } from "../config/constants";
import { storageService, type StorageService } from "../services/storage";
import type { CourseReport, ExpedientSnapshot } from "../types/app";

export function getExpedientSnapshots(storage: StorageService = storageService): ExpedientSnapshot[] {
  return storage.getJson<ExpedientSnapshot[]>(STORAGE_KEYS.EXPEDIENT, []);
}

export function saveExpedientSnapshot(
  student: string,
  courses: CourseReport[],
  locale: string,
  storage: StorageService = storageService
): ExpedientSnapshot[] {
  const list = getExpedientSnapshots(storage);
  const gradedCount = courses.reduce(
    (acc, c) =>
      acc + [...c.directItems, ...c.raItems].filter((i) => i.grade !== "-" && i.grade !== "").length,
    0
  );

  const next: ExpedientSnapshot[] = [
    {
      id: Date.now(),
      date: new Date().toLocaleString(locale),
      student: student || "IOC",
      gradedCount,
      courses,
    },
    ...list,
  ].slice(0, APP_LIMITS.MAX_EXPEDIENT_SNAPSHOTS);

  storage.setJson(STORAGE_KEYS.EXPEDIENT, next);
  return next;
}

export function deleteExpedientSnapshot(
  id: number,
  storage: StorageService = storageService
): ExpedientSnapshot[] {
  const updated = getExpedientSnapshots(storage).filter((s) => s.id !== id);
  storage.setJson(STORAGE_KEYS.EXPEDIENT, updated);
  return updated;
}

export function clearExpedientSnapshots(storage: StorageService = storageService): void {
  storage.remove(STORAGE_KEYS.EXPEDIENT);
}
