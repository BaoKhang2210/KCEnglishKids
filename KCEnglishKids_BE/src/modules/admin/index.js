const maintenance = require('../../controllers/adminMaintenanceController');
const AdminDashboardController = require('./AdminDashboardController');
const AdminUserController = require('./AdminUserController');
const AdminSettingsController = require('./AdminSettingsController');
const AdminClassroomController = require('./AdminClassroomController');
const AdminScheduleController = require('./AdminScheduleController');
const AdminCurriculumController = require('./AdminCurriculumController');
const AdminActivityController = require('./AdminActivityController');
const AdminAiCurriculumController = require('./AdminAiCurriculumController');

const dashboardController = new AdminDashboardController();
const userController = new AdminUserController();
const settingsController = new AdminSettingsController();
const classroomController = new AdminClassroomController();
const scheduleController = new AdminScheduleController();
const curriculumController = new AdminCurriculumController();
const activityController = new AdminActivityController();
const aiCurriculumController = new AdminAiCurriculumController();

const handlers = {
  // Maintenance / Backup / Integrity delegates
  getStudentCompetency: maintenance.getStudentCompetency,
  resetStaffPassword: maintenance.resetStaffPassword,
  createTeacher: maintenance.createTeacher,
  createChild: maintenance.createChild,
  bulkImportChildren: maintenance.bulkImportChildren,
  updateUser: maintenance.updateUser,
  deleteClassroom: maintenance.deleteClassroom,
  assignStudentsToClassroom: maintenance.assignStudentsToClassroom,
  removeStudentFromClassroom: maintenance.removeStudentFromClassroom,
  assignTeacherToClassroom: maintenance.assignTeacherToClassroom,
  importStudentsFromExcel: maintenance.importStudentsFromExcel,
  getAdminAnalytics: maintenance.getAdminAnalytics,
  exportSystemBackup: maintenance.exportSystemBackup,
  getBackupRestoreOverview: maintenance.getBackupRestoreOverview,
  validateSystemBackup: maintenance.validateSystemBackup,
  restoreSystemBackup: maintenance.restoreSystemBackup,
  createServerSnapshot: maintenance.createServerSnapshot,
  downloadServerSnapshot: maintenance.downloadServerSnapshot,
  deleteServerSnapshot: maintenance.deleteServerSnapshot,

  // OOP Domain Controllers
  ...dashboardController.toHandlers(['getDashboardStats', 'getAuditLogs']),
  ...userController.toHandlers([
    'getUsers',
    'toggleUserStatus',
    'resetChildPin',
    'deleteUser',
    'getUnassignedStudents'
  ]),
  ...settingsController.toHandlers(['getSystemSettings', 'updateSystemSettings']),
  ...classroomController.toHandlers([
    'getClassrooms',
    'getClassroomById',
    'getClassroomFullDetail',
    'createClassroom',
    'updateClassroom',
    'addStudentToClassroom',
    'promoteStudentsToClassroom',
    'rolloverClassroom',
    'exportClassroomExcel',
    'getClassroomCurriculumProgress',
    'updateClassroomCurriculumProgress',
    'getClassroomSessions'
  ]),
  ...scheduleController.toHandlers([
    'getSchedules',
    'createSchedule',
    'updateSchedule',
    'deleteSchedule',
    'getTeacherSchedule',
    'autoAssignCurriculumSchedules',
    'clearScheduleLessons'
  ]),
  ...curriculumController.toHandlers([
    'getCurriculum',
    'getDeepCurriculum',
    'toggleTopicStatus',
    'toggleLessonStatus',
    'createUnit',
    'updateUnit',
    'deleteUnit',
    'createLesson',
    'updateLesson',
    'deleteLesson',
    'createVocabulary',
    'updateVocabulary',
    'deleteVocabulary',
    'getSentencePatterns',
    'createSentencePattern',
    'updateSentencePattern',
    'deleteSentencePattern'
  ]),
  ...activityController.toHandlers([
    'getAdminActivities',
    'getAdminActivityById',
    'createAdminActivity',
    'updateAdminActivity',
    'deleteAdminActivity',
    'toggleActivityStatus'
  ]),
  ...aiCurriculumController.toHandlers([
    'getLessonReadiness',
    'generateCurriculumWithAI',
    'applyAiCurriculum'
  ])
};

module.exports = {
  ...handlers,
  // OOP classes & instances
  AdminDashboardController,
  AdminUserController,
  AdminSettingsController,
  AdminClassroomController,
  AdminScheduleController,
  AdminCurriculumController,
  AdminActivityController,
  AdminAiCurriculumController,
  dashboardController,
  userController,
  settingsController,
  classroomController,
  scheduleController,
  curriculumController,
  activityController,
  aiCurriculumController
};
