const mongoose = require('mongoose');
const { TEACHING_STATUSES, normalizeClassName } = require('../services/classroomRules');
const { BaseModel, defineModel } = require('../core');

const classRoomSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      unique: true
    },
    deletionPending: { type: Boolean, default: false },
    normalizedName: { type: String, required: true },
    deletionStudentIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
    description: {
      type: String,
      trim: true,
      default: ''
    },
    teacher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: false,
      default: null,
      index: true
    },
    ageGroup: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'AgeGroup'
    },
    ageGroupCode: {
      type: String,
      enum: ['3-4', '4-5', '5-6']
    },
    curriculumBook: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CurriculumBook'
    },
    currentLesson: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Lesson',
      default: null
    },
    completedLessons: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Lesson'
      }
    ],
    academicYear: {
      type: String,
      default: '2026-2027'
    },
    students: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
      }
    ],
    status: {
      type: String,
      enum: ['ACTIVE', 'INACTIVE', 'COMPLETED', 'UPCOMING'],
      default: 'ACTIVE'
    },
    isRolledOver: {
      type: Boolean,
      default: false
    },
    rolledOverTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ClassRoom',
      default: null
    },
    rolledOverAt: {
      type: Date,
      default: null
    }
  },
  { timestamps: true }
);

classRoomSchema.pre('validate', function () {
  this.name = this.name?.normalize('NFC').trim().replace(/\s+/gu, ' ');
  this.normalizedName = normalizeClassName(this.name);
});
classRoomSchema.index({ normalizedName: 1 }, { unique: true, name: 'unique_normalized_class_name' });
classRoomSchema.index({ teacher: 1 }, { name: 'one_teacher_per_current_class', partialFilterExpression: { status: { $in: ['ACTIVE', 'UPCOMING'] } } });

class ClassRoomEntity extends BaseModel {
  get studentCount() {
    return Array.isArray(this.students) ? this.students.length : 0;
  }

  hasStudent(studentId) {
    const target = String(studentId?._id || studentId || '');
    return (this.students || []).some((id) => String(id?._id || id) === target);
  }

  isTeachingStatus() {
    return TEACHING_STATUSES.includes(this.status);
  }

  isCompleted() {
    return this.status === 'COMPLETED';
  }

  isGraduatingAge() {
    return this.ageGroupCode === '5-6';
  }
}

const ClassRoomModel = defineModel('ClassRoom', classRoomSchema, ClassRoomEntity);

// Ensure legacy unique 1-teacher-1-class index is dropped if it exists in MongoDB
mongoose.connection.once('open', () => {
  ClassRoomModel.collection.dropIndex('one_teacher_per_current_class').catch(() => {});
});
if (mongoose.connection.readyState === 1) {
  ClassRoomModel.collection.dropIndex('one_teacher_per_current_class').catch(() => {});
}

module.exports = ClassRoomModel;
