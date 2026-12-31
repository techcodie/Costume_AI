'use client';

/** Vendor Network's "+ Onboard Vendor": the Tailor Network's onboarding form, then the counts are read again. */
import { useRouter } from 'next/navigation';

import { OnboardTailor } from './OnboardTailor';

export function OnboardVendor(): React.ReactElement {
  const router = useRouter();
  return <OnboardTailor label="+ Onboard Vendor" onCreated={() => { router.refresh(); }} />;
}
