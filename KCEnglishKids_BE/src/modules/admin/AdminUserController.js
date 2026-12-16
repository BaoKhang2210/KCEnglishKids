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

class AdminUserController extends BaseController {
  constructor(deps = {}) {
    super();
    this.deps = deps;
  }

  async getUsers(req, res, next) {
    try {
      const { role, search } = req.query;
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
      const query = {};

      if (role && role !== 'ALL') {
        query.role = role;
      }

      if (search) {
        query.$or = [
          { name: { $regex: integrity.escapeRegex(search), $options: 'i' } },
          { email: { $regex: integrity.escapeRegex(search), $options: 'i' } },
          { username: { $regex: integrity.escapeRegex(search), $options: 'i' } },
          { contact: { $regex: integrity.escapeRegex(search), $options: 'i' } }
        ];
      }

      // §1.1.9 — sort A-Z (Vietnamese collation) + pagination instead of fixed order/limit
      const [rawUsers, total, activeTeacherRooms] = await Promise.all([
        User.find(query)
          .select('-password -pin')
          .populate('assignedClass', 'name academicYear ageGroupCode status')
          .populate('assignedClasses', 'name academicYear ageGroupCode status')
          .populate('ageGroup', 'name code')
          .sort({ name: 1 })
          .collation({ locale: 'vi', strength: 2 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        User.countDocuments(query),
        ClassRoom.find({ status: { $in: ['ACTIVE', 'UPCOMING'] }, deletionPending: { $ne: true } })
          .select('name academicYear ageGroupCode teacher')
          .lean()
      ]);

      const teacherRoomsMap = new Map();
      for (const room of activeTeacherRooms) {
        const tId = String(room.teacher || '');
        if (!tId) continue;
        if (!teacherRoomsMap.has(tId)) teacherRoomsMap.set(tId, []);
        teacherRoomsMap.get(tId).push({
          _id: room._id,
          name: room.name,
          academicYear: room.academicYear,
          ageGroupCode: room.ageGroupCode
        });
      }

      const users = rawUsers.map(u => {
        if (u.role === 'TEACHER') {
          const rooms = teacherRoomsMap.get(String(u._id)) || [];
          return {
            ...u,
            assignedClasses: rooms,
            assignedClass: rooms[0] || u.assignedClass || null
          };
        }
        return u;
      });

      res.status(200).json({
        success: true,
        count: users.length,
        total,
        page,
        pages: Math.ceil(total / limit) || 1,
        data: users
      });
    } catch (error) {
      next(error);
    }
  }

  async toggleUserStatus(req, res, next) {
    try {
      const { id } = req.params;
      const user = await User.findById(id);

      if (!user) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy người dùng.' });
      }

      if (user.role === 'TEACHER' && await ClassRoom.exists({ teacher: user._id, status: { $in: ['ACTIVE', 'UPCOMING'] } })) throw integrity.fail('Hãy phân công giáo viên thay thế trước khi ngừng tài khoản.');
      if (user.role === 'ADMIN') {
        return res.status(400).json({ success: false, message: 'Không thể khóa tài khoản quản trị viên chính.' });
      }

      const newStatus = user.status === 'ACTIVE' ? 'LOCKED' : 'ACTIVE';
      user.status = newStatus;
      await user.save();

      // Log action
      if (req.user) {
        await writeAudit({
          user: req.user._id,
          action: newStatus === 'LOCKED' ? 'LOCK_USER' : 'UNLOCK_USER',
          targetType: 'User',
          targetId: user._id,
          details: { name: user.name, role: user.role, newStatus }
        });
      }

      res.status(200).json({
        success: true,
        message: newStatus === 'LOCKED' ? `Đã tạm khóa tài khoản ${user.name}` : `Đã mở khóa tài khoản ${user.name}`,
        data: { id: user._id, status: user.status }
      });
    } catch (error) {
      next(error);
    }
  }

  async resetChildPin(req, res, next) {
    try {
      const { id } = req.params;
      const { pin } = req.body;

      if (!pin || !/^\d{4}$/.test(pin)) {
        return res.status(400).json({ success: false, message: 'Mã PIN mới phải đúng 4 chữ số (0-9).' });
      }
      if (/^(1234|(\d)\2{3})$/.test(String(pin))) {
        return res.status(400).json({
          success: false,
          message: 'Mã PIN quá dễ đoán (không được dùng 1234 hoặc 4 chữ số trùng nhau như 0000, 1111...). Vui lòng chọn mã PIN bảo mật hơn.'
        });
      }

      const child = await User.findOne({ _id: id, role: 'CHILD' });
      if (!child) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản học sinh.' });
      }

      child.pin = pin;
      child.authVersion = (child.authVersion || 0) + 1;
      child.password = pin; // Allows PIN as password
      await child.save();

      if (req.user) {
        await writeAudit({
          user: req.user._id,
          action: 'RESET_PIN',
          targetType: 'User',
          targetId: child._id,
          details: { name: child.name, role: 'CHILD' }
        });
      }

      res.status(200).json({
        success: true,
        message: `Đã đặt lại mã PIN cho học sinh ${child.name} thành công!`
      });
    } catch (error) {
      next(error);
    }
  }

  async deleteUser(req, res, next) {
    try {
      const { id } = req.params;
      const user = await User.findById(id);
      if (!user) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy người dùng.' });
      }

      if (user.role === 'TEACHER' && await ClassRoom.exists({ teacher: user._id, status: { $in: ['ACTIVE', 'UPCOMING'] } })) throw integrity.fail('Hãy phân công giáo viên thay thế trước khi ngừng tài khoản.');
      if (user.role === 'ADMIN') {
        return res.status(400).json({ success: false, message: 'Không thể xóa tài khoản Quản trị viên chính.' });
      }

      user.status = 'INACTIVE';
      await user.save();

      if (user.role === 'CHILD') {
        await ClassRoom.updateMany({ students: user._id }, { $pull: { students: user._id } });
        await User.updateOne({ _id: user._id }, { $unset: { assignedClass: 1 } });
      }

      if (req.user) {
        await writeAudit({
          user: req.user._id,
          action: 'DELETE_USER',
          targetType: 'User',
          targetId: user._id,
          details: { name: user.name, role: user.role }
        });
      }

      res.status(200).json({
        success: true,
        message: `Đã hủy kích hoạt tài khoản ${user.name}.`
      });
    } catch (error) {
      next(error);
    }
  }

  async getUnassignedStudents(req, res, next) {
    try {
      const { ageGroupCode, search } = req.query;
      const query = {
        role: 'CHILD',
        status: 'ACTIVE',
        $or: [
          { assignedClass: null },
          { assignedClass: { $exists: false } }
        ]
      };

      if (ageGroupCode && ageGroupCode !== 'ALL') {
        query.ageGroupCode = ageGroupCode;
      }

      if (search) {
        query.name = { $regex: integrity.escapeRegex(search), $options: 'i' };
      }

      const students = await User.find(query)
        .select('name username avatar avatarUrl ageGroupCode dob contact createdAt')
        .sort({ name: 1 })
        .collation({ locale: 'vi', strength: 2 })
        .lean();

      res.status(200).json({
        success: true,
        count: students.length,
        data: students
      });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = AdminUserController;
