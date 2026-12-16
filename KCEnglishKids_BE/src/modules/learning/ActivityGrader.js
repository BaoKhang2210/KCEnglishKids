const { BadRequestError } = require('../../core');

const normalizeText = (value) => (value == null ? '' : value.toString().trim().toLowerCase());

/**
 * Strategy interface for grading a single answer against a question.
 * Returns a boolean when the strategy applies, or `null` to pass to the next strategy.
 */
class GradingStrategy {
  // eslint-disable-next-line no-unused-vars
  grade(activity, question, answer) {
    return null;
  }
}

class MemoryCardGradingStrategy extends GradingStrategy {
  grade(activity, question, answer) {
    if (activity.activityType !== 'MEMORY_CARD') {
      return null;
    }
    return String(answer.selectedOptionId || '') === String(question.vocabulary || question.correctAnswer || '');
  }
}

class OptionIdGradingStrategy extends GradingStrategy {
  grade(_activity, question, answer) {
    if (!answer.selectedOptionId) {
      return null;
    }
    const option = (question.options || []).find((o) => o.id === answer.selectedOptionId);
    if (option) {
      return !!option.isCorrect;
    }

    // TRUE_FALSE synthetic ids (used when seed data omits explicit options).
    if (answer.selectedOptionId === 'opt_true' || answer.selectedOptionId === 'opt_false') {
      const expected = normalizeText(question.correctAnswer);
      const wantsTrue = answer.selectedOptionId === 'opt_true';
      return wantsTrue
        ? ['true', 'yes', 'đúng', 'dung'].includes(expected)
        : ['false', 'no', 'sai'].includes(expected);
    }

    return null;
  }
}

class TextAnswerGradingStrategy extends GradingStrategy {
  grade(_activity, question, answer) {
    const text = answer.answerText ?? answer.selectedText;
    if (typeof text === 'string' && text.trim() && question.correctAnswer) {
      return normalizeText(text) === normalizeText(question.correctAnswer);
    }
    return null;
  }
}

/**
 * Canonical server-side activity grader (§3.2.1).
 * Never trusts client-sent `isCorrect`; delegates answer evaluation to ordered strategies.
 */
class ActivityGrader {
  constructor(strategies = [
    new MemoryCardGradingStrategy(),
    new OptionIdGradingStrategy(),
    new TextAnswerGradingStrategy()
  ]) {
    this.strategies = strategies;
  }

  validateAnswers(questions, answers) {
    if (
      !Array.isArray(answers) ||
      !questions.length ||
      answers.length !== questions.length ||
      answers.some(
        (a) =>
          !a ||
          !Number.isInteger(a.questionIndex) ||
          a.questionIndex < 0 ||
          a.questionIndex >= questions.length ||
          !Number.isFinite(a.responseTimeMs ?? 0) ||
          (a.responseTimeMs ?? 0) < 0
      ) ||
      new Set(answers.map((a) => a.questionIndex)).size !== questions.length
    ) {
      throw new BadRequestError('Answer every question exactly once.');
    }
  }

  grade(activity, answers = []) {
    const questions = activity.questions || [];
    this.validateAnswers(questions, answers);

    return answers.map((ans, fallbackIdx) => {
      const questionIndex = Number.isInteger(ans.questionIndex) ? ans.questionIndex : fallbackIdx;
      const question = questions[questionIndex];

      if (!question) {
        return {
          questionIndex,
          selectedOptionId: ans.selectedOptionId ?? null,
          isCorrect: false,
          vocabularyId: ans.vocabularyId ?? null,
          responseTimeMs: ans.responseTimeMs ?? 0,
          unverifiable: true
        };
      }

      const base = {
        questionIndex,
        selectedOptionId: ans.selectedOptionId ?? null,
        vocabularyId: question.vocabulary || null,
        responseTimeMs: ans.responseTimeMs ?? 0,
        correctAnswer: question.correctAnswer
      };

      for (const strategy of this.strategies) {
        const verdict = strategy.grade(activity, question, ans);
        if (verdict !== null) {
          return { ...base, isCorrect: verdict };
        }
      }

      // No verifiable payload — score as wrong (never trust client flags).
      return { ...base, isCorrect: false, unverifiable: true };
    });
  }
}

module.exports = {
  ActivityGrader,
  GradingStrategy,
  MemoryCardGradingStrategy,
  OptionIdGradingStrategy,
  TextAnswerGradingStrategy,
  normalizeText
};
