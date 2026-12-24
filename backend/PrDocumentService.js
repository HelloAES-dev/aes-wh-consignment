/** Optional, batch-level customer PR image stored in a company Drive folder. */

// Upload once per withdrawal batch; a stable ID lets uncertain retries find
// the original file instead of creating another image.
function uploadWithdrawalPr(payload, authorizedUser) {
  const request = {
    withdrawal_batch_id: String(
      payload.withdrawalBatchId || payload.withdrawal_batch_id || ''
    ).trim(),
    pr_upload_id: String(
      payload.prUploadId || payload.pr_upload_id || ''
    ).trim(),
    photo_mime_type: String(
      payload.photoMimeType || payload.photo_mime_type || ''
    ).trim().toLowerCase(),
    photo_base64: String(
      payload.photoBase64 || payload.photo_base64 || ''
    ).trim()
  };
  const validationError = validatePrUpload(request);

  if (validationError) {
    return validationError;
  }

  try {
    const folderId = getRequiredScriptProperty('WITHDRAWAL_PR_FOLDER_ID');
    const fileName = createPrFileName(request, authorizedUser);
    const existingFile = findPrFileByUploadId(
      folderId,
      request.pr_upload_id,
      fileName
    );

    if (existingFile) {
      if (!isSamePrUpload(existingFile, request, authorizedUser, fileName)) {
        return createPrUploadFailure(
          'PR_UPLOAD_ID_CONFLICT',
          'รหัสอัปโหลดเอกสารนี้ถูกใช้งานแล้ว กรุณาเลือกรูปอีกครั้ง'
        );
      }

      return createPrUploadResponse(existingFile, true);
    }

    const photoBytes = Utilities.base64Decode(request.photo_base64);

    if (
      photoBytes.length === 0 ||
      photoBytes.length > MAX_WITHDRAWAL_PHOTO_BYTES ||
      !hasJpegSignature(photoBytes)
    ) {
      return createPrUploadFailure(
        'INVALID_PR_IMAGE',
        'รูปเอกสารไม่ถูกต้องหรือมีขนาดใหญ่เกิน 5 MB'
      );
    }

    const photoBlob = Utilities.newBlob(
      photoBytes,
      WITHDRAWAL_PHOTO_MIME_TYPE,
      fileName
    );
    const file = createPrFile(
      folderId,
      fileName,
      photoBlob,
      request,
      authorizedUser
    );

    return createPrUploadResponse(file, false);
  } catch (error) {
    console.error('PR image upload failed:', error);

    return {
      success: false,
      code: 'PR_UPLOAD_FAILED',
      message: 'อัปโหลดรูปเอกสารไม่สำเร็จ กรุณาลองอีกครั้ง'
    };
  }
}

function validatePrUpload(request) {
  if (
    !REQUEST_ID_PATTERN.test(request.withdrawal_batch_id) ||
    !REQUEST_ID_PATTERN.test(request.pr_upload_id)
  ) {
    return createPrUploadFailure(
      'INVALID_PR_UPLOAD_ID',
      'รหัสรอบเบิกหรือรหัสอัปโหลดเอกสารไม่ถูกต้อง'
    );
  }

  if (request.photo_mime_type !== WITHDRAWAL_PHOTO_MIME_TYPE) {
    return createPrUploadFailure(
      'INVALID_PR_IMAGE_TYPE',
      'ระบบรองรับรูปเอกสารแบบ JPEG เท่านั้น'
    );
  }

  const maximumBase64Length =
    Math.ceil(MAX_WITHDRAWAL_PHOTO_BYTES * 4 / 3) + 4;

  if (
    !request.photo_base64 ||
    request.photo_base64.length > maximumBase64Length ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(request.photo_base64)
  ) {
    return createPrUploadFailure(
      'INVALID_PR_IMAGE',
      'รูปเอกสารไม่ถูกต้องหรือมีขนาดใหญ่เกิน 5 MB'
    );
  }

  return null;
}

function createPrUploadFailure(code, message) {
  return { success: true, uploaded: false, code: code, message: message };
}

function createPrFileName(request, authorizedUser) {
  return createPrFilePrefix(
    request.withdrawal_batch_id,
    authorizedUser
  ) + `${request.pr_upload_id}.jpg`;
}

function createPrFilePrefix(batchId, authorizedUser) {
  const safeCustomerId = String(authorizedUser.customer_id)
    .replace(/[^A-Za-z0-9_-]/g, '_');
  const safeUserId = String(authorizedUser.user_id)
    .replace(/[^A-Za-z0-9_-]/g, '_');

  return `PR_${safeCustomerId}_${safeUserId}_${batchId}_`;
}

