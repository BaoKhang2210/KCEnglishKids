const mongoose = require('mongoose');
const { BaseModel, defineModel } = require('../core');

const homePracticeCompletionSchema = new mongoose.Schema(
  {
    child: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true
    },
    lesson: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Lesson',
      required: false
    },
    date: {
      type: String, // 'YYYY-MM-DD' in Vietnam timezone
      required: true,
      index: true
    },
    stars: {
      type: Number,
      default: 3
    },
    completedAt: {
      type: Date,
      default: Date.now
    }
  },
  { timestamps: true }
);

homePracticeCompletionSchema.index({ child: 1, lesson: 1 }, { unique: true, sparse: true });
homePracticeCompletionSchema.index({ child: 1, date: 1 });

class HomePracticeCompletionEntity extends BaseModel {}

module.exports = defineModel('HomePracticeCompletion', homePracticeCompletionSchema, HomePracticeCompletionEntity);

