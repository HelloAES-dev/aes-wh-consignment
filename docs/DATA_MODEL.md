# Data Model

This is the Google Sheets data model. Names use lowercase `snake_case` for portability to SQL and APIs. The existing tab names are preserved because they are already part of the team's workflow.

## Current sheets

The workbook currently contains:

```text
CONFIG : อีเมลที่ได้รับสิทธิ์
CONFIG : ข้อมูล Master
MAIN : สินค้าฝากขาย
LOG : สินค้าที่ถูกขอเบิก
LOG : รับเข้าสินค้าฝากขาย
MASTER : Customer
MASTER : Stock By Lot
```

## Sheet: `CONFIG : อีเมลที่ได้รับสิทธิ์`

This sheet maps authenticated Google accounts to customers and permissions.

```text
user_id
email
customer_id
role
can_withdraw
can_receive
is_admin
is_active
created_at
created_by
updated_at
updated_by
```

Permission meanings:

```text
can_withdraw = TRUE  -> access the withdrawal module
can_receive = TRUE   -> access the receiving module
is_admin = TRUE      -> access internal ADMIN functions
```

One email remains one row and may have more than one permission. The frontend
must display capabilities returned by the backend instead of asking users to
choose access after sign-in.

The `role` column is temporarily retained for migration compatibility. The
backend prefers explicit permission columns and falls back to `role` only when
all three permission cells are blank. Remove `role` only after every existing
account has been migrated and tested.

## Sheet: `MAIN : สินค้าฝากขาย`

One row represents one physical consigned tire.

```text
consignment_item_id
abr_num
customer_id
customer_name_snapshot
lot_num
product_code
product_name_snapshot
serial_num
inventory_status
shipped_at
received_at
received_by_user_id
received_by_email
created_at
created_by
updated_at
updated_by
```

Recommended first-version `inventory_status` values:

```text
READY_TO_SHIP
RECEIVED
WITHDRAWN
VOID
```

The customer stock page is a read-only view of this sheet. It groups only
`RECEIVED` rows for the authenticated account's `customer_id` by product code,
then displays each tire's serial and lot. It adds no Sheet columns or new tab.
The return page does not yet create records or change inventory status.

There is no manual `SHIPPED` transition in the first version. Warehouse staff
register the tire as `READY_TO_SHIP`; the receiving scan at the customer site
is the trusted physical-arrival event and changes it to `RECEIVED`.

The existing `shipped_at` column is retained for compatibility with the
current sheet layout, but the first version does not require a user to populate
it or to confirm dispatch manually.

The `abr_num` header replaces the former `ord_num` header. Both the inventory
and withdrawal-log sheets must use the new header before deploying this code.

`serial_num` is normalized to uppercase and must contain exactly 10 English
letters or digits. Letter and digit positions may vary, and either type may
appear alone. Examples: `D001000955` and `TN05200154`.

## Sheet: `LOG : สินค้าที่ถูกขอเบิก`

One row represents one withdrawal transaction for one serial number.

```text
withdrawal_id
client_request_id
withdrawal_batch_id
consignment_item_id
abr_num
customer_id
customer_name_snapshot
lot_num
product_code
product_name_snapshot
serial_num
withdrawn_by_user_id
withdrawn_by_email
submitted_at
request_status
approved_by_user_id
approved_by_email
approved_at
rejection_reason
photo_drive_file_id
photo_drive_url
photo_uploaded_at
photo_upload_status
chat_notification_status
chat_notified_at
chat_message_name
admin_notes
updated_at
pr_document_code
pr_drive_file_id
pr_drive_url
pr_uploaded_at
```

Recommended `request_status` values:

```text
SUBMITTED
APPROVED
REJECTED
CANCELLED
```

`SUBMITTED` means the customer has completed the withdrawal request and the
physical inventory has already changed to `WITHDRAWN`. `APPROVED` means an
internal Admin confirms that the separate ERP order has been created. It is
not permission that the customer must wait for before using the tire.

`withdrawal_batch_id` groups all serial rows submitted together by one
customer. The backend uses that value to create one grouped Google Chat order
notification and calculates product quantities from the rows in the batch.
There is no additional order-summary sheet in the first version.

One optional customer PR belongs to the complete withdrawal batch, not to an
individual tire. `pr_document_code` is text and may be supplied without an
image; the image may also be supplied without a code. When present, the same
PR code and verified Drive metadata are copied to every serial row in that
batch. All four fields stay blank when the PR step is skipped. The image is
stored in the company folder configured by `WITHDRAWAL_PR_FOLDER_ID`; the
Sheet stores only its Drive ID, URL, and upload time. Existing rows remain
blank in these new columns.

