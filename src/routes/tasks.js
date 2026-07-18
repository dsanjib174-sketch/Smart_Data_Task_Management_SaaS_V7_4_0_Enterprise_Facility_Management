const express = require('express');
const prisma = require('../config/prisma');
const { requireAuth } = require('../middleware/auth');
const { parseLevels, withLevelMetrics } = require('../utils/taskLevels');
const router = express.Router();
router.use(requireAuth);

function isSmartData(user) { return user.role?.scope === 'SMART_DATA'; }
function roleName(user) { return user.role?.name || ''; }
async function reporteeIds(tenantId, managerId) {
  const rows = await prisma.user.findMany({ where: { tenantId, status: 'ACTIVE' }, select: { id: true, reportingManagerId: true } });
  const ids = new Set([managerId]); let changed = true;
  while (changed) { changed = false; rows.forEach(r => { if (r.reportingManagerId && ids.has(r.reportingManagerId) && !ids.has(r.id)) { ids.add(r.id); changed = true; } }); }
  return [...ids];
}
async function canAccessTask(user, task) {
  if (isSmartData(user)) return true;
  if (task.tenantId !== user.tenantId) return false;
  if (roleName(user) === 'CLIENT_ADMIN') return true;
  if (roleName(user) === 'MANAGER') { const ids = await reporteeIds(user.tenantId, user.id); return ids.includes(task.assignedToId) || task.createdById === user.id; }
  return task.assignedToId === user.id || task.createdById === user.id;
}

router.get('/', async (req, res) => {
  const allAccess = isSmartData(req.user); const selectedTenantId = allAccess ? (req.query.tenantId || '') : req.user.tenantId;
  let where; let visibleIds = [];
  if (allAccess) where = selectedTenantId ? { tenantId: selectedTenantId } : {};
  else if (roleName(req.user) === 'CLIENT_ADMIN') where = { tenantId: req.user.tenantId };
  else if (roleName(req.user) === 'MANAGER') { visibleIds = await reporteeIds(req.user.tenantId, req.user.id); where = { tenantId: req.user.tenantId, OR: [{ assignedToId: { in: visibleIds } }, { createdById: req.user.id }] }; }
  else where = { tenantId: req.user.tenantId, OR: [{ assignedToId: req.user.id }, { createdById: req.user.id }] };
  let userWhere = selectedTenantId ? { tenantId: selectedTenantId, status: 'ACTIVE' } : { id: '__NONE__' };
  if (!allAccess && roleName(req.user) === 'MANAGER') userWhere = { tenantId: req.user.tenantId, id: { in: visibleIds }, status: 'ACTIVE' };
  if (!allAccess && roleName(req.user) === 'EMPLOYEE') userWhere = { id: req.user.id };
  const [tasks, tenants, users, locations] = await Promise.all([
    prisma.task.findMany({ where, include: { tenant: true, assignedTo: true, createdBy: true, location: true, levels: { orderBy: { sequence: 'asc' } } }, orderBy: { createdAt: 'desc' } }),
    allAccess ? prisma.tenant.findMany({ orderBy: { companyName: 'asc' } }) : [],
    prisma.user.findMany({ where: userWhere, orderBy: { name: 'asc' } }),
    selectedTenantId ? prisma.location.findMany({ where: { tenantId: selectedTenantId }, orderBy: [{ floorName: 'asc' }, { locationName: 'asc' }] }) : []
  ]);
  res.render('tasks/index', { title: 'Task Kanban', tasks, tenants, users, locations, selectedTenantId, allAccess, canCreate: true });
});

router.post('/create', async (req, res) => {
  const allAccess = isSmartData(req.user); const tenantId = allAccess ? req.body.tenantId : req.user.tenantId;
  if (!tenantId) return res.status(400).send('Please select client before creating task.');
  let assignedToId = req.body.assignedToId || req.user.id;
  if (!allAccess) {
    const target = await prisma.user.findFirst({ where: { id: assignedToId, tenantId } }); if (!target) return res.status(403).send('Invalid assignee.');
    if (roleName(req.user) === 'EMPLOYEE' && assignedToId !== req.user.id) return res.status(403).send('Employees can assign tasks only to themselves.');
    if (roleName(req.user) === 'MANAGER') { const ids = await reporteeIds(tenantId, req.user.id); if (!ids.includes(assignedToId)) return res.status(403).send('Manager can assign only to own reportees.'); }
  }
  const levels = parseLevels(req.body, assignedToId);
  const task = await prisma.task.create({ data: { tenantId, title: req.body.title, description: req.body.description || null, priority: req.body.priority || 'MEDIUM', status: levels.length ? 'ASSIGNED' : (req.body.status || 'OPEN'), dueDate: req.body.dueDate ? new Date(req.body.dueDate) : null, locationId: req.body.locationId || null, assignedToId, createdById: req.user.id, levels: levels.length ? { create: levels } : undefined } });
  res.redirect(`/tasks/${task.id}`);
});

