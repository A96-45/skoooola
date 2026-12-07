export type LessonStatus = 'online' | 'physical' | 'no_class' | 'not_confirmed';

export type TodayLesson = {
  id: string;
  unitId: string;
  unitCode: string;
  unitName: string;
  day: string;
  time: string;
  venue: string;
  status: LessonStatus;
  lecturer: string;
  onlineLink?: string;
  statusNote?: string;
};

export type Assignment = {
  id: string;
  unitId: string;
  unitCode: string;
  title: string;
  instructions?: string;
  taskDocs?: Array<{ name: string; uri?: string }>;
  type: 'individual' | 'group';
  dueDate: string;
  submitted: boolean;
  submissionStatus?: 'pending' | 'submitted' | 'failed';
  submissionSyncError?: string;
  attemptsUsed?: number;
  maxAttempts?: number;
  lastSubmittedAt?: string;
  lateCutoffAt?: string;
  attemptHistory?: Array<{
    id: string;
    attemptNumber: number;
    submittedAt: string;
    pending: boolean;
    late: boolean;
    grade?: string;
    feedback?: string;
    files: Array<{ name: string; path?: string; localUri?: string }>;
  }>;
  submissionNote?: string;
  submittedFiles?: string[];
  grade?: string;
  feedback?: string;
};

export type Assessment = {
  id: string;
  unitId: string;
  unitCode: string;
  unitName: string;
  type: 'CAT 1' | 'CAT 2' | 'Exam';
  date: string | null;
  venue?: string;
  status: 'upcoming' | 'completed' | 'not_set';
};

export type UnitTopic = {
  id: string;
  title: string;
  description: string;
  progress: 'not_started' | 'in_progress' | 'completed';
};

export type UnitResource = {
  id: string;
  title: string;
  fileName?: string;
  fileSize?: string;
  fileUri?: string;
  storagePath?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  localUri?: string;
  cachedAt?: string;
  category: 'Slides' | 'Notes' | 'Past Paper';
  year?: string;
  uploadedAt: string;
};

export type WeeklyLesson = {
  id: string;
  day: string;
  startTime: string;
  endTime: string;
  venue: string;
  status: LessonStatus;
  onlineLink?: string;
  statusNote?: string;
};

export type UnitAnnouncement = {
  id: string;
  title: string;
  body: string;
  author: string;
  createdAt: string;
};

export type GroupRevision = {
  id: string;
  author: string;
  action: 'created' | 'edited_draft' | 'attached_file' | 'submitted';
  summary: string;
  timestamp: string;
};

export type GroupWorkspace = {
  leaderName: string;
  leaderUserId?: string;
  sharedDraft: string;
  files: Array<{
    id: string;
    name: string;
    addedBy: string;
    addedAt: string;
    uri?: string;
  }>;
  revisions: GroupRevision[];
  submitted: boolean;
  submittedAt?: string;
  submittedBy?: string;
};

export type ClassUnit = {
  id: string;
  code: string;
  title: string;
  description: string;
  lecturers: string[];
  inviteStatus: 'accepted' | 'pending' | 'declined' | 'unassigned';
  invitedEmail?: string;
  enrolledCount: number;
  lessons: WeeklyLesson[];
  myGroupName?: string;
  myGroupId?: string;
  myGroupMembers?: string[];
  myGroupMemberUserIds?: string[];
  myGroupLeaderUserId?: string;
  myGroupTask?: string;
  groupWorkspace?: GroupWorkspace;
  topics: UnitTopic[];
  resources: UnitResource[];
  unitAnnouncements: UnitAnnouncement[];
};

export type ClassMember = {
  id: string;
  serverId?: string;
  userId?: string;
  name: string;
  regNo: string;
  joinedAt: string;
  excludedUnitIds: string[];
};

export type ClassAnnouncement = {
  id: string;
  title: string;
  body: string;
  author: string;
  createdAt: string;
};

export type ClassDetail = {
  id: string;
  name: string;
  joinCode: string;
  university: string;
  programme: string;
  year: string;
  semester: string;
  repName: string;
  isRep: boolean;
  memberCount: number;
  units: ClassUnit[];
  members: ClassMember[];
  announcements: ClassAnnouncement[];
};

