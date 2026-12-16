const mongoose = require('mongoose');
const { BaseController } = require('../../core');
const integrity = require('../../services/adminIntegrity');
const { validateSchedule, activeScheduleFilter, normalizeSchedulePeriod } = require('../../services/scheduleRules');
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

class AdminScheduleController extends BaseController {
  constructor(deps = {}) {
    super();
    this.deps = deps;
  }

  _sortWeeklySlots(slots) {
    if (!Array.isArray(slots)) return [];
    return [...slots].sort((a, b) => {
      const dayA = a.dayOfWeek === 0 ? 7 : (Number(a.dayOfWeek) || 0);
      const dayB = b.dayOfWeek === 0 ? 7 : (Number(b.dayOfWeek) || 0);
      if (dayA !== dayB) return dayA - dayB;
      return (a.startTime || '').localeCompare(b.startTime || '');
    });
  }

  async getSchedules(req, res, next) {
    try {
      const { classroomId, teacherId, academicYear, isActive } = req.query;
      const query = {};

      if (classroomId) query.classroom = classroomId;
      if (teacherId) query.teacher = teacherId;
      if (academicYear) query.academicYear = academicYear;
      if (isActive !== undefined) query.isActive = isActive === 'true';

      const schedules = await Schedule.find(query)
        .populate('classroom', 'name ageGroupCode academicYear studentCount status currentLesson completedLessons isActive')
        .populate('teacher', 'name email avatar avatarUrl username')
        .populate('weeklySlots.lesson', 'title vietnameseTitle displayOrder')
        .sort({ createdAt: -1 })
        .lean();

      res.status(200).json({
        success: true,
        count: schedules.length,
        data: schedules
      });
    } catch (error) {
      next(error);
    }
  }

  async createSchedule(req, res, next) {
    try {
      req.body = { ...req.body, ...normalizeSchedulePeriod(req.body) };
      const { classroom, teacher, academicYear, weeklySlots, colorTag, effectiveFrom, effectiveTo, isActive } = req.body;

      if (!classroom) {
        return res.status(400).json({
          success: false,
          message: 'Vui lòng chọn lớp học'
        });
      }

      let assignedTeacher = teacher;
      const classroomDoc = await ClassRoom.findById(classroom);
      if (!classroomDoc) {
        return res.status(404).json({
          success: false,
          message: 'Lớp học không tồn tại'
        });
      }

      if (classroomDoc.status === 'COMPLETED') {
        return res.status(400).json({
          success: false,
          message: 'Lớp học đã hoàn thành niên khóa, không thể tạo thời khóa biểu mới.'
        });
      }

      // Nếu không truyền teacher, lấy giáo viên của lớp
      if (!assignedTeacher && classroomDoc.teacher) {
        assignedTeacher = classroomDoc.teacher;
      }

      if (!assignedTeacher) {
        return res.status(400).json({
          success: false,
          message: 'Vui lòng chọn giáo viên phụ trách giảng dạy cho lớp.'
        });
      }

      const sortedSlots = this._sortWeeklySlots(weeklySlots);
      const existingActiveIds = isActive !== false
        ? (await Schedule.find({ classroom, isActive: true }).select('_id').lean()).map(s => s._id)
        : [];

      await validateSchedule(
        { classroom, teacher: assignedTeacher, weeklySlots: sortedSlots, effectiveFrom: effectiveFrom || new Date(), effectiveTo, isActive },
        existingActiveIds,
        { allowTeacherUpdate: true }
      );

      // Đồng bộ giáo viên phụ trách và trạng thái lớp sau khi lịch hợp lệ
      if (!classroomDoc.teacher || String(classroomDoc.teacher) !== String(assignedTeacher)) {
        await integrity.syncTeacher(classroomDoc, assignedTeacher);
      }
      if (classroomDoc.status === 'UPCOMING') {
        classroomDoc.status = 'ACTIVE';
        await classroomDoc.save();
      }

      const schedule = await Schedule.create({
        classroom,
        teacher: assignedTeacher,
        academicYear: academicYear || classroomDoc.academicYear || '2026-2027',
        weeklySlots: sortedSlots,
        colorTag: colorTag || 'indigo',
        effectiveFrom: effectiveFrom || new Date(),
        effectiveTo: effectiveTo || null,
        isActive: isActive !== undefined ? isActive : true
      });

      // Deactivate only previous active schedules for this classroom without altering already-archived history
      await Schedule.updateMany(
        { classroom, _id: { $ne: schedule._id }, isActive: true },
        { $set: { isActive: false, effectiveTo: new Date() } }
      );

      const populatedSchedule = await Schedule.findById(schedule._id)
        .populate('classroom', 'name ageGroupCode academicYear studentCount status isActive')
        .populate('teacher', 'name email avatar avatarUrl username')
        .populate('weeklySlots.lesson', 'title vietnameseTitle displayOrder');

      // Audit log
      if (req.user?._id) {
        await writeAudit({
          user: req.user._id,
          action: 'CREATE',
          targetType: 'Schedule',
          targetId: schedule._id,
          details: { message: `Admin đã thiết lập thời khóa biểu cho lớp ${classroomDoc.name}` }
        }).catch(err => console.error('AuditLog error:', err));
      }

      res.status(201).json({
        success: true,
        message: 'Tạo thời khóa biểu thành công',
        data: populatedSchedule
      });
    } catch (error) {
      next(error);
    }
  }

