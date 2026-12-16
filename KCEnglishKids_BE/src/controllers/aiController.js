const aiService = require('../services/aiService');
const { AiController } = require('../modules/ai');

const createAiController = (deps = {}) => {
  const controller = new AiController({
    parentNoteService: aiService,
    pronunciationService: aiService,
    lessonPlanService: aiService,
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
  ...createAiController(),
  createAiController,
  AiController
};
