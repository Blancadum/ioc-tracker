export class StorageService {
  private readonly storage: Storage | undefined;

  constructor(storage?: Storage) {
    this.storage =
      storage ?? (typeof globalThis.localStorage !== "undefined" ? globalThis.localStorage : undefined);
  }

  getString(key: string): string | null {
    try {
      return this.storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  setString(key: string, value: string): void {
    this.storage?.setItem(key, value);
  }

  remove(key: string): void {
    this.storage?.removeItem(key);
  }

  getJson<T>(key: string, fallback: T): T {
    try {
      const raw = this.storage?.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }

  setJson<T>(key: string, value: T): void {
    this.storage?.setItem(key, JSON.stringify(value));
  }

  getSavedSet(key: string): Set<string> | null {
    try {
      const raw = this.storage?.getItem(key);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return null;
      return new Set(parsed.map(String));
    } catch {
      return null;
    }
  }

  saveSet(key: string, values: Set<string>): void {
    this.setJson(key, [...values]);
  }
}

export const storageService = new StorageService();
