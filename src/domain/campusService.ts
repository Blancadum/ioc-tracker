import { APP_LIMITS, CAMPUS_IDS } from "../config/constants";
import { moodleClient, type MoodleClient } from "../services/moodleClient";
import type {
  CourseReport,
  DiscoveredForum,
  GradeCache,
  NewsGroup,
  NewsItem,
  TodoItem,
} from "../types/app";
import type {
  MoodleCalendarResponse,
  MoodleCourse,
  MoodleCourseModuleInfo,
  MoodleCourseSection,
  MoodleForum,
  MoodleForumDiscussionsResponse,
  MoodleGradeReport,
  MoodleSiteInfo,
} from "../types/moodle";
import { parseCourseReports } from "./gradeParser";
import { cleanMoodleText } from "./htmlUtils";

export interface CatalogDiscoveryResult {
  userInfo: MoodleSiteInfo;
  courses: MoodleCourse[];
  forums: DiscoveredForum[];
}

export interface CampusSyncResult {
  courses: CourseReport[];
  todos: TodoItem[];
  news: NewsGroup[];
  nextCache: GradeCache;
  directGradedCount: number;
  newCount: number;
  newAlerts: string[];
}

export function buildCourseMap(courses: MoodleCourse[]): Record<number, string> {
  const map: Record<number, string> = {};
  for (const c of courses) {
    map[c.id] = c.fullname || c.shortname || `Curs ${c.id}`;
  }
  return map;
}

export async function discoverCatalog(
  token: string,
  client: MoodleClient = moodleClient
): Promise<CatalogDiscoveryResult> {
  const userInfo = await client.call<MoodleSiteInfo>(token, "core_webservice_get_site_info");
  const courses =
    (await client.call<MoodleCourse[]>(token, "core_enrol_get_users_courses", {
      userid: userInfo.userid,
    })) || [];

  const courseMap = buildCourseMap(courses);
  const params: Record<string, number> = {};
  courses.forEach((c, idx) => {
    params[`courseids[${idx}]`] = c.id;
  });

  let forums: MoodleForum[] = [];
  if (courses.length > 0) {
    try {
      forums = (await client.call<MoodleForum[]>(token, "mod_forum_get_forums_by_courses", params)) || [];
    } catch {
      forums = [];
    }
  }

  const newsForums: DiscoveredForum[] = forums
    .filter(
      (f) =>
        f.type === "news" ||
        /avis|not[ií]c|tauler|tabl[oó]n|butllet[ií]|bolet[ií]n|tutor/i.test(f.name || "")
    )
    .map((f) => ({ ...f, courseName: courseMap[f.course] || "IOC", pinned: false }));

  try {
    const cmInfo = await client.call<MoodleCourseModuleInfo>(token, "core_course_get_course_module", {
      cmid: CAMPUS_IDS.PINNED_FORUM_CMID,
    });
    if (cmInfo?.cm?.instance) {
      const pid = cmInfo.cm.instance;
      const existing = newsForums.find((f) => f.id === pid);
      if (existing) {
        existing.pinned = true;
      } else {
        newsForums.unshift({
          id: pid,
          course: cmInfo.cm.course,
          courseName: courseMap[cmInfo.cm.course] || "IOC",
          name: cmInfo.cm.name || "Tauler / Butlletí important",
          pinned: true,
        });
      }
    }
  } catch {
    // Opcional segons permisos del curs
  }

  return { userInfo, courses, forums: newsForums };
}

