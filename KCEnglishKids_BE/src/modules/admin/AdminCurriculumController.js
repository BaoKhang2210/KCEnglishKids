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

class AdminCurriculumController extends BaseController {
  constructor(deps = {}) {
    super();
    this.deps = deps;
  }

  async getCurriculum(req, res, next) {
    try {
      const books = await CurriculumBook.find().sort({ bookNumber: 1 }).lean();
      const units = await CurriculumUnit.find({ status: { $ne: 'INACTIVE' } }).sort({ bookNumber: 1, unitNumber: 1 }).lean();

      const curriculumTree = books.map(book => ({
        ...book,
        units: units.filter(u => u.bookNumber === book.bookNumber)
      }));

      res.status(200).json({
        success: true,
        data: curriculumTree
      });
    } catch (error) {
      next(error);
    }
  }

  async getDeepCurriculum(req, res, next) {
    try {
      const [books, units, lessons, activities, vocabularies, sentences] = await Promise.all([
        CurriculumBook.find().sort({ bookNumber: 1 }).lean(),
        CurriculumUnit.find({ status: { $ne: 'INACTIVE' } }).sort({ bookNumber: 1, unitNumber: 1 }).lean(),
        Lesson.find({ status: { $ne: 'INACTIVE' } }).populate('topic', 'title englishName').sort({ displayOrder: 1 }).lean(),
        Activity.find({ status: { $ne: 'INACTIVE' } }).select('lesson activityType title status maxScore').lean(),
        Vocabulary.find({ status: { $ne: 'INACTIVE' } }).select('_id english vietnamese pronunciation meaning audioUrl imageUrl animationUrl isTransparent visualType wordType mediaSource mediaLicense category status sourceUnits topics lesson').lean(),
        LanguageContent.find({ status: { $ne: 'INACTIVE' } }).select('_id lesson sourceUnit topic vocabulary english vietnamese pronunciation contentType difficulty status pairId relatedQuestion').lean()
      ]);

      // Fast lookup maps
      const vocabMap = new Map();
      vocabularies.forEach(v => {
        vocabMap.set(v._id.toString(), {
          ...v,
          word: v.english || v.word,
          english: v.english || v.word
        });
      });

      const sentenceMap = new Map();
      sentences.forEach(s => {
        sentenceMap.set(s._id.toString(), s);
      });

      const deepTree = books.map(book => {
        const bookUnits = units.filter(u => u.bookNumber === book.bookNumber);
        const unitsWithLessons = bookUnits.map(unit => {
          const unitLessons = lessons.filter(l =>
            l.curriculumUnits && l.curriculumUnits.some(cu => cu.toString() === unit._id.toString())
          );

          const lessonsWithMeta = unitLessons.map(lesson => {
            const lessonActs = activities.filter(a => a.lesson && a.lesson.toString() === lesson._id.toString());

            // 1. Resolve lesson vocabulary: via lesson.vocabularyItems or direct lesson reference
            let lessonVocab = [];
            if (Array.isArray(lesson.vocabularyItems) && lesson.vocabularyItems.length > 0) {
              lessonVocab = lesson.vocabularyItems
                .map(vId => vocabMap.get(vId.toString()))
                .filter(Boolean);
            }
            const directVocabs = vocabularies.filter(v => v.lesson && v.lesson.toString() === lesson._id.toString());
            directVocabs.forEach(dv => {
              if (!lessonVocab.some(lv => lv._id.toString() === dv._id.toString())) {
                lessonVocab.push(vocabMap.get(dv._id.toString()) || dv);
              }
            });

            // 2. Resolve lesson sentences: via lesson.languageContents or direct lesson reference
            let lessonSentences = [];
            if (Array.isArray(lesson.languageContents) && lesson.languageContents.length > 0) {
              lessonSentences = lesson.languageContents
                .map(sId => sentenceMap.get(sId.toString()))
                .filter(Boolean);
            }
            const directSentences = sentences.filter(s => s.lesson && s.lesson.toString() === lesson._id.toString());
            directSentences.forEach(ds => {
              if (!lessonSentences.some(ls => ls._id.toString() === ds._id.toString())) {
                lessonSentences.push(sentenceMap.get(ds._id.toString()) || ds);
              }
            });

            return {
              ...lesson,
              activityCount: lessonActs.length,
              vocabularyCount: lessonVocab.length,
              sentenceCount: lessonSentences.length,
              activities: lessonActs.slice(0, 5),
              vocabulary: lessonVocab,
              sentences: lessonSentences
            };
          });

          return {
            ...unit,
            lessons: lessonsWithMeta
          };
        });

        return {
          ...book,
          units: unitsWithLessons
        };
      });

      res.status(200).json({
        success: true,
        data: deepTree,
        summary: {
          totalBooks: books.length,
          totalUnits: units.length,
          totalLessons: lessons.length,
          totalActivities: activities.length,
          totalVocabulary: vocabularies.length
        }
      });
    } catch (error) {
      next(error);
    }
  }

