/**
 * Skola API Client Facade
 *
 * Delegates all academic operations to domain repositories backed by local SQLite
 * (`expo-sqlite`) and `SyncQueue` outbox. Screen components consume this via `useApi()`.
 */

export * from './types';

export {
  addUnitWithScheduleAndInvite,
  claimRepGrant,
  createClassWithRepCode,
  fetchClassDetail,
  fetchClassDetails,
  fetchClassLessonHistory,
  fetchMyClassDetails,
  fetchMyClasses,
  fetchUnitRosterForLecturer,
  issueRepHandoverCode,
  joinClassByCode,
  leaveClass,
  postClassAnnouncement,
  promoteClassYear,
  redeemRepHandoverCode,
  removeClassMember,
  rotateClassJoinCode,
  toggleMemberUnitExclusion,
  toggleUnitExclusion,
} from './repositories/ClassRepository';

export {
  addLecturerPdfResource,
  addLecturerTopic,
  addLecturerUnitAnnouncement,
  confirmLecturerLesson,
  fetchLecturerHomeSummary,
  fetchLecturerInvites,
  fetchLecturerUnitById,
  fetchLecturerUnitDetail,
  fetchLecturerUnits,
  fetchStudentUnitWorkspace,
  fetchUnitGroupSets,
  fetchUnits,
  moveLecturerTopic,
  postLecturerUnitAnnouncement,
  respondToLecturerInvite,
  setLecturerAssessmentDate,
  toggleTopicProgress,
  updateLecturerLesson,
  updateLessonStatusByLecturer,
  upsertLecturerAssessment,
} from './repositories/UnitRepository';

export {
  attachGroupWorkspaceFiles,
  createAssignmentWithAutoGroups,
  fetchHomeSummary,
  fetchUnitSubmissionsByUniversity,
  gradeAndReleaseSubmission,
  markSubmissionOpened,
  publishGroupSetWithTasks,
  reshuffleGroupSet,
  submitGroupWorkspaceWork,
  submitStudentAssignment,
  updateGroupWorkspaceDraft,
} from './repositories/AssignmentRepository';

export {
  fetchAlerts,
  fetchLecturerAlerts,
  fetchPlanner,
  globalSearch,
  markAlertRead,
} from './repositories/AlertPlannerRepository';
