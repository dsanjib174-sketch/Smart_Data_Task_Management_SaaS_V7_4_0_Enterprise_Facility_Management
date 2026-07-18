function parseLevels(body, defaultAssigneeId = null) {
  const names = Array.isArray(body.levelName) ? body.levelName : (body.levelName ? [body.levelName] : []);
  const descriptions = Array.isArray(body.levelDescription) ? body.levelDescription : (body.levelDescription ? [body.levelDescription] : []);
  const criteria = Array.isArray(body.levelCriteria) ? body.levelCriteria : (body.levelCriteria ? [body.levelCriteria] : []);
  const hours = Array.isArray(body.levelSlaHours) ? body.levelSlaHours : (body.levelSlaHours ? [body.levelSlaHours] : []);
  const assignees = Array.isArray(body.levelAssignedToId) ? body.levelAssignedToId : (body.levelAssignedToId ? [body.levelAssignedToId] : []);
  const approval = Array.isArray(body.levelApprovalRequired) ? body.levelApprovalRequired : (body.levelApprovalRequired ? [body.levelApprovalRequired] : []);
  const evidence = Array.isArray(body.levelEvidenceRequired) ? body.levelEvidenceRequired : (body.levelEvidenceRequired ? [body.levelEvidenceRequired] : []);
  return names.map((name, i) => ({
    name: String(name || '').trim(),
    description: descriptions[i] ? String(descriptions[i]).trim() : null,
    completionCriteria: criteria[i] ? String(criteria[i]).trim() : null,
    sequence: i + 1,
    targetMinutes: hours[i] && Number(hours[i]) > 0 ? Math.round(Number(hours[i]) * 60) : null,
    assignedToId: assignees[i] || defaultAssigneeId || null,
    approvalRequired: String(approval[i] || '') === 'true',
    evidenceRequired: String(evidence[i] || '') === 'true'
  })).filter(x => x.name);
}

function levelActualMinutes(level) {
  if (!level.startedAt) return null;
  const end = level.completedAt || new Date();
  return Math.max(0, Math.round((new Date(end) - new Date(level.startedAt)) / 60000));
}

function withLevelMetrics(level) {
  const actualMinutes = levelActualMinutes(level);
  return { ...level, actualMinutes, isOverdue: Boolean(level.targetMinutes && actualMinutes !== null && actualMinutes > level.targetMinutes && level.status !== 'COMPLETED') };
}

module.exports = { parseLevels, levelActualMinutes, withLevelMetrics };
