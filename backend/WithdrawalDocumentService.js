/** Read-only source for the customer's withdrawal and warranty papers. */
function getWithdrawalDocuments(payload, authorizedUser) {
  const batchId = String(
    payload.withdrawalBatchId || payload.withdrawal_batch_id || ''
  ).trim();

  if (!/^W-BATCH-[A-Za-z0-9_-]{8,100}$/.test(batchId)) {
    return withdrawalDocumentError('INVALID_BATCH', 'รหัสรอบเบิกไม่ถูกต้อง');
  }

  const log = getWithdrawalLogStructure(getSpreadsheet());
  const records = findWithdrawalRecordsByBatchId(log, batchId);

  if (records.length === 0) {
    return withdrawalDocumentError('BATCH_NOT_FOUND', 'ไม่พบรายการเบิกสินค้า');
  }

  // A URL is only a locator. Every row must belong to the signed-in customer.
  if (records.some(function (record) {
    return record.customer_id !== authorizedUser.customer_id ||
      !['SUBMITTED', 'APPROVED'].includes(record.request_status);
  })) {
    return withdrawalDocumentError('ACCESS_DENIED', 'ไม่มีสิทธิ์ดูเอกสารนี้');
  }

  const first = records[0];
  if (records.some(function (record) {
    return record.abr_num !== first.abr_num ||
      record.customer_id !== first.customer_id;
  })) {
    return withdrawalDocumentError('INCONSISTENT_BATCH', 'ข้อมูลรอบเบิกไม่ตรงกัน');
  }

  const customerData = getCustomerMasterData();
  const customerRows = customerData.values.slice(1).filter(function (row) {
    return String(row[customerData.columns[CONFIG.CUSTOMER_CODE_HEADER]] || '')
      .trim() === first.customer_id;
  });

  if (customerRows.length !== 1) {
    return withdrawalDocumentError('CUSTOMER_NOT_FOUND', 'ไม่พบข้อมูลลูกค้า');
  }

  const customerRow = customerRows[0];
  const addressHeaders = [
    'ที่อยู่', 'แขวง/ตำบล', 'เขต/อำเภอ', 'จังหวัด', 'รหัสไปรษณีย์'
  ];
  const address = addressHeaders.map(function (header) {
    const column = customerData.columns[header];
    return column === undefined ? '' : String(customerRow[column] || '').trim();
  }).filter(Boolean).join(' ');

  // Convert the submission timestamp to a Bangkok calendar date before
  // calculating the warranty period shown on the customer paper.
  const submittedAt = first.submitted_at instanceof Date
    ? first.submitted_at
    : new Date(first.submitted_at);
  if (Number.isNaN(submittedAt.getTime())) {
    return withdrawalDocumentError('INVALID_DATE', 'วันที่เบิกสินค้าไม่ถูกต้อง');
  }
  const startIso = Utilities.formatDate(submittedAt, 'Asia/Bangkok', 'yyyy-MM-dd');
  const endIso = calculateWarrantyEndDate(startIso);

  return {
    success: true,
    document: {
      withdrawal_batch_id: batchId,
      abr_num: first.abr_num,
      customer_id: first.customer_id,
      customer_name: String(
        customerRow[customerData.columns[CONFIG.CUSTOMER_NAME_HEADER]] ||
        first.customer_name_snapshot || ''
      ).trim(),
      customer_address: address,
      withdrawn_by_email: first.withdrawn_by_email,
      withdrawal_date: startIso,
      warranty_end_date: endIso,
      items: records.map(function (record) {
        return {
          product_code: record.product_code,
          product_name: record.product_name_snapshot,
          serial_num: record.serial_num
        };
      })
    }
  };
}

// Warranty coverage lasts five calendar years from withdrawal, minus one day.
function calculateWarrantyEndDate(startIso) {
  const dateParts = startIso.split('-').map(Number);
  const endDate = new Date(Date.UTC(
    dateParts[0] + 5,
    dateParts[1] - 1,
    dateParts[2] - 1
  ));

  return endDate.toISOString().slice(0, 10);
}

function withdrawalDocumentError(code, message) {
  return { success: false, code: code, message: message };
}
