import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scopeSystemRequests, scopeRepairIssues } from './recordAccess.mjs';

const backend = vm.createContext({});
vm.runInContext(fs.readFileSync(new URL('../../google-apps-script/Code.gs', import.meta.url), 'utf8'), backend);
const requests = [
  { id: 'own', requester: 'Satyam Singh', assignedDeveloper: 'Other Developer' },
  { id: 'assigned', requester: 'Nitin Verma', assignedDeveloper: 'Satyam Singh' },
  { id: 'other', requester: 'Nitin Verma', assignedDeveloper: 'Other Developer' },
  { id: 'behalf', requester: 'Nitin Verma', createdBy: 'Satyam Singh' },
  { id: 'legacy', createdBy: 'Satyam Singh' },
  { id: 'prefix', requester: 'Satyam Singh (Another account)' },
];
const issues = requests.map(request => ({ ...request, assessment: { assignedDeveloper: request.assignedDeveloper } }));
for (const role of ['User', 'EA', 'DME']) {
  const user = { role, fullName: 'Satyam Singh' };
  assert.deepEqual(scopeSystemRequests(user, requests).map(r => r.id), ['own', 'assigned', 'legacy']);
  assert.deepEqual(scopeRepairIssues(user, issues).map(r => r.id), ['own', 'assigned']);
  assert.deepEqual(Array.from(backend.scopeToUser(user, requests, backend.requestOwnerNames), r => r.id), ['own', 'assigned', 'legacy']);
  assert.deepEqual(Array.from(backend.scopeToUser(user, issues, backend.repairOwnerNames), r => r.id), ['own', 'assigned']);
  backend.authorizeAppAction = () => user;
  backend.fetchAllRequests = () => requests;
  backend.fetchRepairIssues = () => issues;
  backend.fetchMasterOptions = () => ({});
  backend.getSyncVersion = () => '1';
  backend.jsonResponse = result => result;
  assert.equal(backend.doGet({ parameter: { action: 'getRequests' } }).requests.length, 3);
  assert.equal(backend.doGet({ parameter: { action: 'checkSync', version: '0' } }).requests.length, 3);
  assert.equal(backend.doGet({ parameter: { action: 'getRepairIssues' } }).issues.length, 2);
}
for (const [scope, records, ownerNames] of [[scopeSystemRequests, requests, backend.requestOwnerNames], [scopeRepairIssues, issues, backend.repairOwnerNames]]) {
  assert.equal(scope({ role: 'Admin' }, records).length, records.length);
  assert.equal(scope(null, records).length, 0);
  assert.equal(backend.scopeToUser(null, records, ownerNames).length, 0);
}
console.log('PASS: User/EA/DME receive only their own and assigned Make/Repair records; Admin sees all; list and sync endpoints match.');
