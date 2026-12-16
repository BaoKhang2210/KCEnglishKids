const crypto = require('node:crypto');
const defaultModels = require('../../models');
const defaultRewardService = require('../../services/rewardService');
const defaultStarService = require('../../services/starService');
const defaultChildAccess = require('../../services/childAccess');
const {
  BaseService,
  BadRequestError,
  ForbiddenError,
  NotFoundError,
  ConflictError
} = require('../../core');
const { ActivityGrader } = require('./ActivityGrader');

class LearningService extends BaseService {
  constructor({
    models = defaultModels,
    grader = new ActivityGrader(),
    rewardService = defaultRewardService,
    starService = defaultStarService,
    childAccess = defaultChildAccess
  } = {}) {
    super();
    this.models = models;
    this.grader = grader;
    this.rewardService = rewardService;
    this.starService = starService;
    this.childAccess = childAccess;
  }

  gradeActivityAnswers(activity, answers = []) {
    return this.grader.grade(activity, answers);
  }

  async getOrCreateSession(childId, lessonId) {
    const { User, Lesson, LearningSession } = this.models;
    if (
      !(await User.exists({ _id: childId, role: 'CHILD', status: 'ACTIVE' })) ||
      !(await Lesson.exists({ _id: lessonId, status: 'ACTIVE' }))
    ) {
      throw new BadRequestError('Học sinh hoặc bài học không hoạt động.');
    }

    await this.childAccess.activeLesson(childId, lessonId);

    const filter = { child: childId, lesson: lessonId, status: 'IN_PROGRESS' };
    try {
      return await LearningSession.findOneAndUpdate(
        filter,
        { $set: { lastActivityAt: new Date() }, $setOnInsert: { startedAt: new Date() } },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
      );
    } catch (error) {
      if (error.code !== 11000) throw error;
      const existing = await LearningSession.findOne(filter);
      if (!existing) throw error;
      return existing;
    }
  }

  async getSessionById(sessionId, req) {
    const { LearningSession } = this.models;
    const session = await LearningSession.findById(sessionId)
      .populate('lesson', 'title topic ageGroupCode')
      .populate('completedActivities', 'title activityType');

    if (!session) {
      throw new NotFoundError('Learning session not found.');
    }

    await this.childAccess.assertChildAccess(req, session.child);
    return session;
  }

