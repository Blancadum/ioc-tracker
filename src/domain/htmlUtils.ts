export function escapeHtml(str: unknown): string {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function cleanMoodleGrade(rawHtml?: string | null): string {
  const s = String(rawHtml || "");
  const isPass = /fa-check|Aprobado|Aprovat/i.test(s);
  const isFail = /fa-times|Suspenso|Suspès/i.test(s);
  const doc = new DOMParser().parseFromString(s, "text/html");
  const text = (doc.body.textContent || "").trim() || "-";
  if (text === "-") return "-";
  if (isPass) return `✓ ${text}`;
  if (isFail) return `✕ ${text}`;
  return text;
}

export function cleanMoodleText(rawHtml?: string | null, preserveBreaks = false): string {
  const s = preserveBreaks
    ? String(rawHtml || "")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    : String(rawHtml || "");
  const doc = new DOMParser().parseFromString(s, "text/html");
  const txt = (doc.body.textContent || "").trim();
  return preserveBreaks ? txt.replace(/\n{3,}/g, "\n\n") : txt;
}
