const mongoose = require('mongoose');
const { BaseController } = require('../../core');
const integrity = require('../../services/adminIntegrity');
const { activeScheduleFilter } = require('../../services/scheduleRules');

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

class AdminClassroomController extends BaseController {
  constructor(deps = {}) {
    super();
    this.deps = deps;
  }

  async _createStudentsFromList(students, classroomId, defaultAgeGroupCode = '3-4') {
    const room = classroomId ? await integrity.classroom(String(classroomId)) : null;
    return integrity.importStudents(students, room, defaultAgeGroupCode);
  }

  async getClassrooms(req, res, next) {
    try {
      const classrooms = await ClassRoom.find({ deletionPending: { $ne: true } })
        .populate('teacher', 'name email username avatar avatarUrl contact')
        .populate('students', 'name username avatar avatarUrl ageGroupCode dob contact status')
        .populate('ageGroup', 'name code')
        .populate('currentLesson', 'title vietnameseTitle displayOrder')
        .sort({ createdAt: -1 })
        .lean();

      const classIds = classrooms.map(c => c._id);
      const now = new Date();
      const vnDateStr = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
      const [h, m] = now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Ho_Chi_Minh' }).split(':').map(Number);
      const currentMinutes = h * 60 + m;
      const vnDayOfWeek = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' })).getDay();
      const startOfDay = new Date(`${vnDateStr}T00:00:00+07:00`);
      const endOfDay = new Date(`${vnDateStr}T23:59:59+07:00`);

      const [schedules, todaySessions, liveSessions] = await Promise.all([
        Schedule.find({
          classroom: { $in: classIds },
          isActive: true,
          $and: [
            { $or: [{ effectiveFrom: null }, { effectiveFrom: { $lte: endOfDay } }] },
            { $or: [{ effectiveTo: null }, { effectiveTo: { $gte: startOfDay } }] }
          ]
        })
          .populate('weeklySlots.lesson', 'title vietnameseTitle')
          .lean(),
        ClassroomSession.find({
          classroom: { $in: classIds },
          $or: [
            { startedAt: { $gte: startOfDay, $lte: endOfDay } },
            { endedAt: { $gte: startOfDay, $lte: endOfDay } },
            { status: 'LIVE' },
            { startedAt: null, createdAt: { $gte: startOfDay, $lte: endOfDay } }
          ]
        }).select('classroom status startedAt endedAt createdAt title cancellationReason cancellationNote cancelledBy cancelledAt').lean(),
        ClassroomSession.find({ classroom: { $in: classIds }, status: 'LIVE' }).select('classroom status startedAt title').lean()
      ]);

      const formatted = classrooms.map(c => {
        const sch = schedules.find(s => String(s.classroom) === String(c._id));
        const slotsToday = (sch?.weeklySlots || []).filter(s => s.dayOfWeek === vnDayOfWeek);
        const isTodaySession = (s) => {
          if (s.status === 'LIVE') return true;
          const sTime = s.startedAt || s.endedAt || s.createdAt;
          if (!sTime) return false;
          const sDate = new Date(sTime);
          return sDate >= startOfDay && sDate <= endOfDay;
        };
        const sessions = todaySessions.filter(s => String(s.classroom) === String(c._id) && isTodaySession(s));
        const hasCompleted = sessions.some(s => s.status === 'COMPLETED');
        const hasLive = liveSessions.some(ls => String(ls.classroom) === String(c._id)) || sessions.some(s => s.status === 'LIVE');

        let todayTeachingStatus = 'NO_SCHEDULE';
        let todayTeachingNote = 'Hôm nay không có lịch học';
        let hasScheduleToday = false;
        let todayScheduledLesson = null;

        const times = slotsToday.map(s => `${s.startTime}-${s.endTime}`).join(', ');

        if (c.status === 'COMPLETED') {
          todayTeachingStatus = 'COMPLETED';
          todayTeachingNote = 'Lớp đã hoàn thành khóa học';
        } else if (c.status === 'INACTIVE') {
          todayTeachingStatus = 'INACTIVE';
          todayTeachingNote = 'Lớp đã vô hiệu hóa';
        } else if (hasLive) {
          todayTeachingStatus = 'LIVE';
          todayTeachingNote = slotsToday.length > 0 ? `Đang trong giờ dạy trực tiếp (${times})` : '🔴 Đang mở buổi dạy trực tiếp';
        } else if (slotsToday.length > 0) {
          hasScheduleToday = true;
          const s0 = slotsToday[0];
          todayScheduledLesson = {
            lessonId: s0.lesson?._id || s0.lesson || null,
            lessonNumber: s0.lessonNumber || null,
            lessonTitle: s0.lessonTitle || s0.lesson?.title || ''
          };

          const earliest = Math.min(...slotsToday.map(s => {
            const [sh, sm] = s.startTime.split(':').map(Number);
            return sh * 60 + sm;
          }));

          const cancelledSession = sessions.find(s => s.status === 'CANCELLED');

          if (hasCompleted) {
            todayTeachingStatus = 'TAUGHT';
            todayTeachingNote = `Đã hoàn thành buổi dạy (${times})`;
          } else if (cancelledSession) {
            todayTeachingStatus = 'CANCELLED';
            todayTeachingNote = `Đã báo nghỉ (${times}): ${cancelledSession.cancellationReason || 'Nghỉ theo kế hoạch'}`;
          } else if (currentMinutes >= earliest) {
            todayTeachingStatus = 'MISSED';
            todayTeachingNote = `⚠️ Có lịch (${times}) nhưng giáo viên chưa dạy!`;
          } else {
            todayTeachingStatus = 'UPCOMING';
            todayTeachingNote = `Sắp tới giờ học (${times})`;
          }
        }

        const activeStudentCount = Array.isArray(c.students)
          ? c.students.filter(st => !st || typeof st !== 'object' || !st.status || st.status === 'ACTIVE').length
          : 0;

        return {
          ...c,
          studentCount: activeStudentCount,
          hasScheduleToday,
          todaySlots: slotsToday,
          todayTeachingStatus,
          todayTeachingNote,
          todayScheduledLesson,
          scheduleId: sch?._id || null
        };
      });

      res.status(200).json({
        success: true,
        count: formatted.length,
        data: formatted
      });
    } catch (error) {
      next(error);
    }
  }

