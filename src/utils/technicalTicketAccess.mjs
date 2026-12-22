// Keep this rule aligned with scopeTechnicalTickets in Code.gs.
export function scopeTechnicalTickets(user, tickets) {
  if (!user) return [];
  if (user.role === 'Admin') return tickets;
  const normalized = value => String(value || '').trim().toLowerCase();
  const matchesName = value => Boolean(normalized(user.fullName)) && normalized(value) === normalized(user.fullName);
  return tickets.filter(ticket => {
    // A creator may raise tickets for other people. Those requesters' records
    // must not appear in the creator's personal list or requester dropdown.
    if (!matchesName(ticket.onBehalfOf || ticket.requester)) return false;
    if (ticket.raisedByUsername) return Boolean(normalized(user.username)) && normalized(ticket.raisedByUsername) === normalized(user.username);
    return true;
  });
}
