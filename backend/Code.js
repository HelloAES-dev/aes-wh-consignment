/**
 * Consignment Apps Script entry point and action router.
 *
 * Business logic lives in focused service files. Required Script Properties
 * are documented in Config.js and README.md.
 */

// Health-check endpoint used to confirm that the web app is reachable.
function doGet() {
  return ContentService
    .createTextOutput(
      JSON.stringify({
        success: true,
        service: 'consignment-backend'
      })
    )
    .setMimeType(ContentService.MimeType.JSON);
}

// Run this function manually from the Apps Script editor after adding or
// changing OAuth scopes. It performs read-only calls to every backend service
// so the deployment owner can grant all required permissions in one consent.
function authorizeBackendServices() {
  const requiredScopes = [
    'https://www.googleapis.com/auth/drive',
    'https://www.googleapis.com/auth/spreadsheets',
    'https://www.googleapis.com/auth/script.external_request'
  ];

  // Granular OAuth lets a user approve only some requested permissions.
  // Running this function in the Apps Script IDE forces a prompt whenever any
  // required backend scope, especially Drive write access, is still missing.
  ScriptApp.requireScopes(
    ScriptApp.AuthMode.FULL,
    requiredScopes
  );

  const tokenInfoResponse = UrlFetchApp.fetch(
    'https://oauth2.googleapis.com/tokeninfo',
    {
      muteHttpExceptions: true
    }
  );
  const spreadsheet = getSpreadsheet();
  const withdrawalPhotoFolderId = getRequiredScriptProperty(
    'WITHDRAWAL_PHOTO_FOLDER_ID'
  );
  const withdrawalPhotoFolder = getDriveFolderMetadata(
    withdrawalPhotoFolderId
  );
  const prFolderId = PropertiesService.getScriptProperties()
    .getProperty('WITHDRAWAL_PR_FOLDER_ID');
  const prFolder = prFolderId
    ? getDriveFolderMetadata(prFolderId.trim())
    : null;
  const authorizationInfo = ScriptApp.getAuthorizationInfo(
    ScriptApp.AuthMode.FULL,
    requiredScopes
  );

  console.log(JSON.stringify({
    authorization_status: String(
      authorizationInfo.getAuthorizationStatus()
    ),
    authorized_scopes: authorizationInfo.getAuthorizedScopes(),
    withdrawal_photo_folder_id: withdrawalPhotoFolder.id,
    withdrawal_photo_folder_name: withdrawalPhotoFolder.name,
    pr_folder_id: prFolder ? prFolder.id : '',
    pr_folder_name: prFolder ? prFolder.name : ''
  }));

  return {
    success: true,
    external_request_status: tokenInfoResponse.getResponseCode(),
    spreadsheet_name: spreadsheet.getName(),
    withdrawal_photo_folder_id: withdrawalPhotoFolder.id,
    withdrawal_photo_folder_name: withdrawalPhotoFolder.name,
    pr_folder_id: prFolder ? prFolder.id : '',
    pr_folder_name: prFolder ? prFolder.name : ''
  };
}

