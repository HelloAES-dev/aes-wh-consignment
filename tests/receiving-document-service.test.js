const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

// A Sheet-shaped fixture verifies the receipt gate and customer boundary.
function createReceiptService(rows) {
  const headers = [
    'abr_num',
    'customer_id',
    'product_code',
    'product_name_snapshot',
    'serial_num',
    'inventory_status',
    'received_at'
  ];
  const columns = Object.fromEntries(
    headers.map((header, index) => [header, index])
  );
  const sheet = {
    getLastRow: () => rows.length + 1,
    getRange: (rowNumber, unusedColumn, rowCount) => {
      const selectedRows = rows.slice(rowNumber - 2, rowNumber - 2 + rowCount);

      return {
        getValues: () => selectedRows,
        getDisplayValues: () => selectedRows.map((row) => row.map(String))
      };
    }
  };
  const context = {
    TIRE_SERIAL_PATTERN: /^[A-Z0-9]{10}$/,
    CONFIG: {
      CONSIGNMENT_SHEET_NAME: 'MAIN',
      CUSTOMER_CODE_HEADER: 'รหัสลูกค้า',
      CUSTOMER_NAME_HEADER: 'ชื่อลูกค้า'
    },
    Utilities: {
      formatDate: (date) => date.toISOString().slice(0, 10)
    },
    getSpreadsheet: () => ({}),
    getSheetStructure: () => ({ sheet, headers, columns }),
    findExactColumnMatches: (structure, header, value) => rows
      .map((row, index) => ({ row, rowNumber: index + 2 }))
      .filter((item) => item.row[columns[header]] === value)
      .map((item) => ({ getRow: () => item.rowNumber })),
    getCustomerMasterData: () => ({
      values: [
        ['รหัสลูกค้า', 'ชื่อลูกค้า', 'ที่อยู่'],
        ['CUSTOMER-A', 'Customer A', '123 Main Road']
      ],
      columns: {
        'รหัสลูกค้า': 0,
        'ชื่อลูกค้า': 1,
        'ที่อยู่': 2
      }
    })
  };
  const servicePath = path.join(
    __dirname,
    '..',
    'backend',
    'ReceivingDocumentService.js'
  );

  vm.runInNewContext(fs.readFileSync(servicePath, 'utf8'), context);
  return context.getReceivingConfirmation;
}

test('receipt remains unavailable until every active ABR tire was received', () => {
  const rows = [
    ['ABR12345678', 'CUSTOMER-A', '000123', 'Tire A', 'AB12345678',
      'RECEIVED', new Date('2026-12-24T03:00:00Z')],
    ['ABR12345678', 'CUSTOMER-A', '000123', 'Tire A', 'AB12345679',
      'READY_TO_SHIP', ''],
    ['ABR12345678', 'CUSTOMER-A', '000123', 'Tire A', 'AB12345670',
      'VOID', ''],
    ['OTHER-ABR', 'CUSTOMER-A', '000999', 'Other tire', 'CD12345678',
      'READY_TO_SHIP', '']
  ];
  const getReceipt = createReceiptService(rows);
  const user = {
    customer_id: 'CUSTOMER-A',
    permissions: { is_admin: false }
  };

  const pending = getReceipt({ serialNum: 'AB12345678' }, user);

  assert.equal(pending.success, true);
  assert.equal(pending.ready, false);
  assert.equal(pending.expected_count, 2);
  assert.equal(pending.received_count, 1);

  rows[1][5] = 'RECEIVED';
  rows[1][6] = new Date('2026-12-24T04:00:00Z');
  const complete = getReceipt({ serialNum: 'AB12345678' }, user);

  assert.equal(complete.ready, true);
  assert.equal(complete.document.received_count, 2);
  assert.equal(complete.document.products.length, 1);
  assert.equal(complete.document.products[0].quantity, 2);
  assert.equal(complete.document.products[0].product_code, '000123');

  // A later withdrawal does not erase the original receiving evidence.
  rows[0][5] = 'WITHDRAWN';
  assert.equal(getReceipt({ serialNum: 'AB12345678' }, user).ready, true);
});

test('another customer cannot open the receiving document', () => {
  const getReceipt = createReceiptService([
    ['ABR12345678', 'CUSTOMER-A', '000123', 'Tire A', 'AB12345678',
      'RECEIVED', new Date('2026-12-24T03:00:00Z')]
  ]);
  const result = getReceipt(
    { serialNum: 'AB12345678' },
    { customer_id: 'CUSTOMER-B', permissions: { is_admin: false } }
  );

  assert.equal(result.success, false);
  assert.equal(result.code, 'ACCESS_DENIED');
});
