const { BaseController } = require('../../core');
const { Lesson } = require('../../models');
const contentReadiness = require('../../services/contentReadiness');

class AdminAiCurriculumController extends BaseController {
  constructor(deps = {}) {
    super();
    this.deps = deps;
  }

  async getLessonReadiness(req, res) {
    const lesson = await Lesson.findById(req.params.id);
    if (!lesson) {
      return this.fail(res, 404, 'Lesson not found.');
    }
    const data = await contentReadiness.lessonReadiness(lesson);
    return res.json({ success: true, data });
  }

  async generateCurriculumWithAI(req, res, next) {
    try {
      const { topic, ageGroup, mode, unitId } = req.body || {};
      if (!topic || !String(topic).trim()) {
        return res.status(400).json({ success: false, message: 'Vui lòng nhập chủ đề bài học.' });
      }
      const cleanTopic = String(topic).trim();
      const { CurriculumUnit, Lesson } = require('../../models');

      if (mode === 'lesson' || unitId) {
        let unitDoc = null;
        let existingLessonCount = 0;
        let existingWords = [];
        if (unitId) {
          unitDoc = await CurriculumUnit.findById(unitId);
          if (unitDoc) {
            const lessons = await Lesson.find({
              curriculumUnits: unitDoc._id,
              status: { $ne: 'INACTIVE' }
            }).populate('vocabularyItems', 'english').lean();
            existingLessonCount = req.body.existingLessonCount !== undefined && req.body.existingLessonCount !== null
              ? Math.max(0, Number(req.body.existingLessonCount) || 0)
              : lessons.length;
            existingWords = lessons.flatMap(l => (l.vocabularyItems || []).map(v => v.english)).filter(Boolean);
          }
        }
        const draft = await require('../../services/aiService').generateLessonDraftWithAI({
          topic: cleanTopic,
          ageGroup: unitDoc?.ageGroupCode || ageGroup || '3-4',
          unitId,
          unitNumber: unitDoc?.unitNumber,
          unitBigQuestion: unitDoc?.bigQuestion,
          existingLessonCount,
          existingWords
        });
        return res.json({ success: true, data: draft });
      }

      const draft = await require('../../services/aiService').generateCurriculumDraftWithAI({
        topic: cleanTopic,
        ageGroup: ageGroup || '3-4'
      });
      res.json({ success: true, data: draft });
    } catch (error) {
      next(error);
    }
  }

