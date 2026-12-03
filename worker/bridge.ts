import { abbreviateCourseName } from "../src/domain/htmlUtils";
import type { syncCampusData } from "../src/domain/campusService";

export type SyncResult = Awaited<ReturnType<typeof syncCampusData>>;

export async function tgApiCall(
  botToken: string,
  method: string,
  body: Record<string, unknown>
): Promise<void> {
  const res = await fetch(`https://api.telegram.org/bot${encodeURIComponent(botToken.trim())}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    console.warn(`[tg-api] ${method} HTTP ${res.status}: ${txt.slice(0, 200)}`);
  }
}

export function buildDynamicAiPrompt(
  kind: "grades" | "tablon",
  userMessage: string,
  data: SyncResult,
  history: string[],
  now: number = Date.now()
): string {
  const fmtDate = (ms: number) =>
    ms > 0
      ? new Date(ms).toLocaleString("es-ES", {
          timeZone: "Europe/Madrid",
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        })
      : "";

  const ctxLines: string[] = [
    `Fecha actual: ${new Date(now).toLocaleString("es-ES", { timeZone: "Europe/Madrid" })}`,
  ];

  if (kind === "tablon") {
    const upcoming = data.todos.filter((t) => t.dueMs >= now - 3600_000).slice(0, 12);
    ctxLines.push("\nENTREGAS PRÓXIMAS (To-Do IOC):");
    if (upcoming.length === 0) {
      ctxLines.push("- No hay entregas próximas.");
    } else {
      for (const t of upcoming) {
        const endStr = t.endMs ? ` (cierre: ${fmtDate(t.endMs)})` : "";
        ctxLines.push(`- [${abbreviateCourseName(t.course)}] ${t.title} — ${fmtDate(t.dueMs)}${endStr}`);
      }
    }

    const flatNews = data.news
      .flatMap((g) => g.items.map((it) => ({ ...it, group: g.course })))
      .sort((a, b) => b.timeMs - a.timeMs)
      .slice(0, 8);
    ctxLines.push("\nÚLTIMOS AVISOS Y MENSAJES DE TABLONES/FOROS:");
    if (flatNews.length === 0) {
      ctxLines.push("- No hay avisos recientes.");
    } else {
      for (const it of flatNews) {
        const snippet = String(it.message || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 220);
        ctxLines.push(
          `- [${abbreviateCourseName(it.group)}] (${fmtDate(it.timeMs)}) ${it.forum}: "${it.subject}" por ${it.author || "profesor"} -> ${snippet}`
        );
      }
    }
  } else {
    ctxLines.push("\nNOTAS ACTUALES DEL CAMPUS IOC:");
    const gradeCourses = data.courses.filter(
      (c) =>
        abbreviateCourseName(c.name) !== "SECR" &&
        (c.directItems.length > 0 || c.raItems.length > 0 || Boolean(c.paf1 || c.paf2))
    );
    for (const c of gradeCourses) {
      const items = [...c.directItems, ...c.raItems];
      if (c.paf1 && c.paf1.grade !== "-") items.push(c.paf1);
      if (c.paf2 && c.paf2.grade !== "-") items.push(c.paf2);
      const summary = items.map((i) => `${i.name}: ${i.grade}`).join(", ");
      ctxLines.push(`- ${abbreviateCourseName(c.name)}: ${summary || "Sin notas aún"}`);
    }
  }

  const roleDesc =
    kind === "tablon"
      ? "Eres @Tablon_bot, el asistente cercano y práctico de avisos, tablones, foros y entregas del Campus IOC."
      : "Eres @NotaNueva_bot, el asistente cercano y práctico de notas y medias del Campus IOC.";
  const commandsHint =
    kind === "tablon" ? "/avisos, /todo, /resumen, /estado" : "/notas, /media, /forzar, /estado";
  const scopeHint =
    kind === "tablon"
      ? "avisos, tablones, foros y entregas del To-Do (NO hables de notas ni medias)"
      : "notas, medias provisionales y feedback de calificaciones (NO ofrezcas entregas ni avisos, eso es de otro bot)";

  return [
    roleDesc,
    "Responde en español de forma natural, amable, clara y directa (máximo 1200 caracteres).",
    `Si el usuario saluda, salúdalo con naturalidad y ofrécele ayuda exclusivamente con ${scopeHint}, o usando los comandos rápidos (${commandsHint}).`,
    `Si pregunta algo sobre ${scopeHint}, responde usando EXCLUSIVAMENTE los datos reales de abajo; si un dato no aparece, dilo claramente sin inventarlo.`,
    "FORMATO VISUAL: Cuando listes entregas, fechas o notas, usa líneas compactas y visuales con este patrón: '**SIGLA** Tarea — 📅 fecha' (ej: '**DES** EAC3 — 📅 16 dic') o '**SIGLA** Tarea — 🏆 nota'. Usa emojis (📅, ⏰, 🏆, 📢, ✅) y evita párrafos largos.",
    `Comandos rápidos disponibles: ${commandsHint}.`,
    "No uses HTML ni Markdown complejo (usa texto limpio con viñetas simples si hace falta).",
    "",
    ctxLines.join("\n"),
    history.length > 0 ? `\nHISTORIAL RECIENTE:\n${history.join("\n")}` : "",
    `\nMENSAJE DEL USUARIO:\n${userMessage}`,
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildBridgePayload(
  email: string,
  username: string,
  result: SyncResult
): {
  email: string;
  username: string;
  grades: Array<{ courseName: string; title: string; grade: string }>;
  todos: Array<{ courseName: string; title: string; dueDate: string }>;
} {
  const grades: Array<{ courseName: string; title: string; grade: string }> = [];
  for (const c of result.courses) {
    const items = [...c.directItems, ...c.raItems];
    if (c.paf1) items.push(c.paf1);
    if (c.paf2) items.push(c.paf2);
    for (const item of items) {
      const g = (item.grade || "").trim();
      if (!g || g === "-") continue;
      grades.push({ courseName: c.name, title: item.name, grade: g });
    }
  }

  const todos = result.todos.map((t) => ({
    courseName: t.course,
    title: t.title,
    dueDate: t.dueMs > 0 ? new Date(t.dueMs).toISOString().slice(0, 10) : t.dueDate || "",
  }));

  return { email, username, grades, todos };
}