  async updateSchedule(req, res, next) {
    try {
      req.body = { ...req.body, ...normalizeSchedulePeriod(req.body) };
      const { id } = req.params;
      const { classroom, teacher, academicYear, weeklySlots, colorTag, effectiveFrom, effectiveTo, isActive } = req.body;

      const schedule = await Schedule.findById(id);
      if (!schedule) {
        return res.status(404).json({
          success: false,
          message: 'Không tìm thấy thời khóa biểu'
        });
      }

      const targetClassroomId = classroom || schedule.classroom;
      const cDoc = await ClassRoom.findById(targetClassroomId);
      if (cDoc && cDoc.status === 'COMPLETED') {
        return res.status(400).json({
          success: false,
          message: 'Lớp học đã hoàn thành niên khóa, không thể chỉnh sửa thời khóa biểu.'
        });
      }

      const todayVnStr = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
      const todayStart = new Date(`${todayVnStr}T00:00:00+07:00`);
      const yesterdayEnd = new Date(todayStart.getTime() - 1);
      const existingFromDate = schedule.effectiveFrom || schedule.createdAt || new Date();
      const existingFromStr = new Date(+new Date(existingFromDate) + 7 * 3600000).toISOString().slice(0, 10);

      const normalizeSlotsForCompare = (slots) =>
        this._sortWeeklySlots(slots || []).map(s => ({
          dayOfWeek: Number(s.dayOfWeek),
          startTime: s.startTime || '',
          endTime: s.endTime || '',
          room: (s.room || '').trim(),
          subjectNote: (s.subjectNote || '').trim(),
          lesson: s.lesson ? String(s.lesson) : null
        }));

      const slotsChanged = weeklySlots !== undefined &&
        JSON.stringify(normalizeSlotsForCompare(weeklySlots)) !== JSON.stringify(normalizeSlotsForCompare(schedule.weeklySlots));
      const teacherChanged = Boolean(teacher) && String(teacher) !== String(schedule.teacher);
      const classroomChanged = Boolean(classroom) && String(classroom) !== String(schedule.classroom);
      const shouldVersionHistory = existingFromStr < todayVnStr && schedule.isActive !== false && isActive !== false && (slotsChanged || teacherChanged || classroomChanged);

      let savedSchedule = schedule;

      if (shouldVersionHistory) {
        const nextTeacher = teacher || schedule.teacher;
        const nextEffectiveFrom = (effectiveFrom && new Date(effectiveFrom) >= todayStart)
          ? effectiveFrom
          : todayStart;

        const newSchedulePayload = {
          classroom: targetClassroomId,
          teacher: nextTeacher,
          academicYear: academicYear || schedule.academicYear,
          weeklySlots: this._sortWeeklySlots(weeklySlots !== undefined ? weeklySlots : schedule.weeklySlots),
          colorTag: colorTag || schedule.colorTag,
          effectiveFrom: nextEffectiveFrom,
          effectiveTo: effectiveTo !== undefined ? effectiveTo : schedule.effectiveTo,
          isActive: true
        };

        await validateSchedule(newSchedulePayload, schedule._id, { allowTeacherUpdate: true });

        if (cDoc && cDoc.status === 'UPCOMING') {
          cDoc.status = 'ACTIVE';
          await cDoc.save();
        }
        if (teacher && cDoc && String(cDoc.teacher) !== String(teacher)) {
          await integrity.syncTeacher(cDoc, teacher);
        }

        // Preserve historical schedule intact up to yesterday
        schedule.isActive = false;
        schedule.effectiveTo = yesterdayEnd;
        await schedule.save();

        savedSchedule = await Schedule.create(newSchedulePayload);

        await Schedule.updateMany(
          { classroom: targetClassroomId, _id: { $nin: [savedSchedule._id, schedule._id] }, isActive: true },
          { $set: { isActive: false, effectiveTo: yesterdayEnd } }
        );
      } else {
        if (classroom) schedule.classroom = classroom;
        if (teacher) schedule.teacher = teacher;
        if (academicYear) schedule.academicYear = academicYear;
        if (weeklySlots !== undefined) schedule.weeklySlots = this._sortWeeklySlots(weeklySlots);
        if (colorTag) schedule.colorTag = colorTag;
        if (effectiveFrom !== undefined) schedule.effectiveFrom = effectiveFrom;
        if (effectiveTo !== undefined) schedule.effectiveTo = effectiveTo;
        if (isActive !== undefined) schedule.isActive = isActive;

        await validateSchedule(schedule.toObject(), schedule._id, { allowTeacherUpdate: true });

        if (classroom && cDoc && cDoc.status === 'UPCOMING') {
          cDoc.status = 'ACTIVE';
          await cDoc.save();
        }
        if (teacher && cDoc && String(cDoc.teacher) !== String(teacher)) {
          await integrity.syncTeacher(cDoc, teacher);
        }

        await schedule.save();

        // Archive or deactivate any other active schedules for this classroom without altering already-archived history
        await Schedule.updateMany(
          { classroom: targetClassroomId, _id: { $ne: schedule._id }, isActive: true },
          { $set: { isActive: false, effectiveTo: yesterdayEnd } }
        );
      }

      const populatedSchedule = await Schedule.findById(savedSchedule._id)
        .populate('classroom', 'name ageGroupCode academicYear studentCount status isActive')
        .populate('teacher', 'name email avatar avatarUrl username')
        .populate('weeklySlots.lesson', 'title vietnameseTitle displayOrder');

      // Audit log
      if (req.user?._id) {
        await writeAudit({
          user: req.user._id,
          action: 'UPDATE',
          targetType: 'Schedule',
          targetId: savedSchedule._id,
          details: {
            message: shouldVersionHistory
              ? `Admin đã cập nhật thời khóa biểu (lưu trữ lịch cũ ${schedule._id}, áp dụng lịch mới ${savedSchedule._id} từ ${todayVnStr})`
              : `Admin đã cập nhật thời khóa biểu ${savedSchedule._id}`
          }
        }).catch(err => console.error('AuditLog error:', err));
      }

      res.status(200).json({
        success: true,
        message: 'Cập nhật thời khóa biểu thành công',
        data: populatedSchedule
      });
    } catch (error) {
      next(error);
    }
  }

