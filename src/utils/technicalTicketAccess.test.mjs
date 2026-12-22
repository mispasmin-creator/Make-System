import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scopeTechnicalTickets } from './technicalTicketAccess.mjs';

const backend = vm.createContext({});
vm.runInContext(fs.readFileSync(new URL('../../google-apps-script/Code.gs', import.meta.url), 'utf8'), backend);
const tickets = [
  { ticketNo: 'own', requester: 'Satyam Singh', status: 'Resolved' },
  { ticketNo: 'other', requester: 'Nitin Verma', status: 'Resolved' },
  { ticketNo: 'assigned', requester: 'Nitin Verma', assignedTo: 'Satyam Singh' },
  { ticketNo: 'behalf', requester: 'Store Manager', raisedBy: 'Satyam Singh' },
  { ticketNo: 'stable', requester: 'Old Name', raisedByUsername: 'satyamsingh' },
  { ticketNo: 'same-name', requester: 'Satyam Singh', raisedByUsername: 'someoneelse' },
  { ticketNo: 'prefix', requester: 'Satyam Singh (Another account)' },
  { ticketNo: 'own-account', requester: 'Satyam Singh', raisedByUsername: 'satyamsingh' },
  { ticketNo: 'behalf-cached', requester: 'Satyam Singh', onBehalfOf: 'Nitin Verma', raisedByUsername: 'satyamsingh' },
  { ticketNo: 'legacy-behalf', requester: 'Store Ex. Bhanu Verma', raisedBy: 'Satyam Singh', status: 'Resolved' },
];
for (const scope of [scopeTechnicalTickets, backend.scopeTechnicalTickets]) {
  for (const role of ['User', 'EA', 'DME']) {
    const user = { username: 'satyamsingh', fullName: 'Satyam Singh', role };
    assert.deepEqual(Array.from(scope(user, tickets), t => t.ticketNo), ['own', 'own-account']);
  }
  assert.equal(scope({ role: 'Admin' }, tickets).length, tickets.length);
  assert.equal(scope(null, tickets).length, 0);
  assert.equal(scope({ role: 'User' }, tickets).length, 0);
}
const actor = { username: 'satyamsingh', fullName: 'Satyam Singh', role: 'User' };
backend.authorizeAppAction = () => actor;
backend.fetchTechnicalTickets = () => tickets;
backend.getSyncVersion = () => '1';
backend.bumpSyncVersion = () => '2';
backend.jsonResponse = result => result;
assert.deepEqual(Array.from(backend.doGet({ parameter: { action: 'getTechnicalTickets' } }).tickets, t => t.ticketNo), ['own', 'own-account']);
backend.handleCreateTechnicalTicket = data => data;
const created = backend.doPost({ postData: { contents: JSON.stringify({ action: 'createTechnicalTicket', data: { requester: 'Other', raisedBy: 'Other', raisedByUsername: 'other' } }) } });
assert.equal(created.ticket.requester, actor.fullName);
assert.equal(created.ticket.raisedByUsername, actor.username, 'Server takes ownership from the authenticated session');
console.log('PASS: frontend and backend restrict technical tickets to their owner; only Admin sees all.');
