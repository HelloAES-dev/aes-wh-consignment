/**
 * Read-only receiving confirmation for one fully received ABR trip.
 *
 * A scanned serial locates its ABR. The backend checks every active tire on
 * that ABR before it releases a printable document; printing never writes.
 */

function getReceivingConfirmation(payload, authorizedUser) {
  const serialNumber = String(
    payload.serialNum || payload.serial_num || ''
  ).trim().toUpperCase();

  if (!TIRE_SERIAL_PATTERN.test(serialNumber)) {
    return receivingDocumentError(
      'INVALID_SERIAL_FORMAT',
      'กรุณาระบุหมายเลข Serial 10 ตัวที่อยู่ในรอบรับสินค้า'
    );
  }

  const consignment = getReceivingDocumentStructure(getSpreadsheet());
  const matches = findExactColumnMatches(consignment, 'serial_num', serialNumber);

  if (matches.length !== 1) {
    return receivingDocumentError(
      'SERIAL_NOT_FOUND',
      'ไม่พบหมายเลข Serial ที่ระบุเพียงรายการเดียว'
    );
  }

  const sourceRow = consignment.sheet
    .getRange(matches[0].getRow(), 1, 1, consignment.headers.length)
    .getValues()[0];
  const abrNumber = String(sourceRow[consignment.columns.abr_num] || '').trim();
  const customerId = String(sourceRow[consignment.columns.customer_id] || '').trim();
  const sourceStatus = String(
    sourceRow[consignment.columns.inventory_status] || ''
  ).trim().toUpperCase();

  // A URL or entered serial may locate a record but never grants access.
  if (!authorizedUser.permissions.is_admin &&
      customerId !== authorizedUser.customer_id) {
    return receivingDocumentError('ACCESS_DENIED', 'ไม่มีสิทธิ์ดูเอกสารนี้');
  }

  if (!abrNumber || !customerId || sourceStatus === 'VOID') {
    return receivingDocumentError(
      'INVALID_SOURCE',
      'ข้อมูลสินค้านี้ไม่พร้อมออกใบยืนยันการรับสินค้า'
    );
  }

  const lastRow = consignment.sheet.getLastRow();
  const range = consignment.sheet.getRange(
    2,
    1,
    lastRow - 1,
    consignment.headers.length
  );
  const rows = range.getValues();
  const displayedRows = range.getDisplayValues();
  const productsByKey = new Map();
  const serials = new Set();
  let expectedCount = 0;
  let receivedCount = 0;
  let latestReceivedAt = null;
  let registryIssue = false;

  rows.forEach(function (row, index) {
    if (String(row[consignment.columns.abr_num] || '').trim() !== abrNumber) {
      return;
    }

    const status = String(row[consignment.columns.inventory_status] || '')
      .trim()
      .toUpperCase();

    // VOID rows were removed from this trip's active inventory register.
    if (status === 'VOID') {
      return;
    }

    const rowCustomerId = String(row[consignment.columns.customer_id] || '')
      .trim();
    const itemSerial = String(row[consignment.columns.serial_num] || '')
      .trim()
      .toUpperCase();

    if (rowCustomerId !== customerId || !itemSerial || serials.has(itemSerial)) {
      registryIssue = true;
      return;
    }

    serials.add(itemSerial);
    expectedCount += 1;

    // WITHDRAWN remains proof of receipt only when received_at was recorded.
    const receivedAtValue = row[consignment.columns.received_at];
    const receivedAt = receivedAtValue instanceof Date
      ? receivedAtValue
      : new Date(receivedAtValue);
    const hasValidReceipt = ['RECEIVED', 'WITHDRAWN'].includes(status) &&
      receivedAtValue &&
      !Number.isNaN(receivedAt.getTime());

    if (!hasValidReceipt) {
      return;
    }

    receivedCount += 1;
    if (!latestReceivedAt || receivedAt > latestReceivedAt) {
      latestReceivedAt = receivedAt;
    }

    const displayedRow = displayedRows[index];
    const productCode = String(
      displayedRow[consignment.columns.product_code] || ''
    ).trim();
    const productName = String(
      row[consignment.columns.product_name_snapshot] || ''
    ).trim();
    const productKey = `${productCode}\u0000${productName}`;

    if (!productsByKey.has(productKey)) {
      productsByKey.set(productKey, {
        product_code: productCode,
        product_name: productName,
        quantity: 0,
        unit: 'เส้น'
      });
    }

    productsByKey.get(productKey).quantity += 1;
  });

  if (registryIssue) {
    return receivingDocumentError(
      'INCONSISTENT_ABR',
      'พบข้อมูลลูกค้าหรือ Serial ไม่ตรงกันใน ABR นี้ กรุณาแจ้งผู้ดูแลระบบ'
    );
  }

  if (expectedCount === 0) {
    return receivingDocumentError('ABR_NOT_FOUND', 'ไม่พบสินค้าใน ABR นี้');
  }

  if (receivedCount !== expectedCount) {
    return {
      success: true,
      ready: false,
      abr_num: abrNumber,
      expected_count: expectedCount,
      received_count: receivedCount,
      message: `รอตรวจรับ ${expectedCount - receivedCount} เส้นจาก ABR นี้`
    };
  }

  const customer = getReceivingDocumentCustomer(customerId);

  if (!customer) {
    return receivingDocumentError(
      'CUSTOMER_NOT_FOUND',
      'ไม่พบข้อมูลลูกค้าเพียงรายการเดียวสำหรับ ABR นี้'
    );
  }

  const products = Array.from(productsByKey.values()).sort(function (left, right) {
    return left.product_code.localeCompare(right.product_code) ||
      left.product_name.localeCompare(right.product_name, 'th');
  });

  return {
    success: true,
    ready: true,
    document: {
      abr_num: abrNumber,
      customer_id: customerId,
      customer_name: customer.name,
      customer_address: customer.address,
      received_date: Utilities.formatDate(
        latestReceivedAt,
        'Asia/Bangkok',
        'yyyy-MM-dd'
      ),
      expected_count: expectedCount,
      received_count: receivedCount,
      products: products
    }
  };
}

function getReceivingDocumentStructure(spreadsheet) {
  return getSheetStructure(
    spreadsheet,
    CONFIG.CONSIGNMENT_SHEET_NAME,
    [
      'abr_num',
      'customer_id',
      'product_code',
      'product_name_snapshot',
      'serial_num',
      'inventory_status',
      'received_at'
    ]
  );
}

function getReceivingDocumentCustomer(customerId) {
  const customerData = getCustomerMasterData();
  const matches = customerData.values.slice(1).filter(function (row) {
    return String(row[customerData.columns[CONFIG.CUSTOMER_CODE_HEADER]] || '')
      .trim() === customerId;
  });

  if (matches.length !== 1) {
    return null;
  }

  const row = matches[0];
  const addressHeaders = [
    'ที่อยู่', 'แขวง/ตำบล', 'เขต/อำเภอ', 'จังหวัด', 'รหัสไปรษณีย์'
  ];

  return {
    name: String(row[customerData.columns[CONFIG.CUSTOMER_NAME_HEADER]] || '')
      .trim(),
    address: addressHeaders.map(function (header) {
      const column = customerData.columns[header];
      return column === undefined ? '' : String(row[column] || '').trim();
    }).filter(Boolean).join(' ')
  };
}

function receivingDocumentError(code, message) {
  return { success: false, code: code, message: message };
}
