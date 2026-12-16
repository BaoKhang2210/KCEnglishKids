const { BaseService } = require('../../core');
const { AGE_CURRICULUM_RULES } = require('./curriculumDraftBank');

const UNSAFE_PRESCHOOL_TERMS = [
  'kill', 'blood', 'gun', 'knife', 'dead', 'death', 'murder', 'hate', 'stupid',
  'idiot', 'bomb', 'weapon', 'poison', 'suicide', 'alcohol', 'beer', 'wine',
  'cigarette', 'drug', 'ghost', 'demon', 'hell', 'damn', 'shoot', 'fight'
];

const COMPLEX_CLAUSE_MARKERS = [
  'because', 'although', 'though', 'however', 'therefore', 'unless', 'whenever',
  'wherever', 'whichever', 'meanwhile', 'furthermore', 'nevertheless', 'which', 'whom'
];

class ContentAuditService extends BaseService {
  constructor({ ageRules = AGE_CURRICULUM_RULES } = {}) {
    super();
    this.ageRules = ageRules;
  }

  countEnglishWords(text = '') {
    const cleaned = String(text || '')
      .trim()
      .replace(/[?!.,;:"'()[\]{}—–-]+/g, ' ')
      .trim();
    if (!cleaned) return 0;
    return cleaned.split(/\s+/).filter(Boolean).length;
  }

  estimateSyllables(word = '') {
    const w = String(word || '').toLowerCase().replace(/[^a-z]/g, '');
    if (!w) return 0;
    if (w.length <= 3) return 1;
    const cleaned = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
    const matches = cleaned.match(/[aeiouy]{1,2}/g);
    return matches ? Math.max(1, matches.length) : 1;
  }

  suggestShorterSentenceForAge(english = '', ageGroupCode = '3-4', contentType = 'ANSWER') {
    const raw = String(english || '').trim();
    if (!raw) return '';
    const words = raw.replace(/[.?!]+$/, '').trim().split(/\s+/);
    const punct = raw.endsWith('?') ? '?' : '.';

    if (ageGroupCode === '3-4') {
      if (contentType === 'QUESTION') {
        if (/what can you see/i.test(raw)) return 'What can you see?';
        if (/what is/i.test(raw)) return 'What is it?';
        if (/what color/i.test(raw)) return 'What color is it?';
        if (/how many/i.test(raw)) return 'How many?';
        return words.slice(0, 4).join(' ') + '?';
      }
      const seeMatch = raw.match(/I\s+(?:can\s+)?see\s+(?:a|an|the)\s+(?:([a-z]+)\s+)?([a-z]+)/i);
      if (seeMatch) {
        const adj = seeMatch[1];
        const noun = seeMatch[2];
        return adj ? `A ${adj.toLowerCase()} ${noun.toLowerCase()}.` : `I see a ${noun.toLowerCase()}.`;
      }
      const itIsMatch = raw.match(/(?:It\s+is|It's|This\s+is)\s+(?:a|an|the)\s+(?:([a-z]+)\s+)?([a-z]+)/i);
      if (itIsMatch) {
        const noun = itIsMatch[2];
        return `It's a ${noun.toLowerCase()}.`;
      }
      return words.slice(0, 3).join(' ') + punct;
    }

    if (ageGroupCode === '4-5') {
      const withoutClause = raw.split(/\b(?:because|although|when|while|and\s+I)\b/i)[0].trim();
      const wList = withoutClause.replace(/[.?!]+$/, '').split(/\s+/);
      return wList.slice(0, 6).join(' ') + punct;
    }

    return words.slice(0, 9).join(' ') + punct;
  }

  auditLessonAgeAppropriateness({ lesson = {}, vocabularies = [], sentences = [] } = {}) {
    const ageGroupCode = ['3-4', '4-5', '5-6'].includes(lesson?.ageGroupCode) ? lesson.ageGroupCode : '3-4';
    const rule = this.ageRules[ageGroupCode] || this.ageRules['3-4'];

    const warnings = [];
    let unsafeCount = 0;

    const sentenceAudits = (sentences || []).map((item) => {
      const english = String(item?.english || '').trim();
      const vietnamese = String(item?.vietnamese || '').trim();
      const contentType = item?.contentType || 'SENTENCE';
      const wordCount = this.countEnglishWords(english);
      const lower = english.toLowerCase();

      const unsafeTerm = UNSAFE_PRESCHOOL_TERMS.find((term) => new RegExp(`\\b${term}\\b`, 'i').test(lower));
      const complexMarker =
        ageGroupCode !== '5-6'
          ? COMPLEX_CLAUSE_MARKERS.find((marker) => new RegExp(`\\b${marker}\\b`, 'i').test(lower))
          : null;

      const isQuestion = contentType === 'QUESTION';
      const maxWords = isQuestion ? rule.maxQuestionWords : rule.maxAnswerWords;

      let status = 'PASS';
      let issue = null;
      let suggestedRewrite = null;

      if (unsafeTerm) {
        status = 'UNSAFE';
        unsafeCount += 1;
        issue = `Chứa từ ngữ không phù hợp lứa tuổi mầm non ("${unsafeTerm}").`;
        warnings.push(`[An toàn nội dung] Mẫu câu "${english}" chứa từ nhạy cảm "${unsafeTerm}".`);
      } else if (ageGroupCode === '3-4' && wordCount > maxWords) {
        status = 'WARNING';
        suggestedRewrite = this.suggestShorterSentenceForAge(english, ageGroupCode, contentType);
        issue = `Câu dài ${wordCount} từ (trẻ 3–4 tuổi chỉ nên nói cụm 2–${maxWords} từ). Gợi ý rút gọn: "${suggestedRewrite}"`;
        warnings.push(`[Độ khó 3–4 tuổi] "${english}" (${wordCount} từ) quá dài cho trẻ 3–4 tuổi — nên rút gọn còn 2–${maxWords} từ (VD: "${suggestedRewrite}").`);
      } else if (ageGroupCode === '4-5' && (wordCount > maxWords || complexMarker)) {
        status = 'WARNING';
        suggestedRewrite = this.suggestShorterSentenceForAge(english, ageGroupCode, contentType);
        issue = complexMarker
          ? `Chứa liên từ câu ghép "${complexMarker}" (chỉ nên dùng cho trẻ 5–6 tuổi). Gợi ý: "${suggestedRewrite}"`
          : `Câu dài ${wordCount} từ (vượt mức khuyến nghị ${maxWords} từ cho trẻ 4–5 tuổi). Gợi ý: "${suggestedRewrite}"`;
        warnings.push(`[Độ khó 4–5 tuổi] "${english}" (${wordCount} từ) cần rút gọn cho trẻ 4–5 tuổi (VD: "${suggestedRewrite}").`);
      } else if (ageGroupCode === '5-6' && wordCount > maxWords) {
        status = 'WARNING';
        suggestedRewrite = this.suggestShorterSentenceForAge(english, ageGroupCode, contentType);
        issue = `Câu dài ${wordCount} từ (vượt mức khuyến nghị ${maxWords} từ cho trẻ 5–6 tuổi). Gợi ý: "${suggestedRewrite}"`;
        warnings.push(`[Độ khó 5–6 tuổi] "${english}" (${wordCount} từ) hơi dài so với trẻ 5–6 tuổi.`);
      } else if (ageGroupCode === '3-4' && complexMarker) {
        status = 'WARNING';
        suggestedRewrite = this.suggestShorterSentenceForAge(english, ageGroupCode, contentType);
        issue = `Chứa mệnh đề ghép "${complexMarker}" quá sức với trẻ 3–4 tuổi. Gợi ý: "${suggestedRewrite}"`;
        warnings.push(`[Độ khó 3–4 tuổi] "${english}" dùng câu ghép "${complexMarker}" chưa phù hợp với trẻ 3–4 tuổi.`);
      }

      return {
        id: item?._id ? String(item._id) : undefined,
        contentType,
        english,
        vietnamese,
        wordCount,
        maxRecommendedWords: maxWords,
        status,
        issue,
        suggestedRewrite
      };
    });

    const vocabularyAudits = (vocabularies || []).map((vocab) => {
      const english = String(vocab?.english || vocab?.word || '').trim();
      const vietnamese = String(vocab?.vietnamese || '').trim();
      const lower = english.toLowerCase();
      const syllables = this.estimateSyllables(english);
      const wordParts = this.countEnglishWords(english);
      const unsafeTerm = UNSAFE_PRESCHOOL_TERMS.find((term) => new RegExp(`\\b${term}\\b`, 'i').test(lower));

      let status = 'PASS';
      let issue = null;

      if (unsafeTerm) {
        status = 'UNSAFE';
        unsafeCount += 1;
        issue = `Từ vựng không an toàn cho trẻ mầm non ("${unsafeTerm}").`;
        warnings.push(`[An toàn từ vựng] Từ "${english}" không phù hợp với trẻ mầm non.`);
      } else if (ageGroupCode === '3-4' && (syllables >= 4 || wordParts >= 3)) {
        status = 'WARNING';
        issue = `Từ "${english}" có ${syllables} âm tiết / ${wordParts} từ — hơi khó phát âm với trẻ 3–4 tuổi (ưu tiên từ 1–2 âm tiết).`;
        warnings.push(`[Độ khó phát âm 3–4 tuổi] Từ "${english}" (${syllables} âm tiết) khá dài đối với trẻ 3–4 tuổi.`);
      }

      return {
        id: vocab?._id ? String(vocab._id) : undefined,
        english,
        vietnamese,
        pronunciation: vocab?.pronunciation || '',
        syllables,
        status,
        issue
      };
    });

    const warningCount =
      sentenceAudits.filter((s) => s.status !== 'PASS').length +
      vocabularyAudits.filter((v) => v.status !== 'PASS').length;
    const totalChecked = Math.max(1, sentenceAudits.length + vocabularyAudits.length);
    const passedCount = totalChecked - warningCount;
    const score = Math.max(0, Math.round((passedCount / totalChecked) * 100));

    return {
      passed: warningCount === 0 && unsafeCount === 0,
      score,
      ageGroupCode,
      ageRuleTitle: rule.title,
      ageRuleSummary: rule.ruleSummary,
      maxAnswerWords: rule.maxAnswerWords,
      maxQuestionWords: rule.maxQuestionWords,
      totalSentencesChecked: sentenceAudits.length,
      totalVocabChecked: vocabularyAudits.length,
      warningCount,
      unsafeCount,
      warnings,
      sentenceAudits,
      vocabularyAudits
    };
  }
}

module.exports = {
  UNSAFE_PRESCHOOL_TERMS,
  COMPLEX_CLAUSE_MARKERS,
  ContentAuditService
};
