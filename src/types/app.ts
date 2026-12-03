export type Language = "ca" | "es";
export type Theme = "light" | "dark";
export type TabId = "home" | "grades" | "cycle" | "todo" | "news" | "expedient" | "info" | "settings";
export type StatusType = "info" | "success" | "error" | "";

export interface DiscoveredForum {
  id: number;
  course: number;
  name?: string;
  type?: string;
  courseName: string;
  pinned: boolean;
}

export interface GradeEntry {
  name: string;
  grade: string;
  isNew: boolean;
  feedback?: string;
}

export interface CourseReport {
  name: string;
  directItems: GradeEntry[];
  raItems: GradeEntry[];
  paf1: GradeEntry | null;
  paf2: GradeEntry | null;
}

export interface DirectNumericStats {
  count: number;
  total: number;
  avg: number;
}

export interface TodoItem {
  id: number;
  title: string;
  course: string;
  dueMs: number;
  dueDate: string;
  endMs?: number;
}

export interface NewsItem {
  courseId: number;
  course: string;
  pinned: boolean;
  forum: string;
  subject: string;
  author: string;
  message: string;
  timeMs: number;
}

export interface NewsGroup {
  course: string;
  pinned: boolean;
  latestMs: number;
  items: NewsItem[];
}

export interface ExpedientSnapshot {
  id: number;
  date: string;
  student: string;
  gradedCount: number;
  courses: CourseReport[];
}

export interface ClosedModuleEntry {
  id: string;
  name: string;
  grade: number;
  hours?: number;
  term?: string;
}

export interface HomeSummaryItem {
  id: string;
  course: string;
  title: string;
  summary: string;
  targetAnchor: string;
}

export interface HomeSummaryBoard {
  generatedAt: number;
  provider: "gemini" | "openai" | "local";
  items: HomeSummaryItem[];
}

export type GradeCache = Record<string, string>;