  async createClassroom(req, res, next) {
    let createdRoom;
    try {
      const { name, ageGroupCode, teacherId, academicYear, description, students, status } = req.body;
      if (!name || !ageGroupCode) {
        return res.status(400).json({
          success: false,
          message: 'Vui lòng cung cấp tên lớp và độ tuổi (3-4, 4-5, 5-6).'
        });
      }

      const cleanName = String(name).normalize('NFC').trim().replace(/\s+/gu, ' ');
      if (!cleanName) {
        return res.status(400).json({
          success: false,
          message: 'Tên lớp học không được để trống.'
        });
      }

      // 1. Check duplicate class name (case-insensitive)
      const existingName = await ClassRoom.findOne({
        name: { $regex: new RegExp(`^${cleanName.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}$`, 'i') }
      });
      if (existingName) {
        return res.status(400).json({
          success: false,
          message: `Tên lớp "${cleanName}" đã tồn tại trên hệ thống. Vui lòng đặt tên khác không bị trùng!`
        });
      }

      // 2. Validate teacher if provided (can be optional for UPCOMING classes)
      let teacher = null;
      if (teacherId) {
        teacher = await User.findOne({ _id: teacherId, role: 'TEACHER', status: 'ACTIVE' });
        if (!teacher) {
          return res.status(400).json({
            success: false,
            message: 'Giáo viên phụ trách không hợp lệ.'
          });
        }
      }

      const ageGroupDoc = await AgeGroup.findOne({ code: ageGroupCode });
      const bookNumber = ageGroupCode === '3-4' ? 1 : ageGroupCode === '4-5' ? 2 : 3;
      const curriculumBookDoc = await CurriculumBook.findOne({ bookNumber });

      // Find initial lesson for this age group / book
      let initialLessonId = null;
      if (curriculumBookDoc) {
        const firstUnit = await CurriculumUnit.findOne({ book: curriculumBookDoc._id }).sort({ unitNumber: 1 });
        if (firstUnit) {
          const firstLesson = await Lesson.findOne({
            curriculumUnits: firstUnit._id,
            status: 'ACTIVE'
          }).sort({ displayOrder: 1, createdAt: 1 });
          if (firstLesson) initialLessonId = firstLesson._id;
        }
      }

      const initialStatus = status === 'UPCOMING' || !teacher ? 'UPCOMING' : (status === 'ACTIVE' ? 'ACTIVE' : 'ACTIVE');

      const classroom = await ClassRoom.create({
        name: cleanName,
        ageGroupCode,
        ageGroup: ageGroupDoc ? ageGroupDoc._id : undefined,
        curriculumBook: curriculumBookDoc ? curriculumBookDoc._id : undefined,
        currentLesson: initialLessonId || undefined,
        completedLessons: [],
        teacher: teacher ? teacher._id : null,
        academicYear: academicYear || (await SystemSetting.findOne().lean())?.academicYear || '2026-2027',
        description: description || '',
        status: initialStatus,
        students: []
      });

      if (teacher) {
        await integrity.syncTeacher(classroom, teacher._id);
      }

      createdRoom = classroom;
      let credentials = [];
      let initialImportedCount = 0;
      if (Array.isArray(students) && students.length > 0) {
        const imported = await this._createStudentsFromList(students, classroom._id, ageGroupCode, ageGroupDoc);
        const { createdUsers } = imported;
        credentials = imported.credentials;
        if (createdUsers.length > 0) {
          classroom.students = createdUsers.map(u => u._id);
          await classroom.save();
          initialImportedCount = createdUsers.length;
        }
      }

      await classroom.populate('teacher', 'name email username avatar avatarUrl');
      await classroom.populate('students', 'name username avatar avatarUrl ageGroupCode dob contact');
      await classroom.populate('currentLesson', 'title vietnameseTitle displayOrder');

      if (req.user) {
        await writeAudit({
          user: req.user._id,
          action: 'CREATE_CLASSROOM',
          targetType: 'ClassRoom',
          targetId: classroom._id,
          details: {
            name: classroom.name,
            teacher: teacher ? teacher.name : 'Chưa phân công',
            ageGroupCode,
            initialImportedStudents: initialImportedCount
          }
        });
      }

      res.status(201).json({
        success: true,
        message: initialImportedCount > 0
          ? `Tạo lớp học ${classroom.name} và nạp thành công ${initialImportedCount} học sinh từ file Excel!`
          : (teacher
            ? `Tạo lớp học ${classroom.name} và phân công cho giáo viên ${teacher.name} thành công!`
            : `Tạo thành công lớp học "${classroom.name}" (Sắp khai giảng)!`),
        credentials,
        data: classroom
      });
    } catch (error) {
      if (createdRoom) {
        await User.deleteMany({ role: 'CHILD', assignedClass: createdRoom._id });
        await User.updateMany({ role: 'TEACHER', assignedClass: createdRoom._id }, { $unset: { assignedClass: 1 } });
        await ClassRoom.deleteOne({ _id: createdRoom._id });
      }
      next(error);
    }
  }

  async updateClassroom(req, res, next) {
    try {
      const { id } = req.params;
      const { name, ageGroupCode, teacherId, academicYear, description, status, currentLessonId } = req.body;

      const classroom = await ClassRoom.findById(id);
      if (classroom?.deletionPending) throw integrity.fail('Lớp đang được xóa. Hãy hoàn tất thao tác xóa trước khi chỉnh sửa.');
      if (!classroom) {
        return res.status(404).json({ success: false, message: 'Lớp học không tồn tại.' });
      }

      // Check unique name if name is changing
      if (name !== undefined) {
        const cleanName = String(name).normalize('NFC').trim().replace(/\s+/gu, ' ');
        if (!cleanName) throw integrity.fail('Tên lớp học không được để trống.');
        const duplicateName = await ClassRoom.findOne({
          name: { $regex: new RegExp(`^${cleanName.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}$`, 'i') },
          _id: { $ne: id }
        });
        if (duplicateName) {
          return res.status(400).json({
            success: false,
            message: `Tên lớp "${cleanName}" đã trùng với lớp khác. Vui lòng chọn tên khác!`
          });
        }
        classroom.name = cleanName;
      }

      if (ageGroupCode && ageGroupCode !== classroom.ageGroupCode) {
        classroom.ageGroupCode = ageGroupCode;
        classroom.currentLesson = null;
        classroom.completedLessons = [];
        const ag = await AgeGroup.findOne({ code: ageGroupCode });
        if (ag) classroom.ageGroup = ag._id;
        const bookNumber = ageGroupCode === '3-4' ? 1 : ageGroupCode === '4-5' ? 2 : 3;
        const bookDoc = await CurriculumBook.findOne({ bookNumber });
        if (bookDoc) classroom.curriculumBook = bookDoc._id;
      }

      // Teacher 1-1 rule check
      if (teacherId !== undefined) {
        if (!teacherId) {
          classroom.teacher = null;
        } else if (String(teacherId) !== String(classroom.teacher)) {
          const teacher = await User.findOne({ _id: teacherId, role: 'TEACHER' });
          if (!teacher) {
            return res.status(400).json({ success: false, message: 'Giáo viên phụ trách không hợp lệ.' });
          }
          classroom.teacher = teacher._id;
        }
      }

      if (currentLessonId) {
        if (!await Lesson.exists({ _id: currentLessonId, ageGroupCode: classroom.ageGroupCode, status: 'ACTIVE' })) throw integrity.fail('Bài học không phù hợp với nhóm tuổi của lớp.');
        classroom.currentLesson = currentLessonId;
      }

      if (academicYear) classroom.academicYear = academicYear;
      if (description !== undefined) classroom.description = description;
      if (status && ['ACTIVE', 'INACTIVE', 'COMPLETED', 'UPCOMING'].includes(status) && status !== classroom.status) {
        if (classroom.status === 'UPCOMING' && status === 'COMPLETED') {
          throw integrity.fail('Lớp sắp khai giảng chưa có buổi học nào, không thể chuyển thẳng sang trạng thái Đã hoàn thành.');
        }
        if (classroom.status === 'COMPLETED' && status !== 'COMPLETED') {
          throw integrity.fail('Lớp học đã hoàn thành khóa học và đóng hồ sơ lưu trữ, không thể chuyển ngược lại trạng thái đang học.');
        }
        if (['COMPLETED', 'INACTIVE'].includes(status) && await ClassroomSession.exists({ classroom: classroom._id, status: 'LIVE' })) {
          throw integrity.fail('Lớp đang có buổi dạy trực tiếp (LIVE). Vui lòng kết thúc buổi dạy trước khi chuyển trạng thái lớp.', 409);
        }
        classroom.status = status;
      }

      await integrity.syncTeacher(classroom, classroom.teacher);
      await User.updateMany({ role: 'CHILD', assignedClass: classroom._id }, { $set: { ageGroupCode: classroom.ageGroupCode, ageGroup: classroom.ageGroup } });
      await classroom.populate('teacher', 'name email username avatar avatarUrl');
      await classroom.populate('students', 'name username avatar avatarUrl ageGroupCode dob contact');
      await classroom.populate('currentLesson', 'title vietnameseTitle displayOrder');

      if (req.user) {
        await writeAudit({
          user: req.user._id,
          action: 'UPDATE_CLASSROOM',
          targetType: 'ClassRoom',
          targetId: classroom._id,
          details: {
            name: classroom.name,
            status: classroom.status,
            ageGroupCode: classroom.ageGroupCode,
            academicYear: classroom.academicYear
          }
        });
      }

      res.status(200).json({
        success: true,
        message: 'Cập nhật thông tin phân công lớp học thành công!',
        data: classroom
      });
    } catch (error) {
      next(error);
    }
  }

