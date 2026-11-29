import { STORAGE_KEYS } from "../config/constants";
import { storageService } from "../services/storage";
import type {
  CourseReport,
  DiscoveredForum,
  Language,
  NewsGroup,
  StatusType,
  TabId,
  Theme,
  TodoItem,
} from "../types/app";
import type { MoodleCourse, MoodleSiteInfo } from "../types/moodle";

export interface AppState {
  lang: Language;
  theme: Theme;
  activeTab: TabId;
  discoveredCourses: MoodleCourse[];
  discoveredForums: DiscoveredForum[];
  userInfo: MoodleSiteInfo | null;
  courses: CourseReport[];
  todos: TodoItem[];
  news: NewsGroup[];
  directGradedCount: number;
  newCount: number;
  isLoading: boolean;
  hasWorkspaceData: boolean;
  status: { message: string; type: StatusType } | null;
}

type Listener = (state: AppState) => void;

function readInitialLang(): Language {
  const saved = storageService.getString(STORAGE_KEYS.LANG);
  return saved === "es" ? "es" : "ca";
}

function readInitialTheme(): Theme {
  const saved = storageService.getString(STORAGE_KEYS.THEME);
  return saved === "dark" ? "dark" : "light";
}

export function createStore() {
  const hasToken = Boolean(storageService.getString(STORAGE_KEYS.TOKEN));
  let state: AppState = {
    lang: readInitialLang(),
    theme: readInitialTheme(),
    activeTab: hasToken ? "grades" : "settings",
    discoveredCourses: [],
    discoveredForums: [],
    userInfo: null,
    courses: [],
    todos: [],
    news: [],
    directGradedCount: 0,
    newCount: 0,
    isLoading: false,
    hasWorkspaceData: false,
    status: null,
  };

  const listeners = new Set<Listener>();

  return {
    getState(): AppState {
      return state;
    },
    setState(patch: Partial<AppState>): void {
      state = { ...state, ...patch };
      for (const listener of listeners) {
        listener(state);
      }
    },
    subscribe(listener: Listener): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export type AppStore = ReturnType<typeof createStore>;
