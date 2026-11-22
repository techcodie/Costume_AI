/**
 * A PERSON, ONE WAY (Update 5, Prompt 15h): their name with their role beside
 * it — never their email where a name exists; the email only when no name was
 * ever given, and then as what it is.
 */
export function PersonName({ name, email, role }: { name: string | null; email?: string | null; role?: string | null }): React.ReactElement {
  const shown = name !== null && name.trim() !== '' ? name : (email ?? 'Someone');
  return (
    <span className="fact fact--person" data-testid="person-name">
      {shown}
      {role === undefined || role === null || role === '' ? null : <span className="fact__role">{role.replace('_', ' ')}</span>}
    </span>
  );
}
