const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function loadService(fileName, dependencies = {}) {
  const source = fs.readFileSync(
    path.join(__dirname, '..', 'backend', fileName),
    'utf8'
  );
  const context = vm.createContext(dependencies);
  vm.runInContext(source, context);
  return context;
}

const authorizedUser = {
  user_id: 'U-0001',
  customer_id: '30220-001',
  email: 'buyer@example.com'
};
const request = {
  withdrawal_batch_id: 'W-BATCH-12345678',
  pr_drive_file_id: '1234567890abc'
};

test('skipped PR does not require a Drive folder', () => {
  const service = loadService('PrDocumentService.js', {
    getRequiredScriptProperty() {
      throw new Error('Drive must not be read for a skipped PR.');
    }
  });
  const result = service.resolveWithdrawalPr(
    { ...request, pr_drive_file_id: '' },
    authorizedUser
  );

  assert.equal(result.valid, true);
  assert.equal(result.file_id, '');
  assert.equal(result.file_url, '');
});

test('PR image must belong to the customer, batch, and configured folder', () => {
  let file = {
    id: request.pr_drive_file_id,
    name: 'pr.jpg',
    mimeType: 'image/jpeg',
    parents: ['pr-folder'],
    trashed: false,
    webViewLink: 'https://drive.google.com/file/d/1234567890abc/view',
    createdTime: '2026-12-24T03:00:00Z',
    appProperties: {
      pr_upload_id: 'PR-UPLOAD-12345678',
      withdrawal_batch_id: request.withdrawal_batch_id,
      customer_id: authorizedUser.customer_id,
      uploaded_by_user_id: authorizedUser.user_id
    }
  };
  const service = loadService('PrDocumentService.js', {
    getRequiredScriptProperty: () => 'pr-folder',
    getDriveFileMetadata: () => file,
    WITHDRAWAL_PHOTO_MIME_TYPE: 'image/jpeg',
    console: { error() {} }
  });

  assert.equal(service.resolveWithdrawalPr(request, authorizedUser).valid, true);

  file = {
    ...file,
    appProperties: { ...file.appProperties, customer_id: 'another-customer' }
  };
  assert.equal(service.resolveWithdrawalPr(request, authorizedUser).valid, false);

  file = {
    ...file,
    appProperties: { ...file.appProperties, customer_id: authorizedUser.customer_id },
    parents: ['another-folder']
  };
  assert.equal(service.resolveWithdrawalPr(request, authorizedUser).valid, false);

  file = {
    ...file,
    parents: ['pr-folder'],
    appProperties: {
      ...file.appProperties,
      withdrawal_batch_id: 'W-BATCH-another-batch'
    }
  };
  assert.equal(service.resolveWithdrawalPr(request, authorizedUser).valid, false);
});

test('repeating a PR upload ID returns the existing image', () => {
  const uploadId = 'PR-UPLOAD-12345678';
  const file = {
    id: request.pr_drive_file_id,
    name: `PR_30220-001_U-0001_${request.withdrawal_batch_id}_${uploadId}.jpg`,
    webViewLink: 'https://drive.google.com/file/d/1234567890abc/view',
    createdTime: '2026-12-24T03:00:00Z',
    appProperties: {
      pr_upload_id: uploadId,
      withdrawal_batch_id: request.withdrawal_batch_id,
      customer_id: authorizedUser.customer_id,
      uploaded_by_user_id: authorizedUser.user_id
    }
  };
  const service = loadService('PrDocumentService.js', {
    REQUEST_ID_PATTERN: /^[A-Za-z0-9_-]{8,100}$/,
    WITHDRAWAL_PHOTO_MIME_TYPE: 'image/jpeg',
    MAX_WITHDRAWAL_PHOTO_BYTES: 5 * 1024 * 1024,
    getRequiredScriptProperty: () => 'pr-folder',
    escapeDriveQueryValue: (value) => value,
    getDriveFileFields: () => 'id,name,appProperties',
    Drive: {
      Files: {
        list: () => ({ files: [file] }),
        create() {
          throw new Error('A retry must not create another file.');
        }
      }
    }
  });
  const payload = {
    withdrawalBatchId: request.withdrawal_batch_id,
    prUploadId: uploadId,
    photoMimeType: 'image/jpeg',
    photoBase64: '/9j/'
  };

  const retryResult = service.uploadWithdrawalPr(payload, authorizedUser);
  assert.equal(retryResult.uploaded, true);
  assert.equal(retryResult.idempotent, true);
  assert.equal(retryResult.pr.file_id, file.id);

  const differentCustomer = {
    ...authorizedUser,
    customer_id: 'another-customer'
  };
  const conflict = service.uploadWithdrawalPr(payload, differentCustomer);
  assert.equal(conflict.uploaded, false);
  assert.equal(conflict.code, 'PR_UPLOAD_ID_CONFLICT');
});

test('retry cannot change the saved batch PR', () => {
  const service = loadService('WithdrawalService.js');
  const record = {
    withdrawal_batch_id: request.withdrawal_batch_id,
    withdrawn_by_user_id: authorizedUser.user_id,
    withdrawn_by_email: authorizedUser.email,
    customer_id: authorizedUser.customer_id,
    serial_num: 'TN05200154',
    photo_drive_file_id: 'tire-photo-file',
    pr_document_code: 'PR-001',
    pr_drive_file_id: request.pr_drive_file_id
  };
  const retry = {
    withdrawal_batch_id: request.withdrawal_batch_id,
    pr_document_code: 'PR-001',
    pr_drive_file_id: request.pr_drive_file_id,
    items: [
      { serial_num: record.serial_num, photo_drive_file_id: record.photo_drive_file_id }
    ]
  };

  assert.equal(
    service.isSameWithdrawalRequest([record], retry, authorizedUser),
    true
  );
  assert.equal(
    service.isSameWithdrawalRequest(
      [record],
      { ...retry, pr_document_code: 'PR-002' },
      authorizedUser
    ),
    false
  );
  assert.equal(
    service.isSameWithdrawalRequest(
      [record],
      { ...retry, pr_drive_file_id: 'another-file-id' },
      authorizedUser
    ),
    false
  );
});

test('one PR is copied to every tire row in a withdrawal batch', () => {
  const service = loadService('WithdrawalService.js', {
    Utilities: { getUuid: () => 'test-uuid' }
  });
  const submittedAt = new Date('2026-12-24T03:00:00Z');
  const records = service.createWithdrawalRecords(
    {
      client_request_id: 'WDR-REQ-12345678',
      withdrawal_batch_id: request.withdrawal_batch_id,
      pr_document_code: 'PR-001'
    },
    [
      { serial_num: 'TN05200154', photo_drive_file_id: 'photo-one' },
      { serial_num: 'TN05200155', photo_drive_file_id: 'photo-two' }
    ],
    authorizedUser,
    submittedAt,
    {
      file_id: request.pr_drive_file_id,
      file_url: 'https://drive.google.com/file/d/1234567890abc/view',
      uploaded_at: submittedAt
    }
  );

  assert.equal(records.length, 2);
  assert.equal(records[0].pr_document_code, 'PR-001');
  assert.equal(records[1].pr_document_code, 'PR-001');
  assert.equal(records[0].pr_drive_file_id, request.pr_drive_file_id);
  assert.equal(records[1].pr_drive_file_id, request.pr_drive_file_id);
  assert.notEqual(records[0].photo_drive_file_id, records[1].photo_drive_file_id);
});
