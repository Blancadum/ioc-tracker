import "../styles/tokens.css";
import "../styles/base.css";
import "../styles/components.css";
import "../styles/print.css";

import { initAppShell } from "../components/layout";
import { getSessionSnapshot, refreshFromCampus } from "../services/sessionCache";
import { renderInfoModalBody } from "../ui/infoModalRenderer";

const infoTabBody = document.getElementById("infoTabBody") as HTMLDivElement;

const shell = initAppShell("info", {
  onRefresh: async () => {
    const snap = await refreshFromCampus({ lang: shell.getLang() });
    shell.updateStats(snap.courses);
  },
  onLangChange: (lang) => renderInfoModalBody(infoTabBody, lang),
});

const cached = getSessionSnapshot();
if (cached) shell.updateStats(cached.courses);
renderInfoModalBody(infoTabBody, shell.getLang());