One batch-level `client_request_id` is stored on every row in that batch. A
retry with the same ID returns the existing batch rows instead of writing or
withdrawing them again.

The existing `approved_by_user_id`, `approved_by_email`, and `approved_at`
columns are retained for this ERP-confirmation event. No additional approval
columns are required for the first version.

`abr_num` is copied from the consignment item when the withdrawal is submitted.
The withdrawal confirmation and warranty papers share this reference and the
`withdrawal_batch_id`. Customer address is read from the current
`MASTER : Customer` row when the papers are opened.

Recommended `photo_upload_status` values:

```text
PENDING
UPLOADED
FAILED
```

The Chat notification contains only a compact customer/product/quantity
summary, submission time, and Admin web-app link. Photos remain in Drive and
the full serial-level details remain in the authenticated Admin page.

`photo_drive_file_id` must resolve to an image directly inside the Drive folder
identified by the `WITHDRAWAL_PHOTO_FOLDER_ID` Script Property. The backend
derives `photo_drive_url` and `photo_uploaded_at` from Drive after verification.

Recommended `chat_notification_status` values:

```text
PENDING
SENT
FAILED
```

## Sheet: `LOG : รับเข้าสินค้าฝากขาย`

One row represents one arrival scan attempt, including duplicate or invalid scans.

```text
receiving_id
receiving_batch_id
consignment_item_id
serial_num
customer_id
received_by_user_id
received_by_email
received_at
receiving_status
error_code
notes
created_at
```

Recommended `receiving_status` values:

```text
RECEIVED
DUPLICATE
NOT_FOUND
WRONG_CUSTOMER
ALREADY_WITHDRAWN
INVALID
```

The receiving frontend generates a stable `client_request_id` for each scan.
The backend stores it as `receiving_id` with an `RCV-` prefix, so retrying the
same request cannot append a second log row or repeat the inventory transition.
`receiving_batch_id` groups all scans performed during one receiving session.

The receiving confirmation is derived from `MAIN : สินค้าฝากขาย`; it has no
new Sheet tab. One ABR is one delivery trip. Its active rows are the expected
tires, and every row must have a valid `received_at` with status `RECEIVED` or
`WITHDRAWN` before the paper can be printed. The product table totals actual
accepted serials. The customer name and address come from `MASTER : Customer`.
This completion check assumes warehouse registration has already written the
full ABR trip to `MAIN`; it does not compare against a separate delivery-note
quantity in the warehouse application.

## Master data sources

### Sheet: `MASTER : Stock By Lot`

The current stock-by-lot master has these exact headers, in this order:

```text
Product Code
Product Name
Unit
Lot No.
Created Date
Input Amount
Ref Code
Location
Remaining
```

Warehouse lookups should map these headers by name rather than fixed column
position. `Lot No.` identifies the scanned lot; `Product Code` and
`Product Name` provide its product identity. Product codes such as `000001`
must remain text so leading zeros are preserved. A lot may have multiple
stock rows for different locations or references, so the warehouse lookup
must handle more than one matching row without arbitrarily choosing one.

### Sheet: `MASTER : Customer`

The account manager searches this sheet using these confirmed headers:

```text
รหัสลูกค้า
ชื่อลูกค้า
```

The sheet also includes address, contact, credit, payment, account-owner, and
customer-category fields. Those additional fields are not currently returned
to the account-management screen.

## Inventory and transaction state relationship

The physical inventory state and the administrative withdrawal transaction
state are intentionally separate:

```text
MAIN.inventory_status:
READY_TO_SHIP -> RECEIVED -> WITHDRAWN

LOG withdrawal.request_status:
SUBMITTED -> APPROVED
```

## Key relationships

```text
CONFIG : อีเมลที่ได้รับสิทธิ์.customer_id
    -> MAIN : สินค้าฝากขาย.customer_id
    -> LOG : สินค้าที่ถูกขอเบิก.customer_id

MAIN : สินค้าฝากขาย.consignment_item_id
    -> LOG : รับเข้าสินค้าฝากขาย.consignment_item_id
    -> LOG : สินค้าที่ถูกขอเบิก.consignment_item_id
```

## Open decisions

- Confirm whether the existing warehouse app will write directly into `MAIN : สินค้าฝากขาย`.
- `user_id` is generated by the backend as `USR-<UUID>` when an admin creates
  an account.
- Confirm whether receiving and customer-user data should remain in this same workbook.