  async getClassroomById(req, res, next) {
    try {
      const { id } = req.params;
      const classroom = await ClassRoom.findById(id)
        .populate('teacher', 'name email username avatar avatarUrl contact')
        .populate('students', 'name username avatar avatarUrl ageGroupCode dob contact status createdAt')
        .populate('ageGroup', 'name code')
        .lean();

      if (!classroom) {
        return res.status(404).json({ success: false, message: 'Lớp học không tồn tại.' });
      }

      res.status(200).json({
        success: true,
        data: classroom
      });
    } catch (error) {
      next(error);
    }
  }

  async getClassroomFullDetail(req, res, next) {
    try {
      const { id } = req.params;
      const classroom = await ClassRoom.findById(id)
        .populate('teacher', 'name email username avatar avatarUrl contact')
        .populate('students', 'name username avatar avatarUrl ageGroupCode dob contact status createdAt')
        .populate('ageGroup', 'name code')
        .populate('currentLesson', 'title vietnameseTitle displayOrder description')
        .lean();

      if (!classroom) {
        return res.status(404).json({ success: false, message: 'Lớp học không tồn tại.' });
      }

      if (req.user && req.user.role === 'TEACHER' && String(classroom.teacher?._id || classroom.teacher) !== String(req.user._id)) {
        return res.status(403).json({ success: false, message: 'Bạn không phụ trách lớp học này.' });
      }

      const bookNumber = classroom.ageGroupCode === '3-4' ? 1 : classroom.ageGroupCode === '4-5' ? 2 : 3;
      const [schedules, units, recentSessions, totalTaughtSessions, attendanceRecords] = await Promise.all([
        Schedule.find({ classroom: id }).populate('weeklySlots.lesson', 'title vietnameseTitle displayOrder').sort({ createdAt: -1 }).lean(),
        CurriculumUnit.find({ bookNumber, status: 'ACTIVE' }).sort({ unitNumber: 1 }).lean(),
        ClassroomSession.find({ classroom: id })
          .sort({ startedAt: -1, createdAt: -1 })
          .limit(15)
          .populate('teacher', 'name email avatar avatarUrl')
          .populate('lesson', 'title vietnameseTitle estimatedDuration')
          .lean(),
        ClassroomSession.countDocuments({ classroom: id, status: { $ne: 'CANCELLED' } }),
        Attendance.find({ classroom: id }).lean()
      ]);

      const unitIds = units.map(u => u._id);
      const lessons = await Lesson.find({
        curriculumUnits: { $in: unitIds },
        status: 'ACTIVE'
      })
        .select('title vietnameseTitle displayOrder curriculumUnits')
        .sort({ displayOrder: 1 })
        .lean();

      const unitsWithLessons = units.map(u => ({
        ...u,
        lessons: lessons.filter(l => l.curriculumUnits && l.curriculumUnits.some(cu => String(cu) === String(u._id)))
      }));

      let totalPresent = 0;
      let totalRecords = 0;
      attendanceRecords.forEach(att => {
        if (Array.isArray(att.records)) {
          att.records.forEach(r => {
            totalRecords++;
            if (r.status === 'PRESENT' || r.status === 'LATE') totalPresent++;
          });
        }
      });

      const attendanceRate = totalRecords > 0 ? Math.round((totalPresent / totalRecords) * 100) : null;
      const activeStudentCount = Array.isArray(classroom.students)
        ? classroom.students.filter(st => !st || typeof st !== 'object' || !st.status || st.status === 'ACTIVE').length
        : 0;

      res.status(200).json({
        success: true,
        data: {
          classroom,
          schedules,
          curriculum: {
            bookNumber,
            units: unitsWithLessons,
            totalLessons: lessons.length
          },
          sessions: recentSessions,
          stats: {
            totalSessions: totalTaughtSessions,
            attendanceRate,
            studentCount: activeStudentCount
          }
        }
      });
    } catch (error) {
      next(error);
    }
  }

  async addStudentToClassroom(req, res, next) {
    try {
      const { id } = req.params;
      const { studentId, studentIds, name, fullName, dob, pin, contact, parentContact } = req.body;

      const classroom = await ClassRoom.findById(id).populate('ageGroup');
      if (!classroom) {
        return res.status(404).json({ success: false, message: 'Lớp học không tồn tại.' });
      }
      if (classroom.status === 'COMPLETED' || classroom.status === 'INACTIVE') {
        return res.status(400).json({
          success: false,
          message: 'Lớp học đã hoàn thành niên khóa hoặc đã vô hiệu hóa, danh sách học sinh đã được đóng băng lưu trữ và không thể thêm học sinh mới.'
        });
      }

      // 1. Existing student ID(s) (Thêm từ tài khoản học sinh đã có sẵn trong hệ thống)
      const idsToAdd = Array.isArray(studentIds) ? studentIds : (studentId ? [studentId] : []);
      if (idsToAdd.length > 0) {
        let validQuery = User.find({ _id: { $in: idsToAdd }, role: 'CHILD', status: 'ACTIVE' });
        if (validQuery && typeof validQuery.populate === 'function') {
          validQuery = validQuery.populate('assignedClass');
        }
        const validStudents = await validQuery;
        if (!validStudents || validStudents.length === 0) {
          return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản học sinh hợp lệ trong hệ thống.' });
        }

        const autoUpgrade = Boolean(req.body.autoUpgradeAge || req.body.upgradeAge);

        const AGE_RANK = { '3-4': 1, '4-5': 2, '5-6': 3 };
        const classRank = AGE_RANK[classroom.ageGroupCode] || 1;

        // Chặn học sinh thuộc lớp đã kết thúc / tốt nghiệp mầm non
        for (const s of validStudents) {
          let curClass = s.assignedClass;
          if (curClass && typeof curClass !== 'object' && ClassRoom && typeof ClassRoom.findById === 'function') {
            try {
              curClass = await ClassRoom.findById(curClass).select('name status ageGroupCode');
            } catch (_) { }
          }
          if (curClass && curClass.status === 'COMPLETED') {
            // 1. Nếu lớp đã kết thúc là lớp 5-6 tuổi hoặc bé đã 5-6 tuổi: đã tốt nghiệp mầm non
            if (curClass.ageGroupCode === '5-6' || s.ageGroupCode === '5-6') {
              return res.status(400).json({
                success: false,
                message: `Học sinh "${s.name}" đã hoàn thành chương trình mầm non (Lớp 5-6 tuổi đã kết thúc), không thể chuyển vào lớp học mới.`
              });
            }

            // 2. Nếu lớp đích có cùng độ tuổi với lớp đã kết thúc:
            const studentRank = AGE_RANK[s.ageGroupCode] || 1;
            if (studentRank === classRank) {
              return res.status(400).json({
                success: false,
                message: `Học sinh "${s.name}" đã hoàn thành lớp ${curClass.name || ''} (${s.ageGroupCode} tuổi). Bé không thể học lại lớp cùng lứa tuổi; vui lòng nâng lớp cho bé lên lớp kế tiếp (+1 tuổi).`
              });
            }
          }
        }

        // Chặn hạ tuổi học sinh: Không cho phép xếp học sinh lớn tuổi hơn vào lớp nhỏ tuổi hơn
        const olderStudent = validStudents.find(s => {
          const studentRank = AGE_RANK[s.ageGroupCode] || 1;
          return studentRank > classRank;
        });
        if (olderStudent) {
          return res.status(400).json({
            success: false,
            message: `Học sinh "${olderStudent.name}" đã ${olderStudent.ageGroupCode} tuổi, không thể hạ tuổi để xếp vào lớp ${classroom.ageGroupCode} tuổi.`
          });
        }

        // Chặn nhảy cóc tuổi: Không cho phép nhảy quá 1 bậc tuổi (ví dụ 3-4 lên thẳng 5-6)
        const skipStudent = validStudents.find(s => {
          const studentRank = AGE_RANK[s.ageGroupCode] || 1;
          return classRank > studentRank + 1;
        });
        if (skipStudent) {
          return res.status(400).json({
            success: false,
            message: `Học sinh "${skipStudent.name}" hiện đang ${skipStudent.ageGroupCode} tuổi, không thể nhảy cóc lên lớp ${classroom.ageGroupCode} tuổi (chỉ được lên tối đa lớp kế tiếp).`
          });
        }

        // Chặn thêm học sinh khác độ tuổi vào lớp nếu không có autoUpgradeAge
        if (classroom.ageGroupCode && !autoUpgrade) {
          const wrongAgeStudent = validStudents.find(s => s.ageGroupCode && s.ageGroupCode !== classroom.ageGroupCode);
          if (wrongAgeStudent) {
            return res.status(400).json({
              success: false,
              canUpgradeAge: true,
              wrongStudentName: wrongAgeStudent.name,
              currentAge: wrongAgeStudent.ageGroupCode,
              targetAge: classroom.ageGroupCode,
              message: `Học sinh "${wrongAgeStudent.name}" hiện đang thuộc nhóm tuổi ${wrongAgeStudent.ageGroupCode}. Bạn có muốn nâng độ tuổi của bé lên ${classroom.ageGroupCode} để xếp vào lớp "${classroom.name}" không?`
            });
          }
        }

        const validIds = validStudents.map(s => s._id);

        await integrity.atomic(() => integrity.moveStudents(classroom, validIds.map(String), false, autoUpgrade));

        if (req.user) {
          await writeAudit({
            user: req.user._id,
            action: 'ADD_STUDENTS_TO_CLASS',
            targetType: 'ClassRoom',
            targetId: classroom._id,
            details: { className: classroom.name, count: validIds.length, studentNames: validStudents.map(s => s.name) }
          });
        }

        const updated = await ClassRoom.findById(id)
          .populate('teacher', 'name email username avatar avatarUrl')
          .populate('students', 'name avatar avatarUrl ageGroupCode dob contact username status');

        const studentNameStr = validStudents.length === 1 ? `học sinh "${validStudents[0].name}"` : `${validIds.length} học sinh`;
        return res.status(200).json({
          success: true,
          message: `Đã thêm ${studentNameStr} vào lớp ${classroom.name}!`,
          data: updated
        });
      }

      // 2. Single student admission fallback (Trường hợp tạo mới học sinh lẻ từ form)
      const rawName = name || fullName;
      if (rawName && String(rawName).trim()) {
        const studentObj = {
          name: String(rawName).trim(),
          dob: dob || undefined,
          pin: pin || undefined,
          contact: contact || parentContact || undefined,
          ageGroupCode: classroom.ageGroupCode
        };
        const ageGroupCode = classroom.ageGroupCode || '3-4';
        const ageGroupDoc = classroom.ageGroup || (await AgeGroup.findOne({ code: ageGroupCode }));
        const { createdUsers, credentials, errors } = await this._createStudentsFromList(
          [studentObj],
          classroom._id,
          ageGroupCode,
          ageGroupDoc
        );

        if (errors.length > 0 || createdUsers.length === 0) {
          return res.status(400).json({
            success: false,
            message: errors[0] || 'Không thể tạo hồ sơ học sinh mới.'
          });
        }

        const newKid = createdUsers[0];
        await ClassRoom.findByIdAndUpdate(id, {
          $addToSet: { students: newKid._id }
        });

        if (req.user) {
          await writeAudit({
            user: req.user._id,
            action: 'ADD_INDIVIDUAL_STUDENT',
            targetType: 'ClassRoom',
            targetId: classroom._id,
            details: { className: classroom.name, studentName: newKid.name, username: newKid.username }
          });
        }

        const updated = await ClassRoom.findById(id)
          .populate('teacher', 'name email username avatar avatarUrl')
          .populate('students', 'name avatar avatarUrl ageGroupCode dob contact username status');

        return res.status(201).json({
          success: true,
          message: `Đã tiếp nhận học sinh "${newKid.name}" (Mã: ${newKid.username}) vào lớp ${classroom.name}. Hãy lưu thông tin đăng nhập vừa cấp.`,
          data: updated,
          credentials,
          createdStudent: newKid
        });
      }

      return res.status(400).json({ success: false, message: 'Vui lòng chọn học sinh có sẵn từ hệ thống hoặc nhập thông tin học sinh cần thêm.' });
    } catch (error) {
      next(error);
    }
  }