function findPrFileByUploadId(folderId, uploadId, fileName) {
  let files;

  try {
    const safeUploadId = escapeDriveQueryValue(uploadId);
    const safeFileName = escapeDriveQueryValue(fileName);
    const result = Drive.Files.list({
      q: `'${folderId}' in parents and trashed = false and ` +
        `(appProperties has { key='pr_upload_id' and ` +
        `value='${safeUploadId}' } or name = '${safeFileName}')`,
      spaces: 'drive',
      pageSize: 2,
      includeItemsFromAllDrives: true,
      supportsAllDrives: true,
      fields: `files(${getDriveFileFields()})`
    });
    files = result.files || [];
  } catch (error) {
    console.warn('Advanced Drive PR lookup unavailable:', error);
    return findDriveFileByName(folderId, fileName);
  }

  if (files.length > 1) {
    throw new Error(`Duplicate PR upload ID: ${uploadId}`);
  }

  return files[0] || null;
}

function isSamePrUpload(file, request, authorizedUser, fileName) {
  const properties = file.appProperties || {};

  if (properties.pr_upload_id) {
    return properties.pr_upload_id === request.pr_upload_id &&
      properties.withdrawal_batch_id === request.withdrawal_batch_id &&
      properties.customer_id === authorizedUser.customer_id &&
      properties.uploaded_by_user_id === authorizedUser.user_id;
  }

  return file.name === fileName;
}

function createPrFile(folderId, fileName, photoBlob, request, authorizedUser) {
  try {
    return Drive.Files.create(
      {
        name: fileName,
        mimeType: WITHDRAWAL_PHOTO_MIME_TYPE,
        parents: [folderId],
        appProperties: {
          pr_upload_id: request.pr_upload_id,
          withdrawal_batch_id: request.withdrawal_batch_id,
          customer_id: authorizedUser.customer_id,
          uploaded_by_user_id: authorizedUser.user_id
        }
      },
      photoBlob,
      {
        supportsAllDrives: true,
        fields: getDriveFileFields()
      }
    );
  } catch (error) {
    console.warn('Advanced Drive PR creation unavailable:', error);

    // Check the deterministic name once more before a fallback create.
    const existingFile = findDriveFileByName(folderId, fileName);

    if (existingFile) {
      return existingFile;
    }

    const folder = DriveApp.getFolderById(folderId);
    const file = folder.createFile(photoBlob);
    return normalizeDriveAppFile(file, folderId);
  }
}

function createPrUploadResponse(file, idempotent) {
  return {
    success: true,
    uploaded: true,
    idempotent: idempotent,
    message: idempotent
      ? 'รูปเอกสารนี้ถูกอัปโหลดไว้แล้ว'
      : 'อัปโหลดรูปเอกสารสำเร็จ',
    pr: {
      file_id: file.id,
      file_url: file.webViewLink ||
        `https://drive.google.com/file/d/${file.id}/view`,
      uploaded_at: file.createdTime || ''
    }
  };
}

// Resolve the optional PR before a withdrawal writes any Sheet or inventory
// state. The folder and upload binding prevent an arbitrary Drive ID being used.
function resolveWithdrawalPr(request, authorizedUser) {
  if (!request.pr_drive_file_id) {
    return {
      valid: true,
      file_id: '',
      file_url: '',
      uploaded_at: ''
    };
  }

  try {
    const folderId = getRequiredScriptProperty('WITHDRAWAL_PR_FOLDER_ID');
    const file = getDriveFileMetadata(request.pr_drive_file_id, folderId);
    const properties = file.appProperties || {};
    const expectedNamePrefix = createPrFilePrefix(
      request.withdrawal_batch_id,
      authorizedUser
    );
    const bindingMatches = properties.pr_upload_id
      ? properties.withdrawal_batch_id === request.withdrawal_batch_id &&
        properties.customer_id === authorizedUser.customer_id &&
        properties.uploaded_by_user_id === authorizedUser.user_id
      : String(file.name || '').startsWith(expectedNamePrefix);

    if (
      file.trashed ||
      file.mimeType !== WITHDRAWAL_PHOTO_MIME_TYPE ||
      !(file.parents || []).includes(folderId) ||
      !bindingMatches
    ) {
      throw new Error('PR file does not belong to this customer and batch.');
    }

    return {
      valid: true,
      file_id: file.id,
      file_url: file.webViewLink ||
        `https://drive.google.com/file/d/${file.id}/view`,
      uploaded_at: file.createdTime ? new Date(file.createdTime) : new Date()
    };
  } catch (error) {
    console.error('PR image validation failed:', error);

    return {
      valid: false,
      message: 'ไม่พบรูปเอกสารที่ถูกต้อง กรุณาอัปโหลดอีกครั้งหรือลบรูป'
    };
  }
}
