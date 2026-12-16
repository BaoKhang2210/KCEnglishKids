const mongoose = require('mongoose');
const { BaseModel, defineModel } = require('../core');

const lessonSchema = new mongoose.Schema(
  {
    topic: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Topic',
      required: true,
      index: true
    },
    ageGroup: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AgeGroup',
      required: true
    },
    ageGroupCode: {
      type: String,
      required: true,
      enum: ['3-4', '4-5', '5-6'],
      index: true
    },
    key: {
      type: String,
      trim: true,
      index: true
    },
    title: {
      type: String,
      required: true,
      trim: true
    },
    vietnameseTitle: {
      type: String,
      trim: true
    },
    description: {
      type: String
    },
    learningObjectives: [
      {
        type: String
      }
    ],
    pedagogyRevision: { type: Number, default: 0 },
    teachingProfile: {
      type: new mongoose.Schema({
        focusVocabulary: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Vocabulary' }],
        goals: [{ _id: false, key: String, label: String }],
        phases: [{ _id: false, key: String, title: String, action: String }],
        materials: String,
        homeActivity: { title: String, steps: [String] }
      }, { _id: false }), default: undefined
    },
    estimatedDuration: {
      type: Number, // in minutes
      default: 10
    },
    difficulty: {
      type: Number,
      default: 1,
      min: 1,
      max: 3
    },
    thumbnail: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Media'
    },
    thumbnailUrl: {
      type: String
    },
    curriculumUnits: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'CurriculumUnit'
      }
    ],
    vocabularyItems: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Vocabulary'
      }
    ],
    languageContents: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'LanguageContent'
      }
    ],
    displayOrder: {
      type: Number,
      default: 0
    },
    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE', 'HIDDEN', 'DRAFT'],
      default: 'ACTIVE'
    },
    sourceType: {
      type: String,
      enum: ['OFFICIAL_CURRICULUM', 'SYSTEM_DESIGN', 'GENERATED_CONTENT'],
      default: 'SYSTEM_DESIGN'
    }
  },
  { timestamps: true }
);

lessonSchema.index({ topic: 1, status: 1, displayOrder: 1 });
lessonSchema.index({ ageGroupCode: 1, status: 1 });

class LessonEntity extends BaseModel {
  get vocabularyCount() {
    return Array.isArray(this.vocabularyItems) ? this.vocabularyItems.length : 0;
  }

  hasVocabulary() {
    return this.vocabularyCount > 0;
  }
}

module.exports = defineModel('Lesson', lessonSchema, LessonEntity);
