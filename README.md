# Consignment Withdrawal System

## Project status

Foundation phase. GitHub Pages deployment, Google Sign-In, permission-based home
navigation, and the first ADMIN account-management module are implemented. The
receiving backend and mobile scanning interface are implemented and manually
verified with real Sheet rows and scanner hardware. Same-request retry and
simultaneous-scan reliability tests remain before production sign-off. The
withdrawal batch backend, Shared Drive photo upload, and mobile withdrawal page
have passed their first complete end-to-end test. Batch retry, rejection,
multi-item, and concurrency tests remain before production sign-off. The Admin
ERP backend now lists grouped pending batches and confirms an entire batch with
locking, audit fields, and idempotent retries. Its dedicated queue interface is
implemented and has passed the first deployed acceptance test with two
withdrawal batches. Google Chat notification and its Admin-ERP delivery-status
indicators are implemented. A fresh `TEST-003` withdrawal passed the first
Chat delivery test; multi-product, failure, and Admin-link tests remain.
The pre-Supabase customer navigation, read-only stock screen, and return
placeholder are implemented locally and await deployed mobile acceptance tests.

## Purpose

Track serialized tires from warehouse shipment through sugar-mill receiving and customer withdrawal.

```text
Warehouse shipment
    -> sugar-mill receiving
    -> customer withdrawal request
    -> admin ERP confirmation
```

## Users

- Warehouse staff: create consignment item records before shipment.
- Sugar-mill checker: scan every tire QR code when tires arrive.
- Customer user: scan a tire serial number, attach a photo, and submit a withdrawal request.
- Customer user: view available tires by product and expand each product's serials.
- Admin: manage accounts and confirm completed ERP orders for withdrawals.

## Current technical constraints

- Google Sheets is the first database.
- Google Apps Script is the first backend.
- The frontend is a mobile web app.
- A 2D scanner connects to a phone over USB-C and behaves like a keyboard.
- Tire serial QR content is the primary identifier at the sugar mill and customer site.
- The current tire serial format is exactly 10 uppercase English letters or
  digits, such as `D001000955` or `TN05200154`.
- Photos are stored in the company Google Drive or Shared Drive.
- Shared Drive uploads use the Apps Script Advanced Drive service with
  `supportsAllDrives` enabled, with a built-in Drive-folder fallback for
  deployments where the Advanced Drive create method has not propagated its
  authorization yet.
- Google Chat receives one grouped summary notification per withdrawal batch;
  photos and serial-level details remain in the authenticated Admin page.
- A submitted withdrawal can open read-only A4 withdrawal and warranty
  documents. Their ABR reference comes from `abr_num` in the inventory and
  withdrawal sheets; the current customer address comes from the master.
- Receiving checkers can preview and print a read-only A4 receiving
  confirmation after every active tire on the ABR has been received. One ABR
  represents one trip, and the paper totals actual received tires by product.
- Customer stock is a read-only view of `RECEIVED` tires filtered by the
  authenticated customer's ID. The return page is an informational placeholder
  and cannot change inventory.
- One optional PR code and image can be attached to a withdrawal batch before
  scanning tires; the required per-tire photos remain separate.

Required Apps Script properties:

```text
SPREADSHEET_ID
GOOGLE_CLIENT_ID
WITHDRAWAL_PHOTO_FOLDER_ID
WITHDRAWAL_PR_FOLDER_ID
GOOGLE_CHAT_WEBHOOK_URL
ADMIN_ERP_BASE_URL
```

`WITHDRAWAL_PHOTO_FOLDER_ID` identifies the company Drive folder that is
allowed to store withdrawal photos. The backend rejects files outside it.
`WITHDRAWAL_PR_FOLDER_ID` identifies a separate company Drive folder for
optional customer PR images. Set it before using the PR upload control.
`GOOGLE_CHAT_WEBHOOK_URL` must contain the rotated incoming webhook and must
never be committed to source control. `ADMIN_ERP_BASE_URL` is the deployed
Admin queue URL placed on each Chat card.

## Current authentication and access management

- Google Identity Services renders the sign-in button on the root page.
- A short-lived ID token is kept in same-tab `sessionStorage` so an authorized
  user can open an operational page without placing credentials in a URL.
- Apps Script verifies the Google ID token and checks
  `CONFIG : อีเมลที่ได้รับสิทธิ์`.
- Backend permissions determine which application modes are visible; workers
  do not select their own permissions.