  async promoteStudentsToClassroom(req, res, next) {
    try {
      const { id } = req.params;
      const { targetClassroomId, studentIds } = req.body;

      if (!targetClassroomId) {
        return res.status(400).json({ success: false, message: 'Vui lòng chọn lớp học tiếp nhận (lớp mới).' });
      }
      if (String(id) === String(targetClassroomId)) {
        return res.status(400).json({ success: false, message: 'Lớp tiếp nhận không được trùng với lớp hiện tại.' });
      }

      const [fromClass, toClass] = await Promise.all([
        ClassRoom.findById(id),
        ClassRoom.findById(targetClassroomId)
      ]);

      if (!fromClass) return res.status(404).json({ success: false, message: 'Lớp học hiện tại không tồn tại.' });
      if (!toClass) return res.status(404).json({ success: false, message: 'Lớp học tiếp nhận không tồn tại.' });
      if (fromClass.status !== 'COMPLETED') {
        return res.status(400).json({ success: false, message: 'Chỉ lớp học ở trạng thái "Đã hoàn thành" mới được phép thăng hạng lên lớp mới. Lớp đang học không thể lên lớp mới.' });
      }
      if (fromClass.isRolledOver) {
        return res.status(400).json({
          success: false,
          message: 'Lớp học này đã hoàn tất thăng hạng lên lớp mới trước đó. Mỗi lớp chỉ được phép lên lớp một lần duy nhất để tránh trùng lặp dữ liệu.'
        });
      }
      if (toClass.status === 'COMPLETED' || toClass.status === 'INACTIVE') {
        return res.status(400).json({ success: false, message: 'Không thể chuyển học sinh vào lớp đã hoàn thành hoặc đã vô hiệu hóa.' });
      }

      const AGE_RANK = { '3-4': 1, '4-5': 2, '5-6': 3 };
      const fromRank = AGE_RANK[fromClass.ageGroupCode] || 1;
      const toRank = AGE_RANK[toClass.ageGroupCode] || 1;

      if (toRank !== fromRank + 1) {
        return res.status(400).json({
          success: false,
          message: `Thăng hạng lớp chỉ cho phép tiến lên đúng 1 bậc tuổi kế tiếp (ví dụ 3-4 tuổi lên 4-5 tuổi, 4-5 tuổi lên 5-6 tuổi). Không thể chuyển từ ${fromClass.ageGroupCode} sang ${toClass.ageGroupCode}.`
        });
      }

      // Determine students to move (strictly scoped to students currently in fromClass)
      const fromClassStudentIds = new Set((fromClass.students || []).map(s => String(s._id || s)));
      const candidateIds = Array.isArray(studentIds) && studentIds.length > 0
        ? studentIds.map(String).filter(sid => fromClassStudentIds.has(sid))
        : [...fromClassStudentIds];

      if (!candidateIds || candidateIds.length === 0) {
        return res.status(400).json({ success: false, message: 'Lớp hiện tại không có học sinh nào để chuyển.' });
      }

      const validStudents = await User.find({
        _id: { $in: candidateIds },
        role: 'CHILD',
        status: 'ACTIVE'
      });

      if (validStudents.length === 0) {
        return res.status(400).json({ success: false, message: 'Không tìm thấy học sinh hợp lệ để chuyển lớp.' });
      }

      const validIds = validStudents.map(s => String(s._id));

      // Move students with automatic age upgrade matching destination class
      await integrity.atomic(() => integrity.moveStudents(toClass, validIds, false, true));

      // Mark fromClass as rolled over and remove moved students from fromClass
      fromClass.isRolledOver = true;
      fromClass.rolledOverTo = toClass._id;
      fromClass.rolledOverAt = new Date();
      fromClass.students = (fromClass.students || []).filter(s => !validIds.includes(String(s._id || s)));
      await fromClass.save();

      if (req.user) {
        await writeAudit({
          user: req.user._id,
          action: 'PROMOTE_STUDENTS',
          targetType: 'ClassRoom',
          targetId: toClass._id,
          details: {
            fromClass: fromClass.name,
            toClass: toClass.name,
            count: validIds.length,
            studentNames: validStudents.map(s => s.name)
          }
        });
      }

      return res.status(200).json({
        success: true,
        message: `Đã chuyển thành công ${validIds.length} học sinh từ lớp "${fromClass.name}" lên lớp "${toClass.name}"! Nhóm tuổi của các bé đã được cập nhật tương ứng (${toClass.ageGroupCode || 'theo lớp'}).`,
        data: {
          promotedCount: validIds.length,
          fromClassId: fromClass._id,
          toClassId: toClass._id
        }
      });
    } catch (error) {
      next(error);
    }
  }

