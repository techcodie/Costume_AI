import { redirect } from 'next/navigation';

/** Only one screen is built. Everything else lands here and goes there. */
export default function Home() {
  redirect('/scene');
}
