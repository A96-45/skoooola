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
  fetchCachedMyClassDetails,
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
  createUnitResourceSignedUrl,
  confirmLecturerLesson,
  fetchCachedStudentUnitWorkspace,
  fetchCachedLecturerHomeSummary,
  fetchCachedLecturerUnitWorkspace,
  fetchCachedLecturerUnits,
  fetchLecturerHomeSummary,
  fetchLecturerInvites,
  fetchLecturerUnitById,
  fetchLecturerUnitDetail,
  fetchLecturerUnitWorkspace,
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
  fetchCachedHomeSummary,
  fetchHomeSummary,
  fetchUnitSubmissionsByUniversity,
  gradeAndReleaseSubmission,
  markSubmissionOpened,
  publishGroupSetWithTasks,
  createSubmissionSignedUrl,
  reshuffleGroupSet,
  submitGroupWorkspaceWork,
  submitStudentAssignment,
  updateGroupWorkspaceDraft,
} from './repositories/AssignmentRepository';

export {
  fetchAlerts,
  fetchCachedLecturerAlerts,
  fetchCachedPlanner,
  fetchLecturerAlerts,
  fetchPlanner,
  globalSearch,
  markAlertRead,
  markAllAlertsRead,
} from './repositories/AlertPlannerRepository';
