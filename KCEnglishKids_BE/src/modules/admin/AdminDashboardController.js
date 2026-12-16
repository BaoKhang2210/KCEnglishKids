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

class AdminDashboardController extends BaseController {
  constructor(deps = {}) {
    super();
    this.deps = deps;
  }

  async getDashboardStats(req, res, next) {
    try {
      const [
        totalChildren,
        totalTeachers,
        activeTopics,
        activeLessons,
        totalActivities,
        totalVocabulary,
        totalSessions,
        completedSessions,
        cancelledSessionsCount,
        totalCurriculumUnits
      ] = await Promise.all([
        User.countDocuments({ role: 'CHILD', status: 'ACTIVE' }),
        User.countDocuments({ role: 'TEACHER', status: 'ACTIVE' }),
        Topic.countDocuments({ status: 'ACTIVE' }),
        Lesson.countDocuments({ status: 'ACTIVE' }),
        Activity.countDocuments({ status: 'ACTIVE' }),
        Vocabulary.countDocuments({ status: 'ACTIVE' }),
        ClassroomSession.countDocuments(),
        ClassroomSession.countDocuments({ status: 'COMPLETED' }),
        ClassroomSession.countDocuments({ status: 'CANCELLED' }),
        CurriculumUnit.countDocuments({ status: 'ACTIVE' })
      ]);

      const recentResults = await ActivityResult.find()
        .populate('child', 'name avatar avatarUrl')
        .populate('activity', 'title activityType')
        .populate('lesson', 'title')
        .sort({ createdAt: -1 })
        .limit(8);

      const effectiveSessions = Math.max(0, totalSessions - cancelledSessionsCount);
      const completionRate = effectiveSessions > 0
        ? Math.round((completedSessions / effectiveSessions) * 100)
        : 0;

      // Compute today's teaching monitor (check if classes have schedule and if teacher taught)
      const now = new Date();
      const vnDateStr = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
      const [h, m] = now.toLocaleTimeString('en-GB', { timeZone: 'Asia/Ho_Chi_Minh' }).split(':').map(Number);
      const currentMinutes = h * 60 + m;
      const vnDayOfWeek = new Date(now.toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' })).getDay();
      const startOfDay = new Date(`${vnDateStr}T00:00:00+07:00`);
      const endOfDay = new Date(`${vnDateStr}T23:59:59+07:00`);

      // Start of current week (Monday) in Vietnam time
      const daysSinceMonday = vnDayOfWeek === 0 ? 6 : vnDayOfWeek - 1;
      const mondayDate = new Date(startOfDay);
      mondayDate.setDate(mondayDate.getDate() - daysSinceMonday);
      const mondayDateStr = mondayDate.toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
      const startOfWeek = new Date(`${mondayDateStr}T00:00:00+07:00`);

      const pastDaysInWeek = [];
      const dayNames = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];
      for (let d = 0; d < daysSinceMonday; d++) {
        const pDate = new Date(mondayDate);
        pDate.setDate(pDate.getDate() + d);
        const pDateStr = pDate.toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
        const pDayOfWeek = new Date(pDate.toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' })).getDay();
        pastDaysInWeek.push({
          dateStr: pDateStr,
          dayOfWeek: pDayOfWeek,
          dayName: dayNames[pDayOfWeek],
          start: new Date(`${pDateStr}T00:00:00+07:00`),
          end: new Date(`${pDateStr}T23:59:59+07:00`)
        });
      }

      const [activeRooms, activeSchedules, weekClassSessions, activeLiveSessions] = await Promise.all([
        ClassRoom.find({ status: 'ACTIVE', deletionPending: { $ne: true } }).populate('teacher', 'name email contact').lean(),
        Schedule.find({
          isActive: true,
          $and: [
            { $or: [{ effectiveFrom: null }, { effectiveFrom: { $lte: endOfDay } }] },
            { $or: [{ effectiveTo: null }, { effectiveTo: { $gte: startOfWeek } }] }
          ]
        }).lean(),
        ClassroomSession.find({
          $or: [
            { startedAt: { $gte: startOfWeek, $lte: endOfDay } },
            { endedAt: { $gte: startOfWeek, $lte: endOfDay } },
            { status: 'LIVE' },
            { startedAt: null, createdAt: { $gte: startOfWeek, $lte: endOfDay } }
          ]
        }).select('classroom status title startedAt endedAt cancellationReason cancellationNote createdAt').lean(),
        ClassroomSession.find({ status: 'LIVE' }).populate('teacher', 'name email contact').populate('lesson', 'title').populate('classroom', 'name').lean()
      ]);

      const isTodaySession = (s) => {
        if (s.status === 'LIVE') return true;
        const sTime = s.startedAt || s.endedAt || s.createdAt;
        if (!sTime) return false;
        const sDate = new Date(sTime);
        return sDate >= startOfDay && sDate <= endOfDay;
      };

      const todayClassSessions = weekClassSessions.filter(isTodaySession);

      const monitorItems = activeRooms.map(r => {
        const sch = activeSchedules.find(s =>
          String(s.classroom) === String(r._id) &&
          (!s.effectiveFrom || new Date(s.effectiveFrom) <= endOfDay) &&
          (!s.effectiveTo || new Date(s.effectiveTo) >= startOfDay)
        );
        const slotsToday = (sch?.weeklySlots || []).filter(s => s.dayOfWeek === vnDayOfWeek);
        const sessions = todayClassSessions.filter(s => String(s.classroom) === String(r._id) && isTodaySession(s));
        const hasCompleted = sessions.some(s => s.status === 'COMPLETED');
        const liveForRoom = activeLiveSessions.find(ls => String(ls.classroom?._id || ls.classroom) === String(r._id));
        const hasLive = Boolean(liveForRoom) || sessions.some(s => s.status === 'LIVE');
        const cancelledSession = sessions.find(s => s.status === 'CANCELLED');

        let status = 'NO_SCHEDULE';
        let note = 'Không có lịch dạy hôm nay';
        if (hasLive) {
          status = 'LIVE';
          note = slotsToday.length > 0 ? `Đang trong giờ dạy (${slotsToday.map(s => `${s.startTime}-${s.endTime}`).join(', ')})` : '🔴 Đang mở buổi dạy trực tiếp';
        } else if (hasCompleted) {
          const times = slotsToday.map(s => `${s.startTime}-${s.endTime}`).join(', ');
          status = 'TAUGHT';
          note = `Đã hoàn thành buổi dạy (${times || 'hôm nay'})`;
        } else if (cancelledSession) {
          const times = slotsToday.map(s => `${s.startTime}-${s.endTime}`).join(', ');
          status = 'CANCELLED';
          note = `Báo nghỉ: ${cancelledSession.cancellationReason || 'Nghỉ theo kế hoạch'} (${times || 'theo ca'})`;
        } else if (slotsToday.length > 0) {
          const times = slotsToday.map(s => `${s.startTime}-${s.endTime}`).join(', ');
          const isDuringActiveWindow = slotsToday.some(s => {
            const [sh, sm] = String(s.startTime || '0:0').split(':').map(Number);
            const [eh, em] = String(s.endTime || '0:0').split(':').map(Number);
            const startMin = sh * 60 + sm;
            const endMin = eh * 60 + em;
            return currentMinutes >= startMin - 15 && currentMinutes <= endMin;
          });
          const earliest = Math.min(...slotsToday.map(s => {
            const [sh, sm] = s.startTime.split(':').map(Number);
            return sh * 60 + sm;
          }));
          if (isDuringActiveWindow) {
            status = 'UPCOMING';
            note = `Đang trong khung giờ ca dạy (${times})`;
          } else if (currentMinutes > earliest) {
            status = 'MISSED';
            note = `⚠️ Có lịch (${times}) nhưng giáo viên chưa dạy!`;
          } else {
            status = 'UPCOMING';
            note = `Sắp tới giờ học (${times})`;
          }
        }
        return {
          classId: r._id,
          className: r.name,
          ageGroupCode: r.ageGroupCode,
          teacherName: r.teacher?.name || 'Chưa phân công',
          teacherEmail: r.teacher?.email,
          teacherContact: r.teacher?.contact,
          hasSchedule: slotsToday.length > 0,
          slotsToday,
          status,
          note
        };
      });

      const liveItems = monitorItems.filter(m => m.status === 'LIVE');
      const taughtItems = monitorItems.filter(m => m.status === 'TAUGHT');
      const missedItems = monitorItems.filter(m => m.status === 'MISSED');
      const upcomingItems = monitorItems.filter(m => m.status === 'UPCOMING');
      const cancelledItems = monitorItems.filter(m => m.status === 'CANCELLED');
      const scheduledTodayItems = monitorItems.filter(m => m.hasSchedule);
      const cancelledTodaySessions = todayClassSessions.filter(s => s.status === 'CANCELLED' && isTodaySession(s));

      const cancelledSessionsList = cancelledTodaySessions.map(cs => {
        const room = activeRooms.find(r => String(r._id) === String(cs.classroom));
        const sch = room ? activeSchedules.find(s => String(s.classroom) === String(room._id)) : null;
        const slots = (sch?.weeklySlots || []).filter(s => s.dayOfWeek === vnDayOfWeek);
        return {
          sessionId: cs._id,
          classroomId: cs.classroom,
          classroomName: room?.name || 'Lớp học',
          teacherName: room?.teacher?.name || 'Giáo viên',
          teacherEmail: room?.teacher?.email,
          cancellationReason: cs.cancellationReason || 'Nghỉ theo kế hoạch',
          cancellationNote: cs.cancellationNote || '',
          note: `Báo nghỉ: ${cs.cancellationReason || 'Nghỉ theo kế hoạch'}`,
          slots
        };
      });

      // Calculate unheld slots for past days of this week (Chưa tổ chức / Chưa có buổi dạy thực tế)
      const unheldClasses = [];
      for (const r of activeRooms) {
        const sch = activeSchedules.find(s => String(s.classroom) === String(r._id));
        if (!sch || !Array.isArray(sch.weeklySlots) || sch.weeklySlots.length === 0) continue;

        const unheldSlots = [];
        for (const pd of pastDaysInWeek) {
          const isEffective = (!sch.effectiveFrom || new Date(sch.effectiveFrom) <= pd.end) &&
            (!sch.effectiveTo || new Date(sch.effectiveTo) >= pd.start);
          if (!isEffective) continue;

          const slotsOnDay = sch.weeklySlots.filter(s => s.dayOfWeek === pd.dayOfWeek);
          for (const slot of slotsOnDay) {
            const hasSession = weekClassSessions.some(s => {
              if (String(s.classroom) !== String(r._id)) return false;
              const sTime = s.startedAt || s.endedAt || s.createdAt;
              if (!sTime) return false;
              const dt = new Date(sTime);
              return dt >= pd.start && dt <= pd.end;
            });

            if (!hasSession) {
              unheldSlots.push({
                dateStr: pd.dateStr,
                dayName: pd.dayName,
                startTime: slot.startTime,
                endTime: slot.endTime,
                timeText: `${slot.startTime} - ${slot.endTime}`
              });
            }
          }
        }

        if (unheldSlots.length > 0) {
          unheldClasses.push({
            classroomId: r._id,
            className: r.name,
            ageGroupCode: r.ageGroupCode,
            teacherName: r.teacher?.name || 'Chưa phân công',
            teacherEmail: r.teacher?.email,
            teacherContact: r.teacher?.contact,
            unheldCount: unheldSlots.length,
            slots: unheldSlots
          });
        }
      }

      const teachingMonitor = {
        items: monitorItems,
        alerts: missedItems.map(m => ({ classroomId: m.classId, classroomName: m.className, teacherName: m.teacherName })),
        scheduledTodayCount: scheduledTodayItems.length,
        taughtCount: taughtItems.length,
        missedCount: missedItems.length,
        cancelledCount: Math.max(cancelledItems.length, cancelledTodaySessions.length),
        liveCount: liveItems.length,
        upcomingCount: upcomingItems.length,
        cancelledSessions: cancelledSessionsList,
        unheldClasses,
        unheldCount: unheldClasses.reduce((sum, c) => sum + (c.unheldCount || 0), 0),
        liveSessions: activeLiveSessions.map(ls => ({
          sessionId: ls._id,
          classroomId: ls.classroom?._id || ls.classroom,
          classroomName: ls.classroom?.name || 'Lớp học',
          teacherName: ls.teacher?.name || 'Giáo viên',
          lessonTitle: ls.lesson?.title || ls.title || 'Buổi học',
          startedAt: ls.startedAt
        }))
      };

      res.status(200).json({
        success: true,
        data: {
          metrics: {
            totalChildren,
            totalTeachers,
            activeTopics,
            activeLessons,
            totalActivities,
            totalGames: 12,
            totalVocabulary,
            totalCurriculumUnits,
            totalSessions,
            completedSessions,
            cancelledSessions: cancelledSessionsCount,
            completionRate
          },
          recentResults,
          teachingMonitor
        }
      });
    } catch (error) {
      next(error);
    }
  }

  async getAuditLogs(req, res, next) {
    try {
      const { action, targetType, search, startDate, endDate } = req.query;
      const page = Math.max(1, parseInt(req.query.page, 10) || 1);
      const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 25));

      const filter = {};
      if (action && action !== 'ALL') {
        filter.action = action;
      }
      if (targetType && targetType !== 'ALL') {
        filter.targetType = targetType;
      }

      if (startDate || endDate) {
        filter.createdAt = {};
        if (startDate) {
          filter.createdAt.$gte = new Date(startDate + 'T00:00:00+07:00');
          if (!Number.isFinite(+filter.createdAt.$gte)) throw integrity.fail('Ngày bắt đầu không hợp lệ.');
        }
        if (endDate) {
          const eDate = new Date(endDate + 'T23:59:59.999+07:00');
          if (!Number.isFinite(+eDate)) throw integrity.fail('Ngày kết thúc không hợp lệ.');
          filter.createdAt.$lte = eDate;
        }
      }

      if (search && search.trim()) {
        const regex = new RegExp(integrity.escapeRegex(search.trim()), 'i');
        const matchingUsers = await User.find({
          $or: [{ name: regex }, { email: regex }, { username: regex }]
        }).select('_id').lean();
        const userIds = matchingUsers.map(u => u._id);

        filter.$or = [
          { action: regex },
          { targetType: regex },
          ...(userIds.length > 0 ? [{ user: { $in: userIds } }] : []),
          { 'details.name': regex },
          { 'details.className': regex },
          { 'details.unitTitle': regex },
          { 'details.lessonTitle': regex },
          { 'details.english': regex },
          { 'details.vietnamese': regex },
          { 'details.note': regex }
        ];
      }

      const [logs, total] = await Promise.all([
        AuditLog.find(filter)
          .populate('user', 'name email role username avatar')
          .sort({ createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        AuditLog.countDocuments(filter)
      ]);

      res.status(200).json({
        success: true,
        count: logs.length,
        total,
        page,
        pages: Math.ceil(total / limit) || 1,
        data: logs
      });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = AdminDashboardController;
