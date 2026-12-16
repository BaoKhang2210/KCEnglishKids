const defaultGemini = require('../../services/geminiProvider');
const { BaseService } = require('../../core');
const { aiText, cleanLabel } = require('./aiTextUtils');

const NOTE_TYPES = ['praise', 'encouragement', 'practice_hint'];

class TemplateNoteProvider {
  constructor() {
    this.source = 'template';
    this.generative = false;
  }

  buildOptions(facts) {
    const name = cleanLabel(facts.studentName, 100) || 'bé';
    const lesson = cleanLabel(facts.recentLesson, 120);
    const greeting = `Chào gia đình bé ${name}!`;
    const accuracy =
      facts.averageAccuracy == null
        ? ''
        : ` Độ đúng trên các câu đã ghi nhận trung bình toàn quá trình là ${facts.averageAccuracy}%.`;
    const totals = ` Trong toàn bộ hành trình, bé đã hoàn thành ${facts.completedLessons} bài và có ${facts.totalStars} sao được ghi nhận.`;
    const streak = facts.streak ? ` Chuỗi hoạt động gần nhất là ${facts.streak} ngày.` : '';
    const recent = lesson ? ` Bài được ghi nhận gần nhất là “${lesson}”.` : '';
    const stars = [5, 4, 3];
    return [
      {
        id: 'praise',
        type: 'praise',
        badge: 'Ghi nhận cố gắng',
        title: 'Niềm vui nhỏ của bé',
        suggestedStars: stars[0],
        content: `${greeting}${accuracy || recent || ' Mỗi bước học nhỏ đều đáng được ghi nhận.'}${totals} Gia đình cùng khen sự cố gắng và để bé khám phá theo nhịp riêng nhé!`
      },
      {
        id: 'encouragement',
        type: 'encouragement',
        badge: 'Cùng động viên',
        title: 'Tiếp tục khám phá',
        suggestedStars: stars[1],
        content: `${greeting}${streak || totals}${recent} Gia đình có thể chơi những lượt ngắn, thoải mái cùng bé; cho bé nghỉ khi cần. Cảm ơn gia đình đã đồng hành!`
      },
      {
        id: 'practice_hint',
        type: 'practice_hint',
        badge: 'Gợi ý cùng chơi',
        title: 'Một trò nhỏ ở nhà',
        suggestedStars: stars[2],
        content: `${greeting}${recent} Gia đình dành khoảng 5 phút nghe một từ, chỉ tranh rồi đổi vai cùng bé. Để bé chọn tranh yêu thích, dùng lời nói hoặc cử chỉ đều được. Dừng khi bé muốn nghỉ và khen một việc cụ thể bé đã cố gắng nhé!`
      }
    ];
  }

  async generate(facts) {
    return { options: this.buildOptions(facts) };
  }
}

class ParentNoteService extends BaseService {
  constructor({ gemini = defaultGemini, templateProvider = new TemplateNoteProvider() } = {}) {
    super();
    this.gemini = gemini;
    this.templateProvider = templateProvider;
  }

  currentStreak(child, now = new Date()) {
    const vietnamDay = (date) => new Date(date.getTime() + 7 * 3600000).toISOString().slice(0, 10);
    const recent = [vietnamDay(now), vietnamDay(new Date(now.getTime() - 86400000))];
    return recent.includes(child.lastActiveDate) && Number.isInteger(child.streak) && child.streak > 0
      ? child.streak
      : null;
  }

  answerAccuracy(result) {
    const { correctCount, incorrectCount } = result || {};
    if (
      !Number.isFinite(correctCount) ||
      !Number.isFinite(incorrectCount) ||
      correctCount < 0 ||
      incorrectCount < 0
    ) {
      return null;
    }
    const total = correctCount + incorrectCount;
    return total > 0 ? Math.round((correctCount / total) * 100) : null;
  }

  validOptions(value, _scope) {
    return (
      Array.isArray(value?.options) &&
      value.options.length === 3 &&
      NOTE_TYPES.every((type) => {
        const matches = value.options.filter((option) => option?.type === type);
        if (matches.length !== 1) return false;
        const option = matches[0];
        return (
          option.id === type &&
          ['badge', 'title', 'content'].every(
            (key) =>
              typeof option[key] === 'string' &&
              option[key].trim().length > 0 &&
              option[key].length <= (key === 'content' ? 1200 : 100) &&
              !/[<>\p{Cc}]/u.test(option[key])
          ) &&
          Number.isInteger(option.suggestedStars) &&
          option.suggestedStars >= 1 &&
          option.suggestedStars <= 5
        );
      })
    );
  }

  resolveDefaultProvider() {
    return this.gemini.configuration().enabled
      ? this.gemini.parentNoteProvider
      : this.templateProvider;
  }

  async generateParentNote(facts, provider = this.resolveDefaultProvider(), timeoutMs = 22000) {
    let timer;
    const abort = new AbortController();
    let value;
    let fallback = false;
    try {
      value = await Promise.race([
        Promise.resolve().then(() => provider.generate(Object.freeze({ ...facts }), { signal: abort.signal })),
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            abort.abort();
            reject(new Error('Provider timeout'));
          }, timeoutMs);
        })
      ]);
      if (Array.isArray(value?.options)) {
        value = {
          ...value,
          options: value.options.map((option) => ({
            ...option,
            id: option.type,
            badge: aiText(option.badge),
            title: aiText(option.title),
            content: aiText(option.content)
          }))
        };
      }
      if (!this.validOptions(value, facts.scope)) {
        throw new Error('Invalid provider output');
      }
    } catch {
      fallback = true;
      value = { options: this.templateProvider.buildOptions(facts) };
    } finally {
      clearTimeout(timer);
    }

    const { studentName: _name, ...metrics } = facts;
    return {
      options: value.options.map(({ id, type, badge, title, content, suggestedStars }) => ({
        id,
        type,
        badge,
        title,
        content,
        suggestedStars
      })),
      source: fallback ? 'template' : provider.source,
      generative: fallback ? false : provider.generative === true,
      fallback,
      metrics
    };
  }
}

module.exports = {
  NOTE_TYPES,
  TemplateNoteProvider,
  ParentNoteService
};
