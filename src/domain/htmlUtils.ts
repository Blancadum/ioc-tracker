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

export function cleanMoodleText(
  rawHtml?: string | null,
  preserveBreaks = false,
  preserveLinks = false
): string {
  const s = preserveBreaks
    ? String(rawHtml || "")
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/(p|div|li|h[1-6]|tr)>/gi, "\n")
    : String(rawHtml || "");
  const doc = new DOMParser().parseFromString(s, "text/html");
  if (preserveLinks) {
    doc.body.querySelectorAll("a[href]").forEach((a) => {
      const rawHref = (a.getAttribute("href") || "").trim();
      if (!rawHref || rawHref.startsWith("#") || /^javascript:/i.test(rawHref)) return;
      let href = rawHref;
      if (href.startsWith("/")) href = `https://ioc.xtec.cat${href}`;
      else if (!/^https?:\/\//i.test(href)) href = `https://ioc.xtec.cat/campus/${href}`;
      if (!/^https?:\/\//i.test(href)) return;
      const label = (a.textContent || "").trim();
      a.textContent = !label || label === href ? href : `[${label}](${href})`;
    });
  }
  const txt = (doc.body.textContent || "").trim();
  return preserveBreaks ? txt.replace(/\n{3,}/g, "\n\n") : txt;
}

export function abbreviateCourseName(rawName: string): string {
  const clean = String(rawName || "")
    .replace(/^★\s*/, "")
    .replace(/^(?:[A-Z]{2,5}\s+\d{3,5}|\d{3,5}[-\s]+TRS|\[[A-Z]{2,5}\]|M\d{1,2})\s*[-–:]?\s*/i, "")
    .trim();
  if (!clean) return String(rawName || "").trim();

  const rules: Array<[RegExp, string]> = [
    [/desplegament/i, "DESP"],
    [/interf[ií]cies/i, "INT"],
    [/digitalitzaci[oó]/i, "DIG"],
    [/itinerari\s+personal/i, "IPO"],
    [/entorns\s+de\s+desenvolupament/i, "ENT"],
    [/programaci[oó]/i, "PROG"],
    [/bases\s+de\s+dades/i, "BBDD"],
    [/llenguatges?\s+de\s+marques/i, "LM"],
    [/sistemes\s+inform[aà]tics/i, "SI"],
    [/entorn\s+client/i, "DWEC"],
    [/entorn\s+servidor/i, "DWES"],
    [/projecte/i, "PROJ"],
    [/empresa\s+i\s+iniciativa/i, "EIE"],
    [/angl[eè]s/i, "ANG"],
    [/atenci[oó]\s+a\s+l['’]estudiant/i, "ATENCIÓ"],
  ];
  for (const [pattern, abbr] of rules) {
    if (pattern.test(clean)) return abbr;
  }

  const firstWord = clean.split(/\s+/)[0].replace(/[^A-Za-zÀ-ÿ0-9]/g, "");
  return (firstWord.slice(0, 4) || clean.slice(0, 4)).toUpperCase();
}

export function getNewsItemAnchor(courseId: number, subject: string, timeMs: number): string {
  const slug = subject
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 36);
  return `news-${courseId}-${timeMs || 0}-${slug || "item"}`;
}

export function formatMessageWithLinks(text: string): string {
  const escaped = escapeHtml(text);
  const withMdLinks = escaped.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s<)]+)\)/g,
    '<a href="$2" target="_blank" rel="noopener noreferrer" style="color: var(--primary); text-decoration: underline;">$1</a>'
  );
  return withMdLinks.replace(
    /(^|[\s(>])(https?:\/\/[^\s<)]+)/g,
    '$1<a href="$2" target="_blank" rel="noopener noreferrer" style="color: var(--primary); text-decoration: underline;">$2</a>'
  );
}