  async rolloverClassroom(req, res, next) {
    try {
      const { id } = req.params;
      const { name, academicYear, teacherId, selectedStudentIds } = req.body;

      const oldClass = await ClassRoom.findById(id).populate('students');
      if (!oldClass) {
        return res.status(404).json({ success: false, message: 'Lớp học không tồn tại.' });
      }

      if (oldClass.status !== 'COMPLETED') {
        return res.status(400).json({
          success: false,
          message: 'Chỉ lớp học ở trạng thái "Đã hoàn thành" mới được phép lên lớp niên khóa mới. Vui lòng kết thúc khóa học của lớp trước khi thăng hạng.'
        });
      }

      if (oldClass.isRolledOver) {
        return res.status(400).json({
          success: false,
          message: 'Lớp học này đã hoàn tất lên lớp niên khóa mới trước đó. Mỗi lớp chỉ được phép lên lớp một lần duy nhất để tránh trùng lặp dữ liệu.'
        });
      }

      if (oldClass.ageGroupCode === '5-6') {
        return res.status(400).json({
          success: false,
          message: 'Lớp 5-6 tuổi là độ tuổi cuối cùng của bậc mầm non, các bé sẽ hoàn thành khóa học để tốt nghiệp vào lớp 1.'
        });
      }

      const nextAge = oldClass.ageGroupCode === '3-4' ? '4-5' : '5-6';
      const cleanName = String(name || `${oldClass.name} (${nextAge} tuổi)`).normalize('NFC').trim().replace(/\s+/gu, ' ');

      const existingName = await ClassRoom.findOne({
        name: { $regex: new RegExp(`^${cleanName.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}$`, 'i') }
      });
      if (existingName) {
        return res.status(400).json({
          success: false,
          message: `Tên lớp "${cleanName}" đã tồn tại. Vui lòng chọn tên khác!`
        });
      }

      const ageGroupDoc = await AgeGroup.findOne({ code: nextAge });
      const bookNumber = nextAge === '4-5' ? 2 : 3;
      const curriculumBookDoc = await CurriculumBook.findOne({ bookNumber });

      let initialLessonId = null;
      if (curriculumBookDoc) {
        const firstUnit = await CurriculumUnit.findOne({ book: curriculumBookDoc._id }).sort({ unitNumber: 1 });
        if (firstUnit) {
          const firstLesson = await Lesson.findOne({ curriculumUnits: firstUnit._id, status: 'ACTIVE' }).sort({ displayOrder: 1, createdAt: 1 });
          if (firstLesson) initialLessonId = firstLesson._id;
        }
      }

      let assignedTeacherId = null;
      if (teacherId !== undefined) {
        if (teacherId) {
          const t = await User.findOne({ _id: teacherId, role: 'TEACHER', status: 'ACTIVE' });
          if (!t) {
            return res.status(400).json({ success: false, message: 'Giáo viên được chọn không tồn tại hoặc đã ngừng hoạt động.' });
          }
          assignedTeacherId = t._id;
        }
      } else if (oldClass.teacher) {
        const oldTeacher = await User.findOne({ _id: oldClass.teacher, role: 'TEACHER', status: 'ACTIVE' });
        if (oldTeacher) assignedTeacherId = oldTeacher._id;
      }

      // Determine ACTIVE students to promote BEFORE mutating any classroom
      const rawOldStudents = oldClass.students || [];
      const allStudentIds = rawOldStudents.map(s => String(s._id || s));
      const activeOldStudentIds = new Set(
        rawOldStudents
          .filter(s => !s || typeof s !== 'object' || !s.status || s.status === 'ACTIVE')
          .map(s => String(s._id || s))
      );
      const idsToPromote = Array.isArray(selectedStudentIds) && selectedStudentIds.length > 0
        ? selectedStudentIds.map(String).filter(sid => activeOldStudentIds.has(sid))
        : [...activeOldStudentIds];

      // 1. Create the new class
      const newClass = await ClassRoom.create({
        name: cleanName,
        ageGroupCode: nextAge,
        ageGroup: ageGroupDoc ? ageGroupDoc._id : undefined,
        curriculumBook: curriculumBookDoc ? curriculumBookDoc._id : undefined,
        currentLesson: initialLessonId || undefined,
        completedLessons: [],
        teacher: assignedTeacherId,
        academicYear: academicYear || '2027-2028',
        status: assignedTeacherId ? 'ACTIVE' : 'UPCOMING',
        students: []
      });

      if (assignedTeacherId) {
        await integrity.syncTeacher(newClass, assignedTeacherId);
      }

      // 2. Move selected active students into new class with age upgrade
      if (idsToPromote.length > 0) {
        await integrity.atomic(() => integrity.moveStudents(newClass, idsToPromote, false, true));
      }

      // 3. Mark old class as rolled over and release all students cleanly
      const unpromotedIds = allStudentIds.filter(sid => !idsToPromote.includes(sid));
      oldClass.status = 'COMPLETED';
      oldClass.isRolledOver = true;
      oldClass.rolledOverTo = newClass._id;
      oldClass.rolledOverAt = new Date();
      oldClass.students = [];
      await oldClass.save();

      if (unpromotedIds.length > 0) {
        await User.updateMany({ _id: { $in: unpromotedIds }, assignedClass: oldClass._id }, { $unset: { assignedClass: 1 } });
      }

      if (req.user) {
        await writeAudit({
          user: req.user._id,
          action: 'ROLLOVER_CLASSROOM',
          targetType: 'ClassRoom',
          targetId: newClass._id,
          details: {
            fromClass: oldClass.name,
            toClass: newClass.name,
            fromAge: oldClass.ageGroupCode,
            toAge: nextAge,
            promotedCount: idsToPromote.length
          }
        });
      }

      return res.status(201).json({
        success: true,
        message: `Đã nâng cấp thành công lớp "${oldClass.name}" lên lớp mới "${newClass.name}" (${nextAge} tuổi) với ${idsToPromote.length} học sinh!`,
        data: newClass
      });
    } catch (error) {
      next(error);
    }
  }

  async exportClassroomExcel(req, res, next) {
    try {
      const { id } = req.params;
      const classroom = await ClassRoom.findById(id)
        .populate('teacher', 'name email username contact')
        .populate('students', 'name username dob contact parentContact status ageGroupCode createdAt')
        .lean();

      if (!classroom) {
        return res.status(404).json({ success: false, message: 'Lớp học không tồn tại.' });
      }

      const students = classroom.students || [];
      const rows = students.map((s, idx) => ({
        STT: idx + 1,
        'Họ và tên': s.name || '',
        'Tên đăng nhập': s.username || '',
        'Đăng nhập': 'Dùng PIN đã cấp; đặt lại nếu quên',
        'Ngày sinh': s.dob ? new Date(s.dob).toLocaleDateString('vi-VN') : '',
        'Nhóm tuổi': classroom.ageGroupCode ? `${classroom.ageGroupCode} tuổi` : '',
        'Lớp học': classroom.name,
        'Giáo viên': classroom.teacher?.name || 'Chưa phân công',
        'Năm học': classroom.academicYear || '2026-2027',
        'SĐT Phụ huynh': s.contact || s.parentContact || '',
        'Trạng thái': s.status === 'ACTIVE' ? 'Đang học' : 'Tạm dừng'
      }));

      if (req.user) {
        await writeAudit({
          user: req.user._id,
          action: 'EXPORT_STUDENTS_EXCEL',
          targetType: 'ClassRoom',
          targetId: classroom._id,
          details: { className: classroom.name, totalStudents: students.length }
        });
      }

      res.status(200).json({
        success: true,
        message: `Đã lấy dữ liệu xuất Excel lớp ${classroom.name}`,
        className: classroom.name,
        academicYear: classroom.academicYear,
        teacherName: classroom.teacher?.name || 'Chưa phân công',
        count: rows.length,
        data: rows
      });
    } catch (error) {
      next(error);
    }
  }

