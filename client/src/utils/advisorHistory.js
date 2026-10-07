const idOf = (value) => (value && typeof value === 'object' ? value.id ?? value._id : value);

const time = (value) => (value ? new Date(value).getTime() : 0);

export function normalizeAdvisorHistory(entries, advisors = []) {
  if (!Array.isArray(entries)) return [];
  const known = new Map(advisors.map((advisor) => [String(advisor.id), advisor]));
  return entries
    .map((entry, index) => {
      const raw = entry?.advisor;
      const id = idOf(raw);
      const match = id ? known.get(String(id)) : null;
      const details = raw && typeof raw === 'object' ? raw : {};
      return {
        key: `${id ?? 'advisor'}-${entry?.assignedAt ?? index}`,
        fullName: details.fullName || match?.fullName || 'Unknown advisor',
        gucEmail: details.gucEmail || match?.gucEmail || '',
        assignedAt: entry?.assignedAt || null,
        unassignedAt: entry?.unassignedAt || null
      };
    })
    .sort((a, b) => {
      if (!a.unassignedAt !== !b.unassignedAt) return a.unassignedAt ? 1 : -1;
      return time(b.assignedAt) - time(a.assignedAt);
    });
}