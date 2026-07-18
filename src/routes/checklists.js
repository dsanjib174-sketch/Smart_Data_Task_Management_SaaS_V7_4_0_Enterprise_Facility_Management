const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const prisma = require('../config/prisma');
const { requireAuth } = require('../middleware/auth');
const router = express.Router();
router.use(requireAuth);

const isSmartData = req => req.user?.role?.scope === 'SMART_DATA';
const canAdmin = req => isSmartData(req) || ['CLIENT_ADMIN','CLIENT_MANAGER','MANAGER','DEPARTMENT_HEAD','SUPERVISOR'].includes(req.user?.role?.name || '');
const scopeWhere = req => isSmartData(req) ? {} : { tenantId: req.user.tenantId };
const list = value => Array.isArray(value) ? value : [value];
const cleanJsonList = value => String(value || '').split(',').map(v => v.trim()).filter(Boolean);

function parseItems(body) {
  const names = list(body.itemName);
  const get = key => list(body[key]);
  const imageRequired = new Set(list(body.imageRequired || []).map(String));
  const remarksRequired = new Set(list(body.remarksRequired || []).map(String));
  const approvalRequired = new Set(list(body.approvalRequired || []).map(String));
  return names.map((name, i) => {
    const frequencyType = String(get('frequencyType')[i] || 'EXACT_TIMES');
    return {
      itemName: String(name || '').trim(),
      description: String(get('itemDescription')[i] || '').trim() || null,
      areaName: String(get('areaName')[i] || '').trim() || null,
      sequence: i + 1,
      activityType: String(get('activityType')[i] || 'CHECKLIST'),
      frequencyType,
      timelineType: frequencyType === 'TIMES_IN_WINDOW' ? 'TIME_WINDOW' : 'EXACT_TIME',
      timeSlots: cleanJsonList(get('timeSlots')[i]),
      windowStart: String(get('windowStart')[i] || '').trim() || null,
      windowEnd: String(get('windowEnd')[i] || '').trim() || null,
      requiredCount: Math.max(1, Number(get('requiredCount')[i] || 1)),
      periodAnchorDay: get('periodAnchorDay')[i] ? Math.min(31, Math.max(1, Number(get('periodAnchorDay')[i]))) : null,
      minimumGapDays: get('minimumGapDays')[i] ? Math.max(0, Number(get('minimumGapDays')[i])) : null,
      intervalDays: get('intervalDays')[i] ? Math.max(1, Number(get('intervalDays')[i])) : null,
      customDates: cleanJsonList(get('customDates')[i]),
      slaMinutes: Math.max(1, Number(get('slaMinutes')[i] || 30)),
      imageRequired: imageRequired.has(String(i)),
      remarksRequired: remarksRequired.has(String(i)),
      approvalRequired: approvalRequired.has(String(i))
    };
  }).filter(x => x.itemName);
}

function saveDataImage(dataUrl) {
  if (!dataUrl) return null;
  const m = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,(.+)$/);
  if (!m) throw new Error('Invalid live image format');
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const dir = path.join(__dirname, '..', '..', 'public', 'uploads', 'checklists');
  fs.mkdirSync(dir, { recursive: true });
  const name = `${Date.now()}-${crypto.randomUUID()}.${ext}`;
  fs.writeFileSync(path.join(dir, name), Buffer.from(m[2], 'base64'));
  return `/public/uploads/checklists/${name}`;
}

function atTime(date, hhmm, fallback = '09:00') {
  const [h, m] = String(hhmm || fallback).split(':').map(Number);
  const out = new Date(date); out.setHours(Number.isFinite(h) ? h : 9, Number.isFinite(m) ? m : 0, 0, 0); return out;
}
function addDays(date, days) { const d = new Date(date); d.setDate(d.getDate() + days); return d; }
function endOfMonth(date) { return new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999); }
function startOfWeek(date) { const d = new Date(date); const day = (d.getDay() + 6) % 7; d.setDate(d.getDate() - day); d.setHours(0,0,0,0); return d; }