  async processActivityResult({
    childId,
    activityId,
    lessonId,
    sessionId,
    answers = [],
    duration = 0,
    submissionId
  }) {
    const { User, Lesson, Activity, ActivityResult, LearningSession } = this.models;

    if (!(await User.exists({ _id: childId, role: 'CHILD', status: 'ACTIVE' }))) {
      throw new BadRequestError('Chỉ được lưu kết quả cho học sinh đang hoạt động.');
    }
    if (!(await Lesson.exists({ _id: lessonId, status: 'ACTIVE' }))) {
      throw new BadRequestError('Bài học không còn hoạt động.');
    }

    const activity = await Activity.findOne({ _id: activityId, lesson: lessonId, status: 'ACTIVE' });
    if (!activity) {
      throw new Error('Activity not found');
    }

    await this.childAccess.activeLesson(childId, lessonId);
    this._assertSubmissionMetadata(submissionId, duration);

    // Validate before any session/result write.
    const gradedAnswers = this.gradeActivityAnswers(activity, answers);
    const payloadHash = crypto
      .createHash('sha256')
      .update(JSON.stringify({ activityId, lessonId, answers, duration }))
      .digest('hex');

    const existing = await ActivityResult.findOne({ child: childId, submissionId });
    if (existing && existing.payloadHash !== payloadHash) {
      throw new ConflictError('Submission ID already used for different answers.');
    }

    let session = await this._resolveSession({ existing, sessionId, childId, lessonId });

    // Evaluate answers — server-side grading (§3.2.1)
    let correctCount = 0;
    let incorrectCount = 0;
    for (const ans of gradedAnswers) {
      if (ans.isCorrect) correctCount++;
      else incorrectCount++;
    }

    const totalQuestions = activity.questions.length || Number(activity.questionCount) || gradedAnswers.length || 1;
    const pointsPerQuestion = activity.pointsPerQuestion || 10;
    const maxScore = totalQuestions * pointsPerQuestion;
    const totalScore = correctCount * pointsPerQuestion;
    const starsEarned = this.starService.calculateStars(totalScore, maxScore);

    // 1. Upsert ActivityResult (idempotent by child + submissionId)
    const activityResult = await this._upsertActivityResult({
      child: childId,
      activity: activityId,
      lesson: lessonId,
      session: session._id,
      score: totalScore,
      stars: starsEarned,
      correctCount,
      incorrectCount,
      attempts: 1,
      duration,
      completed: true,
      answers: gradedAnswers,
      submissionId,
      payloadHash
    });

    if (String(activityResult.session) !== String(session._id)) {
      session = await LearningSession.findOne({ _id: activityResult.session, child: childId, lesson: lessonId });
    }
    if (!session) {
      throw new ConflictError('Result session missing.');
    }
    if (activityResult.payloadHash !== payloadHash) {
      throw new ConflictError('Submission ID already used for different answers.');
    }

    // 2. Recompute and persist LearningSession rating
    const { lessonActivities, lessonActivityResults, lessonRating } = await this._updateSessionState({
      session,
      childId,
      lessonId,
      activityId,
      starsEarned
    });

    // 3. Update or create Progress & check UnitCompletion
    const { lessonCompleted, unitCompletionsGranted } = await this._updateLessonProgress({
      childId,
      lessonId,
      totalScore,
      lessonActivities,
      lessonActivityResults,
      lessonRating
    });

    // 4. Locate next activity in this lesson
    const nextAct = await this._findNextActivity(lessonId, activityId);

    return {
      result: activityResult,
      session,
      score: totalScore,
      maxScore,
      stars: starsEarned,
      lessonStars: lessonRating.completed ? lessonRating.stars : null,
      lessonScore: lessonRating.completed
        ? {
            score: lessonRating.score,
            maxScore: lessonRating.maxScore,
            percentage: Math.round(lessonRating.percentage)
          }
        : null,
      correctCount,
      incorrectCount,
      gradedAnswers,
      isPassed: starsEarned > 0,
      lessonCompleted,
      nextActivityId: nextAct ? nextAct._id : null,
      nextActivityTitle: nextAct ? nextAct.title : null,
      unitCompletionsGranted: unitCompletionsGranted.map((doc) => ({
        unitId: doc.unit,
        unitCode: doc.unitCode,
        rewards: doc.rewards
      }))
    };
  }

  _assertSubmissionMetadata(submissionId, duration) {
    if (
      typeof submissionId !== 'string' ||
      !/^[a-zA-Z0-9_-]{8,120}$/.test(submissionId) ||
      !Number.isFinite(duration) ||
      duration < 0 ||
      duration > 86400
    ) {
      throw new BadRequestError('Valid submissionId and duration required.');
    }
  }

  async _resolveSession({ existing, sessionId, childId, lessonId }) {
    const { LearningSession } = this.models;
    let session = null;
    if (existing) {
      session = await LearningSession.findOne({ _id: existing.session, child: childId, lesson: lessonId });
    }
    if (!existing && sessionId) {
      session = await LearningSession.findOne({ _id: sessionId, child: childId, lesson: lessonId });
      if (!session) {
        throw new ForbiddenError('Session does not belong to this child and lesson.');
      }
    }
    if (!session) {
      session = await this.getOrCreateSession(childId, lessonId);
    }
    return session;
  }

  async _upsertActivityResult(document) {
    const { ActivityResult } = this.models;
    const filter = { child: document.child, submissionId: document.submissionId };
    try {
      return await ActivityResult.findOneAndUpdate(
        filter,
        { $setOnInsert: document },
        { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }
      );
    } catch (error) {
      if (error.code !== 11000) throw error;
      return ActivityResult.findOne(filter);
    }
  }

