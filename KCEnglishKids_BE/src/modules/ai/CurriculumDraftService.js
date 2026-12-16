const defaultGemini = require('../../services/geminiProvider');
const { BaseService } = require('../../core');
const {
  AGE_CURRICULUM_RULES,
  PRESCHOOL_TOPIC_BANK,
  resolveVocabIllustrationUrl,
  buildFlashcardImagePrompt,
  buildDefaultQaPairsForAge,
  buildDistinctFourLessonsForTopic
} = require('./curriculumDraftBank');

class CurriculumDraftService extends BaseService {
  constructor({ gemini = defaultGemini } = {}) {
    super();
    this.gemini = gemini;
  }

  generateCurriculumDraft({ topic = '', ageGroup = '3-4' } = {}) {
    const safeAge = ['3-4', '4-5', '5-6'].includes(ageGroup) ? ageGroup : '3-4';
    const rawTopic = String(topic || '').trim() || 'Các phương tiện giao thông (Vehicles)';
    const lowerTopic = rawTopic.toLowerCase();

    const matchedTemplate =
      PRESCHOOL_TOPIC_BANK.find((entry) => entry.keywords.some((kw) => lowerTopic.includes(kw))) ||
      PRESCHOOL_TOPIC_BANK[0];

    const parenMatch = rawTopic.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
    const customViTitle = parenMatch ? parenMatch[1].trim() : rawTopic;
    const customEnTitle = parenMatch ? parenMatch[2].trim() : matchedTemplate.suggestedLessonTitle;

    const isMatchedByKeyword = PRESCHOOL_TOPIC_BANK.some((entry) =>
      entry.keywords.some((kw) => lowerTopic.includes(kw))
    );

    const suggestedLessonTitle =
      isMatchedByKeyword && !parenMatch ? matchedTemplate.suggestedLessonTitle : customEnTitle;
    const suggestedVietnameseTitle =
      isMatchedByKeyword && !parenMatch ? matchedTemplate.suggestedVietnameseTitle : customViTitle;
    const category = isMatchedByKeyword
      ? matchedTemplate.category
      : parenMatch
        ? customEnTitle
        : 'General';

    const vocabularies = matchedTemplate.vocabularies.slice(0, 6).map((item, idx) => {
      const imageUrl = resolveVocabIllustrationUrl(item.english);
      return {
        order: idx + 1,
        english: item.english,
        vietnamese: item.vietnamese,
        pronunciation: item.pronunciation,
        wordType: item.wordType || 'noun',
        category,
        imageUrl,
        imagePrompt: buildFlashcardImagePrompt(
          item.english,
          item.vietnamese,
          `${suggestedVietnameseTitle} (${suggestedLessonTitle})`
        )
      };
    });

    const sentencePairs = matchedTemplate.qaByAge?.[safeAge]
      ? structuredClone(matchedTemplate.qaByAge[safeAge])
      : buildDefaultQaPairsForAge(vocabularies, safeAge);

    const ageRule = AGE_CURRICULUM_RULES[safeAge];
    const bigQuestion = matchedTemplate.bigQuestion || `What can we discover about ${suggestedLessonTitle}?`;
    const storyTitle = `The Little ${vocabularies[0]?.english || 'Friend'}'s Adventure`;
    const values = 'Curiosity, sharing with friends, and kindness (Ham học hỏi, biết chia sẻ và yêu thương bạn bè)';

    const unitLessons = buildDistinctFourLessonsForTopic({
      matchedTemplate,
      safeAge,
      suggestedLessonTitle,
      suggestedVietnameseTitle,
      category,
      storyTitle
    });

    return {
      topicInput: rawTopic,
      ageGroupCode: safeAge,
      ageRule,
      suggestedLessonTitle,
      suggestedVietnameseTitle,
      category,
      bigQuestion,
      storyTitle,
      values,
      unitLessons,
      vocabularies,
      sentencePairs,
      source: 'pedagogical_engine',
      generative: false
    };
  }

