/**
 * COSTUME AI'S DEMO PAGE (0248; the client's assistant v2, tabs 13 and 15): what the chat's "Book a demo" opens here.
 * Open to anybody, signed in or not; the heading, slots and tutorials are the admin's (/admin ▸ Site ▸ Assistant ▸
 * Share and demo), and a request lands in Leads.
 */
import type { Metadata } from 'next';

import { DemoPage } from '../../components/studio/DemoPage';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Book a demo · CostumeAI Studio' };

export default function CostumeAiDemoPage(): React.ReactElement {
  return <DemoPage siteId={null} />;
}
