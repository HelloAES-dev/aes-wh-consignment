# UI Design

## Design goals

- Mobile-first.
- Thai is the primary user-facing language; English may remain in technical identifiers and optional secondary text.
- Fast for barcode scanning.
- One clear next action.
- Large touch targets.
- Visible success and failure feedback.
- Separate customer, receiving-checker, and admin capabilities.

## Authentication screen

The first screen is a Google sign-in gate. The application must not show customer or admin data before authentication succeeds.

The signed-out root page uses the AES light-blue visual system: a compact
application header and one modest centered Google sign-in card. A small lock
icon marks the card; there is no large welcome illustration or second panel.
The card and Google button fit the width of a phone.
After authentication, the normal permission-based menu layout takes over.

The current prototype renders the Google Identity Services button on the root
page. After Google returns an ID token, the frontend sends an `authCheck`
request to the Apps Script web app. The scanner remains hidden until the
backend confirms that the account is active in `CONFIG : อีเมลที่ได้รับสิทธิ์`.

## Customer withdrawal screen

```text
Google sign-in
    -> Optionally enter PR document code and photograph the PR
    -> Scan serial
    -> Show matched tire
    -> Take photo
    -> Confirm request
    -> Show submitted status
```

After a successful confirmation, the tire is immediately treated as
`WITHDRAWN`. The customer does not wait for the Admin ERP-confirmation step.
The completion card shows a green confirmation mark, the saved customer code
and name, product-level quantities, the total tire count, and the backend's
submission timestamp in Bangkok time. It offers document printing and a new
withdrawal. The summary uses the committed batch response, including retries,
instead of rebuilding quantities from the browser draft.

Customer input is limited to:

```text
pr_document_code (optional, once per batch)
pr_image (optional, once per batch)
serial_num
photo
```

The email and customer identity are displayed as read-only values from the authenticated account.

After a successful submission, a print link opens a read-only A4 preview with
two document choices: `เอกสารยืนยันการเบิกสินค้า` and
`เอกสารยืนยันการรับประกัน`. The top-right titles break after
`เอกสารยืนยัน`. Both product tables use 12 pt text, vertical dividers,
header top/bottom rules, and one bottom rule after the final item. There are
no horizontal rules between item rows. Only the selected paper prints. The customer block uses
the current master address; both papers share the ABR number, email, and
serial-level product rows. Product code and name appear on every serial row.
Signatures are `ผู้เบิกสินค้า` and `ผู้รับสินค้า`.

The implemented mobile workflow verifies each scanned serial with the backend
before adding it to the draft batch. Selecting or taking a photo automatically
resizes it, converts it to JPEG, and uploads it. The final submit button remains
disabled until every draft item has a verified Drive file ID. An uncertain
network retry reuses the same photo-upload ID or batch request ID.
The receiving and withdrawal scanner headings read `สแกน QR Code สินค้า`.
The withdrawal batch heading reads `รายการเบิกสินค้า`.

Withdrawal controls distinguish two cancellation scopes:

- `ลบรูป` clears only the current item's photo so a replacement can be taken.
- `นำรายการนี้ออก` removes only that tire from the unsent withdrawal batch.
- `ยกเลิกรอบเบิก` clears the complete unsent draft batch.

Already-uploaded temporary photos are not deleted automatically by these local
draft actions; the backend keeps uploaded files auditable in the Shared Drive.

Customer navigation links the home screen, stock view, withdrawal, and a
return placeholder. On phones it stays at the bottom with large touch targets;
each destination has a recognizable icon and the current page is highlighted.
On wider screens it appears as a compact row above the workflow. These customer
pages use the Home tab instead of a separate back-to-menu link. The device's
Back control continues to follow browser history, while the Home tab also works
when a page was opened directly. The scanner remains the primary withdrawal
action. A navigation link asks for confirmation before discarding an unsent
scanned batch.

## Customer stock screen

