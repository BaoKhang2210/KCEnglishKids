const {
  ActivityGrader,
  GradingStrategy,
  MemoryCardGradingStrategy,
  OptionIdGradingStrategy,
  TextAnswerGradingStrategy
} = require('./ActivityGrader');
const LearningService = require('./LearningService');
const LearningController = require('./LearningController');

const learningService = new LearningService();
const learningController = new LearningController(learningService);

module.exports = {
  ActivityGrader,
  GradingStrategy,
  MemoryCardGradingStrategy,
  OptionIdGradingStrategy,
  TextAnswerGradingStrategy,
  LearningService,
  LearningController,
  learningService,
  learningController
};
