export const MOODLE_BASE =
  (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_MOODLE_BASE ||
  "https://ioc.xtec.cat/campus";

export const STORAGE_KEYS = {
  TOKEN: "ioc_notas_token_v1",
  CACHE: "ioc_notas_cache_v1",
  LANG: "ioc_notas_lang_v1",
  THEME: "ioc_notas_theme_v1",
  EXPEDIENT: "ioc_notas_expedient_v1",
  CYCLE_RECORD: "ioc_notas_cycle_v1",
  TELEGRAM_BOT: "ioc_notas_tg_bot_v1",
  TELEGRAM_TABLON_BOT: "ioc_notas_tg_tablon_bot_v1",
  TELEGRAM_CHAT: "ioc_notas_tg_chat_v1",
  TG_PREFS: "ioc_notas_tg_prefs_v1",
  NEWS_CACHE: "ioc_notas_news_cache_v1",
  TODO_NOTIFIED_CACHE: "ioc_notas_todo_notified_v1",
  SEL_COURSES: "ioc_notas_sel_courses_v1",
  SEL_FORUMS: "ioc_notas_sel_forums_v1",
  AI_API_KEY: "ioc_notas_ai_key_v1",
  HOME_SUMMARY: "ioc_notas_home_summary_v1",
} as const;

export const CAMPUS_IDS = {
  PINNED_FORUM_CMID: 57398,
  FP_TUTORING_COURSE_ID: 840,
  FP_TUTORING_BOOK_MOD_ID: 2046095,
} as const;

export const APP_LIMITS = {
  AUTO_REFRESH_INTERVAL_MS: 15 * 60 * 1000,
  MAX_EXPEDIENT_SNAPSHOTS: 20,
  TODO_LIMIT: 30,
  FORUM_DISCUSSIONS_PER_PAGE: 6,
  MAX_BOOK_CHAPTERS: 8,
  REQUEST_TIMEOUT_MS: 20_000,
} as const;
