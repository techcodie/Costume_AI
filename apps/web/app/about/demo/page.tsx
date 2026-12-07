/**
 * ABOUT US · DEMO STUDIO — sir's 7 December "Watch the whole studio work,
 * demo by demo" (his About page `data-pg="demo"`, `window.__DEMO`), inside
 * his About frame. Open to anybody, like the rest of About us.
 *
 * Every word on it is in lib/demo-studio.ts, checked against the app on
 * 8 December 2026: what is built says only what it does and opens the real
 * page; what is not built says "Coming soon" and draws nothing.
 */
import type { Metadata } from 'next';

import { AboutFrame } from '../../../components/about/AboutFrame';
import { DemoStudio } from '../../../components/about/demo/DemoStudio';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Demo Studio · About us · CostumeAI Studio' };

export default function DemoStudioPage(): React.ReactElement {
  return (
    <AboutFrame current="demo" title="Demo Studio">
      <DemoStudio />
    </AboutFrame>
  );
}
