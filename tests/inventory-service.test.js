const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

// Exercise the Apps Script service with a Sheet-shaped fixture. This catches
// cross-customer disclosure and incorrect available-stock counts locally.
test('customer inventory includes only owned, received tires', () => {
  const headers = [
    'customer_id',
    'inventory_status',
    'product_code',
    'product_name_snapshot',
    'serial_num',
    'lot_num'
  ];
  const rows = [
    ['CUSTOMER-A', 'RECEIVED', '000123', 'Tire A', 'AB12345678', 'LOT-1'],
    ['CUSTOMER-A', 'RECEIVED', '000123', 'Tire A', 'AB12345679', 'LOT-2'],
    ['CUSTOMER-A', 'WITHDRAWN', '000123', 'Tire A', 'AB12345680', 'LOT-2'],
    ['CUSTOMER-A', 'READY_TO_SHIP', '000456', 'Tire B', 'CD12345678', 'LOT-3'],
    ['CUSTOMER-B', 'RECEIVED', '000789', 'Tire C', 'EF12345678', 'LOT-4']
  ];
  const columns = Object.fromEntries(
    headers.map((header, index) => [header, index])
  );
  const sheet = {
    getLastRow: () => rows.length + 1,
    getRange: () => ({ getDisplayValues: () => rows })
  };
  const context = {
    getSpreadsheet: () => ({}),
    getWithdrawalConsignmentStructure: () => ({ sheet, headers, columns })
  };
  const servicePath = path.join(__dirname, '..', 'backend', 'InventoryService.js');

  vm.runInNewContext(fs.readFileSync(servicePath, 'utf8'), context);

  const result = context.listCustomerInventory({ customer_id: 'CUSTOMER-A' });

  assert.equal(result.success, true);
  assert.equal(result.total_tires, 2);
  assert.equal(result.product_count, 1);
  assert.equal(result.products[0].product_code, '000123');
  assert.equal(result.products[0].quantity, 2);
  assert.equal(result.products[0].tires[0].serial_num, 'AB12345678');
  assert.equal(result.products[0].tires[1].lot_num, 'LOT-2');
});
