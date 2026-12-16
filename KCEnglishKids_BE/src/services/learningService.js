const { calculateStars, calculateLessonStars } = require('./starService');
const {
  ActivityGrader,
  LearningService,
  learningService
} = require('../modules/learning');

module.exports = {
  calculateStars,
  calculateLessonStars,
  gradeActivityAnswers: (activity, answers) => learningService.gradeActivityAnswers(activity, answers),
  getOrCreateSession: (childId, lessonId) => learningService.getOrCreateSession(childId, lessonId),
  processActivityResult: (payload) => learningService.processActivityResult(payload),
  ActivityGrader,
  LearningService,
  learningService
};
