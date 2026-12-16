const crypto = require('node:crypto');
const mongoose = require('mongoose');
const { User, ClassRoom, AgeGroup, Schedule, AuditLog, ClassroomSession } = require('../models');
const { TEACHING_STATUSES } = require('./classroomRules');

mongoose.set('transactionAsyncLocalStorage', true);
const fail = (message, status = 400) => Object.assign(new Error(message), { statusCode: status });
const validId = value => typeof value === 'string' && /^[a-f\d]{24}$/i.test(value);
const publicUser = user => {
  const value = user.toObject ? user.toObject() : { ...user };
  delete value.password;
  delete value.pin;
  delete value.importKey;
  return value;
};
const pin = value => {
  if (value !== undefined && value !== '' && !/^\d{4}$/.test(String(value))) throw fail('Mã PIN phải gồm đúng 4 chữ số.');
  const weak = raw => /^(1234|(\d)\2{3})$/.test(raw);
  if (value && weak(String(value))) throw fail('Chọn PIN khó đoán hơn.');
  let candidate;
  do { candidate = String(crypto.randomInt(0,10000)).padStart(4,'0'); } while (weak(candidate));
  return value ? String(value) : candidate;
};
async function audit(req, action, targetType, targetId, details = {}) {
  if (!req.user) return;
  // A logging outage must not turn an already committed mutation into a failed request.
  try { await AuditLog.create({ user: req.user._id, action, targetType, targetId, details }); }
  catch (error) { console.error('[Admin audit unavailable]', action, error.message); }
}
async function atomic(operation) {
  const type = mongoose.connection.readyState === 1 && mongoose.connection.getClient().topology?.description?.type;
  if (type && /ReplicaSet|Sharded/.test(type)) return mongoose.connection.transaction(operation);
  // Standalone Mongo is supported; imports compensate failed batches and deletion is resumable.
  return operation();
}
async function username(name, requested) {
  const base = String(requested || name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 40) || 'hocsinh';
  if (requested && base !== String(requested).trim().toLowerCase()) throw fail('Mã đăng nhập chỉ gồm chữ không dấu, số, dấu chấm, gạch ngang hoặc gạch dưới.');
  if (requested) {
    if (await User.exists({ username: base })) throw fail('Mã đăng nhập đã được sử dụng.');
    return base;
  }
  for (let attempt = 0; attempt < 10; attempt++) {
    const candidate = `${base}${crypto.randomInt(10000, 100000)}`;
    if (!(await User.exists({ username: candidate }))) return candidate;
  }
  throw fail('Chưa cấp được mã đăng nhập. Vui lòng thử lại.', 503);
}
async function classroom(id) {
  if (!validId(String(id || ''))) throw fail('Mã lớp học không hợp lệ.');
  const room = await ClassRoom.findById(id);
  if (!room || room.deletionPending) throw fail('Lớp học không tồn tại hoặc đang được xóa.', 404);
  return room;
}
async function availableTeacher(id) {
  if (!validId(String(id || ''))) throw fail('Vui lòng chọn giáo viên hợp lệ.');
  const teacher = await User.findOne({ _id: id, role: 'TEACHER', status: 'ACTIVE' });
  if (!teacher) throw fail('Giáo viên không tồn tại hoặc đã ngừng hoạt động.');
  return teacher;
}
async function refreshTeacherClasses(teacherId) {
  if (!validId(String(teacherId || ''))) return;
  if (mongoose.connection.readyState !== 1) return;
  try {
    const activeRooms = await ClassRoom.find({
      teacher: teacherId,
      status: { $in: TEACHING_STATUSES },
      deletionPending: { $ne: true }
    }).sort({ createdAt: 1 }).select('_id').lean();
    const roomIds = activeRooms.map(r => r._id);
    if (roomIds.length > 0) {
      await User.findByIdAndUpdate(teacherId, {
        $set: { assignedClasses: roomIds, assignedClass: roomIds[0] }
      });
    } else {
      await User.findByIdAndUpdate(teacherId, {
        $set: { assignedClasses: [] },
        $unset: { assignedClass: 1 }
      });
    }
  } catch (err) {
    console.warn('refreshTeacherClasses warning:', err?.message);
  }
}
async function syncTeacher(room, teacherId) {
  if (!teacherId) {
    const previousTeacherId = room.teacher ? String(room.teacher?._id || room.teacher) : null;
    room.teacher = null;
    await room.save();
    await User.updateMany(
      { role: 'TEACHER', assignedClass: room._id },
      { $unset: { assignedClass: 1 }, $pull: { assignedClasses: room._id } }
    );
    if (previousTeacherId) {
      await refreshTeacherClasses(previousTeacherId);
    }
    return;
  }
  const current = TEACHING_STATUSES.includes(room.status);
  if (current) {
    await availableTeacher(String(teacherId), room._id);
    if (mongoose.connection && mongoose.connection.readyState === 1) {
      const { validateSchedule } = require('./scheduleRules');
      const existingSchedule = await Schedule.findOne({ classroom: room._id }).sort({ isActive: -1, createdAt: -1 }).lean();
      if (existingSchedule && Array.isArray(existingSchedule.weeklySlots) && existingSchedule.weeklySlots.length > 0) {
        await validateSchedule({
          classroom: room._id,
          teacher: teacherId,
          weeklySlots: existingSchedule.weeklySlots,
          effectiveFrom: existingSchedule.effectiveFrom || new Date(),
          effectiveTo: null,
          isActive: true
        }, existingSchedule._id);
      }
    }
  }
  if (await ClassroomSession.exists({ classroom: room._id, status: 'LIVE', ...(current ? { teacher: { $ne: teacherId } } : {}) })) {
    throw fail('Hãy kết thúc buổi dạy đang mở trước khi bàn giao hoặc đóng lớp.', 409);
  }
  const previousTeacherId = room.teacher ? String(room.teacher?._id || room.teacher) : null;
  room.teacher = teacherId;
  await room.save();
  await User.updateMany(
    { role: 'TEACHER', assignedClass: room._id, _id: { $ne: teacherId } },
    { $unset: { assignedClass: 1 }, $pull: { assignedClasses: room._id } }
  );
  if (!current) {
    await User.updateOne(
      { _id: teacherId, assignedClass: room._id },
      { $unset: { assignedClass: 1 }, $pull: { assignedClasses: room._id } }
    );
    if (room.status === 'COMPLETED') {
      const vnDateStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
      const completedEndDate = new Date(`${vnDateStr}T23:59:59.999+07:00`);
      await Schedule.updateMany(
        { classroom: room._id },
        { $set: { teacher: teacherId, isActive: true, effectiveTo: completedEndDate } }
      );
    } else {
      await Schedule.updateMany({ classroom: room._id }, { $set: { teacher: teacherId, isActive: false } });
    }
  } else {
    await User.findByIdAndUpdate(teacherId, {
      $set: { assignedClass: room._id },
      $addToSet: { assignedClasses: room._id }
    });
    await Schedule.updateMany({ classroom: room._id }, { $set: { teacher: teacherId } });
    if (mongoose.connection && mongoose.connection.readyState === 1) {
      const latestSchedule = await Schedule.findOne({ classroom: room._id }).sort({ createdAt: -1 });
      if (latestSchedule) {
        await Schedule.updateOne(
          { _id: latestSchedule._id },
          { $set: { isActive: true, effectiveTo: null } }
        );
        await Schedule.updateMany(
          { classroom: room._id, _id: { $ne: latestSchedule._id } },
          { $set: { isActive: false } }
        );
      }
    }
  }
  await refreshTeacherClasses(teacherId);
  if (previousTeacherId && previousTeacherId !== String(teacherId)) {
    await refreshTeacherClasses(previousTeacherId);
  }
}
async function moveStudents(room, ids, replace = false, upgradeAge = false) {
  if (room.status === 'COMPLETED' || room.status === 'INACTIVE') {
    throw fail('Không thể thêm học sinh vào lớp học đã hoàn thành hoặc đã vô hiệu hóa.', 400);
  }
  if (!Array.isArray(ids) || ids.some(id => !validId(String(id)))) throw fail('Danh sách mã học sinh không hợp lệ.');
  const unique = [...new Set(ids.map(String))];
  const students = await User.find({ _id: { $in: unique }, role: 'CHILD', status: 'ACTIVE' })
    .select('_id name ageGroupCode assignedClass')
    .populate('assignedClass', 'name status ageGroupCode');
  if (students.length !== unique.length) throw fail('Danh sách có học sinh không tồn tại hoặc đã ngừng hoạt động.');

  const AGE_RANK = { '3-4': 1, '4-5': 2, '5-6': 3 };
  const classRank = AGE_RANK[room.ageGroupCode];
  if (classRank) {
    for (const s of students) {
      const curClass = s.assignedClass && typeof s.assignedClass === 'object' ? s.assignedClass : null;
      if (curClass && curClass.status === 'COMPLETED') {
        if (curClass.ageGroupCode === '5-6' || s.ageGroupCode === '5-6') {
          throw fail(`Học sinh "${s.name}" đã hoàn thành chương trình mầm non (Lớp 5-6 tuổi đã kết thúc), không thể chuyển vào lớp học mới.`);
        }
        if (s.ageGroupCode && AGE_RANK[s.ageGroupCode] === classRank) {
          throw fail(`Học sinh "${s.name}" đã hoàn thành lớp ${curClass.name || ''} (${s.ageGroupCode} tuổi). Bé không thể học lại lớp cùng lứa tuổi; vui lòng nâng lớp cho bé lên lớp kế tiếp (+1 tuổi).`);
        }
      }
      if (s.ageGroupCode && AGE_RANK[s.ageGroupCode]) {
        const studentRank = AGE_RANK[s.ageGroupCode];
        if (studentRank > classRank) {
          throw fail(`Học sinh "${s.name}" đã ${s.ageGroupCode} tuổi, không thể hạ tuổi để xếp vào lớp ${room.ageGroupCode} tuổi.`);
        }
        if (classRank > studentRank + 1) {
          throw fail(`Học sinh "${s.name}" hiện đang ${s.ageGroupCode} tuổi, không thể nhảy cóc lên lớp ${room.ageGroupCode} tuổi (chỉ được lên tối đa lớp kế tiếp).`);
        }
      }
    }
  }

  if (room.ageGroupCode && !upgradeAge) {
    const wrongAge = students.find(s => s.ageGroupCode && s.ageGroupCode !== room.ageGroupCode);
    if (wrongAge) {
      throw fail(`Không thể thêm học sinh khác độ tuổi vào lớp. Lớp "${room.name}" dành cho lứa tuổi ${room.ageGroupCode}, nhưng học sinh "${wrongAge.name}" thuộc lứa tuổi ${wrongAge.ageGroupCode}.`);
    }
  }
  await ClassRoom.updateMany(
    { _id: { $ne: room._id }, students: { $in: unique } },
    { $pull: { students: { $in: unique } } }
  );
  if (replace) {
    await User.updateMany({ role: 'CHILD', assignedClass: room._id, _id: { $nin: unique } }, { $unset: { assignedClass: 1 } });
    await ClassRoom.updateOne({ _id: room._id }, { $set: { students: unique } });
  } else {
    await ClassRoom.updateOne({ _id: room._id }, { $addToSet: { students: { $each: unique } } });
  }
  await User.updateMany({ _id: { $in: unique }, role: 'CHILD' }, { $set: { assignedClass: room._id, ageGroupCode: room.ageGroupCode, ageGroup: room.ageGroup } });
}
function parseDob(value) {
  if (!value) return undefined;
  let date;
  let expected;
  if (typeof value === 'number') date = new Date(Math.round((value - 25569) * 86400000));
  else {
    const raw = String(value).trim();
    const parts = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(raw);
    expected = parts ? `${parts[3]}-${parts[2].padStart(2, '0')}-${parts[1].padStart(2, '0')}` : /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : undefined;
    date = new Date(expected || raw);
  }
  if (!Number.isFinite(+date) || date > new Date()) throw fail('Ngày sinh không hợp lệ hoặc nằm trong tương lai.');
  if (expected && date.toISOString().slice(0, 10) !== expected) throw fail('Ngày sinh không tồn tại trong lịch.');
  return date;
}
async function importStudents(rows, room, defaultCode = '3-4') {
  if (!Array.isArray(rows) || !rows.length || rows.length > 2000) throw fail('Danh sách phải có từ 1 đến 2.000 học sinh.');
  const prepared = [];
  const seen = new Set();
  let skippedCount = 0;
  // Validate the entire batch before writing any account.
  for (const [index, row] of rows.entries()) {
    const name = String(row.name || row.fullName || row['Họ và tên'] || row['Họ tên'] || row['Tên'] || row['Tên học sinh'] || row['FullName'] || '').trim();
    if (!name) throw fail(`Dòng ${index + 1}: thiếu họ tên.`);
    let dob;
    try {
      dob = parseDob(row.dob || row['Ngày sinh'] || row['birthDate']);
    } catch (_) {
      dob = undefined;
    }
    const rawCode = room?.ageGroupCode || row.ageGroupCode || row['Nhóm tuổi'] || defaultCode;
    const code = ['3-4', '4-5', '5-6'].includes(rawCode) ? rawCode : (defaultCode || '3-4');
    const age = await AgeGroup.findOne({ code }) || await AgeGroup.findOne();
    if (!age) throw fail('Chưa có nhóm tuổi tương ứng trong hệ thống.');
    const contact = String(row.contact || row.parentContact || row['SĐT Phụ huynh'] || row['Số điện thoại'] || row['SĐT'] || row['phone'] || '').trim();
    const importKey = crypto.createHash('sha256').update(JSON.stringify([String(room?._id || ''), name.toLocaleLowerCase('vi'), dob?.toISOString().slice(0, 10) || '', contact])).digest('hex');
    if (seen.has(importKey) || await User.exists({ importKey })) { skippedCount++; continue; }
    seen.add(importKey);

    let candidatePin = row.pin || row['Mã PIN'] || row['PIN'];
    if (candidatePin !== undefined && candidatePin !== null && candidatePin !== '') {
      let pinStr = String(candidatePin).trim();
      if (/^\d{1,3}$/.test(pinStr)) pinStr = pinStr.padStart(4, '0');
      const isWeak = /^(1234|(\d)\2{3})$/.test(pinStr);
      if (!/^\d{4}$/.test(pinStr) || isWeak) {
        candidatePin = undefined;
      } else {
        candidatePin = pinStr;
      }
    } else {
      candidatePin = undefined;
    }

    const rawPin = pin(candidatePin);
    const login = await username(name, row.username);
    const ANIMAL_AVATARS = ['lion', 'panda', 'rabbit', 'bear', 'fox', 'koala', 'monkey', 'cat', 'dog', 'elephant'];
    const ANIMAL_AVATAR_SYMBOLS = {
      lion: '/images/symbols/1f981.svg',
      tiger: '/images/symbols/1f42f.svg',
      panda: '/images/symbols/1f43c.svg',
      rabbit: '/images/symbols/1f430.svg',
      bear: '/images/symbols/1f43b.svg',
      fox: '/images/symbols/1f98a.svg',
      koala: '/images/symbols/1f43b.svg',
      monkey: '/images/symbols/1f412.svg',
      cat: '/images/symbols/1f431.svg',
      dog: '/images/rewards/fluent-3d/dog_face_3d.png',
      elephant: '/images/symbols/1f418.svg'
    };
    const randomAvatar = ANIMAL_AVATARS[Math.floor(Math.random() * ANIMAL_AVATARS.length)];
    const avatarKey = row.avatar || randomAvatar;
    const avatarUrl = row.avatarUrl || ANIMAL_AVATAR_SYMBOLS[avatarKey] || '/images/symbols/1f981.svg';
    const child = new User({ role: 'CHILD', name, username: login, dob, pin: rawPin, password: rawPin,
      contact, parentContact: contact, ageGroup: age._id, ageGroupCode: code, assignedClass: room?._id,
      avatar: avatarKey, avatarUrl, status: 'ACTIVE', importKey });
    await child.validate();
    prepared.push({ child, rawPin });
  }
  const createdIds = [];
  try {
    for (const { child } of prepared) {
      await child.save();
      createdIds.push(child._id);
    }
    if (room && createdIds.length) await ClassRoom.updateOne({ _id: room._id }, { $addToSet: { students: { $each: createdIds } } });
  } catch (error) {
    if (createdIds.length) {
      if (room) await ClassRoom.updateOne({ _id: room._id }, { $pull: { students: { $in: createdIds } } });
      await User.deleteMany({ _id: { $in: createdIds }, role: 'CHILD' });
    }
    throw error;
  }
  return { createdUsers: prepared.map(({ child }) => publicUser(child)),
    credentials: prepared.map(({ child, rawPin }) => ({ name: child.name, username: child.username, pin: rawPin })), skippedCount, errors: [] };
}
const phone = value => {
  const cleaned = String(value || '').trim().replace(/[\s.-]/g, '');
  if (!cleaned) return '';
  if (!/^(0|\+84)(3|5|7|8|9)\d{8}$/.test(cleaned)) {
    throw fail('Số điện thoại không hợp lệ (ví dụ: 0901234567 hoặc +84901234567).');
  }
  return cleaned;
};
const escapeRegex = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
module.exports = { escapeRegex, fail, validId, publicUser, pin, phone, username, audit, atomic, classroom, availableTeacher, syncTeacher, moveStudents, importStudents, parseDob };