  async generateCurriculumDraftWithAI(params = {}, { signal } = {}) {
    const base = this.generateCurriculumDraft(params);
    if (!this.gemini.configuration().enabled) return base;

    try {
      const ageRule = base.ageRule;
      const generated = await this.gemini.generateJson({
        signal,
        schema: this.gemini.curriculumDraftSchema,
        data: {
          topic: base.topicInput,
          ageGroupCode: base.ageGroupCode,
          ageGuideline: ageRule.ruleSummary
        },
        instruction: `Generate a preschool English Unit & 4-Lesson curriculum pack for topic "${base.topicInput}" and age group ${base.ageGroupCode}. Return a clear English topic title, Vietnamese title, 6 short concrete easy-to-pronounce core vocabulary words with accurate international IPA pronunciation (enclosed in slashes like /kɑːr/) and a consistent 3D Pixar-style cartoon flashcard imagePrompt for each word. Return 2 short Question-Answer communication pairs appropriate for age ${base.ageGroupCode} (for 3-4 years old keep answers 2-5 words; for 4-5 years old 4-6 words like "What can you see?" -> "I can see a red bus."; for 5-6 years old 6-9 words).`
      });

      if (
        Array.isArray(generated.vocabularies) &&
        generated.vocabularies.length === 6 &&
        Array.isArray(generated.sentencePairs) &&
        generated.sentencePairs.length >= 2
      ) {
        const enTitle = generated.suggestedLessonTitle || base.suggestedLessonTitle;
        const viTitle = generated.suggestedVietnameseTitle || base.suggestedVietnameseTitle;
        const storyTitle = `The Little ${generated.vocabularies[0]?.english || 'Friend'}'s Adventure`;

        const formattedVocabs = generated.vocabularies.slice(0, 6).map((v, idx) => ({
          order: idx + 1,
          english: v.english,
          vietnamese: v.vietnamese,
          pronunciation: v.pronunciation?.startsWith('/') ? v.pronunciation : `/${v.pronunciation || ''}/`,
          wordType: v.wordType || 'noun',
          category: generated.category || base.category,
          imageUrl: resolveVocabIllustrationUrl(v.english),
          imagePrompt: v.imagePrompt || buildFlashcardImagePrompt(v.english, v.vietnamese, base.topicInput)
        }));

        let unitLessons = base.unitLessons;
        if (
          Array.isArray(generated.unitLessons) &&
          generated.unitLessons.length === 4 &&
          generated.unitLessons.every((l) => Array.isArray(l.vocabularies) && l.vocabularies.length > 0)
        ) {
          unitLessons = generated.unitLessons.map((l, lIdx) => ({
            lessonOrder: l.lessonOrder || lIdx + 1,
            title: l.title || `${enTitle} - Lesson ${lIdx + 1}`,
            vietnameseTitle: l.vietnameseTitle || `${viTitle} - Bài ${lIdx + 1}`,
            description: l.description || `Bài học số ${lIdx + 1} của Unit ${enTitle}`,
            focus:
              l.focus ||
              (lIdx === 0 ? 'VOCABULARY' : lIdx === 1 ? 'SPEAKING' : lIdx === 2 ? 'STORY_VALUES' : 'REVIEW_GAMES'),
            vocabularies: (l.vocabularies || []).map((v, vIdx) => ({
              order: vIdx + 1,
              english: v.english,
              vietnamese: v.vietnamese,
              pronunciation: v.pronunciation?.startsWith('/') ? v.pronunciation : `/${v.pronunciation || ''}/`,
              wordType: v.wordType || 'noun',
              category: generated.category || base.category,
              imageUrl: resolveVocabIllustrationUrl(v.english),
              imagePrompt:
                v.imagePrompt ||
                buildFlashcardImagePrompt(v.english, v.vietnamese, `${viTitle} - Bài ${lIdx + 1}`)
            })),
            sentencePairs: (l.sentencePairs || []).map((p) => ({
              questionEnglish: p.questionEnglish,
              questionVietnamese: p.questionVietnamese || '',
              questionPronunciation: p.questionPronunciation || '',
              answerEnglish: p.answerEnglish,
              answerVietnamese: p.answerVietnamese || '',
              answerPronunciation: p.answerPronunciation || ''
            }))
          }));
        } else {
          unitLessons = buildDistinctFourLessonsForTopic({
            matchedTemplate: {
              vocabularies: formattedVocabs,
              qaByAge: { [base.ageGroupCode]: generated.sentencePairs }
            },
            safeAge: base.ageGroupCode,
            suggestedLessonTitle: enTitle,
            suggestedVietnameseTitle: viTitle,
            category: generated.category || base.category,
            storyTitle
          });
        }

        return {
          ...base,
          suggestedLessonTitle: enTitle,
          suggestedVietnameseTitle: viTitle,
          category: generated.category || base.category,
          bigQuestion: `What can we discover about ${enTitle}?`,
          storyTitle,
          unitLessons,
          vocabularies: formattedVocabs,
          sentencePairs: generated.sentencePairs.slice(0, 2),
          source: 'gemini',
          generative: true
        };
      }
    } catch {
      // Fallback to deterministic pedagogical curriculum creator
    }
    return base;
  }

