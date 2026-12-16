const {
  TemplateNoteProvider,
  ParentNoteService,
  PronunciationService,
  LessonPlanService,
  ClassGapService,
  CurriculumDraftService,
  ContentAuditService,
  templateNoteProvider,
  parentNoteService,
  pronunciationService,
  lessonPlanService,
  classGapService,
  curriculumDraftService,
  contentAuditService
} = require('../modules/ai');

const templateProvider = Object.freeze({
  source: templateNoteProvider.source,
  generative: templateNoteProvider.generative,
  generate: (facts) => templateNoteProvider.generate(facts)
});

module.exports = {
  // Backward-compatible functional facade
  currentStreak: (child, now) => parentNoteService.currentStreak(child, now),
  answerAccuracy: (result) => parentNoteService.answerAccuracy(result),
  templateProvider,
  validOptions: (value, scope) => parentNoteService.validOptions(value, scope),
  generateParentNote: (facts, provider, timeoutMs) =>
    parentNoteService.generateParentNote(facts, provider, timeoutMs),
  normalizeTranscript: (text) => pronunciationService.normalizeTranscript(text),
  evaluatePronunciation: (input) => pronunciationService.evaluatePronunciation(input),
  evaluateAudio: (input, opts) => pronunciationService.evaluateAudio(input, opts),
  generateLessonPlan: (input) => lessonPlanService.generateLessonPlan(input),
  generateLessonPlanWithAI: (input, opts) => lessonPlanService.generateLessonPlanWithAI(input, opts),
  applyReviewFocus: (plan, reviewFocus) => lessonPlanService.applyReviewFocus(plan, reviewFocus),
  detectClassGaps: (input) => classGapService.detectClassGaps(input),
  generateCurriculumDraft: (input) => curriculumDraftService.generateCurriculumDraft(input),
  generateCurriculumDraftWithAI: (input, opts) =>
    curriculumDraftService.generateCurriculumDraftWithAI(input, opts),
  generateLessonDraft: (input) => curriculumDraftService.generateLessonDraft(input),
  generateLessonDraftWithAI: (input, opts) => curriculumDraftService.generateLessonDraftWithAI(input, opts),
  auditLessonAgeAppropriateness: (input) => contentAuditService.auditLessonAgeAppropriateness(input),

  // OOP classes & default instances for direct consumption
  TemplateNoteProvider,
  ParentNoteService,
  PronunciationService,
  LessonPlanService,
  ClassGapService,
  CurriculumDraftService,
  ContentAuditService,
  parentNoteService,
  pronunciationService,
  lessonPlanService,
  classGapService,
  curriculumDraftService,
  contentAuditService
};
