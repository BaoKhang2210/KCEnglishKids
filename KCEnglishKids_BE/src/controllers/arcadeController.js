const M = require('../models');
const { loadCatalog } = require('../services/gameCatalog');
const { usable } = require('../services/gameRules');
const { LESSONS_DATA } = require('../seeds/lessonData');
const canonicalLessons = new Map(LESSONS_DATA.map(lesson => [lesson.key, lesson]));
const hasVietnameseDiacritics = value => /[ăâđêôơưàáạảãằắặẳẵầấậẩẫèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]/i.test(value || '');

exports.library = async (req, res, next) => {
  try {
    const child = await M.User.findOne({ _id: req.params.childId, role: 'CHILD', status: 'ACTIVE' }).select('ageGroupCode');
    if (!child) return res.status(404).json({ success: false, message: 'Không tìm thấy học sinh đang hoạt động.' });
    const [records, progresses, catalog] = await Promise.all([
      M.VocabularyMastery.find({ student: child._id, attemptCount: { $gt: 0 } }).select('vocabulary masteryLevel').lean(),
      M.Progress.find({ child: child._id, completed: true }).select('lesson').lean(),
      loadCatalog()
    ]);
    const activeTopics = await M.Topic.find({ status: 'ACTIVE' }).distinct('_id');
    const activeUnits = await M.CurriculumUnit.find({ status: 'ACTIVE', ageGroupCode: child.ageGroupCode }).distinct('_id');
    const lessons = await M.Lesson.find({ status: 'ACTIVE', ageGroupCode: child.ageGroupCode, topic: { $in: activeTopics }, curriculumUnits: { $in: activeUnits } })
      .select('key title vietnameseTitle vocabularyItems curriculumUnits displayOrder topic').populate('vocabularyItems')
      .populate('topic', 'englishName vietnameseName')
      .populate('curriculumUnits', 'unitNumber title vietnameseTitle').sort({ displayOrder: 1 }).lean();
    lessons.sort((a, b) => (a.curriculumUnits?.[0]?.unitNumber || 0) - (b.curriculumUnits?.[0]?.unitNumber || 0)
      || (a.displayOrder || 0) - (b.displayOrder || 0));
    const practiced = new Map(records.map(row => [String(row.vocabulary), row.masteryLevel]));
    const explored = new Set(progresses.map(row => String(row.lesson)));
    const words = new Map();
    const groups = [];
    const lessonCountsByUnit = new Map();
    for (const lesson of lessons) {
      const unit = lesson.curriculumUnits?.[0];
      const unitId = unit ? String(unit._id) : 'unknown-unit';
      const lessonNumber = (lessonCountsByUnit.get(unitId) || 0) + 1;
      lessonCountsByUnit.set(unitId, lessonNumber);
      if (!explored.has(String(lesson._id))) continue;
      const activeVocabulary = (lesson.vocabularyItems || []).filter(word => word && word.status === 'ACTIVE');
      // Keep every active word from a completed lesson in the arcade library.
      // Individual games apply their own image/type requirements; Mystery Boxes
      // can show a text-and-star fallback when a word has no illustration.
      const lessonVocabulary = activeVocabulary;
      const canonicalLesson = canonicalLessons.get(lesson.key);
      const englishTitle = hasVietnameseDiacritics(lesson.title) && canonicalLesson
        ? canonicalLesson.title
        : lesson.title;
      for (const word of lessonVocabulary) words.set(String(word._id), { ...word, masteryLevel: practiced.get(String(word._id)) ?? 0 });
      groups.push({
        _id: lesson._id,
        title: englishTitle,
        vietnameseTitle: lesson.vietnameseTitle || (englishTitle !== lesson.title ? lesson.title : canonicalLesson?.vietnameseTitle) || '',
        unitId,
        unitNumber: unit?.unitNumber,
        unitTitle: lesson.topic?.englishName || '',
        unitVietnameseTitle: lesson.topic?.vietnameseName || '',
        lessonNumber,
        vocabularyCount: activeVocabulary.length,
        wordIds: lessonVocabulary.map(word => String(word._id))
      });
    }
    const vocabulary = [...words.values()];
    const games = catalog.games.filter(game => game.enabled && (
      usable(game, vocabulary).length >= game.minVocab ||
      game.id === 'balloon-float'
    )).map(game => game.id);
    res.json({ success: true, data: { ageGroupCode: child.ageGroupCode, vocabulary, lessons: groups, gameIds: games, catalogRevision: catalog.revision } });
  } catch (error) { next(error); }
};