  async toggleTopicStatus(req, res, next) {
    try {
      const { id } = req.params;
      const topic = await Topic.findById(id);

      if (!topic) {
        return res.status(404).json({ success: false, message: 'Chủ đề không tồn tại.' });
      }

      if (topic.status === 'ACTIVE') await readiness.assertNotAssigned({ lesson: { $in: await Lesson.find({ topic: topic._id }).distinct('_id') } });
      topic.status = topic.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
      await topic.save();

      if (req.user) {
        await writeAudit({
          user: req.user._id,
          action: 'TOGGLE_TOPIC',
          targetType: 'Topic',
          targetId: topic._id,
          details: { slug: topic.slug, status: topic.status }
        });
      }

      res.status(200).json({
        success: true,
        message: `Chủ đề ${topic.englishName} hiện là: ${topic.status}`,
        data: topic
      });
    } catch (error) {
      next(error);
    }
  }

  async toggleLessonStatus(req, res, next) {
    try {
      const { id } = req.params;
      const lesson = await Lesson.findById(id);
      if (!lesson) {
        return res.status(404).json({ success: false, message: 'Bài học không tồn tại.' });
      }

      if (lesson.status === 'ACTIVE') await readiness.assertNotAssigned({ lesson: lesson._id });
      else await readiness.assertPublishable(lesson);
      lesson.status = lesson.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
      await lesson.save();

      if (req.user) {
        await writeAudit({
          user: req.user._id,
          action: 'TOGGLE_LESSON',
          targetType: 'Lesson',
          targetId: lesson._id,
          details: { title: lesson.title, status: lesson.status }
        });
      }

      res.status(200).json({
        success: true,
        message: `Bài học "${lesson.title}" hiện là: ${lesson.status}`,
        data: lesson
      });
    } catch (error) {
      next(error);
    }
  }

