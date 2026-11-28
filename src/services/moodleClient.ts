import { APP_LIMITS, MOODLE_BASE } from "../config/constants";
import type { MoodleErrorResponse } from "../types/moodle";

export class MoodleApiError extends Error {
  readonly status?: number;
  readonly errorcode?: string;

  constructor(message: string, options?: { status?: number; errorcode?: string }) {
    super(message);
    this.name = "MoodleApiError";
    this.status = options?.status;
    this.errorcode = options?.errorcode;
  }
}

export interface MoodleClient {
  call<T>(
    token: string,
    wsfunction: string,
    params?: Record<string, string | number | boolean>
  ): Promise<T>;
  fetchAuthenticatedText(fileUrl: string, token: string): Promise<string | null>;
}

export function createMoodleClient(
  baseUrl = MOODLE_BASE,
  fetchFn: typeof fetch = fetch,
  timeoutMs = APP_LIMITS.REQUEST_TIMEOUT_MS
): MoodleClient {
  async function fetchWithTimeout(input: string): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetchFn(input, { signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    async call<T>(
      token: string,
      wsfunction: string,
      params: Record<string, string | number | boolean> = {}
    ): Promise<T> {
      const url = new URL(`${baseUrl}/webservice/rest/server.php`);
      url.searchParams.set("wstoken", token);
      url.searchParams.set("wsfunction", wsfunction);
      url.searchParams.set("moodlewsrestformat", "json");
      for (const [key, value] of Object.entries(params)) {
        url.searchParams.set(key, String(value));
      }

      const res = await fetchWithTimeout(url.toString());
      if (!res.ok) {
        throw new MoodleApiError(`HTTP ${res.status}`, { status: res.status });
      }

      const data = (await res.json()) as T & MoodleErrorResponse;
      if (data && typeof data === "object" && "exception" in data && data.exception) {
        throw new MoodleApiError(data.message || "Moodle API error", {
          errorcode: data.errorcode,
        });
      }
      return data;
    },

    async fetchAuthenticatedText(fileUrl: string, token: string): Promise<string | null> {
      const sep = fileUrl.includes("?") ? "&" : "?";
      const res = await fetchWithTimeout(`${fileUrl}${sep}token=${encodeURIComponent(token)}`);
      if (!res.ok) return null;
      return res.text();
    },
  };
}

export const moodleClient = createMoodleClient();
