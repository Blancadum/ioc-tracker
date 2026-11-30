import { STORAGE_KEYS } from "../config/constants";
import { getNewsItemAnchor } from "../domain/htmlUtils";
import type { HomeSummaryBoard, HomeSummaryItem, Language, NewsGroup } from "../types/app";
import { storageService } from "./storage";

interface FlatNewsInput {
  anchor: string;
  course: string;
  forum: string;
  subject: string;
  date: string;
  excerpt: string;
  timeMs: number;
}

export function getSavedHomeBoard(): HomeSummaryBoard | null {
  const saved = storageService.getJson<HomeSummaryBoard | null>(STORAGE_KEYS.HOME_SUMMARY, null);
  if (!saved || !Array.isArray(saved.items)) return null;
  return saved;
}

export function saveHomeBoard(board: HomeSummaryBoard): void {
  storageService.setJson(STORAGE_KEYS.HOME_SUMMARY, board);
}

export function clearHomeBoard(): void {
  storageService.remove(STORAGE_KEYS.HOME_SUMMARY);
}

export function deleteHomeBoardItem(id: string): HomeSummaryBoard | null {
  const current = getSavedHomeBoard();
  if (!current) return null;
  const next: HomeSummaryBoard = {
    ...current,
    items: current.items.filter((item) => item.id !== id),
  };
  if (next.items.length === 0) {
    clearHomeBoard();
    return null;
  }
  saveHomeBoard(next);
  return next;
}

function flattenNewsForSummary(newsGroups: NewsGroup[], lang: Language): FlatNewsInput[] {
  const locale = lang === "ca" ? "ca-ES" : "es-ES";
  const all: FlatNewsInput[] = [];
  for (const group of newsGroups) {
    for (const item of group.items) {
      const anchor = getNewsItemAnchor(item.courseId, item.subject, item.timeMs);
      const cleanBody = item.message
        .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1")
        .replace(/\s+/g, " ")
        .trim();
      all.push({
        anchor,
        course: group.course,
        forum: item.forum,
        subject: item.subject,
        date: item.timeMs
          ? new Date(item.timeMs).toLocaleDateString(locale, { day: "2-digit", month: "short" })
          : "",
        excerpt: cleanBody.slice(0, 420),
        timeMs: item.timeMs,
      });
    }
  }
  all.sort((a, b) => b.timeMs - a.timeMs);
  return all.slice(0, 20);
}

function buildLocalFallback(items: FlatNewsInput[]): HomeSummaryBoard {
  const summaryItems: HomeSummaryItem[] = items.slice(0, 10).map((it, idx) => {
    const shortText =
      it.excerpt.length > 170 ? `${it.excerpt.slice(0, 167).trim()}...` : it.excerpt || it.forum;
    return {
      id: `sum_${Date.now()}_${idx}`,
      course: it.course,
      title: it.subject,
      summary: it.date ? `[${it.date}] ${shortText}` : shortText,
      targetAnchor: it.anchor,
    };
  });
  return {
    generatedAt: Date.now(),
    provider: "local",
    items: summaryItems,
  };
}

function buildPrompt(items: FlatNewsInput[], lang: Language): string {
  const langLabel = lang === "ca" ? "català" : "español";
  const payload = items.map((it) => ({
    anchor: it.anchor,
    course: it.course,
    forum: it.forum,
    date: it.date,
    subject: it.subject,
    excerpt: it.excerpt,
  }));
  return `Ets un assistent acadèmic. Resumeix en ${langLabel} els punts més importants d'aquests avisos, butlletins i missatges de fòrum del Campus IOC.
Retorna EXCLUSIVAMENT un JSON array vàlid (sense markdown ni text extra) on cada objecte tingui:
- "anchor": l'anchor exacte del missatge original
- "course": el nom del curs/tauler
- "title": títol curt i clar (màx 70 caràcters)
- "summary": resum pràctic en 1-2 frases (fechas clau, instruccions, novetats)

Agrupa o selecciona els més rellevants (màxim 10 elements), prioritzant avisos recents i butlletins importants.
Dades:
${JSON.stringify(payload)}`;
}

function parseAiJson(rawText: string, validAnchors: Set<string>, fallbackAnchor: string): HomeSummaryItem[] {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  const parsed = JSON.parse(cleaned) as Array<{
    anchor?: string;
    course?: string;
    title?: string;
    summary?: string;
  }>;
  if (!Array.isArray(parsed)) throw new Error("Invalid AI JSON");
  return parsed
    .filter((entry) => entry && (entry.title || entry.summary))
    .slice(0, 12)
    .map((entry, idx) => ({
      id: `sum_${Date.now()}_${idx}`,
      course: String(entry.course || "IOC").trim(),
      title: String(entry.title || "Avís").trim(),
      summary: String(entry.summary || "").trim(),
      targetAnchor:
        entry.anchor && validAnchors.has(entry.anchor) ? entry.anchor : fallbackAnchor,
    }));
}

async function callGemini(apiKey: string, prompt: string): Promise<string> {
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.2 },
      }),
    }
  );
  if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return data.candidates?.[0]?.content?.parts?.[0]?.text || "";
}

async function callOpenAi(apiKey: string, prompt: string): Promise<string> {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0.2,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return data.choices?.[0]?.message?.content || "";
}

export async function generateHomeSummary(
  newsGroups: NewsGroup[],
  lang: Language,
  apiKey: string
): Promise<HomeSummaryBoard> {
  const flat = flattenNewsForSummary(newsGroups, lang);
  if (flat.length === 0) {
    const empty: HomeSummaryBoard = { generatedAt: Date.now(), provider: "local", items: [] };
    saveHomeBoard(empty);
    return empty;
  }

  const trimmedKey = apiKey.trim();
  const validAnchors = new Set(flat.map((i) => i.anchor));
  const fallbackAnchor = flat[0].anchor;
  const prompt = buildPrompt(flat, lang);

  if (trimmedKey) {
    try {
      const isOpenAi = trimmedKey.startsWith("sk-");
      const raw = isOpenAi
        ? await callOpenAi(trimmedKey, prompt)
        : await callGemini(trimmedKey, prompt);
      const items = parseAiJson(raw, validAnchors, fallbackAnchor);
      if (items.length > 0) {
        const board: HomeSummaryBoard = {
          generatedAt: Date.now(),
          provider: isOpenAi ? "openai" : "gemini",
          items,
        };
        saveHomeBoard(board);
        return board;
      }
    } catch {
      // Fall back to local extractive summary if API key is invalid/quota exceeded
    }
  }

  const localBoard = buildLocalFallback(flat);
  saveHomeBoard(localBoard);
  return localBoard;
}