  async createUnit(req, res, next) {
    try {
      const { bookNumber, unitNumber, bigQuestion, storyTitle, values, concept, oracy, displayOrder, createDefaultLessons } = req.body;
      if (!bookNumber || !bigQuestion) {
        return res.status(400).json({
          success: false,
          message: 'Vui lòng cung cấp số sách (1, 2, 3) và Big Question cho Unit mới.'
        });
      }

      const bNum = Number(bookNumber);
      const ageGroupCode = bNum === 1 ? '3-4' : bNum === 2 ? '4-5' : '5-6';
      const bookDoc = await CurriculumBook.findOne({ bookNumber: bNum });
      const ageGroupDoc = await AgeGroup.findOne({ code: ageGroupCode });

      const maxActiveUnit = await CurriculumUnit.findOne({ bookNumber: bNum, status: { $ne: 'INACTIVE' } }).sort({ unitNumber: -1 }).lean();
      const uNum = Number(unitNumber) > 0 ? Number(unitNumber) : ((maxActiveUnit?.unitNumber || 0) + 1);

      const existingUnit = await CurriculumUnit.findOne({ bookNumber: bNum, unitNumber: uNum });
      if (existingUnit) {
        if (existingUnit.status !== 'INACTIVE') {
          return res.status(400).json({
            success: false,
            message: `Unit ${uNum} của Sách ${bNum} đã tồn tại.`
          });
        }
        await CurriculumUnit.deleteOne({ _id: existingUnit._id });
      }

      const unit = await CurriculumUnit.create({
        book: bookDoc ? bookDoc._id : undefined,
        bookNumber: bNum,
        unitNumber: uNum,
        ageGroup: ageGroupDoc ? ageGroupDoc._id : undefined,
        ageGroupCode,
        bigQuestion: bigQuestion.trim(),
        storyTitle: storyTitle ? storyTitle.trim() : `Unit ${uNum} Story`,
        values: values || '',
        concept: concept || '',
        oracy: oracy || '',
        displayOrder: displayOrder || uNum,
        status: 'ACTIVE'
      });

      if (bookDoc) {
        const activeUnitCount = await CurriculumUnit.countDocuments({ bookNumber: bNum, status: { $ne: 'INACTIVE' } });
        await CurriculumBook.updateOne({ _id: bookDoc._id }, { $set: { totalUnits: Math.max(bookDoc.totalUnits || 9, activeUnitCount, uNum) } });
      }

      // Create 4 standard preschool lessons for the new Unit by default unless explicitly disabled
      const createdLessons = [];
      if (createDefaultLessons !== false) {
        const firstTopic = await Topic.findOne({ status: 'ACTIVE' });
        const baseOrder = (uNum - 1) * 4;
        const templates = [
          { order: 1, en: `Unit ${uNum} - Lesson 1: Vocabulary & Phonics`, vi: 'Từ vựng & Phát âm chủ đề', desc: `Làm quen từ vựng và âm vần chủ đề: ${bigQuestion.trim()}` },
          { order: 2, en: `Unit ${uNum} - Lesson 2: Sentence Patterns & Speaking`, vi: 'Mẫu câu & Giao tiếp tương tác', desc: `Thực hành mẫu câu hỏi đáp ngắn theo chủ đề Unit ${uNum}` },
          { order: 3, en: `Unit ${uNum} - Lesson 3: Story, Song & Good Values`, vi: 'Câu chuyện, Bài hát & Lễ giáo', desc: `Kể chuyện, hát vận động và bài học lễ giáo mầm non` },
          { order: 4, en: `Unit ${uNum} - Lesson 4: Fun Mini Games & Review`, vi: 'Ôn tập & Trò chơi củng cố', desc: `Củng cố kiến thức toàn Unit ${uNum} qua trò chơi tương tác` }
        ];
        for (const tpl of templates) {
          const lDoc = await Lesson.create({
            key: `B${bNum}_U${uNum}_L${tpl.order}_${Date.now()}`,
            title: tpl.en,
            vietnameseTitle: tpl.vi,
            description: tpl.desc,
            topic: firstTopic ? firstTopic._id : undefined,
            ageGroup: ageGroupDoc ? ageGroupDoc._id : undefined,
            ageGroupCode,
            curriculumUnits: [unit._id],
            displayOrder: baseOrder + tpl.order,
            difficulty: 1,
            status: 'ACTIVE'
          });
          createdLessons.push(lDoc);
        }
      }

      if (req.user) {
        await writeAudit({
          user: req.user._id,
          action: 'CREATE_CURRICULUM_UNIT',
          targetType: 'CurriculumUnit',
          targetId: unit._id,
          details: { bookNumber: bNum, unitNumber: uNum, bigQuestion, lessonsCreated: createdLessons.length }
        });
      }

      res.status(201).json({
        success: true,
        message: createdLessons.length > 0
          ? `Tạo Unit ${unit.unitNumber} (Sách ${unit.bookNumber}) kèm ${createdLessons.length} bài học chuẩn thành công!`
          : `Tạo Unit ${unit.unitNumber} (Sách ${unit.bookNumber}) thành công!`,
        data: unit,
        lessons: createdLessons
      });
    } catch (error) {
      next(error);
    }
  }

  async updateUnit(req, res, next) {
    try {
      const { id } = req.params;
      const { bigQuestion, storyTitle, values, concept, oracy, displayOrder, status } = req.body;

      const unit = await CurriculumUnit.findById(id);
      if (!unit) {
        return res.status(404).json({ success: false, message: 'Unit không tồn tại.' });
      }

      if (bigQuestion) unit.bigQuestion = bigQuestion.trim();
      if (storyTitle !== undefined) unit.storyTitle = storyTitle.trim();
      if (values !== undefined) unit.values = values;
      if (concept !== undefined) unit.concept = concept;
      if (oracy !== undefined) unit.oracy = oracy;
      if (displayOrder !== undefined) unit.displayOrder = displayOrder;
      if (status && status !== 'ACTIVE' && await Lesson.exists({ curriculumUnits: unit._id, status: 'ACTIVE' })) throw integrity.fail('Tạm ngừng các bài đang mở trước khi lưu trữ Unit.', 409);
      if (status) unit.status = status;

      await unit.save();

      res.status(200).json({
        success: true,
        message: `Cập nhật Unit ${unit.unitNumber} thành công!`,
        data: unit
      });
    } catch (error) {
      next(error);
    }
  }