export async function fetchTodoItems(
  token: string,
  courseMap: Record<number, string>,
  client: MoodleClient = moodleClient
): Promise<TodoItem[]> {
  const nowSec = Math.floor(Date.now() / 1000) - 86400;
  try {
    const cal = await client.call<MoodleCalendarResponse>(
      token,
      "core_calendar_get_action_events_by_timesort",
      {
        timesortfrom: nowSec,
        limitnum: APP_LIMITS.TODO_LIMIT,
      }
    );
    const events = cal.events || [];
    const mapped: TodoItem[] = events
      .map((ev) => {
        const ts = (ev.timesort || ev.timestart || 0) * 1000;
        const endMs =
          ev.timestart && ev.timeduration && ev.timeduration > 0
            ? (ev.timestart + ev.timeduration) * 1000
            : undefined;
        return {
          id: ev.id,
          title: cleanMoodleText(ev.name),
          course:
            (ev.course && (ev.course.fullname || ev.course.shortname)) ||
            (ev.courseid !== undefined ? courseMap[ev.courseid] : undefined) ||
            "IOC",
          dueMs: ts,
          dueDate: new Date(ts).toISOString().slice(0, 10),
          ...(endMs ? { endMs } : {}),
        };
      })
      .sort((a, b) => a.dueMs - b.dueMs);

    // Enlazamos la fecha de cierre si una encuesta tiene evento "hauria d'estar completat" y otro "(Tancament de l'enquesta)"
    for (const item of mapped) {
      if (!item.endMs && /hauria d['’]estar completat/i.test(item.title)) {
        const base = item.title.replace(/\s*hauria d['’]estar completat.*$/i, "").trim().toLowerCase();
        const closeMatch = mapped.find(
          (other) =>
            other.id !== item.id &&
            other.dueMs > item.dueMs &&
            /tancament|cierre|close/i.test(other.title) &&
            other.title.toLowerCase().includes(base)
        );
        if (closeMatch) item.endMs = closeMatch.dueMs;
      }
    }

    return mapped;
  } catch {
    return [];
  }
}

const bookChapterCache = new Map<string, string>();

export function clearBookChapterCache(): void {
  bookChapterCache.clear();
}

export async function fetchNewsAnnouncements(
  token: string,
  selectedForums: DiscoveredForum[],
  courseMap: Record<number, string>,
  importantLabel: string,
  client: MoodleClient = moodleClient
): Promise<NewsGroup[]> {
  try {
    const discussionsList = await Promise.all(
      selectedForums.map(async (f): Promise<NewsItem[]> => {
        try {
          const res = await client.call<MoodleForumDiscussionsResponse>(
            token,
            "mod_forum_get_forum_discussions",
            {
              forumid: f.id,
              perpage: APP_LIMITS.FORUM_DISCUSSIONS_PER_PAGE,
            }
          );
          const isPinned = f.pinned;
          return (res.discussions || []).map((d) => ({
            courseId: f.course,
            course: isPinned
              ? `★ ${courseMap[f.course] || cleanMoodleText(f.name) || "Butlletí destacat"}`
              : courseMap[f.course] || cleanMoodleText(f.name) || "IOC",
            pinned: isPinned,
            forum: cleanMoodleText(f.name),
            subject: cleanMoodleText(d.subject || d.name),
            author: cleanMoodleText(d.userfullname || ""),
            message: cleanMoodleText(d.message || "", true, true),
            timeMs: (d.timemodified || d.created || 0) * 1000,
          }));
        } catch {
          return [];
        }
      })
    );

    const byCourse = new Map<number, NewsGroup>();
    for (const item of discussionsList.flat()) {
      if (!byCourse.has(item.courseId)) {
        byCourse.set(item.courseId, {
          course: item.course,
          pinned: item.pinned,
          latestMs: 0,
          items: [],
        });
      }
      const group = byCourse.get(item.courseId)!;
      if (item.pinned && !group.pinned) {
        group.pinned = true;
        group.course = item.course;
      }
      const isDuplicate = group.items.some(
        (existing) => existing.subject === item.subject && existing.timeMs === item.timeMs
      );
      if (!isDuplicate) {
        group.items.push(item);
        if (item.timeMs > group.latestMs) group.latestMs = item.timeMs;
      }
    }

    const groups = Array.from(byCourse.values());
    for (const g of groups) g.items.sort((a, b) => b.timeMs - a.timeMs);
    groups.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.latestMs - a.latestMs;
    });

    // Butlletins de tutoria FP (Moodle Book dins curs 840 [FC] Atenció a l'estudiant)
    try {
      const sections = await client.call<MoodleCourseSection[]>(
        token,
        "core_course_get_contents",
        { courseid: CAMPUS_IDS.FP_TUTORING_COURSE_ID }
      );
      let bookMod = null;
      for (const sec of sections || []) {
        for (const m of sec.modules || []) {
          if (
            m.id === CAMPUS_IDS.FP_TUTORING_BOOK_MOD_ID ||
            (m.modname === "book" && /butllet/i.test(m.name || ""))
          ) {
            bookMod = m;
            break;
          }
        }
        if (bookMod) break;
      }

      if (bookMod && Array.isArray(bookMod.contents)) {
        const structureTitles = new Map<string, string>();
        const structureEntry = bookMod.contents.find((c) => c.filename === "structure");
        if (structureEntry?.content) {
          try {
            const parsed = JSON.parse(structureEntry.content) as Array<{
              title?: string;
              href?: string;
              subitems?: Array<{ title?: string; href?: string }>;
            }>;
            const collect = (nodes: typeof parsed) => {
              for (const node of nodes || []) {
                if (node.href && node.title) {
                  structureTitles.set(node.href.replace(/^\/+/, ""), cleanMoodleText(node.title));
                }
                if (node.subitems) collect(node.subitems);
              }
            };
            collect(parsed);
          } catch {
            // ignore malformed structure JSON
          }
        }

        const htmlChapters = bookMod.contents.filter((ch) => {
          if (!ch.fileurl || ch.filename === "structure") return false;
          const fname = (ch.filename || "").toLowerCase();
          return !fname || /\.html?$/i.test(fname);
        });

        const chapterItems: NewsItem[] = await Promise.all(
          htmlChapters.map(async (ch) => {
            const cacheKey = `${ch.fileurl}::${ch.timemodified || 0}`;
            let text = bookChapterCache.get(cacheKey) ?? "";
            if (!bookChapterCache.has(cacheKey)) {
              try {
                const raw = await client.fetchAuthenticatedText(ch.fileurl!, token);
                if (raw) {
                  text = cleanMoodleText(raw, true, true);
                  if (bookChapterCache.size >= 100) bookChapterCache.clear();
                  bookChapterCache.set(cacheKey, text);
                }
              } catch {
                // CORS o error de xarxa en pluginfile.php
              }
            }

            const relPath = `${(ch.filepath || "").replace(/^\/+|\/+$/g, "")}/${ch.filename || ""}`.replace(
              /^\/+/,
              ""
            );
            const structureTitle = structureTitles.get(relPath);
            const firstLine = text
              .split("\n")
              .map((l) => l.trim())
              .find((l) => l.length > 0);
            const rawTitle = cleanMoodleText(ch.filename || ch.filepath || "");
            const timeMs = (ch.timemodified || 0) * 1000;
            const fallbackDate = timeMs ? new Date(timeMs).toLocaleDateString("ca-ES") : "";
            const chapterTitle =
              structureTitle ||
              (firstLine ? firstLine.slice(0, 80) : "") ||
              (rawTitle && !/^index\.html?$/i.test(rawTitle) ? rawTitle : "") ||
              (fallbackDate ? `Butlletí (${fallbackDate})` : "Butlletí");

            return {
              courseId: CAMPUS_IDS.FP_TUTORING_COURSE_ID,
              course: importantLabel,
              pinned: true,
              forum: bookMod.name || "Butlletins de tutoria",
              subject: chapterTitle,
              author: "Tutoria FP · IOC",
              message: text || "(Obre el campus per veure el detall complet d'aquest capítol)",
              timeMs,
            };
          })
        );

        if (chapterItems.length > 0) {
          chapterItems.sort((a, b) => b.timeMs - a.timeMs);
          groups.unshift({
            course: importantLabel,
            pinned: true,
            latestMs: chapterItems[0].timeMs || Date.now(),
            items: chapterItems.slice(0, APP_LIMITS.MAX_BOOK_CHAPTERS),
          });
        }
      }
    } catch {
      // Opcional segons permisos del curs 840
    }

    return groups;
  } catch {
    return [];
  }
}

export async function syncCampusData(
  params: {
    token: string;
    userid: number;
    allCourses: MoodleCourse[];
    activeCourses: MoodleCourse[];
    activeForums: DiscoveredForum[];
    selectedCourseIds: Set<string>;
    previousCache: GradeCache;
    importantLabel: string;
  },
  client: MoodleClient = moodleClient
): Promise<CampusSyncResult> {
  const courseMap = buildCourseMap(params.allCourses);

  const [reports, todos, news] = await Promise.all([
    Promise.all(
      params.activeCourses.map(async (c) => {
        try {
          const rep = await client.call<MoodleGradeReport>(
            params.token,
            "gradereport_user_get_grade_items",
            { courseid: c.id, userid: params.userid }
          );
          return { course: c, rep };
        } catch {
          return { course: c, rep: null };
        }
      })
    ),
    fetchTodoItems(params.token, courseMap, client),
    fetchNewsAnnouncements(
      params.token,
      params.activeForums,
      courseMap,
      params.importantLabel,
      client
    ),
  ]);

  const filteredTodos = todos.filter((ev) => {
    const matchCourse = params.activeCourses.find((c) => (c.fullname || c.shortname) === ev.course);
    return !matchCourse || params.selectedCourseIds.has(String(matchCourse.id));
  });

  const parsed = parseCourseReports(reports, params.previousCache);

  return {
    ...parsed,
    todos: filteredTodos,
    news,
  };
}
