const mongoose = require('mongoose');
const { BaseController } = require('../../core');
const integrity = require('../../services/adminIntegrity');

const {
  User,
  Topic,
  Lesson,
  Activity,
  CurriculumBook,
  CurriculumUnit,
  ActivityResult,
  Vocabulary,
  AgeGroup,
  ClassRoom,
  AuditLog,
  ClassroomSession,
  SystemSetting,
  LanguageContent,
  Schedule,
  Attendance
} = require('../../models');

const writeAudit = (entry) =>
  AuditLog.create(entry).catch((error) => console.error('[Audit log]', error.message));

class AdminSettingsController extends BaseController {
  constructor(deps = {}) {
    super();
    this.deps = deps;
  }

  async getSystemSettings(req, res, next) {
    try {
      let settings = await SystemSetting.findOne();
      if (!settings) {
        settings = await SystemSetting.create({});
      }
      res.status(200).json({ success: true, data: settings });
    } catch (error) {
      next(error);
    }
  }

  async updateSystemSettings(req, res, next) {
    try {
      const allowed = Object.fromEntries(['schoolName', 'academicYear', 'contactPhone', 'contactEmail', 'address'].filter(key => req.body[key] !== undefined).map(key => [key, String(req.body[key]).trim()]));
      if (allowed.schoolName === '' || allowed.academicYear === '') throw integrity.fail('Tên trường và năm học không được để trống.');
      let settings = await SystemSetting.findOne();
      if (!settings) {
        settings = new SystemSetting(allowed);
      } else {
        Object.assign(settings, allowed);
      }
      if (req.user) settings.updatedBy = req.user._id;
      await settings.save();

      if (req.user) {
        await writeAudit({
          user: req.user._id,
          action: 'UPDATE_SETTINGS',
          targetType: 'Settings',
          details: req.body
        });
      }

      res.status(200).json({
        success: true,
        message: 'Cập nhật cấu hình hệ thống thành công!',
        data: settings
      });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = AdminSettingsController;