  async applyAiCurriculum(req, res, next) {
    try {
      const {
        lessonId,
        unitId,
        createNewUnit,
        bookNumber: requestedBookNumber,
        ageGroupCode = '3-4',
        bigQuestion,
        storyTitle,
        values,
        unitLessons = [],
        suggestedLessonTitle,
        suggestedVietnameseTitle,
        category = 'General',
        vocabularies = [],
        sentencePairs = []
      } = req.body || {};

      const { Lesson, CurriculumBook, CurriculumUnit, AgeGroup, Topic, Vocabulary, LanguageContent } = require('../../models');
      const readiness = require('../../services/contentReadiness');
      const vocabularyMedia = require('../../services/vocabularyMedia');

      // Mode 1: AI Full Unit Creator (creates a new Unit at the end of the book + 4 structured Lessons)
      if (createNewUnit || (!lessonId && !unitId)) {
        const finalAge = ['3-4', '4-5', '5-6'].includes(ageGroupCode) ? ageGroupCode : '3-4';
        const bNum = Number(requestedBookNumber) || (finalAge === '3-4' ? 1 : finalAge === '4-5' ? 2 : 3);
        const bookDoc = await CurriculumBook.findOne({ bookNumber: bNum });
        const ageGroupDoc = await AgeGroup.findOne({ code: finalAge });
        const firstTopic = await Topic.findOne({ status: 'ACTIVE' });

        const maxActiveUnit = await CurriculumUnit.findOne({ bookNumber: bNum, status: { $ne: 'INACTIVE' } }).sort({ unitNumber: -1 }).lean();
        const newUnitNum = (maxActiveUnit?.unitNumber || 0) + 1;

        // Remove any INACTIVE unit occupying this number so unique index succeeds
        await CurriculumUnit.deleteMany({ bookNumber: bNum, unitNumber: newUnitNum, status: 'INACTIVE' });

        const enTitle = (suggestedLessonTitle || category || `Unit ${newUnitNum} Topic`).trim();
        const viTitle = (suggestedVietnameseTitle || enTitle).trim();
        const finalBigQuestion = (bigQuestion || `What can we discover about ${enTitle}?`).trim();
        const finalStoryTitle = (storyTitle || `The Little ${vocabularies[0]?.english || 'Friend'}'s Adventure`).trim();

        const createdUnit = await CurriculumUnit.create({
          book: bookDoc ? bookDoc._id : undefined,
          bookNumber: bNum,
          unitNumber: newUnitNum,
          ageGroup: ageGroupDoc ? ageGroupDoc._id : undefined,
          ageGroupCode: finalAge,
          bigQuestion: finalBigQuestion,
          storyTitle: finalStoryTitle,
          values: values || 'Curiosity, sharing with friends, and kindness',
          vocabularyReferences: vocabularies.map(v => v.english).filter(Boolean),
          languagePatterns: sentencePairs.flatMap(p => [p.questionEnglish, p.answerEnglish]).filter(Boolean),
          sourceType: 'GENERATED_CONTENT',
          displayOrder: newUnitNum,
          status: 'ACTIVE'
        });

        if (bookDoc) {
          const activeCount = await CurriculumUnit.countDocuments({ bookNumber: bNum, status: { $ne: 'INACTIVE' } });
          await CurriculumBook.updateOne({ _id: bookDoc._id }, { $set: { totalUnits: Math.max(bookDoc.totalUnits || 9, activeCount, newUnitNum) } });
        }

        const defaultFourLessons = Array.isArray(unitLessons) && unitLessons.length === 4
          ? unitLessons
          : [
              { lessonOrder: 1, title: `Unit ${newUnitNum} - Lesson 1: ${enTitle} (Vocabulary & Phonics)`, vietnameseTitle: `${viTitle} - Bài 1: Từ vựng & Phát âm`, description: `Làm quen từ vựng cốt lõi và phát âm chủ đề ${viTitle}` },
              { lessonOrder: 2, title: `Unit ${newUnitNum} - Lesson 2: ${enTitle} (Sentence Patterns & Speaking)`, vietnameseTitle: `${viTitle} - Bài 2: Mẫu câu & Giao tiếp`, description: `Thực hành mẫu câu hỏi đáp ngắn chủ đề ${viTitle}` },
              { lessonOrder: 3, title: `Unit ${newUnitNum} - Lesson 3: ${enTitle} (Story, Song & Good Values)`, vietnameseTitle: `${viTitle} - Bài 3: Câu chuyện, Bài hát & Lễ giáo`, description: `Kể chuyện "${finalStoryTitle}", hát vận động và lễ giáo mầm non` },
              { lessonOrder: 4, title: `Unit ${newUnitNum} - Lesson 4: ${enTitle} (Fun Mini Games & Review)`, vietnameseTitle: `${viTitle} - Bài 4: Ôn tập & Trò chơi củng cố`, description: `Ôn tập tổng hợp kiến thức Unit ${newUnitNum} qua trò chơi tương tác` }
            ];

        const maxLessonDoc = await Lesson.findOne({ ageGroupCode: finalAge }).sort({ displayOrder: -1 }).lean();
        const baseDisplayOrder = Math.max((newUnitNum - 1) * 4, maxLessonDoc?.displayOrder || 0);

        const createdLessons = [];
        for (let i = 0; i < defaultFourLessons.length; i++) {
          const lItem = defaultFourLessons[i];
          const lDoc = await Lesson.create({
            key: `B${bNum}_U${newUnitNum}_L${i + 1}_${Date.now()}`,
            title: String(lItem.title || `Unit ${newUnitNum} - Lesson ${i + 1}`).trim(),
            vietnameseTitle: String(lItem.vietnameseTitle || `Bài ${i + 1}`).trim(),
            description: String(lItem.description || `Bài học thuộc Unit ${newUnitNum} (${finalAge} tuổi)`).trim(),
            topic: firstTopic ? firstTopic._id : undefined,
            ageGroup: ageGroupDoc ? ageGroupDoc._id : undefined,
            ageGroupCode: finalAge,
            curriculumUnits: [createdUnit._id],
            displayOrder: baseDisplayOrder + i + 1,
            difficulty: 1,
            status: 'ACTIVE'
          });
          createdLessons.push(lDoc);
        }

        const allCreatedVocabWords = [];
        const allCreatedSentencePatterns = [];
        let totalCreatedVocabs = 0;
        let totalCreatedSentences = 0;

        for (let i = 0; i < createdLessons.length; i++) {
          const lDoc = createdLessons[i];
          const lItem = defaultFourLessons[i];

          // 1. Determine distinct vocabularies for this specific lesson
          const lessonVocabs = Array.isArray(lItem?.vocabularies) && lItem.vocabularies.length > 0
            ? lItem.vocabularies
            : (Array.isArray(vocabularies) && vocabularies.length > 0
                ? vocabularies.slice(i * 2, i * 2 + 2)
                : []);

          const lessonVocabIds = [];
          for (const item of lessonVocabs) {
            if (!item?.english || !item?.vietnamese) continue;
            const safeImageUrl = readiness.safeMedia(item.imageUrl) ? item.imageUrl : '/images/vocabulary/book-v1.svg';
            const vocab = new Vocabulary({
              english: String(item.english).trim(),
              vietnamese: String(item.vietnamese).trim(),
              pronunciation: item.pronunciation ? String(item.pronunciation).trim() : '',
              category: item.category || category || 'General',
              wordType: ['noun', 'verb', 'number', 'color', 'adjective'].includes(item.wordType) ? item.wordType : 'noun',
              visualType: 'concrete',
              isTransparent: true,
              imageUrl: safeImageUrl,
              mediaSource: item.imagePrompt ? `AI Flashcard Prompt: ${String(item.imagePrompt).slice(0, 420)}` : 'AI Curriculum Creator',
              mediaLicense: 'KCEnglishKids AI Generated',
              ageGroupCodes: [finalAge],
              sourceUnits: [createdUnit._id],
              lesson: lDoc._id,
              status: 'ACTIVE'
            });
            await vocab.validate();
            await vocabularyMedia(vocab);
            await vocab.save();
            lessonVocabIds.push(vocab._id);
            allCreatedVocabWords.push(vocab.english);
            totalCreatedVocabs++;
          }

          // 2. Determine distinct sentence pairs for this specific lesson
          const lessonSentencePairs = Array.isArray(lItem?.sentencePairs) && lItem.sentencePairs.length > 0
            ? lItem.sentencePairs
            : (Array.isArray(sentencePairs) && sentencePairs.length > 0
                ? [sentencePairs[i % sentencePairs.length]]
                : []);

          const lessonSentenceIds = [];
          for (const pair of lessonSentencePairs) {
            if (!pair?.questionEnglish) continue;
            const pairId = `pair_ai_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
            const qDoc = await LanguageContent.create({
              contentType: 'QUESTION',
              english: String(pair.questionEnglish).trim(),
              vietnamese: pair.questionVietnamese ? String(pair.questionVietnamese).trim() : '',
              pronunciation: pair.questionPronunciation ? String(pair.questionPronunciation).trim() : '',
              ageGroupCode: finalAge,
              sourceUnit: createdUnit._id,
              lesson: lDoc._id,
              difficulty: 1,
              pairId,
              status: 'ACTIVE',
              sourceType: 'GENERATED_CONTENT'
            });
            lessonSentenceIds.push(qDoc._id);
            allCreatedSentencePatterns.push(qDoc.english);
            totalCreatedSentences++;

            if (pair.answerEnglish && String(pair.answerEnglish).trim()) {
              const aDoc = await LanguageContent.create({
                contentType: 'ANSWER',
                english: String(pair.answerEnglish).trim(),
                vietnamese: pair.answerVietnamese ? String(pair.answerVietnamese).trim() : '',
                pronunciation: pair.answerPronunciation ? String(pair.answerPronunciation).trim() : '',
                ageGroupCode: finalAge,
                sourceUnit: createdUnit._id,
                lesson: lDoc._id,
                difficulty: 1,
                pairId,
                relatedQuestion: qDoc._id,
                status: 'ACTIVE',
                sourceType: 'GENERATED_CONTENT'
              });
              lessonSentenceIds.push(aDoc._id);
              allCreatedSentencePatterns.push(aDoc.english);
              totalCreatedSentences++;
            }
          }

          // Link ONLY this lesson's distinct items into this lesson
          await Lesson.updateOne(
            { _id: lDoc._id },
            {
              $set: {
                vocabularyItems: lessonVocabIds,
                languageContents: lessonSentenceIds
              }
            }
          );
        }

        // Update unit references with all distinct vocabularies & patterns across the 4 lessons
        await CurriculumUnit.updateOne(
          { _id: createdUnit._id },
          {
            $set: {
              vocabularyReferences: Array.from(new Set(allCreatedVocabWords)),
              languagePatterns: Array.from(new Set(allCreatedSentencePatterns))
            }
          }
        );

        const primaryLesson = createdLessons[0] || null;

        return res.status(201).json({
          success: true,
          message: `Đã khởi tạo thành công Unit ${newUnitNum} ("${finalBigQuestion}") kèm 4 bài học với từ vựng và mẫu câu riêng biệt (tổng cộng ${totalCreatedVocabs} từ vựng và ${totalCreatedSentences} câu)!`,
          data: {
            unitId: createdUnit._id,
            unitNumber: newUnitNum,
            bookNumber: bNum,
            lessonsCount: createdLessons.length,
            lessonIds: createdLessons.map(l => l._id),
            lessonId: primaryLesson?._id || null,
            lessonTitle: primaryLesson?.title || '',
            vocabularyCount: totalCreatedVocabs,
            sentenceCount: totalCreatedSentences
          }
        });
      }

      let targetLesson = lessonId ? await Lesson.findById(lessonId) : null;
      let unitDoc = null;
      if (unitId) {
        unitDoc = await CurriculumUnit.findById(unitId);
      }
      if (!targetLesson) {
        if (!unitDoc) {
          return res.status(400).json({ success: false, message: 'Vui lòng chọn bài học hoặc Unit để lưu nội dung AI.' });
        }
        const finalAge = unitDoc.ageGroupCode || ageGroupCode || '3-4';
        const ageGroupDoc = await AgeGroup.findOne({ code: finalAge });
        const firstTopic = await Topic.findOne({ status: 'ACTIVE' });
        const countInUnit = await Lesson.countDocuments({
          curriculumUnits: unitDoc._id,
          status: { $ne: 'INACTIVE' }
        });
        const newLessonOrder = req.body.existingLessonCount !== undefined && req.body.existingLessonCount !== null
          ? Math.max(1, Number(req.body.existingLessonCount) + 1)
          : (countInUnit + 1);
        const bNum = unitDoc.bookNumber || (finalAge === '3-4' ? 1 : finalAge === '4-5' ? 2 : 3);

        targetLesson = await Lesson.create({
          key: `B${bNum}_U${unitDoc.unitNumber}_L${newLessonOrder}_${Date.now()}`,
          title: (suggestedLessonTitle || `Unit ${unitDoc.unitNumber} - Lesson ${newLessonOrder}`).trim(),
          vietnameseTitle: (suggestedVietnameseTitle || `Bài ${newLessonOrder}`).trim(),
          description: (req.body.description || `Bài học số ${newLessonOrder} thuộc Unit ${unitDoc.unitNumber} (${finalAge} tuổi)`).trim(),
          topic: firstTopic ? firstTopic._id : undefined,
          ageGroup: ageGroupDoc ? ageGroupDoc._id : undefined,
          ageGroupCode: finalAge,
          curriculumUnits: [unitDoc._id],
          displayOrder: newLessonOrder,
          difficulty: 1,
          status: 'ACTIVE'
        });
      }

      const finalAgeGroup = targetLesson.ageGroupCode || ageGroupCode || '3-4';
      const unitIds = Array.isArray(targetLesson.curriculumUnits) && targetLesson.curriculumUnits.length > 0
        ? targetLesson.curriculumUnits
        : (unitId ? [unitId] : []);

      const createdVocabIds = [];
      for (const item of vocabularies) {
        if (!item?.english || !item?.vietnamese) continue;
        const safeImageUrl = readiness.safeMedia(item.imageUrl) ? item.imageUrl : '/images/vocabulary/book-v1.svg';
        const vocab = new Vocabulary({
          english: String(item.english).trim(),
          vietnamese: String(item.vietnamese).trim(),
          pronunciation: item.pronunciation ? String(item.pronunciation).trim() : '',
          category: item.category || category || 'General',
          wordType: ['noun', 'verb', 'number', 'color', 'adjective'].includes(item.wordType) ? item.wordType : 'noun',
          visualType: 'concrete',
          isTransparent: true,
          imageUrl: safeImageUrl,
          mediaSource: item.imagePrompt ? `AI Flashcard Prompt: ${String(item.imagePrompt).slice(0, 420)}` : 'AI Curriculum Creator',
          mediaLicense: 'KCEnglishKids AI Generated',
          ageGroupCodes: [finalAgeGroup],
          sourceUnits: unitIds,
          lesson: targetLesson._id,
          status: 'ACTIVE'
        });
        await vocab.validate();
        await vocabularyMedia(vocab);
        await vocab.save();
        createdVocabIds.push(vocab._id);
      }

      const createdSentenceIds = [];
      const primaryUnitId = unitIds[0] || undefined;
      for (const pair of sentencePairs) {
        if (!pair?.questionEnglish) continue;
        const pairId = `pair_ai_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const qDoc = await LanguageContent.create({
          contentType: 'QUESTION',
          english: String(pair.questionEnglish).trim(),
          vietnamese: pair.questionVietnamese ? String(pair.questionVietnamese).trim() : '',
          pronunciation: pair.questionPronunciation ? String(pair.questionPronunciation).trim() : '',
          ageGroupCode: finalAgeGroup,
          sourceUnit: primaryUnitId,
          lesson: targetLesson._id,
          difficulty: 1,
          pairId,
          status: 'ACTIVE',
          sourceType: 'GENERATED_CONTENT'
        });
        createdSentenceIds.push(qDoc._id);

        if (pair.answerEnglish && String(pair.answerEnglish).trim()) {
          const aDoc = await LanguageContent.create({
            contentType: 'ANSWER',
            english: String(pair.answerEnglish).trim(),
            vietnamese: pair.answerVietnamese ? String(pair.answerVietnamese).trim() : '',
            pronunciation: pair.answerPronunciation ? String(pair.answerPronunciation).trim() : '',
            ageGroupCode: finalAgeGroup,
            sourceUnit: primaryUnitId,
            lesson: targetLesson._id,
            difficulty: 1,
            pairId,
            relatedQuestion: qDoc._id,
            status: 'ACTIVE',
            sourceType: 'GENERATED_CONTENT'
          });
          createdSentenceIds.push(aDoc._id);
        }
      }

      await Lesson.findByIdAndUpdate(targetLesson._id, {
        $addToSet: {
          vocabularyItems: { $each: createdVocabIds },
          languageContents: { $each: createdSentenceIds }
        }
      });

      if (unitDoc) {
        const allVocabWords = vocabularies.map(v => v.english).filter(Boolean);
        const allPatterns = sentencePairs.flatMap(p => [p.questionEnglish, p.answerEnglish]).filter(Boolean);
        await CurriculumUnit.updateOne(
          { _id: unitDoc._id },
          {
            $addToSet: {
              vocabularyReferences: { $each: allVocabWords },
              languagePatterns: { $each: allPatterns }
            }
          }
        );
      }

      const { AuditLog } = require('../../models');
      if (req.user && AuditLog) {
        AuditLog.create({
          user: req.user._id,
          action: 'CREATE_LESSON_AI',
          targetType: 'Lesson',
          targetId: targetLesson._id,
          details: {
            title: targetLesson.title,
            unitId: unitDoc?._id,
            unitNumber: unitDoc?.unitNumber,
            vocabularyCount: createdVocabIds.length,
            sentenceCount: createdSentenceIds.length
          }
        }).catch(err => console.error('[Audit log]', err.message));
      }

      res.status(201).json({
        success: true,
        message: `Đã khởi tạo thành công bài học "${targetLesson.title}" trong Unit ${unitDoc ? unitDoc.unitNumber : ''} với ${createdVocabIds.length} từ vựng và ${sentencePairs.length} cặp mẫu câu!`,
        data: {
          lessonId: targetLesson._id,
          lessonTitle: targetLesson.title,
          unitId: unitDoc?._id || unitId,
          unitNumber: unitDoc?.unitNumber,
          bookNumber: unitDoc?.bookNumber,
          vocabularyCount: createdVocabIds.length,
          sentenceCount: createdSentenceIds.length
        }
      });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = AdminAiCurriculumController;