  async deleteUnit(req, res, next) {
    try {
      const { id } = req.params;
      const unit = await CurriculumUnit.findById(id);
      if (!unit) {
        return res.status(404).json({ success: false, message: 'Unit không tồn tại.' });
      }

      const unitLessons = await Lesson.find({ curriculumUnits: unit._id }).select('_id').lean();
      const unitLessonIds = unitLessons.map(l => l._id);

      if (unitLessonIds.length > 0) {
        const hasLiveSession = await ClassroomSession.exists({ lesson: { $in: unitLessonIds }, status: 'LIVE' });
        if (hasLiveSession) {
          return res.status(409).json({
            success: false,
            message: 'Không thể xóa Unit này vì đang có bài học trong Unit đang mở ca dạy trực tiếp (LIVE).'
          });
        }
        await Lesson.updateMany({ _id: { $in: unitLessonIds } }, { $set: { status: 'INACTIVE' } });
        await ClassRoom.updateMany({ currentLesson: { $in: unitLessonIds } }, { $set: { currentLesson: null } });
      }

      unit.status = 'INACTIVE';
      await unit.save();

      res.status(200).json({
        success: true,
        message: `Đã xóa Unit ${unit.unitNumber} và ẩn ${unitLessonIds.length} bài học trực thuộc khỏi chương trình hiện hành.`
      });
    } catch (error) {
      next(error);
    }
  }

  async createLesson(req, res, next) {
    try {
      const { title, vietnameseTitle, description, ageGroupCode, topicId, unitId, displayOrder, difficulty } = req.body;
      if (!title) {
        return res.status(400).json({ success: false, message: 'Vui lòng cung cấp tiêu đề bài học.' });
      }

      let resolvedTopicId = topicId;
      if (!resolvedTopicId) {
        const firstTopic = await Topic.findOne({ status: 'ACTIVE' });
        resolvedTopicId = firstTopic ? firstTopic._id : undefined;
      }

      const unitDoc = unitId ? await CurriculumUnit.findById(unitId) : null;
      if (unitId && !unitDoc) throw integrity.fail('Unit không tồn tại.');
      const finalAgeGroupCode = ageGroupCode || unitDoc?.ageGroupCode || '3-4';
      if (unitDoc && unitDoc.ageGroupCode !== finalAgeGroupCode) throw integrity.fail('Nhóm tuổi của bài phải khớp Unit.');
      const ageGroupDoc = await AgeGroup.findOne({ code: finalAgeGroupCode });

      const lesson = await Lesson.create({
        title: title.trim(),
        vietnameseTitle: vietnameseTitle ? vietnameseTitle.trim() : '',
        description: description || '',
        topic: resolvedTopicId,
        ageGroup: ageGroupDoc ? ageGroupDoc._id : undefined,
        ageGroupCode: finalAgeGroupCode,
        curriculumUnits: unitId ? [unitId] : [],
        displayOrder: displayOrder || 0,
        difficulty: difficulty || 1,
        status: 'DRAFT'
      });

      if (req.user) {
        await writeAudit({
          user: req.user._id,
          action: 'CREATE_LESSON',
          targetType: 'Lesson',
          targetId: lesson._id,
          details: { title: lesson.title, ageGroupCode: finalAgeGroupCode }
        });
      }

      res.status(201).json({
        success: true,
        message: `Tạo bài học "${lesson.title}" thành công!`,
        data: lesson
      });
    } catch (error) {
      next(error);
    }
  }

  async updateLesson(req, res, next) {
    try {
      const { id } = req.params;
      const { title, vietnameseTitle, description, topicId, unitId, ageGroupCode, displayOrder, difficulty, status } = req.body;

      const lesson = await Lesson.findById(id);
      if (!lesson) {
        return res.status(404).json({ success: false, message: 'Bài học không tồn tại.' });
      }

      await readiness.assertNotAssigned({ lesson: lesson._id });
      if (title) lesson.title = title.trim();
      if (vietnameseTitle !== undefined) lesson.vietnameseTitle = vietnameseTitle.trim();
      if (description !== undefined) lesson.description = description;
      if (topicId) lesson.topic = topicId;
      if (unitId) {
        const unit = await CurriculumUnit.findById(unitId);
        if (!unit) throw integrity.fail('Unit không tồn tại.');
        lesson.curriculumUnits = [unitId];
        lesson.ageGroupCode = unit.ageGroupCode;
        lesson.ageGroup = unit.ageGroup;
      }
      if (ageGroupCode) {
        lesson.ageGroupCode = ageGroupCode;
        const ag = await AgeGroup.findOne({ code: ageGroupCode });
        if (ag) lesson.ageGroup = ag._id;
      }
      if (displayOrder !== undefined) lesson.displayOrder = displayOrder;
      if (difficulty !== undefined) lesson.difficulty = difficulty;
      if (req.body.vocabularyItems !== undefined) lesson.vocabularyItems = req.body.vocabularyItems;
      if (status && status !== 'ACTIVE') await readiness.assertNotAssigned({ lesson: lesson._id });
      if (status) lesson.status = status;
      if (lesson.status === 'ACTIVE') await readiness.assertPublishable(lesson);
      await lesson.save();

      res.status(200).json({
        success: true,
        message: `Cập nhật bài học "${lesson.title}" thành công!`,
        data: lesson
      });
    } catch (error) {
      next(error);
    }
  }

