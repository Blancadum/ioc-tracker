import { describe, expect, it } from "vitest";
import {
  abbreviateCourseName,
  cleanMoodleGrade,
  cleanMoodleText,
  escapeHtml,
  formatMessageWithLinks,
} from "../src/domain/htmlUtils";

describe("htmlUtils", () => {
  it("escapes HTML special characters", () => {
    expect(escapeHtml(`<script>"a"&'b'</script>`)).toBe(
      "&lt;script&gt;&quot;a&quot;&amp;'b'&lt;/script&gt;"
    );
  });

  it("cleans Moodle grade HTML with pass/fail icons", () => {
    expect(cleanMoodleGrade('<i class="fa fa-check"></i> 8,50')).toBe("✓ 8,50");
    expect(cleanMoodleGrade('<i class="fa fa-times"></i> 3,00')).toBe("✕ 3,00");
    expect(cleanMoodleGrade("-")).toBe("-");
    expect(cleanMoodleGrade("")).toBe("-");
  });

  it("cleans Moodle text and optionally preserves line breaks", () => {
    expect(cleanMoodleText("<p>Hola<br>mon</p><p>Adeu</p>", true)).toBe("Hola\nmon\nAdeu");
    expect(cleanMoodleText("<b>EAC1</b>")).toBe("EAC1");
  });

  it("preserves links when requested and renders them safely", () => {
    const cleaned = cleanMoodleText(
      '<p>Consulta <a href="https://ioc.xtec.cat/paf">Horaris PAF</a> i <a href="/mod/page/view.php?id=1">Seus</a></p>',
      true,
      true
    );
    expect(cleaned).toBe(
      "Consulta [Horaris PAF](https://ioc.xtec.cat/paf) i [Seus](https://ioc.xtec.cat/mod/page/view.php?id=1)"
    );
    const rendered = formatMessageWithLinks(cleaned);
    expect(rendered).toContain('href="https://ioc.xtec.cat/paf"');
    expect(rendered).toContain(">Horaris PAF</a>");
    expect(rendered).toContain('href="https://ioc.xtec.cat/mod/page/view.php?id=1"');
  });

  it("abbreviates IOC course names to core tags", () => {
    expect(abbreviateCourseName("DAW 0614 Desplegament d'Aplicacions Web")).toBe("DESP");
    expect(abbreviateCourseName("DAW 0615 Disseny d'Interfícies Web")).toBe("INT");
    expect(abbreviateCourseName("1665-TRS Digitalització aplicada als sectors productius")).toBe("DIG");
    expect(abbreviateCourseName("1710 TRS Itinerari personal per a l'ocupabilitat II")).toBe("IPO");
    expect(abbreviateCourseName("DA2 0487 Entorns de desenvolupament")).toBe("ENT");
  });
});
