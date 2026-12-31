/**
 * SIGNING OUT, FROM ANYWHERE: one call for every Sign out button.
 *
 * The session ends on the server, its cookies are cleared (app/api/account/[...rest], `logout`), and the sign-in
 * opens. A request that fails still goes to the sign-in, which says who, if anyone, is still signed in, so a
 * person is never left on a page that looks signed out and is not.
 *
 * 13 December 2026: signing in as somebody else in the same browser was hard, because the only one-click Sign out
 * was a small word in the side menu (covered by the page on a phone), the top bar's account button still read
 * "Register", and the admin panel had none at all.
 */
export async function signOut(): Promise<void> {
  await fetch('/api/account/logout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }).catch(() => null);
  /* The email builder's templates, layouts, brand, form and signature (components/MailBuilder.tsx) are this person's:
     the next one on this browser does not see them. */
  try {
    for (const key of Object.keys(window.localStorage)) if (key.startsWith('costume.mail.')) window.localStorage.removeItem(key);
  } catch { /* storage off: nothing was kept */ }
  window.location.assign('/sign-in');
}
