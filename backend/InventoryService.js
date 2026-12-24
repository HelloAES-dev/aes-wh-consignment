/**
 * Read-only inventory summary for one authenticated customer.
 *
 * The browser never supplies a customer ID. Its verified account determines
 * which physical tires can be returned to the customer inventory page.
 */

function listCustomerInventory(authorizedUser) {
  const consignment = getWithdrawalConsignmentStructure(getSpreadsheet());
  const lastRow = consignment.sheet.getLastRow();
  const productsByCode = new Map();
  let totalTires = 0;

  if (lastRow > 1) {
    // Preserve leading zeroes in product codes by reading displayed text.
    const rows = consignment.sheet
      .getRange(2, 1, lastRow - 1, consignment.headers.length)
      .getDisplayValues();

    rows.forEach(function (row) {
      const customerId = String(row[consignment.columns.customer_id] || '').trim();
      const status = String(row[consignment.columns.inventory_status] || '')
        .trim()
        .toUpperCase();

      if (customerId !== authorizedUser.customer_id || status !== 'RECEIVED') {
        return;
      }

      const productCode = String(row[consignment.columns.product_code] || '').trim();
      const productName = String(
        row[consignment.columns.product_name_snapshot] || ''
      ).trim();
      const serialNumber = String(row[consignment.columns.serial_num] || '')
        .trim()
        .toUpperCase();
      const lotNumber = String(row[consignment.columns.lot_num] || '').trim();
      const productKey = productCode || `UNSPECIFIED:${productName}`;

      if (!serialNumber) {
        return;
      }

      if (!productsByCode.has(productKey)) {
        productsByCode.set(productKey, {
          product_code: productCode,
          product_name: productName,
          quantity: 0,
          tires: []
        });
      }

      const product = productsByCode.get(productKey);

      product.tires.push({
        serial_num: serialNumber,
        lot_num: lotNumber
      });
      product.quantity += 1;
      totalTires += 1;
    });
  }

  const products = Array.from(productsByCode.values());

  products.forEach(function (product) {
    product.tires.sort(function (first, second) {
      return first.serial_num.localeCompare(second.serial_num);
    });
  });

  products.sort(function (first, second) {
    return first.product_code.localeCompare(second.product_code) ||
      first.product_name.localeCompare(second.product_name, 'th');
  });

  return {
    success: true,
    customer_id: authorizedUser.customer_id,
    total_tires: totalTires,
    product_count: products.length,
    products: products
  };
}