function evenlySpacedWindows(start, end, count) {
  const rows = []; const span = end.getTime() - start.getTime();
  for (let i = 0; i < count; i++) {
    const a = new Date(start.getTime() + span * i / count);
    const b = new Date(start.getTime() + span * (i + 1) / count);
    rows.push([a, b]);
  }
  return rows;
}

function buildOccurrences(item, selectedDate) {
  const rows = [];
  const push = (start, due) => rows.push({ scheduledFor: start, dueAt: due || new Date(start.getTime() + Number(item.slaMinutes || 30) * 60000) });
  const type = item.frequencyType || 'EXACT_TIMES';
  if (type === 'EXACT_TIMES') {
    const slots = Array.isArray(item.timeSlots) && item.timeSlots.length ? item.timeSlots : [item.windowStart || '09:00'];
    slots.forEach(slot => { const s = atTime(selectedDate, slot); push(s); });
  } else if (type === 'TIMES_IN_WINDOW' || type === 'DAILY') {
    const start = atTime(selectedDate, item.windowStart || '09:00');
    const end = atTime(selectedDate, item.windowEnd || '18:00');
    evenlySpacedWindows(start, end, Math.max(1, item.requiredCount || 1)).forEach(([s,e]) => push(s,e));
  } else if (type === 'TIMES_PER_WEEK' || type === 'WEEKLY') {
    const start = startOfWeek(selectedDate); const count = type === 'WEEKLY' ? 1 : Math.max(1, item.requiredCount || 1);
    const end = addDays(start, 7); evenlySpacedWindows(start, end, count).forEach(([a,b]) => push(atTime(a,item.windowStart||'09:00'), atTime(b,item.windowEnd||'18:00')));
  } else if (type === 'TIMES_PER_MONTH') {
    const start = new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1);
    const end = new Date(selectedDate.getFullYear(), selectedDate.getMonth()+1, 1);
    evenlySpacedWindows(start, end, Math.max(1,item.requiredCount||1)).forEach(([a,b]) => push(atTime(a,item.windowStart||'09:00'), atTime(addDays(b,-1),item.windowEnd||'18:00')));
  } else if (type === 'MONTHLY') {
    const day = Math.min(item.periodAnchorDay || 1, endOfMonth(selectedDate).getDate());
    const s = atTime(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), day), item.windowStart || '09:00'); push(s, atTime(s,item.windowEnd||'18:00'));
  } else if (type === 'FORTNIGHTLY') {
    [1,16].forEach(day => { const s=atTime(new Date(selectedDate.getFullYear(),selectedDate.getMonth(),day),item.windowStart||'09:00'); push(s,atTime(addDays(s,13),item.windowEnd||'18:00')); });
  } else if (type === 'QUARTERLY' || type === 'YEARLY') {
    const s = atTime(selectedDate,item.windowStart||'09:00'); push(s,atTime(s,item.windowEnd||'18:00'));
  } else if (type === 'CUSTOM_INTERVAL_DAYS') {
    const s = atTime(selectedDate,item.windowStart||'09:00'); push(s,atTime(addDays(s,Math.max(1,item.intervalDays||1)-1),item.windowEnd||'18:00'));
  } else if (type === 'CUSTOM_DATES') {
    (Array.isArray(item.customDates) ? item.customDates : []).forEach(v => { const d = new Date(`${v}T00:00:00`); if(!Number.isNaN(d.getTime())) { const s=atTime(d,item.windowStart||'09:00'); push(s,atTime(s,item.windowEnd||'18:00')); } });
  }
  return rows;
}