  generateLessonDraft({
    topic = '',
    ageGroup = '3-4',
    unitId,
    unitNumber,
    unitBigQuestion,
    existingLessonCount = 0,
    existingWords = []
  } = {}) {
    const safeAge = ['3-4', '4-5', '5-6'].includes(ageGroup) ? ageGroup : '3-4';
    const rawTopic =
      String(topic || '').trim() ||
      (unitBigQuestion ? `Mở rộng ${unitBigQuestion}` : 'Các phương tiện giao thông (Vehicles)');
    const lowerTopic = rawTopic.toLowerCase();

    const matchedTemplate =
      PRESCHOOL_TOPIC_BANK.find((entry) => entry.keywords.some((kw) => lowerTopic.includes(kw))) ||
      PRESCHOOL_TOPIC_BANK[0];

    const parenMatch = rawTopic.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
    const customViTitle = parenMatch ? parenMatch[1].trim() : rawTopic;
    const customEnTitle = parenMatch ? parenMatch[2].trim() : matchedTemplate.suggestedLessonTitle;

    const isMatchedByKeyword = PRESCHOOL_TOPIC_BANK.some((entry) =>
      entry.keywords.some((kw) => lowerTopic.includes(kw))
    );

    const nextOrder = (Number(existingLessonCount) || 0) + 1;
    const unitPrefix = unitNumber ? `Unit ${unitNumber} - ` : '';
    const suggestedLessonTitle = `${unitPrefix}Lesson ${nextOrder}: ${
      isMatchedByKeyword && !parenMatch ? matchedTemplate.suggestedLessonTitle : customEnTitle
    }`;
    const suggestedVietnameseTitle = `Bài ${nextOrder}: ${
      isMatchedByKeyword && !parenMatch ? matchedTemplate.suggestedVietnameseTitle : customViTitle
    }`;
    const category = isMatchedByKeyword
      ? matchedTemplate.category
      : parenMatch
        ? customEnTitle
        : 'General';

    const existingSet = new Set((existingWords || []).map((w) => String(w).toLowerCase().trim()));
    let pool = matchedTemplate.vocabularies.filter((v) => !existingSet.has(v.english.toLowerCase().trim()));
    if (pool.length < 3) {
      pool = matchedTemplate.vocabularies;
    }
    const chosenWords = pool.slice(0, 4);

    const vocabularies = chosenWords.map((item, idx) => {
      const imageUrl = resolveVocabIllustrationUrl(item.english);
      return {
        order: idx + 1,
        english: item.english,
        vietnamese: item.vietnamese,
        pronunciation: item.pronunciation,
        wordType: item.wordType || 'noun',
        category,
        imageUrl,
        imagePrompt: buildFlashcardImagePrompt(
          item.english,
          item.vietnamese,
          `${suggestedVietnameseTitle} (${suggestedLessonTitle})`
        )
      };
    });

    const sentencePairs = matchedTemplate.qaByAge?.[safeAge]
      ? structuredClone(matchedTemplate.qaByAge[safeAge]).slice(0, 2)
      : buildDefaultQaPairsForAge(vocabularies, safeAge).slice(0, 2);

    const ageRule = AGE_CURRICULUM_RULES[safeAge];
    const description = `Bài học số ${nextOrder} giúp bé làm quen từ vựng và mẫu câu chủ đề ${suggestedVietnameseTitle} (${safeAge} tuổi)`;

    return {
      topicInput: rawTopic,
      ageGroupCode: safeAge,
      ageRule,
      unitId: unitId || null,
      unitNumber: unitNumber || null,
      suggestedLessonTitle,
      suggestedVietnameseTitle,
      description,
      category,
      vocabularies,
      sentencePairs,
      source: 'pedagogical_engine',
      generative: false
    };
  }

