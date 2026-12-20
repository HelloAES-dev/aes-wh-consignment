const documentElements = {
  status: document.getElementById('documentStatus'),
  controls: document.getElementById('documentControls'),
  paper: document.getElementById('paper'),
  title: document.getElementById('documentTitle'),
  customerName: document.getElementById('customerName'),
  customerAddress: document.getElementById('customerAddress'),
  email: document.getElementById('withdrawnByEmail'),
  date: document.getElementById('withdrawalDate'),
  abr: document.getElementById('abrNumber'),
  head: document.getElementById('tableHead'),
  body: document.getElementById('tableBody'),
  printButton: document.getElementById('printButton')
};

let documentData = null;
let selectedDocument = 'withdrawal';

function displayValue(value) {
  return String(value || '').trim() || '—';
}

function formatCalendarDate(isoDate) {
  const parts = String(isoDate || '').split('-');
  return parts.length === 3
    ? `${parts[2]}/${parts[1]}/${parts[0]}`
    : '—';
}

async function loadDocuments() {
  const batchId = new URLSearchParams(location.search).get('batch');
  const session = window.authenticationSession.read();

  if (!batchId || !session) {
    documentElements.status.textContent = 'กรุณาลงชื่อเข้าใช้และเปิดเอกสารจากรายการเบิกสินค้า';
    return;
  }

  try {
    const response = await fetch(window.APP_CONFIG.BACKEND_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({
        action: 'getWithdrawalDocuments',
        withdrawalBatchId: batchId,
        idToken: session.idToken
      })
    });

    if (!response.ok) {
      throw new Error('ไม่สามารถโหลดเอกสารได้ กรุณาลองใหม่');
    }

    const result = await response.json();
    if (!result.success) {
      throw new Error(result.message || 'ไม่สามารถเปิดเอกสารนี้ได้');
    }

    documentData = result.document;
    documentElements.controls.hidden = false;
    documentElements.paper.hidden = false;
    documentElements.status.textContent = '';
    renderDocument();
  } catch (error) {
    documentElements.status.textContent = error.message;
  }
}

function appendCell(row, tagName, value) {
  const cell = document.createElement(tagName);
  cell.textContent = value;
  row.append(cell);
}

function renderDocument() {
  if (!documentData) {
    return;
  }

  const isWarranty = selectedDocument === 'warranty';
  documentElements.title.textContent = isWarranty
    ? 'เอกสารยืนยัน\nการรับประกัน'
    : 'เอกสารยืนยัน\nการเบิกสินค้า';
  documentElements.customerName.textContent = displayValue(documentData.customer_name);
  documentElements.customerAddress.textContent = displayValue(documentData.customer_address);
  documentElements.email.textContent = displayValue(documentData.withdrawn_by_email);
  documentElements.date.textContent = formatCalendarDate(documentData.withdrawal_date);
  documentElements.abr.textContent = displayValue(documentData.abr_num);

  const headings = isWarranty
    ? ['รหัสสินค้า', 'ชื่อสินค้า', 'หมายเลข Serial', 'สถานะรับประกัน', 'วันเริ่ม', 'วันสิ้นสุด']
    : ['รหัสสินค้า', 'ชื่อสินค้า', 'หมายเลข Serial', 'จำนวน', 'สถานะ'];
  documentElements.head.replaceChildren();
  documentElements.body.replaceChildren();
  headings.forEach(function (heading) {
    appendCell(documentElements.head, 'th', heading);
  });

  // Keep each product together so its code/name appear only on the first SN.
  const sortedItems = documentData.items.slice().sort(function (left, right) {
    const leftKey = `${left.product_code}\u0000${left.product_name}\u0000${left.serial_num}`;
    const rightKey = `${right.product_code}\u0000${right.product_name}\u0000${right.serial_num}`;
    return leftKey.localeCompare(rightKey);
  });
  let previousProductKey = '';
  sortedItems.forEach(function (item) {
    const row = document.createElement('tr');
    const productKey = `${item.product_code}\u0000${item.product_name}`;
    const showProduct = productKey !== previousProductKey;
    appendCell(row, 'td', showProduct ? displayValue(item.product_code) : '');
    appendCell(row, 'td', showProduct ? displayValue(item.product_name) : '');
    appendCell(row, 'td', displayValue(item.serial_num));

    if (isWarranty) {
      appendCell(row, 'td', 'รับประกัน');
      appendCell(row, 'td', formatCalendarDate(documentData.withdrawal_date));
      appendCell(row, 'td', formatCalendarDate(documentData.warranty_end_date));
    } else {
      appendCell(row, 'td', '1');
      appendCell(row, 'td', 'ถูกเบิกใช้');
    }

    documentElements.body.append(row);
    previousProductKey = productKey;
  });

  document.querySelectorAll('[data-document]').forEach(function (button) {
    button.setAttribute(
      'aria-pressed',
      String(button.dataset.document === selectedDocument)
    );
  });
}

document.querySelectorAll('[data-document]').forEach(function (button) {
  button.addEventListener('click', function () {
    selectedDocument = button.dataset.document;
    renderDocument();
  });
});
documentElements.printButton.addEventListener('click', function () {
  window.print();
});
window.addEventListener('load', loadDocuments);