  async deleteLesson(req, res, next) {
    try {
      const { id } = req.params;
      const lesson = await Lesson.findById(id);
      if (!lesson) {
        return res.status(404).json({ success: false, message: 'Bài học không tồn tại.' });
      }

      if (await ClassroomSession.exists({ lesson: lesson._id, status: 'LIVE' })) {
        return res.status(409).json({
          success: false,
          message: 'Bài học này đang được giảng dạy trong một ca học trực tiếp (LIVE), không thể xóa lúc này.'
        });
      }

      await readiness.assertNotAssigned({ lesson: lesson._id });
      lesson.status = 'INACTIVE';
      await lesson.save();
      await ClassRoom.updateMany({ currentLesson: lesson._id }, { $set: { currentLesson: null } });

      res.status(200).json({
        success: true,
        message: `Đã xóa bài học "${lesson.title}" khỏi chương trình giảng dạy hiện hành.`
      });
    } catch (error) {
      next(error);
    }
  }

  async createVocabulary(req, res, next) {
    try {
      const { english, vietnamese, pronunciation, category, ageGroupCodes, sourceUnits, lessonId } = req.body;
      if (!english || !vietnamese) {
        return res.status(400).json({ success: false, message: 'Vui lòng cung cấp từ tiếng Anh và nghĩa tiếng Việt.' });
      }

      const targetLesson = lessonId ? await Lesson.findOne({ _id: lessonId, status: { $ne: 'ACTIVE' } }) : null;
      if (lessonId && !targetLesson) throw integrity.fail('Chỉ thêm từ vào bài nháp/tạm ngừng.');
      const media = { mediaSource: String(req.body.mediaSource || '').slice(0, 500), mediaLicense: String(req.body.mediaLicense || '').slice(0, 200), imageUrl: req.body.imageUrl || '', audioUrl: req.body.audioUrl || '', wordType: req.body.wordType || 'noun', isTransparent: req.body.isTransparent === true, visualType: req.body.visualType || 'concrete' };
      if (media.imageUrl && !readiness.safeMedia(media.imageUrl) || media.audioUrl && !readiness.safeMedia(media.audioUrl)) throw integrity.fail('URL media phải là HTTPS hoặc đường dẫn nội bộ.');
      const groupCodes = ageGroupCodes || [targetLesson?.ageGroupCode || '3-4'];
      const unitIds = sourceUnits || targetLesson?.curriculumUnits || [];
      if (!Array.isArray(groupCodes) || !groupCodes.length || !Array.isArray(unitIds)) throw integrity.fail('Nhóm tuổi/Unit không hợp lệ.');
      const foundUnits = await CurriculumUnit.find({ _id: { $in: unitIds } }).lean();
      if (foundUnits.length !== new Set(unitIds.map(String)).size || foundUnits.some(unit => !groupCodes.includes(unit.ageGroupCode)) || targetLesson && !groupCodes.includes(targetLesson.ageGroupCode)) throw integrity.fail('Quan hệ Unit và nhóm tuổi không hợp lệ.');
      const vocab = new Vocabulary({
        english: english.trim(),
        vietnamese: vietnamese.trim(),
        pronunciation: pronunciation ? pronunciation.trim() : '',
        category: category ? category.trim() : 'General',
        ageGroupCodes: groupCodes,
        sourceUnits: unitIds,
        lesson: lessonId || undefined,
        ...media, status: req.body.status === 'ACTIVE' && readiness.safeMedia(media.imageUrl) ? 'ACTIVE' : 'HIDDEN'
      });

      await vocab.validate();
      await require('../../services/vocabularyMedia')(vocab);
      await vocab.save();
      if (lessonId) {
        await Lesson.findByIdAndUpdate(lessonId, { $addToSet: { vocabularyItems: vocab._id } });
      }

      res.status(201).json({
        success: true,
        message: `Tạo từ vựng "${vocab.english}" thành công!`,
        data: vocab
      });
    } catch (error) {
      next(error);
    }
  }

