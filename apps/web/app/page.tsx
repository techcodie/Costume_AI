import { redirect } from 'next/navigation';

/** `/` opens Home, which says what the product does and what to do first. */
export default function Root() {
  redirect('/dashboard');
}