  async deleteSchedule(req, res, next) {
    try {
      const { id } = req.params;
      const schedule = await Schedule.findById(id);
      if (!schedule) {
        return res.status(404).json({
          success: false,
          message: 'Không tìm thấy thời khóa biểu'
        });
      }

      await Schedule.findByIdAndDelete(id);

      // Audit log
      if (req.user?._id) {
        await writeAudit({
          user: req.user._id,
          action: 'DELETE',
          targetType: 'Schedule',
          targetId: id,
          details: { message: `Admin đã xóa thời khóa biểu ${id}` }
        }).catch(err => console.error('AuditLog error:', err));
      }

      res.status(200).json({
        success: true,
        message: 'Xóa thời khóa biểu thành công'
      });
    } catch (error) {
      next(error);
    }
  }

  async getTeacherSchedule(req, res, next) {
    try {
      const { teacherId } = req.params;
      if (req.user.role === 'TEACHER' && String(req.user._id) !== teacherId) throw integrity.fail('Bạn chỉ được xem lịch dạy của mình.', 403);
      const rawSchedules = await Schedule.find({ teacher: teacherId, ...activeScheduleFilter() })
        .populate('classroom', 'name ageGroupCode academicYear status deletionPending')
        .populate('teacher', 'name email avatar avatarUrl username')
        .populate('weeklySlots.lesson', 'title vietnameseTitle displayOrder')
        .lean();
      const schedules = rawSchedules.filter(
        s => s.classroom && !s.classroom.deletionPending && s.classroom.status !== 'INACTIVE' && s.classroom.status !== 'COMPLETED'
      );

      res.status(200).json({
        success: true,
        count: schedules.length,
        data: schedules
      });
    } catch (error) {
      next(error);
    }
  }

