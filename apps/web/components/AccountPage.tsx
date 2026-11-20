/** The frame of the signed-out account pages (/sign-in, /sign-up, /verify, /forgot, /reset, /invite): the name, and the page. */
export function AccountPage({ title, children }: { title: string; children: React.ReactNode }): React.ReactElement {
  return (
    <main id="main" className="acct__page" data-testid="account-page">
      <header className="acct__brand"><b>Costume AI</b><span>Script breakdown and costume design for film and TV</span></header>
      <h1 className="acct__title">{title}</h1>
      {children}
    </main>
  );
}
