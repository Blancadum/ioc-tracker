export interface MoodleSiteInfo {
  userid: number;
  fullname?: string;
  username?: string;
}

export interface MoodleCourse {
  id: number;
  fullname?: string;
  shortname?: string;
}

export interface MoodleForum {
  id: number;
  course: number;
  name?: string;
  type?: string;
}

export interface MoodleCourseModuleInfo {
  cm?: {
    instance?: number;
    course: number;
    name?: string;
  };
}

export interface MoodleGradeItem {
  id: number;
  itemname?: string;
  itemtype?: string;
  gradeformatted?: string;
  feedback?: string;
}

export interface MoodleUserGrade {
  gradeitems?: MoodleGradeItem[];
}

export interface MoodleGradeReport {
  usergrades?: MoodleUserGrade[];
}

export interface MoodleCalendarEvent {
  id: number;
  name?: string;
  courseid?: number;
  course?: {
    fullname?: string;
    shortname?: string;
  };
  timesort?: number;
  timestart?: number;
  timeduration?: number;
}

export interface MoodleCalendarResponse {
  events?: MoodleCalendarEvent[];
}

export interface MoodleForumDiscussion {
  subject?: string;
  name?: string;
  userfullname?: string;
  message?: string;
  timemodified?: number;
  created?: number;
}

export interface MoodleForumDiscussionsResponse {
  discussions?: MoodleForumDiscussion[];
}

export interface MoodleModuleContent {
  fileurl?: string;
  filename?: string;
  filepath?: string;
  content?: string;
  timemodified?: number;
}

export interface MoodleCourseModule {
  id: number;
  modname?: string;
  name?: string;
  contents?: MoodleModuleContent[];
}

export interface MoodleCourseSection {
  modules?: MoodleCourseModule[];
}

export interface MoodleErrorResponse {
  exception?: string;
  errorcode?: string;
  message?: string;
}

export interface MoodleOverviewGrade {
  courseid: number;
  grade?: string | null;
  rawgrade?: string | null;
}

export interface MoodleOverviewGradesResponse {
  grades?: MoodleOverviewGrade[];
}
