const { BaseController } = require('../../core');
const defaultChildAccess = require('../../services/childAccess');

class LearningController extends BaseController {
  constructor(learningService, { childAccess = defaultChildAccess } = {}) {
    super();
    this.learningService = learningService;
    this.childAccess = childAccess;
  }

  async startSession(req, res) {
    const { childId, lessonId } = req.body;
    const effectiveChildId = req.user && req.user.role === 'CHILD' ? req.user._id : childId;

    if (!effectiveChildId || !lessonId) {
      return this.fail(res, 400, 'childId and lessonId are required.');
    }

    await this.childAccess.assertChildAccess(req, effectiveChildId, true);
    const session = await this.learningService.getOrCreateSession(effectiveChildId, lessonId);
    return this.ok(res, session);
  }

  async getSession(req, res) {
    const session = await this.learningService.getSessionById(req.params.id, req);
    return this.ok(res, session);
  }

  async submitActivityResult(req, res) {
    const { activityId, lessonId, sessionId, answers, duration, submissionId } = req.body;
    const childId = req.user && req.user.role === 'CHILD' ? req.user._id : req.body.childId;

    if (!childId || !activityId || !lessonId) {
      return this.fail(res, 400, 'childId, activityId, and lessonId are required.');
    }

    await this.childAccess.assertChildAccess(req, childId, true);
    const result = await this.learningService.processActivityResult({
      childId,
      activityId,
      lessonId,
      sessionId,
      answers,
      duration,
      submissionId
    });

    return this.created(res, result, { message: 'Activity result recorded successfully!' });
  }
}

module.exports = LearningController;
