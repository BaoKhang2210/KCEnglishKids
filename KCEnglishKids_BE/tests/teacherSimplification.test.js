const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../src/models');
const access = require('../src/services/teacherAccess');
const teacher = require('../src/controllers/teacherController');
const id = n => String(n).padStart(24, '0');
const query = value => ({ select() { return this; }, populate() { return this; }, sort() { return this; }, lean: async () => value, distinct: async () => value, then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); } });
const child = { _id: id(1), assignedClass: id(2), ageGroupCode: '3-4' };
const room = { _id: id(2), teacher: id(3), ageGroupCode: '3-4', status: 'ACTIVE', students: [id(1)], completedLessons: [id(4)] };
async function invoke(handler, body = {}) {
  let error, data, status = 200;
  const res = { status(code) { status = code; return this; }, json(value) { data = value; } };
  await handler({ user: { _id: id(3), role: 'TEACHER' }, body, params: {}, query: {} }, res, value => { error = value; });
  return { error, data, status };
}

test('schedule omits stale assignments after a class changes teacher and inactive classrooms', async t => {
  t.mock.method(access, 'classroomIds', async () => [room._id]);
  t.mock.method(M.Schedule, 'find', filter => { assert.equal(filter.teacher, id(3)); return query([
    { _id: id(20), classroom: room },
    { _id: id(21), classroom: { ...room, teacher: id(99) } },
    { _id: id(22), classroom: { ...room, status: 'COMPLETED' } },
    { _id: id(23), classroom: null },
  ]); });
  const result = await invoke(teacher.getMySchedule);
  assert.equal(result.error, undefined); assert.deepEqual(result.data.data.map(row => row._id), [id(20)]);
});

test('two-way chat and duplicate approval routes are gone; reporting stays available', () => {
  const teacherRoutes = require('../src/routes/teacherRoutes').stack.filter(row => row.route).map(row => row.route);
  const childRoutes = require('../src/routes/childrenRoutes').stack.filter(row => row.route).map(row => row.route);
  assert.equal([...teacherRoutes, ...childRoutes].some(row => /parent-notifications.*reply/.test(row.path)), false);
  assert.equal(teacherRoutes.some(row => /home-practice/.test(row.path)), false);
  assert.ok(teacherRoutes.some(row => row.path === '/parent-notifications/bulk' && row.methods.post));
  assert.ok(childRoutes.some(row => /parent-notifications.*read/.test(row.path)));
});
