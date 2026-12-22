// Only Admin can browse all records. These rules mirror Code.gs.
export function getSessionUser() {
  try {
    const raw = localStorage.getItem('make_system_session_v2') ||
      (typeof sessionStorage !== 'undefined' ? sessionStorage.getItem('make_system_session_v2') : null);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

export function scopeRecordsToUser(user, records, ownerNames) {
  if (!user) return [];
  if (user.role === 'Admin') return records;
  const name = String(user.fullName || '').trim().toLowerCase();
  if (!name) return [];
  return records.filter(record => ownerNames(record).some(value => String(value || '').trim().toLowerCase() === name));
}

export const scopeSystemRequests = (user, records) => scopeRecordsToUser(user, records,
  request => [request.requester || request.createdBy, request.assignedDeveloper]);

export const scopeRepairIssues = (user, issues) => scopeRecordsToUser(user, issues,
  issue => [issue.requester, issue.assessment?.assignedDeveloper]);
