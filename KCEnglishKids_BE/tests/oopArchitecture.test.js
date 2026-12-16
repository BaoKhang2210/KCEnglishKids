const test = require('node:test');
const assert = require('node:assert/strict');
const {
  AppError,
  BadRequestError,
  NotFoundError,
  ConflictError,
  BaseController,
  BaseService
} = require('../src/core');
const { errorHandler } = require('../src/middlewares/errorMiddleware');
const {
  ActivityGrader,
  GradingStrategy,
  LearningService
} = require('../src/modules/learning');
const {
  ParentNoteService,
  LessonPlanService,
  PronunciationService,
  ClassGapService,
  ContentAuditService
} = require('../src/modules/ai');

test('AppError hierarchy sets statusCode, operational flag and flows cleanly through errorHandler', () => {
  const err = new ConflictError('Duplicate submission', { field: 'submissionId' });
  assert.ok(err instanceof AppError);
  assert.ok(err instanceof Error);
  assert.equal(err.statusCode, 409);
  assert.equal(err.isOperational, true);

  let statusCode;
  let payload;
  const res = {
    statusCode: 200,
    status(code) { statusCode = code; return this; },
    json(body) { payload = body; return this; }
  };
  errorHandler(err, {}, res, () => {});
  assert.equal(statusCode, 409);
  assert.equal(payload.success, false);
  assert.equal(payload.message, 'Duplicate submission');
  assert.deepEqual(payload.details, { field: 'submissionId' });
});

test('BaseController.toHandlers preserves `this` context and forwards async errors to next', async () => {
  class SampleController extends BaseController {
    constructor(prefix) {
      super();
      this.prefix = prefix;
    }
    async greet(req, res) {
      return this.ok(res, { message: `${this.prefix}:${req.params.name}` });
    }
    async explode() {
      throw new NotFoundError('Item missing');
    }
  }

  const ctrl = new SampleController('hello');
  const { greet, explode } = ctrl.toHandlers(['greet', 'explode']);

  let statusCode;
  let body;
  const res = {
    status(code) { statusCode = code; return this; },
    json(data) { body = data; return this; }
  };

  // Call detached handler without `ctrl.` prefix (just like Express router does)
  await greet({ params: { name: 'Koko' } }, res, () => {});
  assert.equal(statusCode, 200);
  assert.deepEqual(body, { success: true, data: { message: 'hello:Koko' } });

  let forwarded;
  await explode({}, res, (err) => { forwarded = err; });
  assert.ok(forwarded instanceof NotFoundError);
  assert.equal(forwarded.statusCode, 404);
});

test('BaseService validates ObjectIds and rejects malformed identifiers with BadRequestError', () => {
  const svc = new BaseService();
  assert.equal(svc.isValidObjectId('507f1f77bcf86cd799439011'), true);
  assert.equal(svc.isValidObjectId('invalid-id'), false);
  assert.throws(() => svc.assertValidObjectId('bad', 'Bad ID'), (err) => err instanceof BadRequestError && err.statusCode === 400);
});

test('ActivityGrader supports custom GradingStrategy via Open/Closed extension', () => {
  class CustomAudioMatchStrategy extends GradingStrategy {
    grade(activity, question, answer) {
      if (activity.activityType !== 'CUSTOM_AUDIO') return null;
      return answer.audioScore >= (question.minScore || 80);
    }
  }

  const grader = new ActivityGrader([new CustomAudioMatchStrategy()]);
  const activity = {
    activityType: 'CUSTOM_AUDIO',
    questions: [
      { correctAnswer: 'apple', minScore: 70 },
      { correctAnswer: 'banana', minScore: 90 }
    ]
  };
  const graded = grader.grade(activity, [
    { questionIndex: 0, audioScore: 75 },
    { questionIndex: 1, audioScore: 80 }
  ]);
  assert.equal(graded[0].isCorrect, true);
  assert.equal(graded[1].isCorrect, false);
});

test('LearningService supports constructor dependency injection without touching real DB', async () => {
  const mockModels = {
    User: { exists: async () => null },
    Lesson: { exists: async () => { throw new Error('Should short-circuit before Lesson.exists'); } }
  };
  const svc = new LearningService({ models: mockModels });
  await assert.rejects(
    () => svc.getOrCreateSession('507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012'),
    (err) => err instanceof BadRequestError && err.statusCode === 400
  );
});

test('AI OOP services isolate instance state (e.g. LessonPlanService cache) and load Express app cleanly', async () => {
  const planA = new LessonPlanService({ gemini: { configuration: () => ({ enabled: false }) } });
  const planB = new LessonPlanService({ gemini: { configuration: () => ({ enabled: false }) } });
  assert.notEqual(planA.planCache, planB.planCache);

  const noteService = new ParentNoteService({ gemini: { configuration: () => ({ enabled: false }) } });
  const note = await noteService.generateParentNote({
    studentName: 'Bé An',
    averageAccuracy: 90,
    completedLessons: 3,
    totalStars: 9,
    streak: 2,
    recentLesson: 'Animals',
    scope: 'all_time'
  });
  assert.equal(note.source, 'template');
  assert.equal(note.options.length, 3);

  const pronunciation = new PronunciationService();
  assert.equal(pronunciation.evaluatePronunciation({ targetWord: 'Apple', spokenTranscript: 'apple' }).score, 100);

  const gapSvc = new ClassGapService();
  assert.equal(gapSvc.detectClassGaps({ students: [], vocabularies: [], masteryRows: [] }).meta.gapCount, 0);

  const auditSvc = new ContentAuditService();
  assert.equal(auditSvc.countEnglishWords('I see a red bus.'), 5);

  // Smoke-check that Express app wires all routes & controllers cleanly without circular require errors
  const app = require('../src/app');
  assert.equal(typeof app, 'function');
});