router.get('/', async (req, res) => {
  const where = scopeWhere(req);
  const templates = await prisma.checklistTemplate.findMany({ where, include: { items: { orderBy: { sequence: 'asc' } }, tenant: true, createdBy: true }, orderBy: { createdAt: 'desc' } });
  const executions = await prisma.checklistExecution.findMany({ where, include: { template: true, item: true, assignedTo: true, submittedBy: true, reviewedBy: true }, orderBy: [{ scheduledFor: 'desc' }, { createdAt: 'desc' }], take: 500 });
  const tenants = isSmartData(req) ? await prisma.tenant.findMany({ orderBy: { companyName: 'asc' } }) : [];
  const users = await prisma.user.findMany({ where: isSmartData(req) ? { status: 'ACTIVE' } : { tenantId: req.user.tenantId, status: 'ACTIVE' }, include: { tenant: true, role: true }, orderBy: { name: 'asc' } });
  const counts = executions.reduce((a, x) => { a[x.status] = (a[x.status] || 0) + 1; return a; }, {});
  res.render('checklists/index', { title: 'Advanced Checklists & Inspections', templates, executions, tenants, users, counts, currentUser: req.user, smartData: isSmartData(req), adminAccess: canAdmin(req) });
});

router.post('/templates', async (req, res) => {
  if (!canAdmin(req)) return res.status(403).send('Access denied');
  const scope = isSmartData(req) ? (req.body.scope || 'SMART_DATA') : 'CLIENT';
  const tenantId = scope === 'CLIENT' ? (isSmartData(req) ? req.body.tenantId : req.user.tenantId) : null;
  if (scope === 'CLIENT' && !tenantId) return res.status(400).send('Client is required.');
  const items = parseItems(req.body); if (!items.length) return res.status(400).send('At least one item is required.');
  await prisma.checklistTemplate.create({ data: { scope, tenantId, name: req.body.name, category: req.body.category || null, description: req.body.description || null, locationName: req.body.locationName || null, floorName: req.body.floorName || null, genderArea: req.body.genderArea || null, activeDays: req.body.activeDays || 'MON,TUE,WED,THU,FRI,SAT,SUN', validFrom: req.body.validFrom ? new Date(req.body.validFrom) : null, validTo: req.body.validTo ? new Date(req.body.validTo) : null, createdById: req.user.id, locationId: req.body.locationId || null, items: { create: items } } });
  res.redirect('/checklists');
});

router.post('/templates/:id/generate', async (req, res) => {
  if (!canAdmin(req)) return res.status(403).send('Access denied');
  const template = await prisma.checklistTemplate.findUnique({ where: { id: req.params.id }, include: { items: true } });
  if (!template || (!isSmartData(req) && template.tenantId !== req.user.tenantId)) return res.status(403).send('Access denied');
  const date = req.body.date ? new Date(`${req.body.date}T00:00:00`) : new Date(); const assignedToId = req.body.assignedToId || null; const rows = [];
  for (const item of template.items) for (const occurrence of buildOccurrences(item,date)) rows.push({ id: crypto.randomUUID(), templateId: template.id, itemId: item.id, tenantId: template.tenantId, ...occurrence, assignedToId, updatedAt: new Date() });
  if (rows.length) await prisma.checklistExecution.createMany({ data: rows, skipDuplicates: true });
  res.redirect('/checklists');
});

router.post('/executions/:id/start', async (req, res) => {
  const row = await prisma.checklistExecution.findUnique({ where: { id: req.params.id } });
  if (!row || (!isSmartData(req) && row.tenantId !== req.user.tenantId)) return res.status(403).send('Access denied');
  await prisma.checklistExecution.update({ where: { id: row.id }, data: { status: 'IN_PROGRESS', startedAt: row.startedAt || new Date() } }); res.redirect('/checklists');
});