  async _updateSessionState({ session, childId, lessonId, activityId, starsEarned }) {
    const { Activity, ActivityResult, LearningSession } = this.models;

    session.lastActivityAt = new Date();
    session.currentActivity = activityId;
    const alreadyDone = (session.completedActivities || []).some(
      (id) => id.toString() === activityId.toString()
    );
    if (!alreadyDone) {
      session.completedActivities.push(activityId);
    }
    session.stars = Math.max(session.stars || 0, starsEarned);

    const lessonActivities = await Activity.find({ lesson: lessonId, status: 'ACTIVE' })
      .select('_id questions questionCount pointsPerQuestion')
      .lean();
    const lessonActivityResults = lessonActivities.length
      ? await ActivityResult.find({
          child: childId,
          lesson: lessonId,
          activity: { $in: lessonActivities.map((item) => item._id) }
        })
          .select('activity score answers createdAt')
          .lean()
      : [];

    const lessonRating = this.starService.calculateLessonStars(lessonActivities, lessonActivityResults);
    session.totalScore = lessonRating.score || 0;

    if (lessonRating.completed) {
      session.status = 'COMPLETED';
      session.completedAt = new Date();
    }
    session.stars = lessonRating.completed ? lessonRating.stars : 0;

    await LearningSession.updateOne(
      { _id: session._id },
      {
        $max: { totalScore: session.totalScore, stars: session.stars },
        $addToSet: { completedActivities: activityId },
        $set: {
          lastActivityAt: new Date(),
          currentActivity: activityId,
          ...(lessonRating.completed ? { status: 'COMPLETED', completedAt: new Date() } : {})
        }
      }
    );

    return { lessonActivities, lessonActivityResults, lessonRating };
  }

  _rebuildWeakVocabulary(lessonActivityResults) {
    const weak = new Map();
    const sorted = [...lessonActivityResults].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    for (const row of sorted) {
      for (const ans of row.answers || []) {
        if (!ans.vocabularyId) continue;
        const key = String(ans.vocabularyId);
        const value = weak.get(key) || { vocabulary: ans.vocabularyId, mistakeCount: 0, consecutiveCorrect: 0 };
        if (ans.isCorrect) {
          value.consecutiveCorrect++;
          if (value.consecutiveCorrect >= 2) {
            value.mistakeCount = Math.max(0, value.mistakeCount - 1);
            value.consecutiveCorrect = 0;
          }
        } else {
          value.mistakeCount++;
          value.consecutiveCorrect = 0;
        }
        weak.set(key, value);
      }
    }
    return [...weak.values()].filter((v) => v.mistakeCount > 0);
  }

  async _updateLessonProgress({ childId, lessonId, totalScore, lessonActivities, lessonActivityResults, lessonRating }) {
    const { Lesson, Progress } = this.models;
    const lesson = await Lesson.findById(lessonId);
    const topicId = lesson ? lesson.topic : null;

    if (!topicId) {
      return { lessonCompleted: false, unitCompletionsGranted: [] };
    }

    const progress = await Progress.findOneAndUpdate(
      { child: childId, lesson: lessonId },
      {
        $setOnInsert: { topic: topicId, completed: false, weakVocabulary: [] },
        $max: { highestScore: totalScore },
        $set: { lastActivityAt: new Date() }
      },
      { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true }
    );

    progress.attempts = lessonActivityResults.length;
    if (lessonRating.completed && !progress.completed) {
      progress.completed = true;
    }
    if (lessonRating.completed && progress.completionSnapshot?.source !== 'STAGES') {
      progress.stars = lessonRating.stars;
      progress.completionSnapshot = {
        source: 'CURRENT_ACTIVITIES',
        recordedAt: new Date(),
        activityIds: lessonActivities.map((a) => a._id)
      };
    } else if (!progress.completed) {
      progress.stars = 0;
    }

    progress.weakVocabulary = this._rebuildWeakVocabulary(lessonActivityResults);

    await Progress.updateOne(
      { _id: progress._id },
      {
        $max: { stars: progress.stars, highestScore: progress.highestScore, attempts: progress.attempts },
        $set: {
          weakVocabulary: progress.weakVocabulary,
          ...(progress.completed
            ? { completed: true, completionSnapshot: progress.completionSnapshot }
            : {})
        }
      }
    );

    const lessonCompleted = Boolean(progress.completed);
    const unitCompletionsGranted = lessonCompleted
      ? await this.rewardService.checkAndGrantUnitCompletion(childId, lessonId)
      : [];

    return { lessonCompleted, unitCompletionsGranted };
  }

  async _findNextActivity(lessonId, activityId) {
    const { Activity } = this.models;
    const allLessonActivities = await Activity.find({ lesson: lessonId, status: 'ACTIVE' }).sort({ order: 1 });
    const currentIdx = allLessonActivities.findIndex((a) => a._id.toString() === activityId.toString());
    return currentIdx >= 0 && currentIdx + 1 < allLessonActivities.length
      ? allLessonActivities[currentIdx + 1]
      : null;
  }
}

module.exports = LearningService;
