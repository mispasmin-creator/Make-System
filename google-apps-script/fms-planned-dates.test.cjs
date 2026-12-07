const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = vm.createContext({ Date });
vm.runInContext(fs.readFileSync(`${__dirname}/Code.gs`, 'utf8'), context);

// Reordered headers ensure dates follow names rather than fixed positions.
const headers = ['Planned 4', 'Request No.', 'Planned 2', 'Actual 2', 'Status', 'Planned', 'Target Date', 'Planned 1'];
const dates = ['2026-12-10T09:30:00.000Z', '2026-12-09T09:30:00.000Z', '2026-12-07T09:30:00.000Z', '2026-12-08T09:30:00.000Z'];
const row = [new Date(dates[0]), 'SM-0001', new Date(dates[1]), '', 'Pending', new Date(dates[2]), '2026-12-31', new Date(dates[3])];
let writes = 0;
const sheet = {
  getLastColumn: () => headers.length,
  getLastRow: () => 7,
  getRange: (r, c, height = 1, width = 1) => ({
    getValues: () => [r === 6 ? headers : row].map(values => values.slice(c - 1, c - 1 + width)),
    setValue: () => { writes++; },
  }),
};
const mapping = context.findHeaderMapping(sheet);
const fields = ['plannedMisDate', 'plannedIntroduceDate', 'plannedAssignDate', 'plannedCreateDate'];
const plannedColumns = [mapping.colPlanned4, mapping.colPlanned2, mapping.colPlanned, mapping.colPlanned1];
const record = context.applySheetIntroductionWorkflow({}, row, mapping);
fields.forEach((field, i) => {
  assert.equal(record[field], dates[i], field);
  assert(mapping.protectedCols[plannedColumns[i]], 'Planned columns remain protected');
  context.safeSetCellValue(sheet, 7, plannedColumns[i], 'must not write', mapping);
});
assert.equal(writes, 0);
assert.equal(context.fmsLastMappedColumn(mapping), headers.length);

context.SpreadsheetApp = { getActiveSpreadsheet: () => ({ getSheetByName: () => sheet }) };
context.PropertiesService = { getScriptProperties: () => ({ getProperties: () => ({}), getProperty: () => null }) };
// Both refresh and save/readback must return identical stage dates.
const listed = context.fetchAllRequests()[0];
const loaded = context.loadRequestRecord('req-SM-0001', { sheetRowIndex: 7 }).record;
fields.forEach((field, i) => {
  assert.equal(listed[field], dates[i], `list: ${field}`);
  assert.equal(loaded[field], dates[i], `individual read: ${field}`);
});

// Clearing a formula result clears stale metadata without using Target Date.
row[0] = '';
context.applySheetIntroductionWorkflow(record, row, mapping);
assert.equal(record.plannedMisDate, '');

// Old layouts may lack introduction headers or planned columns entirely.
const legacy = context.applySheetIntroductionWorkflow({ plannedIntroduceDate: dates[1] }, row, { colPlanned: 6 });
assert.equal(legacy.plannedAssignDate, dates[2]);
assert.equal(legacy.plannedIntroduceDate, '');
assert.equal(legacy.plannedCreateDate, '');
console.log('PASS: stage planned dates follow headers, preserve timestamps, clear stale dates, and remain read-only.');
