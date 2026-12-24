const LAST_RECEIVED_SERIAL_KEY = 'aes-vmi-last-received-serial';
const TIRE_SERIAL_PATTERN = /^[A-Z0-9]{10}$/;

const documentElements = {
  form: document.getElementById('receiptLookupForm'),
  serialInput: document.getElementById('serialInput'),
  lookupButton: document.getElementById('lookupButton'),
  status: document.getElementById('documentStatus'),
  controls: document.getElementById('documentControls'),
  printButton: document.getElementById('printButton'),
  paper: document.getElementById('paper'),
  customerName: document.getElementById('customerName'),
  customerAddress: document.getElementById('customerAddress'),
  receivedDate: document.getElementById('receivedDate'),
  abrNumber: document.getElementById('abrNumber'),
  tableBody: document.getElementById('tableBody')
};

function displayValue(value) {
  return String(value || '').trim() || '—';
}

function formatCalendarDate(isoDate) {
  const parts = String(isoDate || '').split('-');
  return parts.length === 3
    ? `${parts[2]}/${parts[1]}/${parts[0]}`
    : '—';
}

function setDocumentStatus(message, isError = false) {
  documentElements.status.textContent = message;
  documentElements.status.classList.toggle('is-error', isError);
}

function appendCell(row, value) {
  const cell = document.createElement('td');
  cell.textContent = displayValue(value);
  row.append(cell);
}

// Build every row with text nodes so sheet values cannot become HTML.
function renderDocument(receipt) {
  documentElements.customerName.textContent = displayValue(receipt.customer_name);
  documentElements.customerAddress.textContent = displayValue(receipt.customer_address);
  documentElements.receivedDate.textContent = formatCalendarDate(receipt.received_date);
  documentElements.abrNumber.textContent = displayValue(receipt.abr_num);
  documentElements.tableBody.replaceChildren();

  receipt.products.forEach(function (product) {
    const row = document.createElement('tr');

    appendCell(row, product.product_code);
    appendCell(row, product.product_name);
    appendCell(row, product.quantity);
    appendCell(row, product.unit);
    documentElements.tableBody.append(row);
  });
}

// The print page verifies completeness each time it is opened or refreshed.
async function loadReceivingConfirmation(event) {
  if (event) {
    event.preventDefault();
  }

  const serialNumber = documentElements.serialInput.value.trim().toUpperCase();
  const session = window.authenticationSession.read();

  documentElements.controls.hidden = true;
  documentElements.paper.hidden = true;

  if (!session) {
    setDocumentStatus('กรุณากลับไปลงชื่อเข้าใช้ก่อนเปิดเอกสาร', true);
    return;
  }

  if (!TIRE_SERIAL_PATTERN.test(serialNumber)) {
    setDocumentStatus('กรุณาระบุหมายเลข Serial 10 ตัว', true);
    return;
  }

  documentElements.lookupButton.disabled = true;
  setDocumentStatus('กำลังตรวจสอบการรับสินค้าของ ABR...');

  try {
    const response = await fetch(window.APP_CONFIG.BACKEND_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify({
        action: 'getReceivingConfirmation',
        serialNum: serialNumber,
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

    window.vmiPageHeader.showAccount(session.user.email);
    if (!result.ready) {
      setDocumentStatus(
        `${result.message} (รับแล้ว ${result.received_count}/${result.expected_count} เส้น)`
      );
      return;
    }

    renderDocument(result.document);
    documentElements.controls.hidden = false;
    documentElements.paper.hidden = false;
    setDocumentStatus('รับสินค้าครบแล้ว พร้อมพิมพ์ใบยืนยันการรับสินค้า');
  } catch (error) {
    setDocumentStatus(error.message, true);
  } finally {
    documentElements.lookupButton.disabled = false;
  }
}

documentElements.form.addEventListener('submit', loadReceivingConfirmation);
documentElements.printButton.addEventListener('click', function () {
  if (!documentElements.paper.hidden) {
    window.print();
  }
});

const lastReceivedSerial = window.sessionStorage.getItem(
  LAST_RECEIVED_SERIAL_KEY
);

if (lastReceivedSerial) {
  documentElements.serialInput.value = lastReceivedSerial;
  loadReceivingConfirmation();
}