  async autoAssignCurriculumSchedules(req, res, next) {
    try {
      const classrooms = await ClassRoom.find({ status: { $in: ['ACTIVE', 'UPCOMING'] }, deletionPending: { $ne: true } })
        .populate('teacher')
        .lean();

      if (!classrooms.length) {
        return res.status(400).json({ success: false, message: 'Không tìm thấy lớp học nào trên hệ thống.' });
      }

      const results = [];

      // Cấu hình khung giờ và phòng học độc lập cho từng lứa tuổi (chống trùng lịch 100%)
      const scheduleConfigs = {
        '3-4': {
          startTime: '08:30',
          endTime: '09:15',
          room: 'Phòng Mầm 1',
          colorTag: 'indigo',
          subjectNote: 'English Morning Discovery'
        },
        '4-5': {
          startTime: '09:30',
          endTime: '10:15',
          room: 'Phòng Chồi 2',
          colorTag: 'emerald',
          subjectNote: 'Interactive Vocabulary & Communication'
        },
        '5-6': {
          startTime: '10:30',
          endTime: '11:15',
          room: 'Phòng Lá 3',
          colorTag: 'purple',
          subjectNote: 'Sentence Patterns & Oracy Presentation'
        }
      };

      for (const cls of classrooms) {
        const config = scheduleConfigs[cls.ageGroupCode] || {
          startTime: '08:30',
          endTime: '09:15',
          room: 'Phòng học chuẩn',
          colorTag: 'indigo',
          subjectNote: 'English Exploration'
        };

        const teacherId = cls.teacher?._id || cls.teacher;
        if (!teacherId) continue;

        const bookNumber = cls.ageGroupCode === '3-4' ? 1 : cls.ageGroupCode === '4-5' ? 2 : 3;
        const units = await CurriculumUnit.find({ bookNumber, status: 'ACTIVE' }).sort({ unitNumber: 1 }).lean();
        const unitIds = units.map(u => u._id);
        const allLessons = await Lesson.find({ curriculumUnits: { $in: unitIds }, status: 'ACTIVE' })
          .sort({ displayOrder: 1, createdAt: 1 })
          .lean();

        // Flatten sequentially by Unit 1, Unit 2... so lessons are properly ordered according to the curriculum
        const sequentialLessons = [];
        units.forEach(u => {
          const uLessons = allLessons
            .filter(l => l.curriculumUnits && l.curriculumUnits.some(c => String(c) === String(u._id)))
            .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));
          sequentialLessons.push(...uLessons);
        });

        if (!sequentialLessons.length) continue;

        // Gán các bài học vào các buổi Thứ 2 đến Thứ 6 (Day 1 đến Day 5) theo đúng giáo trình chuẩn
        const weeklySlots = [1, 2, 3, 4, 5].map((dayOfWeek, idx) => {
          const lesson = sequentialLessons[idx] || sequentialLessons[0];
          return {
            dayOfWeek,
            startTime: config.startTime,
            endTime: config.endTime,
            room: config.room,
            subjectNote: `${config.subjectNote} - ${lesson.title}`,
            lesson: lesson._id,
            lessonNumber: idx + 1,
            lessonTitle: `Bài ${idx + 1}: ${lesson.title}`
          };
        });

        let schedule = await Schedule.findOne({ classroom: cls._id, isActive: true });
        await validateSchedule(
          {
            classroom: cls._id,
            teacher: teacherId,
            weeklySlots,
            effectiveFrom: schedule?.effectiveFrom || new Date(),
            effectiveTo: schedule?.effectiveTo || null,
            isActive: true
          },
          schedule?._id
        );

        if (schedule) {
          schedule.weeklySlots = weeklySlots;
          schedule.teacher = teacherId;
          schedule.academicYear = cls.academicYear || '2026-2027';
          schedule.colorTag = config.colorTag;
          await schedule.save();
        } else {
          schedule = await Schedule.create({
            classroom: cls._id,
            teacher: teacherId,
            academicYear: cls.academicYear || '2026-2027',
            weeklySlots,
            colorTag: config.colorTag,
            isActive: true,
            effectiveFrom: new Date()
          });
        }

        if (!cls.currentLesson && sequentialLessons.length > 0) {
          await ClassRoom.findByIdAndUpdate(cls._id, { currentLesson: sequentialLessons[0]._id });
        }

        results.push({
          classroomId: cls._id,
          classroomName: cls.name,
          ageGroupCode: cls.ageGroupCode,
          scheduleId: schedule._id,
          slotsCount: weeklySlots.length,
          assignedLessons: weeklySlots.map(s => ({
            dayOfWeek: s.dayOfWeek,
            lessonNumber: s.lessonNumber,
            lessonTitle: s.lessonTitle
          }))
        });
      }