The read-only stock screen shows the authenticated customer's available tire
count and one card per product code. Each card shows the product name and tire
quantity. Expanding it reveals serial and lot numbers without another backend
request. Search accepts a product code, product name, or serial. Empty and
connection-failure states have explicit messages and a reload button.

Only `RECEIVED` tires appear as available stock. Customer identity is resolved
by the backend; the browser does not submit a customer ID for this query.

## Return placeholder

The return destination is visible to customer withdrawal accounts but clearly
states that returns cannot be recorded yet. It contains no scanner or submit
button. The future return actor is a withdrawal-authorized customer user.

The optional PR panel appears above the withdrawal scanner. It has a text box
for the PR document code and one camera/image control with a preview, upload
status, retry, and remove action. The customer can leave either or both PR
fields blank. The panel never replaces the required per-tire photo. A selected
PR image that fails to upload remains visible until retried or removed.

## Receiving screen

The receiving screen is continuous scan mode, not a list that requires clicking each item.

```text
Receiving batch
Scanned count
Accepted count
Duplicate count
Error count
Last scan result
Always-focused scanner input
```

The 2D USB-C scanner should be configured to send an Enter suffix after each QR value. After every scan, the input is cleared and refocused.

The page generates one `receiving_batch_id` per receiving session and one
stable `client_request_id` per scan. If the network result is uncertain, the
scanner is paused and the worker retries the same request ID before continuing.
The page displays scanned, accepted, duplicate, and error counts plus the ten
most recent results. Starting a new batch clears only this local display state;
it never deletes Sheet records.

An accepted scan changes the matching inventory item from `READY_TO_SHIP` to
`RECEIVED`. There is no manual shipment button for a driver or warehouse
worker.

The receiving screen links to a separate read-only confirmation paper. The
checker enters any serial from the ABR; the latest accepted scan is prefilled
for convenience. The backend shows a received/expected count and hides the
paper until every active tire on that ABR is received. The A4 paper follows
the AES delivery-note design with product-level actual quantities and two
signature spaces: `ผู้ส่งมอบสินค้า` and `ผู้ตรวจรับสินค้า`. Each signer can
write a name, position, and date. Printing has no write side effect.

## Admin screen

The ADMIN account-management screen shows:

- New-account email input.
- Permission checkboxes for withdrawal, receiving, and internal ADMIN access.
- Searchable customer selector using customer code or name.
- Current authorized accounts with customer names.
- Edit-access action for changing permissions and the linked customer while keeping
  the Google email unchanged.
- Activate or deactivate action; no delete action.
- A larger type scale for headings, labels, form controls, account details, and
  actions so the information remains comfortable to read on laptop screens.

The ERP-confirmation screen shows:

- Pending withdrawal batches.
- An optional batch PR code and photo link when the customer supplied them.
- Customer code and name.
- Grouped product lines and quantities.
- Submission timestamp.
- A link or detail view for serials and uploaded photos.
- One `APPROVED` button after the Admin checks the separate ERP system.
- Two compact counters for pending batches and total tires.
- Oldest pending batches first.
- Expandable serial details with Drive photo links instead of automatically
  loading every image.
- An optional `?batch=<withdrawal_batch_id>` URL that focuses the batch linked
  from Google Chat after normal authentication succeeds.
- A short confirmation dialog before the approval request is submitted.

After approval succeeds, the card is removed from the pending queue and the
counters update. A backend or network failure leaves the card available for a
safe retry.

Each pending card also shows Google Chat delivery independently from approval:

- Green: `แจ้ง Google Chat แล้ว` (`SENT`)
- Amber: `รอแจ้ง Google Chat` (`PENDING` or unknown)
- Red: `ส่ง Google Chat ไม่สำเร็จ` (`FAILED`)

A red Chat state does not disable the approval button or remove the batch.
Version one deliberately has no automatic retry button.

The first deployed Admin-ERP acceptance test passed on 2026-11-24. Two
withdrawal batches were displayed, approved, removed from the pending queue,
and written with the Admin identity and approval timestamp.

