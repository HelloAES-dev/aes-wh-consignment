const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const servicePath = path.join(
  __dirname,
  '..',
  'backend',
  'WithdrawalDocumentService.js'
);
const serviceSource = fs.readFileSync(servicePath, 'utf8');

// Check the date rule independently of Sheets and the Apps Script runtime.
test('warranty ends five calendar years after withdrawal minus one day', () => {
  const calculate = vm.runInNewContext(
    `${serviceSource}\ncalculateWarrantyEndDate`,
    {}
  );

  assert.equal(calculate('2026-12-24'), '2031-12-23');
  assert.equal(calculate('2024-02-29'), '2029-02-28');
  assert.equal(calculate('2026-01-01'), '2030-12-31');
});