      if (req.user?._id) {
        await writeAudit({
          user: req.user._id,
          action: 'UPDATE',
          targetType: 'Schedule',
          details: { message: `Admin đã gán tự động bài học vào toàn bộ thời khóa biểu cho ${results.length} lớp học.` }
        }).catch(err => console.error('AuditLog error:', err));
      }

      res.status(200).json({
        success: true,
        message: `Đã gán thành công toàn bộ bài học vào thời khóa biểu của ${results.length} lớp học!`,
        data: results
      });
    } catch (error) {
      next(error);
    }
  }

  async clearScheduleLessons(req, res, next) {
    try {
      const { classroomId } = req.body;
      const activeRooms = await ClassRoom.find({
        ...(classroomId ? { _id: classroomId } : {}),
        status: { $nin: ['COMPLETED', 'INACTIVE'] },
        deletionPending: { $ne: true }
      }).select('_id').lean();
      const roomIds = activeRooms.map(r => r._id);
      const schedules = roomIds.length > 0
        ? await Schedule.find({ classroom: { $in: roomIds }, isActive: true })
        : [];

      for (const sch of schedules) {
        sch.weeklySlots = (sch.weeklySlots || []).map(slot => ({
          ...slot.toObject(),
          lesson: null,
          lessonNumber: null,
          lessonTitle: '',
          subjectNote: slot.subjectNote ? slot.subjectNote.split(' - ')[0] : ''
        }));
        await sch.save();
      }

      if (req.user?._id) {
        await writeAudit({
          user: req.user._id,
          action: 'UPDATE',
          targetType: 'Schedule',
          details: { message: `Admin đã xóa bỏ toàn bộ bài học được gán trong thời khóa biểu.` }
        }).catch(err => console.error('AuditLog error:', err));
      }

      res.status(200).json({
        success: true,
        message: 'Đã xóa toàn bộ thông tin bài học được gán trong thời khóa biểu. Các ca học chỉ giữ lại thời gian và phòng học.'
      });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = AdminScheduleController;
