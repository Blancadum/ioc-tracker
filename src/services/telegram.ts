export interface TelegramSendResult {
  ok: boolean;
  description?: string;
}

export async function sendTelegramMessage(
  botToken: string,
  chatId: string,
  text: string,
  fetchFn: typeof fetch = fetch
): Promise<void> {
  const cleanToken = botToken.trim();
  const cleanChatId = chatId.trim();
  if (!cleanToken || !cleanChatId) {
    throw new Error("Missing Telegram bot token or chat ID");
  }

  const res = await fetchFn(`https://api.telegram.org/bot${encodeURIComponent(cleanToken)}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: cleanChatId,
      text,
    }),
  });

  const data = (await res.json()) as TelegramSendResult;
  if (!res.ok || !data.ok) {
    throw new Error(data.description || `Telegram HTTP ${res.status}`);
  }
}