  async updateVocabulary(req, res, next) {
    try {
      const { id } = req.params;
      const { english, vietnamese, pronunciation, category, ageGroupCodes, status } = req.body;

      const vocab = await Vocabulary.findById(id);
      if (!vocab) {
        return res.status(404).json({ success: false, message: 'Từ vựng không tồn tại.' });
      }

      const beforeMedia = { imageUrl: vocab.imageUrl, audioUrl: vocab.audioUrl };
      if (await Lesson.exists({ vocabularyItems: vocab._id, status: 'ACTIVE' })) throw integrity.fail('Tạm ngừng bài đang sử dụng trước khi sửa học liệu.', 409);
      for (const key of ['imageUrl', 'audioUrl', 'animationUrl', 'wordType', 'visualType', 'isTransparent', 'mediaSource', 'mediaLicense']) if (req.body[key] !== undefined) vocab[key] = req.body[key];
      if (vocab.imageUrl && !readiness.safeMedia(vocab.imageUrl) || vocab.audioUrl && !readiness.safeMedia(vocab.audioUrl)) throw integrity.fail('URL media không hợp lệ.');
      if (english) vocab.english = english.trim();
      if (vietnamese) vocab.vietnamese = vietnamese.trim();
      if (pronunciation !== undefined) vocab.pronunciation = pronunciation.trim();
      if (category !== undefined) vocab.category = category.trim();
      if (ageGroupCodes) vocab.ageGroupCodes = ageGroupCodes;
      if (status) vocab.status = status;

      if (vocab.status === 'ACTIVE' && !readiness.safeMedia(vocab.imageUrl)) throw integrity.fail('Cần ảnh trước khi kích hoạt từ.');
      await vocab.validate();
      await require('../../services/vocabularyMedia')(vocab, beforeMedia);
      await vocab.save();

      res.status(200).json({
        success: true,
        message: `Cập nhật từ vựng "${vocab.english}" thành công!`,
        data: vocab
      });
    } catch (error) {
      next(error);
    }
  }

  async deleteVocabulary(req, res, next) {
    try {
      const { id } = req.params;
      const vocab = await Vocabulary.findById(id);
      if (!vocab) {
        return res.status(404).json({ success: false, message: 'Từ vựng không tồn tại.' });
      }

      if (await Lesson.exists({ vocabularyItems: vocab._id, status: 'ACTIVE' })) throw integrity.fail('Ẩn hoặc sửa các bài đang sử dụng từ này trước.', 409);
      vocab.status = 'INACTIVE';
      await vocab.save();

      res.status(200).json({
        success: true,
        message: `Đã lưu trữ từ "${vocab.english}"; lịch sử được giữ lại.`
      });
    } catch (error) {
      next(error);
    }
  }

  async getSentencePatterns(req, res, next) {
    try {
      const { ageGroupCode, contentType, unitId, lessonId, search } = req.query;
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 30));

      const query = {};
      if (ageGroupCode && ageGroupCode !== 'ALL') query.ageGroupCode = ageGroupCode;
      if (contentType && contentType !== 'ALL') query.contentType = contentType;
      if (unitId && unitId !== 'ALL') query.sourceUnit = unitId;
      if (lessonId && lessonId !== 'ALL') query.lesson = lessonId;

      if (search) {
        query.$or = [
          { english: { $regex: integrity.escapeRegex(search), $options: 'i' } },
          { vietnamese: { $regex: integrity.escapeRegex(search), $options: 'i' } }
        ];
      }

      const [items, total] = await Promise.all([
        LanguageContent.find(query)
          .populate('sourceUnit', 'unitNumber bigQuestion bookNumber')
          .populate('lesson', 'title vietnameseTitle')
          .sort({ ageGroupCode: 1, createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        LanguageContent.countDocuments(query)
      ]);

      res.status(200).json({
        success: true,
        count: items.length,
        total,
        page,
        pages: Math.ceil(total / limit) || 1,
        data: items
      });
    } catch (error) {
      next(error);
    }
  }

