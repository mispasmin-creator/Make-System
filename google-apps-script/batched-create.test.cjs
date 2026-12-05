const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = vm.createContext({ console });
vm.runInContext(fs.readFileSync(`${__dirname}/Code.gs`, 'utf8'), context);
const cells = Array(16).fill('untouched');
const formulas = Array(16).fill('');
formulas[8] = '=planned()'; formulas[10] = '=delay()';
let reads = 0;
const writes = [];
const sheet = { getRange(row, col, height = 1, width = 1) {
  assert.equal(row, 7); assert.equal(height, 1);
  return {
    getFormulas() { reads++; return [formulas.slice(col - 1, col - 1 + width)]; },
    setValues(values) { writes.push({ col, width }); values[0].forEach((v, i) => { cells[col - 1 + i] = v; }); }
  };
} };
const entries = [1, 2, 3, 4, 5, 6, 8, 12, 13].map(col => [col, 'field-' + col]);
context.writeNewRecordCells(sheet, 7, entries, { 9: true, 11: true }, false);
assert.equal(reads, 1);
assert.equal(writes.length, 3, 'Nine fields need only three contiguous writes');
assert.equal(cells[6], 'untouched'); assert.equal(cells[8], 'untouched'); assert.equal(cells[10], 'untouched');
formulas[3] = '=custom()'; writes.length = 0;
context.writeNewRecordCells(sheet, 7, entries, {}, false);
assert(!writes.some(w => w.col <= 4 && w.col + w.width > 4), 'An existing formula splits a batch');
writes.length = 0;
assert.throws(() => context.writeNewRecordCells(sheet, 7, entries, {}, true), /formula will not be overwritten/);
assert.equal(writes.length, 0, 'Technical-ticket formula checks finish before writing');
console.log('PASS: one formula read and three batch writes for nine fields; gaps and formulas stay protected.');

// Exercise the real ticket create path, including header mapping and escaped text.
const headers = Array.from(context.TECHNICAL_HELP_HEADERS);
const grid = Array.from({ length: 7 }, () => Array(headers.length).fill(''));
grid[5] = headers;
const ticketWrites = [];
const ticketSheet = {
  getLastRow: () => 6, getLastColumn: () => headers.length, getMaxRows: () => 100,
  getRange(row, col, height = 1, width = 1) { return {
    getValues: () => [grid[row - 1].slice(col - 1, col - 1 + width)],
    getFormulas: () => [Array(width).fill('')],
    setValues(values) { ticketWrites.push({ col, width }); values[0].forEach((v, i) => { grid[row - 1][col - 1 + i] = v; }); },
    setNumberFormat() {}
  }; }
};
context.getTechnicalHelpSheet = () => ticketSheet;
context.itResolverNames = () => ['Resolver One'];
context.LockService = { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) };
context.PropertiesService = { getScriptProperties: () => ({ setProperty() {} }) };
context.SpreadsheetApp = { flush() {} };
const ticket = context.handleCreateTechnicalTicket({ company: 'Test', category: 'Sheet/FMS', application: 'FMS', sheetPage: 'Orders', problem: '=unsafe()', correction: 'Fix formula', requester: 'Owner', attachments: [{ url: 'https://drive.test/file' }] });
const at = heading => grid[6][headers.indexOf(heading)];
assert.equal(ticket.ticketNo, 'TH - 001');
assert.equal(at('Ticket'), ticket.ticketNo);
assert.equal(at('Problem Summary'), "'=unsafe()");
assert.equal(at('Assigned To'), 'Resolver One');
assert.equal(at('Screenshots / PDF Attachments'), 'https://drive.test/file');
assert.equal(ticketWrites.length, 1, 'Ticket fields form one contiguous batch');
for (const heading of ['Planned', 'Actual', 'Delay', 'Resolved Remark']) assert.equal(at(heading), '');
console.log('PASS: Technical Help creation uses one batch, preserves formula columns, Drive links, assignee and text escaping.');
