/** /forgot — ask for a link to choose a new password; the answer is the same whether or not the email has an account (Update 5, Prompt 6). */
import type { Metadata } from 'next';

import { ForgotPassword } from '../../components/AccountActions';
import { AccountPage } from '../../components/AccountPage';

export const metadata: Metadata = { title: 'Forgot your password — Costume AI' };

export default function Forgot(): React.ReactElement {
  return <AccountPage title="Forgot your password?"><ForgotPassword /></AccountPage>;
}
