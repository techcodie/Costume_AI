'use client';

/**
 * A PERSON'S OWN PLACE, PHONE AND KYC (0165), on Settings.
 *
 * The platform team's Users page (sir's CMS) shows each person's country,
 * state, city and phone, and its approval queue checks KYC documents; this is
 * where a person gives them. Nothing here is anybody else's: the API reads and
 * writes only the signed-in person. A document goes straight to storage under
 * the person's own key and is opened only by the platform team, through a
 * link that lasts minutes, every look of which is logged.
 */
import { useEffect, useState } from 'react';

interface Place { phone: string | null; country: string | null; state: string | null; city: string | null }
interface Kyc { status: 'not_submitted' | 'pending' | 'verified' | 'rejected'; documents: { kind: 'aadhaar' | 'pan'; uploadedAt: string }[] }

const KYC_WORDS: Record<Kyc['status'], string> = {
  not_submitted: 'Not submitted. Upload your Aadhaar and PAN card to be verified.',
  pending: 'Waiting for the CostumeAI team to check your documents.',
  verified: 'Verified by the CostumeAI team.',
  rejected: 'Not accepted. Upload clearer pictures of your documents and they will be checked again.',
};
const MAX = 5 * 1024 * 1024;

export function MyPlaceAndKyc(): React.ReactElement {
  const [place, setPlace] = useState<Place>({ phone: null, country: null, state: null, city: null });
  const [placeNote, setPlaceNote] = useState<string | null>(null);
  const [kyc, setKyc] = useState<Kyc | null>(null);
  const [kycNote, setKycNote] = useState<string | null>(null);

  useEffect(() => {
    void fetch('/api/me/place', { cache: 'no-store' }).then(async (r) => { if (r.ok) setPlace(await r.json() as Place); });
    void fetch('/api/me/kyc', { cache: 'no-store' }).then(async (r) => { if (r.ok) setKyc(await r.json() as Kyc); });
  }, []);

  const save = async (): Promise<void> => {
    setPlaceNote('Saving…');
    const r = await fetch('/api/me/place', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(place) }).catch(() => null);
    const b = (await r?.json().catch(() => null)) as { error?: string } | null;
    setPlaceNote(r?.ok === true ? 'Saved.' : b?.error ?? 'Nothing was saved. Try again.');
  };

  const upload = (kind: 'aadhaar' | 'pan', file: File | undefined): void => {
    if (file === undefined) return;
    if (file.size > MAX) { setKycNote('A document is 5 MB at most.'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      setKycNote('Uploading…');
      void fetch('/api/me/kyc', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, dataUrl: reader.result }) })
        .then(async (r) => {
          const b = (await r.json().catch(() => null)) as { error?: string } | null;
          if (!r.ok) { setKycNote(b?.error ?? 'The document was not uploaded.'); return; }
          setKycNote(`${kind === 'aadhaar' ? 'Aadhaar' : 'PAN card'} uploaded.`);
          const k = await fetch('/api/me/kyc', { cache: 'no-store' });
          if (k.ok) setKyc(await k.json() as Kyc);
        });
    };
    reader.readAsDataURL(file);
  };

  const field = (k: keyof Place, label: string, type = 'text'): React.ReactElement => (
    <label className="dcreate__field">
      <span>{label}</span>
      <input className="phx__input" type={type} value={place[k] ?? ''} onChange={(e) => setPlace({ ...place, [k]: e.target.value })} data-testid={`my-place-${k}`} />
    </label>
  );
  const has = (k: 'aadhaar' | 'pan'): boolean => kyc?.documents.some((d) => d.kind === k) === true;

  return (
    <>
      <section className="plan__settings" aria-label="Where you are" data-testid="settings-place">
        <h3 className="iws__title">Where you are</h3>
        <div className="dcreate__fields">
          {field('city', 'City')}{field('state', 'State or region')}{field('country', 'Country')}{field('phone', 'Phone (with + and country code)', 'tel')}
        </div>
        <p><button type="button" className="button button--sm" onClick={() => void save()} data-testid="my-place-save">Save</button>{placeNote !== null ? <span role="status" style={{ marginLeft: 10 }}>{placeNote}</span> : null}</p>
      </section>
      <section className="plan__settings" aria-label="Verification" data-testid="settings-kyc">
        <h3 className="iws__title">Verification (KYC)</h3>
        <p data-testid="settings-kyc-status">{kyc === null ? 'Reading…' : KYC_WORDS[kyc.status]}</p>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
          {(['aadhaar', 'pan'] as const).map((k) => (
            <label key={k} className="dcreate__field">
              <span>{k === 'aadhaar' ? 'Aadhaar' : 'PAN card'}{has(k) ? ' · uploaded' : ''}</span>
              <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" onChange={(e) => upload(k, e.target.files?.[0])} data-testid={`my-kyc-${k}`} />
            </label>
          ))}
        </div>
        {kycNote !== null ? <p role="status">{kycNote}</p> : null}
        <p className="know__hint">Only the CostumeAI team can open your documents, and every time they do it is written in their log.</p>
      </section>
    </>
  );
}