  async getClassroomCurriculumProgress(req, res, next) {
    try {
      const { id } = req.params;
      const classroom = await ClassRoom.findById(id)
        .populate('teacher', 'name avatar avatarUrl email')
        .populate('currentLesson', 'title vietnameseTitle displayOrder')
        .lean();

      if (!classroom) {
        return res.status(404).json({ success: false, message: 'Lớp học không tồn tại.' });
      }

      if (req.user && req.user.role === 'TEACHER' && String(classroom.teacher?._id || classroom.teacher) !== String(req.user._id)) {
        return res.status(403).json({ success: false, message: 'Bạn không phụ trách lớp học này.' });
      }

      const bookNumber = classroom.ageGroupCode === '3-4' ? 1 : classroom.ageGroupCode === '4-5' ? 2 : 3;
      const book = await CurriculumBook.findOne({ bookNumber }).lean();

      // Get all units for this book sorted by unitNumber
      const units = await CurriculumUnit.find({ bookNumber, status: 'ACTIVE' })
        .sort({ unitNumber: 1 })
        .lean();

      const unitIds = units.map(u => u._id);

      // Get all lessons for these units sorted by displayOrder
      const lessons = await Lesson.find({
        curriculumUnits: { $in: unitIds },
        status: 'ACTIVE'
      })
        .populate('topic', 'englishName vietnameseName icon')
        .populate('vocabularyItems', 'english vietnamese pronunciation imageUrl')
        .populate('languageContents', 'english vietnamese')
        .sort({ displayOrder: 1, createdAt: 1 })
        .lean();

      // Get completed classroom sessions for this class to know which lessons were taught
      const completedSessions = await ClassroomSession.find({
        classroom: classroom._id,
        status: 'COMPLETED',
        isGapReview: { $ne: true },
        $or: [{ 'teachingOutcome.coverage': { $exists: false } }, { 'teachingOutcome.coverage': 'COMPLETE' }]
      }).select('lesson startedAt endedAt sessionNumber summary').lean();

      const taughtLessonMap = new Map();
      completedSessions.forEach(s => {
        if (s.lesson) {
          const lid = String(s.lesson);
          const count = (taughtLessonMap.get(lid)?.count || 0) + 1;
          taughtLessonMap.set(lid, { count, lastTaughtAt: s.endedAt || s.startedAt });
        }
      });

      // Completed lesson IDs array stored on classroom
      const completedIdsSet = new Set((classroom.completedLessons || []).map(String));

      // Group lessons by unit
      const unitsWithLessons = units.map(unit => {
        const unitLessons = lessons.filter(l =>
          l.curriculumUnits && l.curriculumUnits.some(u => String(u) === String(unit._id))
        );

        return {
          ...unit,
          lessons: unitLessons.map((les, lIdx) => {
            const taughtInfo = taughtLessonMap.get(String(les._id));
            const isMarkedCompleted = completedIdsSet.has(String(les._id)) || Boolean(taughtInfo);
            const isCurrent = classroom.currentLesson
              ? String(classroom.currentLesson._id || classroom.currentLesson) === String(les._id)
              : false;

            return {
              ...les,
              unitOrder: lIdx + 1,
              isCompleted: isMarkedCompleted,
              isCurrent,
              taughtCount: taughtInfo?.count || 0,
              lastTaughtAt: taughtInfo?.lastTaughtAt || null
            };
          })
        };
      });

      // Flatten sequential syllabus
      let sequentialSyllabus = [];
      let lessonIndex = 0;
      unitsWithLessons.forEach(u => {
        u.lessons.forEach(l => {
          lessonIndex++;
          sequentialSyllabus.push({
            ...l,
            syllabusOrder: lessonIndex,
            unitNumber: u.unitNumber,
            unitTitle: u.bigQuestion || `Unit ${u.unitNumber}`
          });
        });
      });

      // If currentLesson is completed or not explicitly set, determine the next untaught lesson
      let activeLesson = classroom.currentLesson;
      const isCurrentAlreadyCompleted = activeLesson && (
        (classroom.completedLessons || []).some(id => String(id?._id || id) === String(activeLesson._id || activeLesson)) ||
        sequentialSyllabus.some(l => String(l._id) === String(activeLesson._id || activeLesson) && l.isCompleted)
      );
      if ((!activeLesson || isCurrentAlreadyCompleted) && sequentialSyllabus.length > 0) {
        const nextUntaught = sequentialSyllabus.find(l => !l.isCompleted) || sequentialSyllabus[0];
        activeLesson = nextUntaught;
        if (nextUntaught?._id && String(nextUntaught._id) !== String(classroom.currentLesson?._id || classroom.currentLesson)) {
          await ClassRoom.updateOne({ _id: classroom._id }, { $set: { currentLesson: nextUntaught._id } });
        }
      }

      // Active schedule, recent teaching sessions, and attendance history for this class
      const [activeSchedule, rawRecentSessions, attendanceHistory, classroomDoc, liveSessionDoc, sessionCounts] = await Promise.all([
        Schedule.findOne({ classroom: classroom._id, ...activeScheduleFilter() })
          .populate('weeklySlots.lesson', 'title vietnameseTitle')
          .lean(),
        ClassroomSession.find({ classroom: classroom._id, status: { $in: ['COMPLETED', 'LIVE', 'CANCELLED'] } })
          .sort({ startedAt: -1, createdAt: -1 })
          .limit(200)
          .populate('teacher', 'name avatar avatarUrl email')
          .populate('cancelledBy', 'name email')
          .populate({ path: 'lesson', select: 'key title vietnameseTitle displayOrder estimatedDuration description curriculumUnits', populate: { path: 'curriculumUnits', select: 'unitNumber bookNumber bigQuestion title' } })
          .populate('activities', 'title activityType questionCount')
          .populate('studentScores.student', 'name username avatar avatarUrl contact dob')
          .populate('questionResults.studentAnswers.student', 'name username avatar avatarUrl')
          .populate('summary.studentsNeedingPractice', 'name avatar avatarUrl')
          .populate('summary.topPerformers', 'name avatar avatarUrl')
          .lean(),
        Attendance.find({ classroom: classroom._id })
          .sort({ date: -1 })
          .limit(14)
          .populate('records.student', 'name username avatar avatarUrl contact')
          .lean(),
        ClassRoom.findById(classroom._id)
          .populate('students', 'name username avatar avatarUrl contact dob status')
          .lean(),
        ClassroomSession.findOne({ classroom: classroom._id, status: 'LIVE' })
          .populate('teacher', 'name avatar avatarUrl email')
          .populate('lesson', 'title vietnameseTitle')
          .populate('activities', 'title activityType questionCount')
          .populate('studentScores.student', 'name avatar avatarUrl')
          .lean(),
        ClassroomSession.aggregate([
          { $match: { classroom: classroom._id } },
          { $group: { _id: '$status', count: { $sum: 1 } } }
        ])
      ]);

      const enrolledStudents = (classroomDoc?.students || []).filter(
        st => !st || typeof st !== 'object' || !st.status || st.status === 'ACTIVE'
      );

      const recentSessions = rawRecentSessions.map(session => {
        const isCancelledSession = session.status === 'CANCELLED';
        const recordedStudentIds = new Set(
          (session.studentScores || []).map(sc => String(sc.student?._id || sc.student))
        );

        const unrecordedStudents = session.status === 'COMPLETED'
          ? enrolledStudents
            .filter(st => !recordedStudentIds.has(String(st._id)))
            .map(st => ({
              student: st,
              attendance: 'ABSENT',
              points: 0,
              stars: 0,
              correctCount: 0,
              incorrectCount: 0,
              notAnswered: 0,
              status: 'ACTIVE',
              isAutoFilled: true
            }))
          : [];

        const allStudentScores = isCancelledSession ? [] : [...(session.studentScores || []), ...unrecordedStudents];

        const presentCount = isCancelledSession ? 0 : allStudentScores.filter(s => s.attendance === 'PRESENT').length;
        const excusedCount = isCancelledSession ? 0 : allStudentScores.filter(s => s.attendance === 'EXCUSED').length;
        const absentCount = isCancelledSession ? 0 : allStudentScores.filter(s => s.attendance === 'ABSENT').length;
        const lateCount = isCancelledSession ? 0 : allStudentScores.filter(s => s.attendance === 'LATE').length;
        const totalRoster = isCancelledSession ? 0 : allStudentScores.length;
        const attendanceRate = isCancelledSession
          ? null
          : (totalRoster > 0 ? Math.round(((presentCount + lateCount) / totalRoster) * 100) : 0);

        const sDate = session.startedAt || session.createdAt;
        const startTimeStr = sDate ? new Date(sDate).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' }) : '--:--';
        const endTimeStr = session.endedAt ? new Date(session.endedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' }) : (session.status === 'LIVE' ? 'Đang diễn ra' : '--:--');

        return {
          ...session,
          date: sDate,
          startTime: startTimeStr,
          endTime: endTimeStr,
          lessonTitle: isCancelledSession
            ? `Buổi báo nghỉ: ${session.cancellationReason || 'Nghỉ theo kế hoạch'}`
            : (session.lesson?.title || session.title || 'Buổi học'),
          teacherName: session.teacher?.name || 'Giáo viên',
          averageScore: session.summary?.averageAccuracy ?? 0,
          allStudentScores,
          attendanceStats: {
            total: totalRoster,
            present: presentCount,
            excused: excusedCount,
            absent: absentCount,
            late: lateCount,
            attendanceRate,
            isCancelled: isCancelledSession
          }
        };
      });

      // Check today's scheduled slots and actual teaching execution
      const now = new Date();
      const vnDateStr = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
      const [h, m] = now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Ho_Chi_Minh' }).split(':').map(Number);
      const currentMinutes = h * 60 + m;
      const vnDayOfWeek = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' })).getDay();
      const slotsToday = (activeSchedule?.weeklySlots || []).filter(s => s.dayOfWeek === vnDayOfWeek);

      const todaySessions = recentSessions.filter(s => {
        const sDate = s.startedAt || s.createdAt;
        return sDate && new Date(sDate).toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }) === vnDateStr;
      });

      const hasCompletedToday = todaySessions.some(s => s.status === 'COMPLETED');
      const hasLiveToday = Boolean(liveSessionDoc) || todaySessions.some(s => s.status === 'LIVE');

      let todayScheduledLesson = null;
      let todayStatus = {
        hasSchedule: slotsToday.length > 0,
        slots: slotsToday,
        status: 'NO_SCHEDULE',
        note: 'Hôm nay không có lịch dạy định kỳ.',
        warning: false,
        scheduledLesson: null,
        liveSession: liveSessionDoc || null
      };

      if (slotsToday.length > 0) {
        const s0 = slotsToday[0];
        if (s0.lesson) {
          const found = sequentialSyllabus.find(l => String(l._id) === String(s0.lesson._id || s0.lesson));
          if (found) {
            todayScheduledLesson = found;
          } else {
            todayScheduledLesson = {
              _id: s0.lesson._id || s0.lesson,
              title: s0.lessonTitle || s0.lesson?.title || 'Bài học theo lịch',
              vietnameseTitle: s0.lesson?.vietnameseTitle || '',
              syllabusOrder: s0.lessonNumber || 1
            };
          }
        } else if (s0.lessonTitle) {
          todayScheduledLesson = {
            title: s0.lessonTitle,
            syllabusOrder: s0.lessonNumber || 1
          };
        } else {
          todayScheduledLesson = activeLesson;
        }
        todayStatus.scheduledLesson = todayScheduledLesson;
      } else if (activeLesson) {
        todayStatus.scheduledLesson = activeLesson;
      }

      const times = slotsToday.map(s => `${s.startTime} - ${s.endTime}`).join(', ');
      const lessonNameStr = todayScheduledLesson?.title ? `"${todayScheduledLesson.title}"` : 'theo giáo trình';

      const cancelledToday = todaySessions.find(s => s.status === 'CANCELLED');

      if (hasLiveToday) {
        const liveData = liveSessionDoc || todaySessions.find(s => s.status === 'LIVE');
        todayStatus.status = 'LIVE';
        todayStatus.liveSession = liveData;
        todayStatus.hasLiveSession = true;
        todayStatus.note = `🔴 Đang diễn ra buổi dạy trực tiếp bài "${liveData?.lesson?.title || liveData?.title || todayScheduledLesson?.title || 'trực tiếp'}" (${times || 'trực tiếp'}).`;
        todayStatus.warning = false;
      } else if (slotsToday.length > 0) {
        const earliest = Math.min(...slotsToday.map(s => {
          const [sh, sm] = s.startTime.split(':').map(Number);
          return sh * 60 + sm;
        }));

        if (cancelledToday) {
          todayStatus.status = 'CANCELLED';
          todayStatus.note = `Lớp đã báo nghỉ buổi này (${times}). Lý do: ${cancelledToday.cancellationReason || 'Nghỉ theo kế hoạch'}. Tiến độ giáo trình được bảo lưu cho buổi học tiếp theo.`;
          todayStatus.warning = false;
          todayStatus.cancelledSession = cancelledToday;
        } else if (hasCompletedToday) {
          todayStatus.status = 'TAUGHT';
          todayStatus.note = `Buổi dạy hôm nay đã hoàn thành bài ${lessonNameStr} (${times}).`;
          todayStatus.warning = false;
        } else if (currentMinutes >= earliest) {
          todayStatus.status = 'MISSED';
          todayStatus.note = `⚠️ Cảnh báo: Hôm nay có lịch dạy bài ${lessonNameStr} (${times}) nhưng giáo viên chưa vào lớp giảng dạy!`;
          todayStatus.warning = true;
        } else {
          todayStatus.status = 'UPCOMING';
          todayStatus.note = `Lớp có lịch học bài ${lessonNameStr} sắp diễn ra hôm nay (${times}).`;
          todayStatus.warning = false;
        }
      }

      // Student Attendance Aggregation for this class
      const studentAttendanceSummary = enrolledStudents.map(st => {
        let present = 0;
        let excused = 0;
        let absent = 0;
        let late = 0;
        let latestNote = '';

        // 1. Tích lũy từ các buổi học trực tiếp đã hoàn thành hoặc đang diễn ra (bỏ qua buổi báo nghỉ)
        recentSessions.forEach(session => {
          if (session.status === 'CANCELLED') return;
          const score = (session.allStudentScores || []).find(sc => String(sc.student?._id || sc.student) === String(st._id));
          if (score) {
            if (score.attendance === 'PRESENT') present++;
            else if (score.attendance === 'EXCUSED') excused++;
            else if (score.attendance === 'ABSENT') absent++;
            else if (score.attendance === 'LATE') late++;
            if (!latestNote && score.note) latestNote = score.note;
          }
        });

        // 2. Bổ sung từ sổ điểm danh chuyên cần (Attendance) nếu chưa trùng ngày với buổi học (hoặc ngày báo nghỉ)
        const toVnDate = (d) => d ? new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }) : '';
        const sessionDateStrings = new Set(recentSessions.map(s => toVnDate(s.date)));
        attendanceHistory.forEach(att => {
          const attDateStr = toVnDate(att.date);
          if (attDateStr && !sessionDateStrings.has(attDateStr)) {
            const rec = (att.records || []).find(r => String(r.student?._id || r.student) === String(st._id));
            if (rec) {
              if (rec.status === 'PRESENT') present++;
              else if (rec.status === 'EXCUSED') excused++;
              else if (rec.status === 'ABSENT') absent++;
              else if (rec.status === 'LATE') late++;
              if (!latestNote && rec.note) latestNote = rec.note;
            }
          }
        });

        const totalRecorded = present + excused + absent + late;
        const rate = totalRecorded > 0 ? Math.round(((present + late) / totalRecorded) * 100) : null;
        return {
          student: st,
          present,
          excused,
          absent,
          late,
          totalSessions: totalRecorded,
          attendanceRate: rate,
          latestNote
        };
      });

      // Map the complete sequential syllabus to the timetable slots (Roadmap)
      const weeklySlots = activeSchedule?.weeklySlots || [];
      const daysMap = { 1: 'Thứ Hai', 2: 'Thứ Ba', 3: 'Thứ Tư', 4: 'Thứ Năm', 5: 'Thứ Sáu', 6: 'Thứ Bảy', 0: 'Chủ Nhật' };

      const curriculumScheduleRoadmap = sequentialSyllabus.map((les, idx) => {
        let matchedSlot = weeklySlots.find(s => String(s.lesson?._id || s.lesson) === String(les._id));
        if (!matchedSlot && weeklySlots.length > 0) {
          matchedSlot = weeklySlots[idx % weeklySlots.length];
        }
        const isScheduledToday = Boolean(slotsToday.some(st =>
          String(st.lesson?._id || st.lesson) === String(les._id) ||
          (todayScheduledLesson && String(todayScheduledLesson._id) === String(les._id))
        ));

        return {
          ...les,
          roadmapOrder: idx + 1,
          slotDayOfWeek: matchedSlot ? matchedSlot.dayOfWeek : null,
          slotDayName: matchedSlot ? (daysMap[matchedSlot.dayOfWeek] || `Thứ ${matchedSlot.dayOfWeek}`) : 'Chưa xếp',
          slotTime: matchedSlot ? `${matchedSlot.startTime} - ${matchedSlot.endTime}` : 'Theo lịch',
          slotRoom: matchedSlot ? (matchedSlot.room || 'Phòng học') : 'Phòng học',
          isScheduledToday
        };
      });

      res.status(200).json({
        success: true,
        data: {
          classroom,
          enrolledStudents,
          curriculumBook: book,
          currentLesson: activeLesson,
          totalLessons: sequentialSyllabus.length,
          completedCount: sequentialSyllabus.filter(l => l.isCompleted).length,
          units: unitsWithLessons,
          sequentialSyllabus,
          curriculumScheduleRoadmap,
          schedule: activeSchedule,
          todayStatus,
          recentSessions,
          sessionCounts: { SCHEDULED: 0, LIVE: 0, COMPLETED: 0, ...Object.fromEntries(sessionCounts.map(row => [row._id, row.count])) },
          attendanceHistory,
          studentAttendanceSummary
        }
      });
    } catch (error) {
      next(error);
    }
  }

  async getClassroomSessions(req, res, next) {
    try {
      const { id } = req.params;
      const classroom = await ClassRoom.findById(id)
        .populate('teacher', 'name email avatar avatarUrl')
        .populate('students', 'name username avatar avatarUrl contact dob status')
        .lean();

      if (!classroom) {
        return res.status(404).json({ success: false, message: 'Lớp học không tồn tại.' });
      }

      const [sessions, attendanceHistory] = await Promise.all([
        ClassroomSession.find({ classroom: id })
          .sort({ startedAt: -1, createdAt: -1 })
          .limit(50)
          .populate('teacher', 'name email avatar avatarUrl')
          .populate({ path: 'lesson', select: 'key title vietnameseTitle displayOrder estimatedDuration description curriculumUnits', populate: { path: 'curriculumUnits', select: 'unitNumber bookNumber bigQuestion title' } })
          .populate('activities', 'title activityType questionCount')
          .populate('studentScores.student', 'name username avatar avatarUrl contact dob')
          .populate('questionResults.studentAnswers.student', 'name username avatar avatarUrl')
          .populate('summary.studentsNeedingPractice', 'name avatar avatarUrl')
          .populate('summary.topPerformers', 'name avatar avatarUrl')
          .lean(),
        Attendance.find({ classroom: id })
          .sort({ date: -1 })
          .limit(30)
          .populate('records.student', 'name username avatar avatarUrl contact')
          .lean()
      ]);

      const enrolledStudents = classroom.students || [];

      const enhancedSessions = sessions.map(session => {
        const isCancelledSession = session.status === 'CANCELLED';
        if (isCancelledSession) {
          return {
            ...session,
            allStudentScores: [],
            attendanceStats: {
              total: 0,
              present: 0,
              excused: 0,
              absent: 0,
              late: 0,
              attendanceRate: 0,
              isCancelled: true
            }
          };
        }
        const recordedStudentIds = new Set(
          (session.studentScores || []).map(sc => String(sc.student?._id || sc.student))
        );

        const unrecordedStudents = session.status === 'COMPLETED'
          ? enrolledStudents
            .filter(st => !recordedStudentIds.has(String(st._id)))
            .map(st => ({
              student: st,
              attendance: 'ABSENT',
              points: 0,
              stars: 0,
              correctCount: 0,
              incorrectCount: 0,
              notAnswered: 0,
              status: 'ACTIVE',
              isAutoFilled: true
            }))
          : [];

        const allStudentScores = [...(session.studentScores || []), ...unrecordedStudents];

        const presentCount = allStudentScores.filter(s => s.attendance === 'PRESENT').length;
        const excusedCount = allStudentScores.filter(s => s.attendance === 'EXCUSED').length;
        const absentCount = allStudentScores.filter(s => s.attendance === 'ABSENT').length;
        const lateCount = allStudentScores.filter(s => s.attendance === 'LATE').length;
        const totalRoster = allStudentScores.length;
        const attendanceRate = totalRoster > 0 ? Math.round(((presentCount + lateCount) / totalRoster) * 100) : 0;

        return {
          ...session,
          allStudentScores,
          attendanceStats: {
            total: totalRoster,
            present: presentCount,
            excused: excusedCount,
            absent: absentCount,
            late: lateCount,
            attendanceRate
          }
        };
      });

      res.status(200).json({
        success: true,
        data: {
          classroom,
          enrolledStudents,
          sessions: enhancedSessions,
          attendanceHistory
        }
      });
    } catch (error) {
      next(error);
    }
  }

  async updateClassroomCurriculumProgress(req, res, next) {
    try {
      const { id } = req.params;
      const { currentLessonId, completedLessonIds, markCompletedLessonId } = req.body;

      const classroom = await ClassRoom.findById(id);
      if (classroom?.deletionPending) throw integrity.fail('Lớp đang được xóa. Vui lòng hoàn tất thao tác xóa.');
      if (!classroom) {
        return res.status(404).json({ success: false, message: 'Lớp học không tồn tại.' });
      }

      if (currentLessonId) {
        const lesson = await Lesson.findOne({ _id: currentLessonId, ageGroupCode: classroom.ageGroupCode, status: 'ACTIVE' });
        if (!lesson) {
          return res.status(400).json({ success: false, message: 'Bài học không hợp lệ.' });
        }
        classroom.currentLesson = lesson._id;
      }

      if (Array.isArray(completedLessonIds)) {
        const count = await Lesson.countDocuments({ _id: { $in: [...new Set(completedLessonIds)] }, ageGroupCode: classroom.ageGroupCode, status: 'ACTIVE' });
        if (count !== new Set(completedLessonIds).size) throw integrity.fail('Danh sách bài hoàn thành không phù hợp với lớp.');
        classroom.completedLessons = [...new Set(completedLessonIds)];
      }

      if (markCompletedLessonId) {
        if (!await Lesson.exists({ _id: markCompletedLessonId, ageGroupCode: classroom.ageGroupCode, status: 'ACTIVE' })) throw integrity.fail('Bài hoàn thành không phù hợp với lớp.');
        if (!classroom.completedLessons.includes(markCompletedLessonId)) {
          classroom.completedLessons.push(markCompletedLessonId);
        }
      }

      await classroom.save();

      if (req.user) {
        await writeAudit({
          user: req.user._id,
          action: 'UPDATE_CLASS_CURRICULUM_PROGRESS',
          targetType: 'ClassRoom',
          targetId: classroom._id,
          details: { className: classroom.name, currentLessonId }
        });
      }

      res.status(200).json({
        success: true,
        message: `Đã cập nhật tiến độ giáo trình cho lớp ${classroom.name} thành công!`,
        data: classroom
      });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = AdminClassroomController;
