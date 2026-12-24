# Application Pages

The repository root remains the authenticated landing page and permission-based
mode selector. Each operational page keeps its HTML, CSS, and JavaScript inside
one focused directory under `pages/`.

```text
pages/
├── receiving/       Sugar-mill tire receiving
├── receiving-documents/  Complete-ABR receiving confirmation paper
├── withdrawal/      Customer tire withdrawal
├── inventory/       Read-only customer stock by product and serial
├── returns/         Authenticated return placeholder; no inventory write
├── admin-accounts/  Authorized-account management
└── admin-erp/       ERP confirmation queue
```

The receiving module is implemented and its core workflow has passed manual
Google Sheets and mobile tests. The withdrawal module includes serial lookup,
camera-photo compression and upload, and batch submission; its first complete
end-to-end test has passed. Customer inventory reads available stock without
editing the Sheet, and the return page has no transaction action. The Admin ERP
module contains the authenticated pending queue and approval interface.
Account management currently remains embedded in the root application.
Every subpage loads the shared rounded header from
`assets/subpage-header.css` and `assets/subpage-header.js`. Its account badge is
shown only after that page has verified the user's access.
The new receiving paper uses the same print family as the withdrawal papers
and awaits a deployed A4 and mobile preview test.
Do not place Apps Script backend files here.

Each completed module follows this naming convention:

```text
<module>/
├── index.html
├── <module>.css
└── <module>.js
```

Examples:

```text
receiving/index.html
receiving/receiving.css
receiving/receiving.js
```

The folder supplies the page context, so names such as `receivingIndex.html`
are unnecessary.
