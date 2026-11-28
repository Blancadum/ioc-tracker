import { STORAGE_KEYS } from "../config/constants";
import { cleanMoodleText, escapeHtml } from "../domain/htmlUtils";
import { storageService } from "../services/storage";
import type { DiscoveredForum } from "../types/app";
import type { MoodleCourse } from "../types/moodle";

export function renderSelectorLists(params: {
  courses: MoodleCourse[];
  forums: DiscoveredForum[];
  coursesCheckList: HTMLElement;
  forumsCheckList: HTMLElement;
  selectAllCourses: HTMLInputElement;
  selectAllForums: HTMLInputElement;
  selectorSection: HTMLElement;
}): void {
  const savedCourses = storageService.getSavedSet(STORAGE_KEYS.SEL_COURSES);
  const savedForums = storageService.getSavedSet(STORAGE_KEYS.SEL_FORUMS);

  params.coursesCheckList.innerHTML = "";
  for (const c of params.courses) {
    const checked = savedCourses ? savedCourses.has(String(c.id)) : true;
    const lbl = document.createElement("label");
    lbl.innerHTML = `<input type="checkbox" class="course-chk" value="${c.id}" ${checked ? "checked" : ""} /> <span>${escapeHtml(c.fullname || c.shortname || c.id)}</span>`;
    params.coursesCheckList.appendChild(lbl);
  }

  params.forumsCheckList.innerHTML = "";
  for (const f of params.forums) {
    const checked = savedForums ? savedForums.has(String(f.id)) : true;
    const labelText = f.pinned
      ? `★ ${cleanMoodleText(f.name)}`
      : `${f.courseName} — ${cleanMoodleText(f.name)}`;
    const lbl = document.createElement("label");
    lbl.innerHTML = `<input type="checkbox" class="forum-chk" value="${f.id}" ${checked ? "checked" : ""} /> <span>${escapeHtml(labelText)}</span>`;
    params.forumsCheckList.appendChild(lbl);
  }

  const syncMaster = (master: HTMLInputElement, cls: string) => {
    const boxes = [...document.querySelectorAll<HTMLInputElement>(`.${cls}`)];
    master.checked = boxes.length > 0 && boxes.every((b) => b.checked);
  };

  syncMaster(params.selectAllCourses, "course-chk");
  syncMaster(params.selectAllForums, "forum-chk");

  params.coursesCheckList.querySelectorAll(".course-chk").forEach((b) =>
    b.addEventListener("change", () => syncMaster(params.selectAllCourses, "course-chk"))
  );
  params.forumsCheckList.querySelectorAll(".forum-chk").forEach((b) =>
    b.addEventListener("change", () => syncMaster(params.selectAllForums, "forum-chk"))
  );

  params.selectorSection.classList.add("show");
}
