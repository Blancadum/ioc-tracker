import { beforeEach, describe, expect, it } from "vitest";
import { StorageService } from "../src/services/storage";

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

describe("StorageService", () => {
  let backing: Storage;
  let service: StorageService;

  beforeEach(() => {
    backing = createMemoryStorage();
    service = new StorageService(backing);
  });

  it("returns fallback when JSON is missing or corrupted", () => {
    expect(service.getJson("missing", { ok: true })).toEqual({ ok: true });
    backing.setItem("broken", "{not-json");
    expect(service.getJson("broken", [])).toEqual([]);
  });

  it("saves and restores Sets as strings", () => {
    service.saveSet("courses", new Set(["10", "20"]));
    const restored = service.getSavedSet("courses");
    expect(restored).toEqual(new Set(["10", "20"]));
  });
});
