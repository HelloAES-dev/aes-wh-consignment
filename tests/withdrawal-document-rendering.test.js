const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

// A small DOM fixture checks the print-row contract without a browser login.
function createElement(tagName) {
  return {
    tagName,
    textContent: '',
    children: [],
    append(...children) {
      this.children.push(...children);
    },
    replaceChildren(...children) {
      this.children = children;
    },
    addEventListener() {}
  };
}

test('both papers repeat product identity for every serial', () => {
  const elements = new Map();
  const document = {
    getElementById(id) {
      if (!elements.has(id)) {
        elements.set(id, createElement('div'));
      }

      return elements.get(id);
    },
    createElement,
    querySelectorAll: () => []
  };
  const context = vm.createContext({
    document,
    window: { addEventListener() {} }
  });
  const scriptPath = path.join(
    __dirname,
    '..',
    'pages',
    'withdrawal-documents',
    'documents.js'
  );

  vm.runInContext(fs.readFileSync(scriptPath, 'utf8'), context);
  vm.runInContext(`
    documentData = {
      customer_name: 'Customer A',
      customer_address: '123 Main Road',
      withdrawn_by_email: 'buyer@example.com',
      withdrawal_date: '2026-12-24',
      warranty_end_date: '2031-12-23',
      abr_num: 'ABR12345678',
      items: [
        { product_code: '000123', product_name: 'Tire A', serial_num: 'AB12345678' },
        { product_code: '000123', product_name: 'Tire A', serial_num: 'AB12345679' }
      ]
    };
    selectedDocument = 'warranty';
    renderDocument();
  `, context);

  let rows = elements.get('tableBody').children;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].children[0].textContent, '000123');
  assert.equal(rows[1].children[0].textContent, '000123');
  assert.equal(rows[1].children[1].textContent, 'Tire A');
  assert.equal(rows[1].children[5].textContent, '23/12/2031');

  vm.runInContext("selectedDocument = 'withdrawal'; renderDocument();", context);
  rows = elements.get('tableBody').children;
  assert.equal(rows[1].children[0].textContent, '000123');
  assert.equal(rows[1].children[1].textContent, 'Tire A');
});