router.post('/executions/:id/submit', async (req, res) => {
  const row = await prisma.checklistExecution.findUnique({ where: { id: req.params.id }, include: { item: true } });
  if (!row || (!isSmartData(req) && row.tenantId !== req.user.tenantId)) return res.status(403).send('Access denied');
  if (!row.startedAt) return res.status(400).send('Start the task before completing it.');
  if (row.item.imageRequired && !req.body.liveImageData) return res.status(400).send('Live image is mandatory.');
  if (row.item.remarksRequired && !String(req.body.remarks || '').trim()) return res.status(400).send('Remarks are mandatory.');
  let liveImageUrl = null; try { liveImageUrl = saveDataImage(req.body.liveImageData); } catch (e) { return res.status(400).send(e.message); }
  const now = new Date(); const late = row.dueAt ? now > row.dueAt : false; const status = row.item.approvalRequired ? 'SUBMITTED' : (late ? 'COMPLETED_LATE' : 'APPROVED');
  await prisma.checklistExecution.update({ where: { id: row.id }, data: { status, submittedById: req.user.id, endedAt: now, durationMinutes: Math.max(0,Math.round((now-row.startedAt)/60000)), submittedAt: now, liveImageUrl, remarks: req.body.remarks || null, latitude: req.body.latitude || null, longitude: req.body.longitude || null, slaBreached: late, reviewedAt: ['APPROVED','COMPLETED_LATE'].includes(status) ? now : null, reviewedById: ['APPROVED','COMPLETED_LATE'].includes(status) ? req.user.id : null } });
  res.redirect('/checklists');
});

router.post('/executions/:id/not-done', async (req, res) => {
  const row = await prisma.checklistExecution.findUnique({ where: { id: req.params.id }, include: { item: true } });
  if (!row || (!isSmartData(req) && row.tenantId !== req.user.tenantId)) return res.status(403).send('Access denied');
  const reason = String(req.body.notDoneReason || '').trim(); if (!reason) return res.status(400).send('Not-done reason is mandatory.');
  if (reason === 'Other' && !String(req.body.notDoneDetails || '').trim()) return res.status(400).send('Details are mandatory for Other reason.');
  const now = new Date(); await prisma.checklistExecution.update({ where: { id: row.id }, data: { status: row.item.approvalRequired ? 'REASON_PENDING_APPROVAL' : 'NOT_DONE', endedAt: now, durationMinutes: row.startedAt ? Math.max(0,Math.round((now-row.startedAt)/60000)) : null, submittedById: req.user.id, submittedAt: now, notDoneReason: reason, notDoneDetails: req.body.notDoneDetails || null, rescheduledFor: req.body.rescheduledFor ? new Date(req.body.rescheduledFor) : null, remarks: req.body.remarks || null } });
  res.redirect('/checklists');
});

router.post('/executions/:id/review', async (req, res) => {
  if (!canAdmin(req)) return res.status(403).send('Access denied');
  const row = await prisma.checklistExecution.findUnique({ where: { id: req.params.id } });
  if (!row || (!isSmartData(req) && row.tenantId !== req.user.tenantId)) return res.status(403).send('Access denied');
  let status;
  if (req.body.action === 'approve') status = row.slaBreached ? 'COMPLETED_LATE' : 'APPROVED';
  else if (req.body.action === 'accept_reason') status = row.rescheduledFor ? 'RESCHEDULED' : 'NOT_DONE';
  else status = 'REJECTED';
  await prisma.checklistExecution.update({ where: { id: row.id }, data: { status, reviewedById: req.user.id, reviewedAt: new Date(), reviewRemarks: req.body.reviewRemarks || null } }); res.redirect('/checklists');
});

router.post('/executions/:id/reopen', async (req, res) => {
  if (!canAdmin(req)) return res.status(403).send('Access denied');
  const row = await prisma.checklistExecution.findUnique({ where: { id: req.params.id } });
  if (!row || (!isSmartData(req) && row.tenantId !== req.user.tenantId)) return res.status(403).send('Access denied');
  await prisma.checklistExecution.update({ where: { id: row.id }, data: { status: 'REOPENED', reviewRemarks: req.body.reviewRemarks || 'Reopened for corrective action', reviewedById: req.user.id, reviewedAt: new Date() } }); res.redirect('/checklists');
});

module.exports = router;
