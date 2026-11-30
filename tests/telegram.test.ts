import { describe, expect, it, vi } from "vitest";
import { detectTelegramChatId, sendTelegramMessage } from "../src/services/telegram";

describe("sendTelegramMessage", () => {
  it("posts JSON payload to Telegram sendMessage API", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true }),
    }) as unknown as typeof fetch;

    await sendTelegramMessage("123:ABC", "999", "Hola IOC", mockFetch);

    const [url, init] = (mockFetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(url).toBe("https://api.telegram.org/bot123%3AABC/sendMessage");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ chat_id: "999", text: "Hola IOC" });
  });

  it("throws on missing credentials or Telegram API error", async () => {
    await expect(sendTelegramMessage("", "999", "test")).rejects.toThrow();

    const failFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ ok: false, description: "Unauthorized" }),
    }) as unknown as typeof fetch;

    await expect(sendTelegramMessage("bad", "999", "test", failFetch)).rejects.toThrow(
      "Unauthorized"
    );
  });

  it("detects latest chat id from getUpdates", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        ok: true,
        result: [{ message: { chat: { id: 555123 } } }],
      }),
    }) as unknown as typeof fetch;

    const chatId = await detectTelegramChatId("123:ABC", mockFetch);
    expect(chatId).toBe("555123");
  });
});
