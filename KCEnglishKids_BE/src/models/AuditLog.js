const mongoose = require('mongoose');
const { BaseModel, defineModel } = require('../core');

const auditLogSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    action: {
      type: String,
      required: true
    },
    targetType: {
      type: String,
      default: 'User'
    },
    targetId: {
      type: mongoose.Schema.Types.ObjectId
    },
    details: {
      type: mongoose.Schema.Types.Mixed,
      default: {}
    }
  },
  { timestamps: true }
);

auditLogSchema.index({ createdAt: -1 });

class AuditLogEntity extends BaseModel {}

module.exports = defineModel('AuditLog', auditLogSchema, AuditLogEntity);