- An active account with `is_admin = TRUE` can search the customer master, add
  authorized accounts, and activate or deactivate accounts without deleting
  rows.
- Thai is the primary user-facing language.

## Planned lifecycle

```text
READY_TO_SHIP
    -> RECEIVED
    -> WITHDRAWN
```

The withdrawal transaction has a separate administrative lifecycle:

```text
SUBMITTED
    -> APPROVED
```

The customer can use the tire immediately after a successful withdrawal
submission. `APPROVED` records that an internal Admin completed the separate
ERP order; it is not a pre-withdrawal permission.

Admin confirmation is intentionally simple in version one: after checking the
separate ERP system, an authorized Admin opens the request from the Chat link
and clicks `APPROVED`. The application does not integrate with the ERP or
require an in-app checklist.

## Documentation map

- `docs/AGENT_BLUEPRINT.md` — reusable project-start blueprint and interview checklist.
- `docs/DATA_MODEL.md` — sheets, columns, identifiers, and statuses.
- `docs/BUSINESS_RULES.md` — workflow rules, permissions, and failure behavior.
- `docs/UI_DESIGN.md` — screens and interaction behavior.
- `docs/TEST_PLAN.md` — acceptance scenarios before deployment.
- `docs/NEXT_MIGRATION.md` — future Supabase/database migration strategy and
  Google Sheets reporting model.
- `docs/WAREHOUSE_REGISTRATION_BLUEPRINT.md` — reusable handoff specification
  for building the warehouse ORD/LOT/SERIAL registration section.
- `docs/project-roadmap/` — owner-facing HTML progress checklist for the three operational flows and supporting foundation work.
- `docs/project-log/` — daily project summaries created with `SUMMARIZE`.
- `AGENTS.md` — coding and Codex working instructions.

## Frontend structure

The authenticated landing page stays at the repository root because it is the
public application entry point. Operational pages are organized separately:

```text
index.html
style.css
script.js
pages/
├── receiving/
├── receiving-documents/ # Complete-ABR receiving confirmation paper
├── withdrawal/       # Scan, photo upload, and batch submission
├── inventory/        # Read-only customer stock and serials
├── returns/          # Return placeholder with no write action
├── withdrawal-documents/ # Read-only withdrawal and warranty papers
├── admin-accounts/
└── admin-erp/        # Pending withdrawal queue and ERP confirmation
```

GitHub Actions publishes the root entry files and the complete `pages/` and
`assets/` directories, plus the owner-facing project roadmap at
`docs/project-roadmap/`. Backend files and the remaining project documentation
are not included in the GitHub Pages artifact.

## Apps Script backend structure

The Apps Script source is isolated in `backend/` so the repository root stays
focused on the public frontend. Each file has one primary responsibility:

```text
backend/
├── appsscript.json
├── Code.js                 # HTTP entry points and action routing
├── Config.js               # Sheet names, columns, limits, and statuses
├── AuthService.js          # Google token and permission verification
├── AccountService.js       # Authorized-account administration
├── AdminApprovalService.js # Admin ERP queue and batch confirmation
├── ChatService.js          # Grouped Google Chat notification and audit state
├── ReceivingService.js     # Consignment receiving workflow
├── ReceivingDocumentService.js # Read-only complete-ABR receipt
├── WithdrawalService.js    # Customer withdrawal workflow
├── InventoryService.js     # Read-only customer stock summary
├── WithdrawalDocumentService.js # Authorized print data for both papers
├── SheetRepository.js      # Google Sheets access and row mapping
├── DriveService.js         # Withdrawal-photo validation
└── CoreUtils.js            # Shared request, response, and value helpers
```

The local `.clasp.json` uses `backend` as its `rootDir`. Run `clasp.cmd push`
from the repository root; clasp will synchronize only the files inside
`backend/`. The local `.clasp.json` contains the Apps Script project ID and
must remain excluded from Git.

After adding or changing Apps Script OAuth scopes, run
`authorizeBackendServices` once from the Apps Script editor as the deployment
owner. The function makes read-only calls to Sheets, the configured withdrawal
photo folder, and Google's token-verification endpoint so the owner can grant
every required permission and confirm access to the Shared Drive folder. It
uses Apps Script's granular OAuth scope check to force a consent prompt when
Drive write permission was previously skipped.

## Deliberately postponed

- PostgreSQL or Supabase migration.
- Full offline-first synchronization.
- Interactive Google Chat approval buttons.
- Automated invoice or Postman integration.