  async createSentencePattern(req, res, next) {
    try {
      const {
        contentType,
        english,
        vietnamese,
        pronunciation,
        ageGroupCode,
        sourceUnit,
        lesson,
        difficulty,
        status,
        pairId,
        relatedQuestion,
        isPair,
        answers
      } = req.body;

      if (!english) {
        return res.status(400).json({ success: false, message: 'Vui lòng cung cấp nội dung tiếng Anh.' });
      }

      // CASE 1: Q&A Pair creation (User created Question + paired Answer(s) in one go)
      if (isPair || contentType === 'QA_PAIR' || (Array.isArray(answers) && answers.length > 0)) {
        const generatedPairId = pairId || `pair_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

        // 1. Create Question
        const questionDoc = await LanguageContent.create({
          contentType: 'QUESTION',
          english: english.trim(),
          vietnamese: vietnamese ? vietnamese.trim() : '',
          pronunciation: pronunciation ? pronunciation.trim() : '',
          ageGroupCode: ageGroupCode || '3-4',
          sourceUnit: sourceUnit || undefined,
          lesson: lesson || undefined,
          difficulty: difficulty || 1,
          pairId: generatedPairId,
          status: status || 'ACTIVE',
          sourceType: 'SYSTEM_DESIGN'
        });

        const allIds = [questionDoc._id];

        // 2. Create Answers
        if (Array.isArray(answers)) {
          for (const ans of answers) {
            if (ans && ans.english && ans.english.trim()) {
              const ansDoc = await LanguageContent.create({
                contentType: 'ANSWER',
                english: ans.english.trim(),
                vietnamese: ans.vietnamese ? ans.vietnamese.trim() : '',
                pronunciation: ans.pronunciation ? ans.pronunciation.trim() : '',
                ageGroupCode: ageGroupCode || '3-4',
                sourceUnit: sourceUnit || undefined,
                lesson: lesson || undefined,
                difficulty: difficulty || 1,
                pairId: generatedPairId,
                relatedQuestion: questionDoc._id,
                status: status || 'ACTIVE',
                sourceType: 'SYSTEM_DESIGN'
              });
              allIds.push(ansDoc._id);
            }
          }
        }

        if (lesson) {
          await Lesson.findByIdAndUpdate(lesson, { $addToSet: { languageContents: { $each: allIds } } });
        }

        if (req.user) {
          await writeAudit({
            user: req.user._id,
            action: 'CREATE_SENTENCE_PATTERN',
            targetType: 'LanguageContent',
            targetId: questionDoc._id,
            details: { english: questionDoc.english, isPair: true, answersCount: allIds.length - 1 }
          });
        }

        return res.status(201).json({
          success: true,
          message: `Tạo cặp Hỏi & Đáp "${questionDoc.english}" thành công!`,
          data: questionDoc
        });
      }

      // CASE 2: Single Sentence / Question / Answer
      let resolvedPairId = pairId || undefined;
      if (relatedQuestion) {
        const relDoc = await LanguageContent.findById(relatedQuestion);
        if (relDoc) {
          resolvedPairId = relDoc.pairId || `pair_${relDoc._id}`;
          if (!relDoc.pairId) {
            relDoc.pairId = resolvedPairId;
            await relDoc.save();
          }
        }
      }

      const pattern = await LanguageContent.create({
        contentType: contentType || 'PATTERN',
        english: english.trim(),
        vietnamese: vietnamese ? vietnamese.trim() : '',
        pronunciation: pronunciation ? pronunciation.trim() : '',
        ageGroupCode: ageGroupCode || '3-4',
        sourceUnit: sourceUnit || undefined,
        lesson: lesson || undefined,
        difficulty: difficulty || 1,
        pairId: resolvedPairId,
        relatedQuestion: relatedQuestion || undefined,
        status: status || 'ACTIVE',
        sourceType: 'SYSTEM_DESIGN'
      });

      if (lesson) {
        await Lesson.findByIdAndUpdate(lesson, { $addToSet: { languageContents: pattern._id } });
      }

      if (req.user) {
        await writeAudit({
          user: req.user._id,
          action: 'CREATE_SENTENCE_PATTERN',
          targetType: 'LanguageContent',
          targetId: pattern._id,
          details: { english: pattern.english, contentType: pattern.contentType }
        });
      }

      await pattern.populate('sourceUnit', 'unitNumber bigQuestion bookNumber');
      await pattern.populate('lesson', 'title vietnameseTitle');

      res.status(201).json({
        success: true,
        message: `Tạo mẫu câu "${pattern.english}" thành công!`,
        data: pattern
      });
    } catch (error) {
      next(error);
    }
  }

  async updateSentencePattern(req, res, next) {
    try {
      const { id } = req.params;
      const { contentType, english, vietnamese, pronunciation, ageGroupCode, sourceUnit, lesson, difficulty, status, pairId, relatedQuestion, answers } = req.body;

      const pattern = await LanguageContent.findById(id);
      if (!pattern) {
        return res.status(404).json({ success: false, message: 'Mẫu câu không tồn tại.' });
      }

      if (contentType) pattern.contentType = contentType;
      if (english) pattern.english = english.trim();
      if (vietnamese !== undefined) pattern.vietnamese = vietnamese.trim();
      if (pronunciation !== undefined) pattern.pronunciation = pronunciation.trim();
      if (ageGroupCode) pattern.ageGroupCode = ageGroupCode;
      if (sourceUnit !== undefined) pattern.sourceUnit = sourceUnit || undefined;
      if (pairId !== undefined) pattern.pairId = pairId || undefined;
      if (relatedQuestion !== undefined) pattern.relatedQuestion = relatedQuestion || undefined;
      if (lesson !== undefined) {
        if (pattern.lesson && pattern.lesson.toString() !== lesson) {
          await Lesson.findByIdAndUpdate(pattern.lesson, { $pull: { languageContents: pattern._id } });
        }
        pattern.lesson = lesson || undefined;
        if (lesson) {
          await Lesson.findByIdAndUpdate(lesson, { $addToSet: { languageContents: pattern._id } });
        }
      }
      if (difficulty !== undefined) pattern.difficulty = difficulty;
      if (status) pattern.status = status;

      // Handle updating paired answers if provided
      if (Array.isArray(answers)) {
        const generatedPairId = pattern.pairId || `pair_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
        if (!pattern.pairId) {
          pattern.pairId = generatedPairId;
        }

        const existingAnswers = await LanguageContent.find({
          $or: [
            { relatedQuestion: pattern._id },
            { pairId: generatedPairId, contentType: 'ANSWER' }
          ]
        });

        const keptAnswerIds = [];
        const newAnswerIds = [];

        for (const ans of answers) {
          if (!ans || !ans.english || !ans.english.trim()) continue;

          if (ans._id && mongoose.isValidObjectId(ans._id)) {
            await LanguageContent.findByIdAndUpdate(ans._id, {
              english: ans.english.trim(),
              vietnamese: ans.vietnamese ? ans.vietnamese.trim() : '',
              pronunciation: ans.pronunciation ? ans.pronunciation.trim() : '',
              relatedQuestion: pattern._id,
              pairId: generatedPairId,
              lesson: pattern.lesson || undefined,
              sourceUnit: pattern.sourceUnit || undefined
            });
            keptAnswerIds.push(String(ans._id));
          } else {
            const newAnsDoc = await LanguageContent.create({
              contentType: 'ANSWER',
              english: ans.english.trim(),
              vietnamese: ans.vietnamese ? ans.vietnamese.trim() : '',
              pronunciation: ans.pronunciation ? ans.pronunciation.trim() : '',
              ageGroupCode: pattern.ageGroupCode || '3-4',
              sourceUnit: pattern.sourceUnit || undefined,
              lesson: pattern.lesson || undefined,
              difficulty: pattern.difficulty || 1,
              pairId: generatedPairId,
              relatedQuestion: pattern._id,
              status: 'ACTIVE',
              sourceType: 'SYSTEM_DESIGN'
            });
            keptAnswerIds.push(String(newAnsDoc._id));
            newAnswerIds.push(newAnsDoc._id);
          }
        }

        const removedAnswers = existingAnswers.filter(ea => !keptAnswerIds.includes(String(ea._id)));
        if (removedAnswers.length > 0) {
          const removedIds = removedAnswers.map(r => r._id);
          await LanguageContent.deleteMany({ _id: { $in: removedIds } });
          if (pattern.lesson) {
            await Lesson.findByIdAndUpdate(pattern.lesson, {
              $pull: { languageContents: { $in: removedIds } }
            });
          }
        }

        if (newAnswerIds.length > 0 && pattern.lesson) {
          await Lesson.findByIdAndUpdate(pattern.lesson, {
            $addToSet: { languageContents: { $each: newAnswerIds } }
          });
        }
      }

      await pattern.save();
      await pattern.populate('sourceUnit', 'unitNumber bigQuestion bookNumber');
      await pattern.populate('lesson', 'title vietnameseTitle');

      res.status(200).json({
        success: true,
        message: `Cập nhật mẫu câu thành công!`,
        data: pattern
      });
    } catch (error) {
      next(error);
    }
  }

  async deleteSentencePattern(req, res, next) {
    try {
      const { id } = req.params;
      const pattern = await LanguageContent.findById(id);
      if (!pattern) {
        return res.status(404).json({ success: false, message: 'Mẫu câu không tồn tại.' });
      }

      // Unlink any answers pointing to this question
      await LanguageContent.updateMany({ relatedQuestion: pattern._id }, { $unset: { relatedQuestion: 1 } });
      await Lesson.updateMany({ languageContents: pattern._id }, { $pull: { languageContents: pattern._id } });
      await LanguageContent.findByIdAndDelete(id);

      res.status(200).json({
        success: true,
        message: `Đã xóa mẫu câu "${pattern.english}" thành công.`
      });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = AdminCurriculumController;
