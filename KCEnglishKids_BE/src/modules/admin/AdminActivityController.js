const mongoose = require('mongoose');
const { BaseController } = require('../../core');
const integrity = require('../../services/adminIntegrity');
const readiness = require('../../services/contentReadiness');

const {
  User,
  Topic,
  Lesson,
  Activity,
  CurriculumBook,
  CurriculumUnit,
  ActivityResult,
  Vocabulary,
  AgeGroup,
  ClassRoom,
  AuditLog,
  ClassroomSession,
  SystemSetting,
  LanguageContent,
  Schedule,
  Attendance
} = require('../../models');

const writeAudit = (entry) =>
  AuditLog.create(entry).catch((error) => console.error('[Audit log]', error.message));

class AdminActivityController extends BaseController {
  constructor(deps = {}) {
    super();
    this.deps = deps;
  }

  async getAdminActivities(req, res, next) {
    try {
      const {
        search,
        activityType,
        ageGroupCode,
        lessonId,
        status,
        difficulty,
        page = 1,
        limit = 12
      } = req.query;

      const query = {};

      if (search && search.trim()) {
        const searchRegex = new RegExp(integrity.escapeRegex(search.trim()), 'i');
        query.$or = [
          { title: searchRegex },
          { vietnameseTitle: searchRegex },
          { instructions: searchRegex }
        ];
      }

      if (activityType && activityType !== 'ALL') {
        query.activityType = activityType;
      }

      if (ageGroupCode && ageGroupCode !== 'ALL') {
        query.ageGroupCode = ageGroupCode;
      }

      if (lessonId && lessonId !== 'ALL') {
        query.lesson = lessonId;
      }

      if (status && status !== 'ALL') {
        query.status = status;
      }

      if (difficulty && difficulty !== 'ALL') {
        query.difficulty = Number(difficulty);
      }

      const pageNum = Math.max(1, parseInt(page, 10) || 1);
      const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 12));
      const skip = (pageNum - 1) * limitNum;

      const [activities, totalCount, statsData] = await Promise.all([
        Activity.find(query)
          .populate({
            path: 'lesson',
            select: 'title ageGroupCode displayOrder curriculumUnits topic',
            populate: [
              { path: 'curriculumUnits', select: 'unitNumber bigQuestion bookNumber book' },
              { path: 'topic', select: 'englishName vietnameseName' }
            ]
          })
          .populate('questions.vocabulary', 'english vietnamese imageUrl audioUrl category')
          .sort({ updatedAt: -1, order: 1 })
          .skip(skip)
          .limit(limitNum)
          .lean(),
        Activity.countDocuments(query),
        Activity.aggregate([
          {
            $facet: {
              total: [{ $count: 'count' }],
              active: [{ $match: { status: 'ACTIVE' } }, { $count: 'count' }],
              inactive: [{ $match: { status: 'INACTIVE' } }, { $count: 'count' }],
              byType: [
                { $group: { _id: '$activityType', count: { $sum: 1 } } },
                { $sort: { count: -1 } }
              ],
              byAgeGroup: [
                { $group: { _id: '$ageGroupCode', count: { $sum: 1 } } },
                { $sort: { _id: 1 } }
              ]
            }
          }
        ])
      ]);

      const statsFacet = statsData[0] || {};
      const totalActivities = statsFacet.total?.[0]?.count || 0;
      const activeCount = statsFacet.active?.[0]?.count || 0;
      const inactiveCount = statsFacet.inactive?.[0]?.count || 0;
      const byType = (statsFacet.byType || []).reduce((acc, curr) => {
        acc[curr._id] = curr.count;
        return acc;
      }, {});
      const byAgeGroup = (statsFacet.byAgeGroup || []).reduce((acc, curr) => {
        acc[curr._id] = curr.count;
        return acc;
      }, {});

