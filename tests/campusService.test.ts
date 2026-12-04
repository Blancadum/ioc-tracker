import { beforeEach, describe, expect, it, vi } from "vitest";
import { CAMPUS_IDS } from "../src/config/constants";
import {
  clearBookChapterCache,
  fetchNewsAnnouncements,
  fetchTodoItems,
} from "../src/domain/campusService";
import type { MoodleClient } from "../src/services/moodleClient";

describe("campusService optimizations", () => {
  beforeEach(() => {
    clearBookChapterCache();
  });

  it("caches book chapters by fileurl and timemodified", async () => {
    const fetchText = vi.fn().mockResolvedValue("<p>Capítol de prova</p>");
    const call = vi.fn().mockImplementation(async (_token: string, wsfunction: string) => {
      if (wsfunction === "core_course_get_contents") {
        return [
          {
            modules: [
              {
                id: CAMPUS_IDS.FP_TUTORING_BOOK_MOD_ID,
                modname: "book",
                name: "Butlletins",
                contents: [
                  {
                    filename: "index.html",
                    filepath: "/1/",
                    fileurl: "https://ioc.xtec.cat/campus/pluginfile.php/1/index.html",
                    timemodified: 1700000000,
                  },
                ],
              },
            ],
          },
        ];
      }
      return {};
    });

    const mockClient = {
      call,
      fetchAuthenticatedText: fetchText,
    } as unknown as MoodleClient;

    const first = await fetchNewsAnnouncements("tok", [], {}, "Avisos importants", mockClient);
    const second = await fetchNewsAnnouncements("tok", [], {}, "Avisos importants", mockClient);

    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
    expect(fetchText).toHaveBeenCalledTimes(1);
  });

  it("links closing dates for surveys and timeduration events in fetchTodoItems", async () => {
    const call = vi.fn().mockResolvedValue({
      events: [
        {
          id: 1,
          name: "FPO_ALU_MOD - Enquesta hauria d'estar completat",
          courseid: 10,
          timestart: 1797420480,
          timesort: 1797420480,
          timeduration: 0,
        },
        {
          id: 2,
          name: "FPO_ALU_MOD - Enquesta (Tancament de l'enquesta)",
          courseid: 10,
          timestart: 1797634500,
          timesort: 1797634500,
          timeduration: 0,
        },
      ],
    });
    const mockClient = { call } as unknown as MoodleClient;

    const items = await fetchTodoItems("tok", { 10: "DAW" }, mockClient);
    expect(items).toHaveLength(2);
    expect(items[0].endMs).toBe(1797634500 * 1000);
  });
});