router.get('/:id', async (req, res) => {
  const task = await prisma.task.findUnique({ where: { id: req.params.id }, include: { tenant: true, location: true, createdBy: true, assignedTo: true, levels: { include: { assignedTo: true, completedBy: true, activities: { include: { user: true }, orderBy: { createdAt: 'desc' } }, approvals: { include: { requestedBy: true, decidedBy: true }, orderBy: { requestedAt: 'desc' } } }, orderBy: { sequence: 'asc' } } } });
  if (!task) return res.status(404).send('Task not found'); if (!(await canAccessTask(req.user, task))) return res.status(403).send('Access denied');
  const users = await prisma.user.findMany({ where: { tenantId: task.tenantId, status: 'ACTIVE' }, orderBy: { name: 'asc' } });
  const levels = task.levels.map(withLevelMetrics); const completed = levels.filter(l => l.status === 'COMPLETED' || l.status === 'SKIPPED').length;
  res.render('tasks/detail', { title: task.title, task: { ...task, levels }, users, completed, progress: levels.length ? Math.round(completed * 100 / levels.length) : 0, isSmartData: isSmartData(req.user), roleName: roleName(req.user) });
});

router.post('/:id/levels/add', async (req, res) => {
  const task = await prisma.task.findUnique({ where: { id: req.params.id } }); if (!task || !(await canAccessTask(req.user, task))) return res.status(403).send('Access denied');
  const count = await prisma.taskLevel.count({ where: { taskId: task.id } });
  await prisma.taskLevel.create({ data: { taskId: task.id, name: req.body.name, description: req.body.description || null, completionCriteria: req.body.completionCriteria || null, sequence: count + 1, targetMinutes: req.body.slaHours ? Math.round(Number(req.body.slaHours) * 60) : null, assignedToId: req.body.assignedToId || task.assignedToId, approvalRequired: req.body.approvalRequired === 'on', evidenceRequired: req.body.evidenceRequired === 'on' } });
  res.redirect(`/tasks/${task.id}`);
});

router.post('/:id/levels/:levelId/start', async (req, res) => {
  const level = await prisma.taskLevel.findUnique({ where: { id: req.params.levelId }, include: { task: true } }); if (!level || level.taskId !== req.params.id || !(await canAccessTask(req.user, level.task))) return res.status(403).send('Access denied');
  const previous = await prisma.taskLevel.findFirst({ where: { taskId: level.taskId, sequence: { lt: level.sequence }, status: { notIn: ['COMPLETED','SKIPPED'] } } }); if (previous) return res.status(400).send('Complete the previous level first.');
  await prisma.$transaction([prisma.taskLevel.update({ where: { id: level.id }, data: { status: 'IN_PROGRESS', startedAt: level.startedAt || new Date() } }), prisma.task.update({ where: { id: level.taskId }, data: { status: 'IN_PROGRESS' } })]); res.redirect(`/tasks/${level.taskId}`);
});

router.post('/:id/levels/:levelId/activity', async (req, res) => {
  const level = await prisma.taskLevel.findUnique({ where: { id: req.params.levelId }, include: { task: true } }); if (!level || !(await canAccessTask(req.user, level.task))) return res.status(403).send('Access denied');
  await prisma.taskLevelActivity.create({ data: { taskLevelId: level.id, userId: req.user.id, type: req.body.type || 'NOTE', note: req.body.note || null, reference: req.body.reference || null, evidenceUrl: req.body.evidenceUrl || null } }); res.redirect(`/tasks/${level.taskId}`);
});

