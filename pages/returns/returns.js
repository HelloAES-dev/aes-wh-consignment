// Authenticate the placeholder page so its customer navigation is permission-bound.
const accessCard = document.getElementById('accessCard');
const accessTitle = document.getElementById('accessTitle');
const accessMessage = document.getElementById('accessMessage');
const signInLink = document.getElementById('signInLink');
const returnApplication = document.getElementById('returnApplication');

function showAccessFailure(title, message) {
  accessTitle.textContent = title;
  accessMessage.textContent = message;
  signInLink.classList.remove('hidden');
}

async function initializeReturnPage() {
  const storedSession = window.authenticationSession.read();

  if (!storedSession) {
    showAccessFailure(
      'ยังไม่ได้ลงชื่อเข้าใช้',
      'กรุณากลับไปลงชื่อเข้าใช้ก่อนเปิดหน้าคืนสินค้า'
    );
    return;
  }

  try {
    const response = await fetch(window.APP_CONFIG.BACKEND_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain'
      },
      body: JSON.stringify({
        action: 'authCheck',
        idToken: storedSession.idToken
      })
    });

    if (!response.ok) {
      throw new Error(`ระบบตอบกลับด้วยสถานะ ${response.status}`);
    }

    const result = await response.json();
    const user = result.user || {};
    const permissions = user.permissions || {};

    if (!result.success || !permissions.can_withdraw || !user.customer_id) {
      showAccessFailure(
        'ไม่มีสิทธิ์เปิดหน้านี้',
        result.message || 'บัญชีนี้ไม่มีสิทธิ์ใช้งานเมนูลูกค้า'
      );
      return;
    }

    window.authenticationSession.save(storedSession.idToken, user);
    window.vmiPageHeader.showAccount(user.email);
    accessCard.classList.add('hidden');
    returnApplication.classList.remove('hidden');
  } catch (error) {
    console.error('Return page authentication failed:', error);
    showAccessFailure(
      'ไม่สามารถตรวจสอบสิทธิ์ได้',
      error.message || 'กรุณากลับไปลงชื่อเข้าใช้อีกครั้ง'
    );
  }
}

initializeReturnPage();
