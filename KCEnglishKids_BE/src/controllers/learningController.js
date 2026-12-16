const { LearningController, learningController } = require('../modules/learning');

module.exports = {
  ...learningController.toHandlers(['startSession', 'getSession', 'submitActivityResult']),
  LearningController,
  learningController
};