test('Admin OOP domain controllers inherit BaseController and preserve facade contract', () => {
  const adminModule = require('../src/modules/admin');
  const adminFacade = require('../src/controllers/adminController');

  const instances = [
    adminModule.dashboardController,
    adminModule.userController,
    adminModule.settingsController,
    adminModule.classroomController,
    adminModule.scheduleController,
    adminModule.curriculumController,
    adminModule.activityController,
    adminModule.aiCurriculumController
  ];
  for (const instance of instances) {
    assert.ok(instance instanceof BaseController);
  }

  const requiredHandlers = [
    'getDashboardStats', 'getAuditLogs',
    'getUsers', 'toggleUserStatus', 'resetChildPin', 'deleteUser', 'getUnassignedStudents',
    'getSystemSettings', 'updateSystemSettings',
    'getClassrooms', 'createClassroom', 'updateClassroom', 'rolloverClassroom', 'promoteStudentsToClassroom',
    'getSchedules', 'createSchedule', 'updateSchedule', 'deleteSchedule', 'autoAssignCurriculumSchedules',
    'getCurriculum', 'getDeepCurriculum', 'createUnit', 'createLesson', 'createVocabulary', 'getSentencePatterns',
    'getAdminActivities', 'createAdminActivity', 'updateAdminActivity', 'toggleActivityStatus',
    'getLessonReadiness', 'generateCurriculumWithAI', 'applyAiCurriculum'
  ];
  for (const name of requiredHandlers) {
    assert.equal(typeof adminFacade[name], 'function', `Missing admin facade handler: ${name}`);
  }
});

test('All Mongoose models expose OOP EntityClass inheriting BaseModel with working domain methods', () => {
  const { BaseModel } = require('../src/core');
  const models = require('../src/models');
  const { User, ClassRoom, ActivityResult, Activity, VocabularyMastery } = models;

  const modelEntries = Object.entries(models).filter(([, value]) => value && value.schema);
  assert.ok(modelEntries.length >= 30, 'Expected all registered Mongoose models');

  for (const [name, Model] of modelEntries) {
    assert.equal(typeof Model.EntityClass, 'function', `${name} should expose EntityClass`);
    assert.ok(Model.EntityClass.prototype instanceof BaseModel, `${name}.EntityClass should extend BaseModel`);
    assert.equal(typeof Model.findActive, 'function', `${name} should inherit static findActive()`);
    assert.equal(typeof Model.findActiveById, 'function', `${name} should inherit static findActiveById()`);
  }

  // Verify rich domain methods & virtual getters on hydrated Mongoose documents
  const child = new User({ name: 'Bé Bi', role: 'CHILD', status: 'ACTIVE', password: 'secret', pin: '9876' });
  assert.equal(child.isChild(), true);
  assert.equal(child.isTeacher(), false);
  assert.equal(child.isRecordActive(), true);
  const pub = child.toPublicProfile();
  assert.equal(pub.password, undefined);
  assert.equal(pub.pin, undefined);
  assert.equal(pub.name, 'Bé Bi');

  const room = new ClassRoom({ name: 'Lớp Lá 1', ageGroupCode: '5-6', status: 'ACTIVE', students: [child._id] });
  assert.equal(room.studentCount, 1);
  assert.equal(room.hasStudent(child._id), true);
  assert.equal(room.isTeachingStatus(), true);
  assert.equal(room.isGraduatingAge(), true);

  const result = new ActivityResult({
    child: child._id,
    activity: child._id,
    lesson: child._id,
    session: child._id,
    correctCount: 4,
    incorrectCount: 1,
    stars: 2
  });
  assert.equal(result.totalAnswered, 5);
  assert.equal(result.accuracyPercent, 80);
  assert.equal(result.isPassed(), true);
  assert.equal(result.hasTeacherFeedback(), false);

  const act = new Activity({
    title: 'Quiz',
    lesson: child._id,
    activityType: 'QUIZ',
    pointsPerQuestion: 10,
    questions: [{ prompt: 'Q1' }, { prompt: 'Q2' }, { prompt: 'Q3' }]
  });
  assert.equal(act.totalQuestions, 3);
  assert.equal(act.maxPossibleScore, 30);

  const mastery = new VocabularyMastery({
    student: child._id,
    vocabulary: child._id,
    attemptCount: 5,
    correctCount: 4,
    masteryLevel: 3
  });
  assert.equal(mastery.isMastered(), true);
  assert.equal(mastery.accuracyPercent, 80);
});