// Main POST endpoint. Authentication is required before any action is allowed
// to run, and every ADMIN action is checked again on the backend.
function doPost(event) {
  try {
    const payload = parseRequestPayload(event);
    const identity = verifyGoogleIdToken(payload.idToken);

    if (!identity) {
      return createErrorResponse(
        'AUTHENTICATION_REQUIRED',
        'กรุณาลงชื่อเข้าใช้ด้วยบัญชี Google ที่ถูกต้อง'
      );
    }

    const authorizedUser = findAuthorizedUser(identity.email);

    if (!authorizedUser || !authorizedUser.is_active) {
      return createErrorResponse(
        'ACCESS_DENIED',
        'บัญชี Google นี้ยังไม่ได้รับสิทธิ์ใช้งาน'
      );
    }

    const action = String(payload.action || '').trim();

    // Keep routing explicit so unknown operations fail safely.
    switch (action) {
      case 'authCheck':
        return createJsonResponse({
          success: true,
          user: sanitizeUserForClient(authorizedUser)
        });

      case 'adminListUsers':
        return handleAdminAction(authorizedUser, function () {
          return {
            success: true,
            users: listAuthorizedUsers()
          };
        });

      case 'adminSearchCustomers':
        return handleAdminAction(authorizedUser, function () {
          return {
            success: true,
            customers: searchCustomers(payload.query)
          };
        });

      case 'adminCreateUser':
        return handleAdminAction(authorizedUser, function () {
          return createAuthorizedUser(payload.user, authorizedUser);
        });

      case 'adminUpdateUserAccess':
        return handleAdminAction(authorizedUser, function () {
          return updateAuthorizedUserAccess(
            payload.userId,
            payload.user,
            authorizedUser
          );
        });

      case 'adminSetUserActive':
        return handleAdminAction(authorizedUser, function () {
          return setAuthorizedUserActive(
            payload.userId,
            payload.isActive,
            authorizedUser
          );
        });

      case 'adminListPendingWithdrawals':
        return handleAdminAction(authorizedUser, function () {
          return listPendingWithdrawalBatches();
        });

      case 'adminApproveWithdrawalBatch':
        return handleAdminAction(authorizedUser, function () {
          return approveWithdrawalBatch(
            payload.withdrawalBatchId || payload.withdrawal_batch_id,
            authorizedUser
          );
        });

      case 'receiveSerial':
        return handleReceivingAction(authorizedUser, function () {
          return receiveConsignmentSerial(payload, authorizedUser);
        });

      case 'getReceivingConfirmation':
        return handleReceivingAction(authorizedUser, function () {
          return getReceivingConfirmation(payload, authorizedUser);
        });

      case 'submitWithdrawalBatch':
        return handleWithdrawalAction(authorizedUser, function () {
          return submitWithdrawalBatch(payload, authorizedUser);
        });

      case 'getWithdrawalDocuments':
        return handleWithdrawalAction(authorizedUser, function () {
          return getWithdrawalDocuments(payload, authorizedUser);
        });

      case 'lookupWithdrawalSerial':
        return handleWithdrawalAction(authorizedUser, function () {
          return lookupWithdrawalSerial(payload, authorizedUser);
        });

      case 'listCustomerInventory':
        return handleWithdrawalAction(authorizedUser, function () {
          return listCustomerInventory(authorizedUser);
        });

      case 'uploadWithdrawalPhoto':
        return handleWithdrawalAction(authorizedUser, function () {
          return uploadWithdrawalPhoto(payload, authorizedUser);
        });

      case 'uploadWithdrawalPr':
        return handleWithdrawalAction(authorizedUser, function () {
          return uploadWithdrawalPr(payload, authorizedUser);
        });

      default:
        return createErrorResponse(
          'UNKNOWN_ACTION',
          'ยังไม่รองรับคำสั่งนี้ในระบบ'
        );
    }
  } catch (error) {
    console.error('Backend request failed:', error);

    return createErrorResponse(
      'SERVER_ERROR',
      'ระบบไม่สามารถดำเนินการได้ กรุณาลองใหม่อีกครั้ง'
    );
  }
}

// Run one action only after confirming that the authenticated account is an
// active ADMIN. UI visibility is never treated as an authorization boundary.
function handleAdminAction(authorizedUser, actionHandler) {
  if (!authorizedUser.permissions.is_admin || !authorizedUser.is_active) {
    return createErrorResponse(
      'ADMIN_REQUIRED',
      'เฉพาะผู้ดูแลระบบเท่านั้นที่สามารถดำเนินการนี้ได้'
    );
  }

  return createJsonResponse(actionHandler());
}

// Receiving permission is enforced on the backend even when the frontend
// hides the receiving module from unauthorized users.
function handleReceivingAction(authorizedUser, actionHandler) {
  if (!authorizedUser.permissions.can_receive || !authorizedUser.is_active) {
    return createErrorResponse(
      'RECEIVING_PERMISSION_REQUIRED',
      'บัญชีนี้ไม่มีสิทธิ์ตรวจรับสินค้า'
    );
  }

  return createJsonResponse(actionHandler());
}

// Withdrawal permission and a customer assignment are mandatory. Internal
// Admin status does not allow cross-customer physical withdrawal.
function handleWithdrawalAction(authorizedUser, actionHandler) {
  if (!authorizedUser.permissions.can_withdraw || !authorizedUser.is_active) {
    return createErrorResponse(
      'WITHDRAWAL_PERMISSION_REQUIRED',
      'บัญชีนี้ไม่มีสิทธิ์เบิกสินค้า'
    );
  }

  if (!authorizedUser.customer_id) {
    return createErrorResponse(
      'WITHDRAWAL_CUSTOMER_REQUIRED',
      'บัญชีนี้ยังไม่ได้ผูกกับรหัสลูกค้า'
    );
  }

  return createJsonResponse(actionHandler());
}