  async generateLessonDraftWithAI(params = {}, { signal } = {}) {
    const base = this.generateLessonDraft(params);
    if (!this.gemini.configuration().enabled) return base;

    try {
      const ageRule = base.ageRule;
      const nextOrder = (Number(params.existingLessonCount) || 0) + 1;
      const unitInfo = params.unitNumber
        ? `Unit ${params.unitNumber} ("${params.unitBigQuestion || ''}")`
        : 'Preschool Curriculum';
      const generated = await this.gemini.generateJson({
        signal,
        schema: this.gemini.lessonDraftSchema,
        data: {
          topic: base.topicInput,
          unitContext: unitInfo,
          nextLessonNumber: nextOrder,
          ageGroupCode: base.ageGroupCode,
          ageGuideline: ageRule.ruleSummary,
          existingWordsToAvoid: params.existingWords || []
        },
        instruction: `Generate a single preschool English lesson for ${unitInfo}. Lesson topic: "${base.topicInput}", age group: ${base.ageGroupCode}. Return a clear English lesson title (e.g. "Unit ${params.unitNumber || 1} - Lesson ${nextOrder}: ..."), Vietnamese title (e.g. "Bài ${nextOrder}: ..."), short description in Vietnamese, category, 3-4 concrete easy-to-pronounce core vocabulary words suitable for ${base.ageGroupCode} years old with accurate IPA pronunciation and 3D Pixar cartoon style imagePrompt, and 1-2 short Question-Answer communication pairs appropriate for age ${base.ageGroupCode} (answers 2-5 words for 3-4, 4-6 words for 4-5, 6-9 words for 5-6).`
      });

      if (
        Array.isArray(generated.vocabularies) &&
        generated.vocabularies.length >= 3 &&
        Array.isArray(generated.sentencePairs) &&
        generated.sentencePairs.length >= 1
      ) {
        const enTitle = generated.suggestedLessonTitle || base.suggestedLessonTitle;
        const viTitle = generated.suggestedVietnameseTitle || base.suggestedVietnameseTitle;
        const desc = generated.description || base.description;
        const cat = generated.category || base.category;

        const formattedVocabs = generated.vocabularies.slice(0, 4).map((v, idx) => ({
          order: idx + 1,
          english: v.english,
          vietnamese: v.vietnamese,
          pronunciation: v.pronunciation?.startsWith('/') ? v.pronunciation : `/${v.pronunciation || ''}/`,
          wordType: v.wordType || 'noun',
          category: cat,
          imageUrl: resolveVocabIllustrationUrl(v.english),
          imagePrompt: v.imagePrompt || buildFlashcardImagePrompt(v.english, v.vietnamese, base.topicInput)
        }));

        const formattedPairs = generated.sentencePairs.slice(0, 2).map((p) => ({
          questionEnglish: p.questionEnglish,
          questionVietnamese: p.questionVietnamese || '',
          questionPronunciation: p.questionPronunciation || '',
          answerEnglish: p.answerEnglish,
          answerVietnamese: p.answerVietnamese || '',
          answerPronunciation: p.answerPronunciation || ''
        }));

        return {
          ...base,
          suggestedLessonTitle: enTitle,
          suggestedVietnameseTitle: viTitle,
          description: desc,
          category: cat,
          vocabularies: formattedVocabs,
          sentencePairs: formattedPairs,
          source: 'gemini',
          generative: true
        };
      }
    } catch {
      // Fallback to deterministic pedagogical engine
    }
    return base;
  }
}

module.exports = CurriculumDraftService;