      res.status(200).json({
        success: true,
        data: activities,
        pagination: {
          page: pageNum,
          limit: limitNum,
          total: totalCount,
          totalPages: Math.ceil(totalCount / limitNum)
        },
        stats: {
          totalActivities,
          activeCount,
          inactiveCount,
          byType,
          byAgeGroup
        }
      });
    } catch (error) {
      next(error);
    }
  }

  async getAdminActivityById(req, res, next) {
    try {
      const { id } = req.params;
      const activity = await Activity.findById(id)
        .populate({
          path: 'lesson',
          select: 'title ageGroupCode displayOrder curriculumUnits topic vocabularyItems',
          populate: [
            { path: 'curriculumUnits', select: 'unitNumber bigQuestion bookNumber' },
            { path: 'vocabularyItems', select: 'english vietnamese imageUrl audioUrl category' }
          ]
        })
        .populate('questions.vocabulary', 'english vietnamese imageUrl audioUrl category');

      if (!activity) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy trò chơi.' });
      }

      res.status(200).json({
        success: true,
        data: activity
      });
    } catch (error) {
      next(error);
    }
  }

  async createAdminActivity(req, res, next) {
    try {
      const {
        lessonId,
        activityType,
        title,
        vietnameseTitle,
        instructions,
        instructionAudioUrl,
        ageGroupCode,
        difficulty = 1,
        questionCount,
        timeLimit = 0,
        pointsPerQuestion = 10,
        starConfig = { threeStarsMin: 90, twoStarsMin: 70, oneStarMin: 50 },
        questions = [],
        order = 0,
        status = 'ACTIVE'
      } = req.body;

      if (!lessonId) {
        return res.status(400).json({ success: false, message: 'Vui lòng chọn bài học (Lesson) cho trò chơi.' });
      }
      if (!activityType) {
        return res.status(400).json({ success: false, message: 'Vui lòng chọn thể loại trò chơi.' });
      }
      if (!title || !title.trim()) {
        return res.status(400).json({ success: false, message: 'Vui lòng nhập tên trò chơi.' });
      }

      const lessonDoc = await Lesson.findById(lessonId);
      if (!lessonDoc) {
        return res.status(404).json({ success: false, message: 'Bài học không tồn tại.' });
      }

      const finalAgeCode = ageGroupCode || lessonDoc.ageGroupCode || '3-4';
      let ageGroupDoc = await AgeGroup.findOne({ code: finalAgeCode });
      if (!ageGroupDoc) {
        ageGroupDoc = await AgeGroup.findOne();
      }

      if (!Array.isArray(questions) || !questions.length) throw integrity.fail('Trò chơi cần ít nhất một câu hỏi.');
      const formattedQuestions = (questions || []).map((q, idx) => ({
        promptText: q.promptText || '',
        promptAudioUrl: q.promptAudioUrl || '',
        promptImageUrl: q.promptImageUrl || '',
        correctAnswer: q.options?.find(o => o.isCorrect)?.text || q.correctAnswer || '',
        vocabulary: q.vocabulary || null,
        explanation: q.explanation || '',
        metadata: q.metadata || {},
        options: (q.options || []).map((opt, optIdx) => ({
          id: opt.id || `opt_${idx}_${optIdx}`,
          text: opt.text || '',
          vietnameseText: opt.vietnameseText || '',
          imageUrl: opt.imageUrl || '',
          audioUrl: opt.audioUrl || '',
          isCorrect: Boolean(opt.isCorrect)
        }))
      }));

      const activity = await Activity.create({
        lesson: lessonDoc._id,
        activityType,
        title: title.trim(),
        vietnameseTitle: vietnameseTitle?.trim() || '',
        instructions: instructions?.trim() || 'Listen and choose the correct picture!',
        instructionAudioUrl: instructionAudioUrl || '',
        ageGroup: ageGroupDoc._id,
        ageGroupCode: finalAgeCode,
        difficulty: Number(difficulty) || 1,
        questionCount: formattedQuestions.length,
        timeLimit: Number(timeLimit) || 0,
        pointsPerQuestion: Number(pointsPerQuestion) || 10,
        starConfig: starConfig || { threeStarsMin: 90, twoStarsMin: 70, oneStarMin: 50 },
        questions: formattedQuestions,
        order: Number(order) || 0,
        status: status || 'ACTIVE'
      });

      await writeAudit({
        user: req.user._id,
        action: 'CREATE',
        targetType: 'SYSTEM',
        targetId: activity._id,
        details: { title: activity.title, activityType: activity.activityType, lesson: lessonDoc.title }
      });

      res.status(201).json({
        success: true,
        message: 'Tạo trò chơi thành công!',
        data: activity
      });
    } catch (error) {
      next(error);
    }
  }

  async updateAdminActivity(req, res, next) {
    try {
      const { id } = req.params;
      const {
        lessonId,
        activityType,
        title,
        vietnameseTitle,
        instructions,
        instructionAudioUrl,
        ageGroupCode,
        difficulty,
        timeLimit,
        pointsPerQuestion,
        starConfig,
        questions,
        order,
        status
      } = req.body;

      const activity = await Activity.findById(id);
      if (!activity) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy trò chơi.' });
      }

      if (title !== undefined) activity.title = title.trim();
      if (vietnameseTitle !== undefined) activity.vietnameseTitle = vietnameseTitle.trim();
      if (instructions !== undefined) activity.instructions = instructions.trim();
      if (instructionAudioUrl !== undefined) activity.instructionAudioUrl = instructionAudioUrl;
      if (activityType !== undefined) activity.activityType = activityType;
      if (difficulty !== undefined) activity.difficulty = Number(difficulty);
      if (timeLimit !== undefined) activity.timeLimit = Number(timeLimit);
      if (pointsPerQuestion !== undefined) activity.pointsPerQuestion = Number(pointsPerQuestion);
      if (order !== undefined) activity.order = Number(order);
      if (status !== undefined) activity.status = status;
      if (starConfig !== undefined) activity.starConfig = starConfig;

      if (lessonId && lessonId !== String(activity.lesson)) {
        const lessonDoc = await Lesson.findById(lessonId);
        if (lessonDoc) activity.lesson = lessonDoc._id;
      }

      if (ageGroupCode) {
        activity.ageGroupCode = ageGroupCode;
        const agDoc = await AgeGroup.findOne({ code: ageGroupCode });
        if (agDoc) activity.ageGroup = agDoc._id;
      }

      await readiness.assertActivityEditable(activity._id);
      if (questions !== undefined) {
        if (!Array.isArray(questions) || !questions.length) throw integrity.fail('Trò chơi cần ít nhất một câu hỏi.');
        const previous = activity.questions.map(question => question.toObject());
        activity.questions = questions.map((question, index) => {
          const old = question._id ? previous.find(item => String(item._id) === String(question._id)) || {} : previous[index] || {};
          const options = (question.options || []).map((option, optionIndex) => ({
            ...(old.options?.find(item => item.id === option.id) || old.options?.[optionIndex] || {}), ...option,
            id: option.id || 'opt_' + index + '_' + optionIndex
          }));
          const correct = options.find(option => option.isCorrect);
          return {
            ...old, ...question, options, vocabulary: question.vocabulary?._id || question.vocabulary || (question.vocabulary === null ? null : old.vocabulary),
            metadata: question.metadata === undefined ? old.metadata : question.metadata,
            correctAnswer: correct?.text || question.correctAnswer || old.correctAnswer
          };
        });
        activity.questionCount = activity.questions.length;
      }

      await activity.save();

      await writeAudit({
        user: req.user._id,
        action: 'UPDATE',
        targetType: 'SYSTEM',
        targetId: activity._id,
        details: { title: activity.title, status: activity.status }
      });

      res.status(200).json({
        success: true,
        message: 'Cập nhật trò chơi thành công!',
        data: activity
      });
    } catch (error) {
      next(error);
    }
  }

  async deleteAdminActivity(req, res, next) {
    try {
      const { id } = req.params;
      const activity = await Activity.findById(id);
      if (!activity) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy trò chơi.' });
      }

      await readiness.assertNotAssigned({ $or: [{ activity: id }, { activitySnapshot: id }] });
      const title = activity.title;
      activity.status = 'INACTIVE';
      await activity.save();

      await writeAudit({
        user: req.user._id,
        action: 'DELETE',
        targetType: 'SYSTEM',
        targetId: id,
        details: { title }
      });

      res.status(200).json({
        success: true,
        message: `Đã lưu trữ trò chơi "${title}"; lịch sử được giữ lại.`
      });
    } catch (error) {
      next(error);
    }
  }

  async toggleActivityStatus(req, res, next) {
    try {
      const { id } = req.params;
      const activity = await Activity.findById(id);
      if (!activity) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy trò chơi.' });
      }

      await readiness.assertNotAssigned({ $or: [{ activity: activity._id }, { activitySnapshot: activity._id }] });
      activity.status = activity.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
      await activity.save();

      await writeAudit({
        user: req.user._id,
        action: 'UPDATE',
        targetType: 'SYSTEM',
        targetId: activity._id,
        details: { title: activity.title, status: activity.status }
      });

      res.status(200).json({
        success: true,
        message: `Đã ${activity.status === 'ACTIVE' ? 'kích hoạt' : 'tạm ẩn'} trò chơi "${activity.title}".`,
        data: activity
      });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = AdminActivityController;
