import { describe, expect, it, vi } from "vitest";
import { createMoodleClient, MoodleApiError } from "../src/services/moodleClient";

describe("moodleClient", () => {
  it("calls Moodle REST endpoint with expected query parameters", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ userid: 42, fullname: "Blanca" }),
    }) as unknown as typeof fetch;

    const client = createMoodleClient("https://example.edu/campus", mockFetch);
    const data = await client.call<{ userid: number }>("tok123", "core_webservice_get_site_info", {
      extra: 1,
    });

    expect(data.userid).toBe(42);
    const calledUrl = new URL((mockFetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0][0]);
    expect(calledUrl.searchParams.get("wstoken")).toBe("tok123");
    expect(calledUrl.searchParams.get("wsfunction")).toBe("core_webservice_get_site_info");
    expect(calledUrl.searchParams.get("moodlewsrestformat")).toBe("json");
    expect(calledUrl.searchParams.get("extra")).toBe("1");
  });

  it("throws MoodleApiError on HTTP failure or Moodle exception payload", async () => {
    const httpFailFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
    }) as unknown as typeof fetch;

    const client1 = createMoodleClient("https://example.edu/campus", httpFailFetch);
    await expect(client1.call("tok", "fn")).rejects.toThrow(MoodleApiError);

    const apiFailFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ exception: "moodle_exception", message: "Invalid token" }),
    }) as unknown as typeof fetch;

    const client2 = createMoodleClient("https://example.edu/campus", apiFailFetch);
    await expect(client2.call("tok", "fn")).rejects.toThrow("Invalid token");
  });
});
