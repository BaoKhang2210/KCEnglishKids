const { TemplateNoteProvider, ParentNoteService } = require('./ParentNoteService');
const PronunciationService = require('./PronunciationService');
const { LessonPlanService } = require('./LessonPlanService');
const { ClassGapService } = require('./ClassGapService');
const CurriculumDraftService = require('./CurriculumDraftService');
const { ContentAuditService } = require('./ContentAuditService');
const AiController = require('./AiController');

const templateNoteProvider = new TemplateNoteProvider();
const parentNoteService = new ParentNoteService({ templateProvider: templateNoteProvider });
const pronunciationService = new PronunciationService();
const lessonPlanService = new LessonPlanService();
const classGapService = new ClassGapService();
const curriculumDraftService = new CurriculumDraftService();
const contentAuditService = new ContentAuditService();

const createAiController = (deps = {}) => {
  const controller = new AiController({
    parentNoteService,
    pronunciationService,
    lessonPlanService,
    ...deps
  });
  return controller.toHandlers([
    'capabilities',
    'evaluateAudio',
    'generateParentNote',
    'evaluatePronunciation',
    'generateLessonPlan',
    'detectClassGaps'
  ]);
};

module.exports = {
  TemplateNoteProvider,
  ParentNoteService,
  PronunciationService,
  LessonPlanService,
  ClassGapService,
  CurriculumDraftService,
  ContentAuditService,
  AiController,
  templateNoteProvider,
  parentNoteService,
  pronunciationService,
  lessonPlanService,
  classGapService,
  curriculumDraftService,
  contentAuditService,
  createAiController
};