The first version does not include an in-app checklist, ERP integration, or
photo attachments in the Google Chat card. The Chat card contains only the
grouped summary and Admin web-app link.

The browser may hide this section for non-admin users, but backend authorization remains mandatory.

## Permission-based home screen

Users do not choose whether they are an admin or worker. The backend returns
the permissions associated with the authenticated email, and the frontend
displays every allowed mode.

```text
is_admin = TRUE
    -> Admin account management
    -> Admin approval

can_receive = TRUE
    -> Receiving

can_withdraw = TRUE
    -> Withdrawal
```

The home screen has one heading, `เลือกส่วนงานของคุณ`, and no sidebar. A thin gray rule
separates the blue tire-stack mark from `AES VMI SYSTEM` in the compact app bar. Its mode
groups are `หน้างาน` (receiving, withdrawal, inventory, returns) and
`จัดการระบบ` (account management, ERP confirmation). A group is omitted when
the signed-in user has no allowed mode in it. Backend permissions remain the
source of truth for access.

Mode choices are compact horizontal buttons with a decorative SVG icon, Thai
label, and chevron. They form two columns on wide screens and one column on
phones. The signed-in email appears in the app bar on desktop; the mobile bar
shows an account icon with an accessible account label so the address cannot
wrap into the brand. There is no dropdown behavior on that icon.
The two worker mode labels are `รับเข้าสินค้า` and `เบิกใช้สินค้า`.

The receiving and withdrawal worker pages use the same Kanit typeface,
light theme, tire-stack brand mark, and compact header as the mode chooser.
Every work page and document preview uses the same rounded AES brand bar with
the thin gray logo divider. The account badge appears only after that page's
backend access check succeeds. Receiving, Admin, and document pages retain a
back link below the bar; customer pages use their shared navigation instead.
Document preview headers and back links are hidden when printing; only the A4
paper is printed.
Their scanner cards have a large decorative icon and a distinct accent color:
green for receiving and blue for withdrawal. The scanner input remains the
primary action. Internal
account management and ERP confirmation screens retain their existing layout.

## Page organization

The repository-root `index.html` remains the authenticated landing page and
permission-based mode selector. Operational interfaces are organized under
`pages/`, with one directory per page:

```text
pages/receiving/
pages/withdrawal/
pages/admin-accounts/
pages/admin-erp/
```

Each completed page keeps its own readable `index.html`, `<module>.css`, and
`<module>.js`. For example, the receiving page uses
`receiving/index.html`, `receiving/receiving.css`, and `receiving/receiving.js`.
Authentication and backend authorization must still be validated when entering
any operational page; a page URL never grants permission.

The root page keeps the short-lived Google ID token in same-tab
`sessionStorage` for navigation to operational pages. Tokens must never appear
in URLs or `localStorage`. Every operational page calls `authCheck` again before
showing controls, and every business action remains authorized by the backend.

## Google Chat link

New customer requests generate a Chat notification containing a link to the
Admin web app. The link opens the relevant request; the Admin must still
authenticate and confirm the ERP process inside the web app.

## Visual direction

- Use `Kanit` as the primary user-interface font, matching the existing AES
  warehouse application.
- Use shared CSS color tokens, layered light surfaces, subtle borders, compact
  radii, and clear blue focus states from the existing warehouse design
  language.
- Use a calm, high-contrast warehouse interface.
- Keep body text at least 16px.
- Use green for accepted/available, amber for pending, and red for rejected/error.
- Avoid dense tables on mobile; use stacked cards and scan-result rows.
- Keep the scanner control visible without scrolling.
- Keep vertical page scrolling available for long forms and account lists;
  do not copy the 3D application's full-screen `overflow: hidden` rule.

## Open decisions

- Final product name and logo.
- Whether customer users can submit multiple tires in one batch before confirming.
- Whether receiving requires a selected customer/site before scanning.


