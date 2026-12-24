// The inventory page only displays tires returned for the verified customer.
const userInterface = {
  accessCard: document.getElementById('accessCard'),
  accessTitle: document.getElementById('accessTitle'),
  accessMessage: document.getElementById('accessMessage'),
  signInLink: document.getElementById('signInLink'),
  inventoryApplication: document.getElementById('inventoryApplication'),
  customerLabel: document.getElementById('customerLabel'),
  totalTires: document.getElementById('totalTires'),
  refreshButton: document.getElementById('refreshButton'),
  inventorySearch: document.getElementById('inventorySearch'),
  inventoryStatus: document.getElementById('inventoryStatus'),
  productList: document.getElementById('productList')
};

let currentIdToken = '';
let inventoryProducts = [];

// Send the same text/plain request format used by the other Apps Script pages.
async function sendBackendRequest(action) {
  const response = await fetch(window.APP_CONFIG.BACKEND_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain'
    },
    body: JSON.stringify({
      action: action,
      idToken: currentIdToken
    })
  });

  if (!response.ok) {
    throw new Error(`ระบบตอบกลับด้วยสถานะ ${response.status}`);
  }

  const result = await response.json();

  if (!result.success) {
    throw new Error(result.message || 'ระบบไม่สามารถดำเนินการได้');
  }

  return result;
}

function showAccessFailure(title, message) {
  userInterface.accessTitle.textContent = title;
  userInterface.accessMessage.textContent = message;
  userInterface.signInLink.classList.remove('hidden');
  userInterface.inventoryApplication.classList.add('hidden');
}

function setInventoryStatus(message, isError = false) {
  userInterface.inventoryStatus.textContent = message;
  userInterface.inventoryStatus.classList.toggle('is-error', isError);
}

// Confirm the user's live permissions before revealing inventory controls.
async function initializeInventoryPage() {
  const storedSession = window.authenticationSession.read();

  if (!storedSession) {
    showAccessFailure(
      'ยังไม่ได้ลงชื่อเข้าใช้',
      'กรุณากลับไปลงชื่อเข้าใช้ก่อนเปิดหน้าสินค้าคงเหลือ'
    );
    return;
  }

  currentIdToken = storedSession.idToken;

  try {
    const result = await sendBackendRequest('authCheck');
    const user = result.user || {};
    const permissions = user.permissions || {};

    if (!permissions.can_withdraw || !user.customer_id) {
      showAccessFailure(
        'ไม่มีสิทธิ์ดูสินค้าคงเหลือ',
        'บัญชีนี้ไม่ได้รับสิทธิ์เบิกสินค้าหรือยังไม่ได้ผูกกับรหัสลูกค้า'
      );
      return;
    }

    window.authenticationSession.save(currentIdToken, user);
    window.vmiPageHeader.showAccount(user.email);
    userInterface.customerLabel.textContent = `รหัสลูกค้า ${user.customer_id}`;
    userInterface.accessCard.classList.add('hidden');
    userInterface.inventoryApplication.classList.remove('hidden');
    await loadInventory();
  } catch (error) {
    console.error('Inventory authentication failed:', error);
    showAccessFailure(
      'ไม่สามารถตรวจสอบสิทธิ์ได้',
      error.message || 'กรุณากลับไปลงชื่อเข้าใช้อีกครั้ง'
    );
  }
}

// One backend read supplies all products; expanding a product is local only.
async function loadInventory() {
  userInterface.refreshButton.disabled = true;
  setInventoryStatus('กำลังโหลดสินค้าคงเหลือ...');

  try {
    const result = await sendBackendRequest('listCustomerInventory');

    if (!Array.isArray(result.products)) {
      throw new Error('ข้อมูลสินค้าคงเหลือไม่สมบูรณ์');
    }

    inventoryProducts = result.products;
    userInterface.totalTires.textContent = String(result.total_tires);
    renderProducts();
  } catch (error) {
    console.error('Inventory load failed:', error);
    setInventoryStatus(
      error.message || 'โหลดสินค้าคงเหลือไม่สำเร็จ กรุณาลองอีกครั้ง',
      true
    );
  } finally {
    userInterface.refreshButton.disabled = false;
  }
}

function createSerialList(product) {
  const list = document.createElement('ul');

  list.className = 'serial-list';

  product.tires.forEach((tire) => {
    const row = document.createElement('li');
    const serial = document.createElement('strong');
    const lot = document.createElement('span');

    serial.textContent = tire.serial_num;
    lot.textContent = tire.lot_num ? `Lot ${tire.lot_num}` : 'Lot —';
    row.append(serial, lot);
    list.append(row);
  });

  return list;
}

// Native details/summary keeps each SKU accessible and keyboard-operable.
function createProductRow(product) {
  const details = document.createElement('details');
  const summary = document.createElement('summary');
  const info = document.createElement('span');
  const code = document.createElement('span');
  const name = document.createElement('span');
  const quantity = document.createElement('span');

  details.className = 'product-row';
  info.className = 'product-info';
  code.className = 'product-code';
  name.className = 'product-name';
  quantity.className = 'product-quantity';
  code.textContent = product.product_code || 'ยังไม่มีรหัสสินค้า';
  name.textContent = product.product_name || 'ยังไม่มีชื่อสินค้า';
  quantity.textContent = `${product.quantity} เส้น`;

  info.append(code, name);
  summary.append(info, quantity);
  details.append(summary);

  // Serial nodes are created only when the customer expands this SKU.
  details.addEventListener('toggle', () => {
    if (details.open && details.children.length === 1) {
      details.append(createSerialList(product));
    }
  });

  return details;
}

function renderProducts() {
  const query = userInterface.inventorySearch.value.trim().toLowerCase();
  const visibleProducts = inventoryProducts.filter((product) => {
    const productText = `${product.product_code} ${product.product_name}`
      .toLowerCase();

    return productText.includes(query) || product.tires.some((tire) => {
      return tire.serial_num.toLowerCase().includes(query);
    });
  });

  userInterface.productList.replaceChildren();

  if (visibleProducts.length === 0) {
    const emptyMessage = document.createElement('p');

    emptyMessage.className = 'empty-state';
    emptyMessage.textContent = inventoryProducts.length === 0
      ? 'ยังไม่มีสินค้าที่พร้อมเบิกในคลังของคุณ'
      : 'ไม่พบสินค้าที่ตรงกับคำค้นหา';
    userInterface.productList.append(emptyMessage);
  } else {
    const fragment = document.createDocumentFragment();

    visibleProducts.forEach((product) => {
      fragment.append(createProductRow(product));
    });

    userInterface.productList.append(fragment);
  }

  setInventoryStatus(
    `พบ ${visibleProducts.length} รุ่น จากทั้งหมด ${inventoryProducts.length} รุ่น`
  );
}

userInterface.refreshButton.addEventListener('click', loadInventory);
userInterface.inventorySearch.addEventListener('input', renderProducts);
initializeInventoryPage();
