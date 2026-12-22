import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { scopeTechnicalTickets } from '../utils/technicalTicketAccess.mjs';

let user = { username: 'satyam', fullName: 'Satyam', role: 'Admin', token: 'admin-session' };
const rows = [{ ticketNo: 'TH-1', requester: 'Satyam' }, { ticketNo: 'TH-2', requester: 'Other' }];
const stored = new Map([['make_system_technical_help_v1', JSON.stringify(rows)]]);
const responses = [];
const context = vm.createContext({
  localStorage: { getItem: key => stored.get(key), setItem: (key, value) => stored.set(key, value), removeItem: key => stored.delete(key) },
  window: { addEventListener() {}, removeEventListener() {} },
  authService: { getCurrentUser: () => user }, scopeTechnicalTickets,
  isGoogleSheetsConnected: () => true,
  sortNewestFirst: rows => rows,
  callGoogleAppsScript: () => new Promise(resolve => responses.push(resolve)),
});
const code = fs.readFileSync(new URL('./technicalHelpService.js', import.meta.url), 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/export /g, '');
vm.runInContext(code + '\nglobalThis.getCachedTechnicalTickets = getCachedTechnicalTickets; globalThis.saveLocal = saveLocal;', context);
assert.equal(context.getCachedTechnicalTickets().length, 2);
const oldRequest = context.listTechnicalTickets();
user = { ...user, role: 'User', token: 'user-session' };
assert.equal(context.getCachedTechnicalTickets().length, 1, 'Admin cache is filtered immediately');
context.clearTechnicalCache();
const currentRequest = context.listTechnicalTickets();
responses[0]({ tickets: rows });
await oldRequest;
assert.equal(context.getCachedTechnicalTickets().length, 0, 'Old response cannot restore the previous session cache');
responses[1]({ tickets: rows });
await currentRequest;
assert.equal(context.getCachedTechnicalTickets().length, 1, 'Unfiltered old deployment responses are filtered before caching');
let notified;
context.subscribeTechnicalTickets(rows => { notified = rows; });
context.saveLocal(rows);
assert.equal(notified.length, 1, 'Subscribers only receive allowed tickets');
user = null;
assert.equal(context.getCachedTechnicalTickets().length, 0);
console.log('PASS: cached tickets, subscribers and in-flight requests stay scoped to the current session.');
