// Keep this rule aligned with scopeTechnicalTickets in Code.gs.
export function scopeTechnicalTickets(user, tickets) {
  if (!user) return [];
  if (user.role === 'Admin') return tickets;
  const normalized = value => String(value || '').trim().toLowerCase();
  const matchesName = value => Boolean(normalized(user.fullName)) && normalized(value) === normalized(user.fullName);
  return tickets.filter(ticket => {
    if (ticket.raisedByUsername) return Boolean(normalized(user.username)) && normalized(ticket.raisedByUsername) === normalized(user.username);
    // Older sheet rows have names only. Never treat an assignee as the requester.
    return matchesName(ticket.raisedBy) || matchesName(ticket.requester);
  });
}
