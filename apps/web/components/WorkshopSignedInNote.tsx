/**
 * THE OTHER SIGN-IN, SAID (Update 3, Prompt 4b): a member page opened in a
 * browser that holds a WORKSHOP's desk session and no member one says so, with
 * the way back to the desk — the counterpart of the desk's own gate, which says
 * the same about a member's cookie (TailorShell). Renders nothing otherwise.
 *
 * It reads whether the workshop's cookie is there and unexpired, nothing more;
 * the API decides on every request whether the link behind it still opens the
 * desk.
 */
import Link from 'next/link';

import { readTailorSession } from '../lib/tailor-session';

export async function WorkshopSignedInNote(): Promise<React.ReactElement | null> {
  if (await readTailorSession() === null) return null;
  return (
    <p className="panel__detail" data-testid="workshop-browser">
      This browser is signed in to a workshop&rsquo;s desk, not to a production. <Link href="/tailor">Go to the Tailor Desk</Link>, or
      sign in below as a member of a production.
    </p>
  );
}
