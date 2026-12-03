export interface TelegramSendResult {
  ok: boolean;
  description?: string;
}

interface TelegramUpdatesResult {
  ok: boolean;
  description?: string;
  result?: Array<{
    message?: { chat?: { id?: number | string } };
    my_chat_member?: { chat?: { id?: number | string } };
  }>;
}

export async function detectTelegramChatId(
  botToken: string,
  fetchFn: typeof fetch = fetch
): Promise<string | null> {
  const cleanToken = botToken.trim();
  if (!cleanToken) throw new Error("Missing Telegram bot token");

  const res = await fetchFn(
    `https://api.telegram.org/bot${encodeURIComponent(cleanToken)}/getUpdates?limit=10`
  );
  const data = (await res.json()) as TelegramUpdatesResult;
  if (!res.ok || !data.ok) {
    throw new Error(data.description || `Telegram HTTP ${res.status}`);
  }

  for (let i = (data.result || []).length - 1; i >= 0; i--) {
    const upd = data.result![i];
    const id = upd.message?.chat?.id ?? upd.my_chat_member?.chat?.id;
    if (id !== undefined && id !== null) {
      return String(id);
    }
  }
  return null;
}

export async function sendTelegramMessage(
  botToken: string,
  chatId: string,
  text: string,
  fetchFn: typeof fetch = fetch,
  parseMode?: "HTML"
): Promise<void> {
  const cleanToken = botToken.trim();
  const cleanChatId = chatId.trim();
  if (!cleanToken || !cleanChatId) {
    throw new Error("Missing Telegram bot token or chat ID");
  }

  const payload: Record<string, string> = {
    chat_id: cleanChatId,
    text,
  };
  if (parseMode) payload.parse_mode = parseMode;

  const res = await fetchFn(`https://api.telegram.org/bot${encodeURIComponent(cleanToken)}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  const data = (await res.json()) as TelegramSendResult;
  if (!res.ok || !data.ok) {
    throw new Error(data.description || `Telegram HTTP ${res.status}`);
  }
}
