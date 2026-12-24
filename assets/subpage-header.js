// Show the account in a shared header only after the page verifies access.
window.vmiPageHeader = Object.freeze({
  showAccount(emailAddress) {
    const account = document.getElementById('pageAccount');
    const email = document.getElementById('pageAccountEmail');
    const normalizedEmail = String(emailAddress || '').trim();

    if (!account || !email || !normalizedEmail) {
      return;
    }

    email.textContent = normalizedEmail;
    account.setAttribute('aria-label', `บัญชี ${normalizedEmail}`);
    account.title = normalizedEmail;
    account.hidden = false;
  }
});