router.post('/:id/levels/:levelId/complete', async (req, res) => {
  const level = await prisma.taskLevel.findUnique({ where: { id: req.params.levelId }, include: { task: true, activities: true } }); if (!level || !(await canAccessTask(req.user, level.task))) return res.status(403).send('Access denied');
  if (level.evidenceRequired && !level.activities.some(a => a.evidenceUrl || a.reference)) return res.status(400).send('Evidence/reference is required before completion.');
  if (level.approvalRequired) { await prisma.$transaction([prisma.taskLevel.update({ where: { id: level.id }, data: { status: 'WAITING_APPROVAL', startedAt: level.startedAt || new Date() } }), prisma.taskLevelApproval.create({ data: { taskLevelId: level.id, requestedById: req.user.id } }), prisma.task.update({ where: { id: level.taskId }, data: { status: 'WAITING_APPROVAL' } })]); }
  else { const completedAt = new Date(); const actual = level.startedAt ? Math.round((completedAt - level.startedAt)/60000) : 0; await prisma.taskLevel.update({ where: { id: level.id }, data: { status: 'COMPLETED', startedAt: level.startedAt || completedAt, completedAt, completedById: req.user.id, slaBreached: Boolean(level.targetMinutes && actual > level.targetMinutes) } }); await syncTask(level.taskId); }
  res.redirect(`/tasks/${level.taskId}`);
});

router.post('/:id/levels/:levelId/decision', async (req, res) => {
  const level = await prisma.taskLevel.findUnique({ where: { id: req.params.levelId }, include: { task: true } }); if (!level || !(await canAccessTask(req.user, level.task))) return res.status(403).send('Access denied');
  if (!isSmartData(req.user) && !['CLIENT_ADMIN','MANAGER'].includes(roleName(req.user))) return res.status(403).send('Approval permission required.');
  const approval = await prisma.taskLevelApproval.findFirst({ where: { taskLevelId: level.id, status: 'PENDING' }, orderBy: { requestedAt: 'desc' } }); if (!approval) return res.status(400).send('No pending approval.');
  const approved = req.body.decision === 'APPROVED'; const now = new Date(); const actual = level.startedAt ? Math.round((now - level.startedAt)/60000) : 0;
  await prisma.$transaction([prisma.taskLevelApproval.update({ where: { id: approval.id }, data: { status: approved ? 'APPROVED' : 'REJECTED', decidedById: req.user.id, decidedAt: now, remarks: req.body.remarks || null } }), prisma.taskLevel.update({ where: { id: level.id }, data: approved ? { status: 'COMPLETED', completedAt: now, completedById: approval.requestedById, slaBreached: Boolean(level.targetMinutes && actual > level.targetMinutes) } : { status: 'REJECTED' } })]); await syncTask(level.taskId); res.redirect(`/tasks/${level.taskId}`);
});

router.post('/:id/levels/:levelId/skip', async (req, res) => { const level = await prisma.taskLevel.findUnique({ where: { id: req.params.levelId }, include: { task: true } }); if (!level || !(await canAccessTask(req.user, level.task))) return res.status(403).send('Access denied'); if (!isSmartData(req.user) && !['CLIENT_ADMIN','MANAGER'].includes(roleName(req.user))) return res.status(403).send('Permission required'); await prisma.taskLevel.update({ where: { id: level.id }, data: { status: 'SKIPPED', completedAt: new Date(), completedById: req.user.id } }); await syncTask(level.taskId); res.redirect(`/tasks/${level.taskId}`); });

router.post('/:id/status', async (req, res) => { const task = await prisma.task.findUnique({ where: { id: req.params.id } }); if (!task || !(await canAccessTask(req.user, task))) return res.status(403).send('Access denied'); await prisma.task.update({ where: { id: task.id }, data: { status: req.body.status } }); res.redirect(`/tasks${isSmartData(req.user) ? `?tenantId=${task.tenantId}` : ''}`); });

async function syncTask(taskId) { const levels = await prisma.taskLevel.findMany({ where: { taskId } }); if (!levels.length) return; const done = levels.every(l => ['COMPLETED','SKIPPED'].includes(l.status)); const waiting = levels.some(l => l.status === 'WAITING_APPROVAL'); await prisma.task.update({ where: { id: taskId }, data: { status: done ? 'COMPLETED' : waiting ? 'WAITING_APPROVAL' : 'IN_PROGRESS' } }); }
module.exports = router;
