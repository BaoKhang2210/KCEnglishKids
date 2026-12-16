const mongoose = require('mongoose');
const { BaseModel, defineModel } = require('../core');

const activityResultSchema = new mongoose.Schema(
  {
    child: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    activity: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Activity',
      required: true,
      index: true
    },
    lesson: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Lesson',
      required: true
    },
    session: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'LearningSession',
      required: true,
      index: true
    },
    submissionId: String,
    payloadHash: String,
    score: {
      type: Number,
      default: 0
    },
    stars: {
      type: Number,
      default: 0,
      min: 0,
      max: 3
    },
    correctCount: {
      type: Number,
      default: 0
    },
    incorrectCount: {
      type: Number,
      default: 0
    },
    attempts: {
      type: Number,
      default: 1
    },
    duration: {
      type: Number, // duration in seconds
      default: 0
    },
    completed: {
      type: Boolean,
      default: true
    },
    answers: [
      {
        questionIndex: Number,
        promptText: String,
        selectedOptionId: String,
        isCorrect: Boolean,
        vocabularyId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Vocabulary'
        },
        responseTimeMs: Number
      }
    ],
    teacherFeedback: {
      comment: {
        type: String,
        default: ''
      },
      bonusStars: {
        type: Number,
        default: 0
      },
      reviewedAt: {
        type: Date,
        default: null
      },
      teacher: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
      }
    }
  },
  { timestamps: true }
);

activityResultSchema.index({ child: 1, activity: 1 });
activityResultSchema.index({ child: 1, submissionId: 1 }, { unique: true, partialFilterExpression: { submissionId: { $type: 'string' } } });

class ActivityResultEntity extends BaseModel {
  get totalAnswered() {
    return (this.correctCount || 0) + (this.incorrectCount || 0);
  }

  get accuracyPercent() {
    const total = this.totalAnswered;
    return total > 0 ? Math.round(((this.correctCount || 0) / total) * 100) : null;
  }

  isPassed() {
    return (this.stars || 0) > 0;
  }

  hasTeacherFeedback() {
    return Boolean(this.teacherFeedback?.comment || this.teacherFeedback?.reviewedAt);
  }
}

module.exports = defineModel('ActivityResult', activityResultSchema, ActivityResultEntity);