export type ClassSummary = {
  id: string;
  name: string;
  code: string;
  year: string;
  semester: string;
  repName: string;
  memberCount: number;
  units: Array<{ id: string; code: string; title: string; lecturer: string }>;
};

export type HomeSummary = {
  greeting: string;
  date: string;
  classLabel: string;
  alertsCount: number;
  todayLessons: TodayLesson[];
  assignments: Assignment[];
  results: StudentResult[];
  assessments: Assessment[];
};

export type StudentResult = {
  id: string;
  assignmentId: string;
  title: string;
  unitId: string;
  unitCode: string;
  type: 'individual' | 'group';
  grade: string;
  feedback?: string;
};

export type AlertItem = {
  id: string;
  unitId?: string;
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  type: 'lesson_change' | 'assignment' | 'group' | 'announcement' | 'assessment' | 'resource' | 'invite' | 'system' | 'submission' | 'grade';
};

export type Unit = {
  id: string;
  title: string;
  code: string;
  description: string;
  lecturers: string[];
};

export type LecturerHomeSummary = {
  greeting: string;
  date: string;
  alertsCount: number;
  pendingInvitesCount: number;
  unconfirmedLessons: TodayLesson[];
  todayLessons: TodayLesson[];
  upcomingLessons: TodayLesson[];
  upcomingDayLabel: string;
  universityUnitSubmissionCards: {
    id: string;
    university: string;
    unitId: string;
    unitCode: string;
    unitName: string;
    submissionCount: number;
    submissions: {
      id: string;
      assignmentTitle: string;
      studentOrGroupName: string;
      isGroup: boolean;
      documentName?: string;
      contentNote: string;
      released: boolean;
    }[];
    deadlineLabel: string;
    deadlineStatus: 'overdue' | 'soon' | 'upcoming' | 'none';
  }[];
};

export type LecturerUnitSummary = {
  id: string;
  code: string;
  title: string;
  description: string;
  className: string;
  university: string;
  enrolledCount: number;
  nextLesson: string;
  nextLessonStatus: LessonStatus;
  pendingSubmissions: number;
  lessons: WeeklyLesson[];
  resources: UnitResource[];
  assessments: Assessment[];
  topics: UnitTopic[];
  unitAnnouncements: UnitAnnouncement[];
};

export type LecturerInvite = {
  id: string;
  unitId: string;
  unitCode: string;
  unitTitle: string;
  className: string;
  university: string;
  invitedBy: string;
  invitedAt: string;
  status: 'pending' | 'accepted' | 'declined';
};

export type LessonHistoryEntry = {
  id: string;
  unitId: string;
  unitCode: string;
  lessonId: string;
  changedBy: string;
  changeSummary: string;
  changedAt: string;
  summary: string;
  editor: string;
  timestamp: string;
};

export type UnitGroupSet = {
  id: string;
  unitId: string;
  name: string;
  published: boolean;
  groups: Array<{
    id: string;
    name: string;
    members: string[];
    memberUserIds?: string[];
    leaderUserId?: string;
    leaderName?: string;
    task?: string;
    submitted?: boolean;
  }>;
};

export type SubmissionRecord = {
  id: string;
  assignmentId: string;
  assignmentTitle: string;
  unitId: string;
  university: string;
  studentOrGroupName: string;
  isGroup: boolean;
  membersSnapshot?: string[];
  submittedAt: string;
  attemptNumber?: number;
  offlineDelivery?: boolean;
  lateSubmission?: boolean;
  gradeHistory?: Array<{ version: number; grade: string; feedback: string; releasedAt: string }>;
  contentNote: string;
  documentName?: string;
  fileUri?: string;
  gradingMode: 'shared' | 'individual' | 'shared_adjusted';
  openedByLecturer?: boolean;
  grade?: string;
  feedback?: string;
  released: boolean;
  syncStatus?: 'draft' | 'pending' | 'uploading' | 'submitted' | 'failed';
};

export type GlobalSearchResult = {
  id: string;
  kind: 'unit' | 'assignment' | 'resource' | 'assessment';
  title: string;
  subtitle: string;
  unitId: string;
  unitCode: string;
  tab?: string;
};
