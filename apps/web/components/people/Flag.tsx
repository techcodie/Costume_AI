/**
 * His `flag(code)` (7 December Community): an 18x12 flag for the Global
 * forum's eleven countries, drawn as his file draws it. A person's flag is
 * shown only when their place names one of these countries; otherwise none.
 */
const FLAGS: Readonly<Record<string, React.ReactNode>> = {
  IN: <><rect width="18" height="4" fill="#ff9933" /><rect y="4" width="18" height="4" fill="#fff" /><rect y="8" width="18" height="4" fill="#138808" /><circle cx="9" cy="6" r="1.5" fill="none" stroke="#000a8c" strokeWidth=".6" /></>,
  GB: <><rect width="18" height="12" fill="#012169" /><path d="M0 0L18 12M18 0L0 12" stroke="#fff" strokeWidth="2.4" /><path d="M0 0L18 12M18 0L0 12" stroke="#c8102e" strokeWidth=".9" /><path d="M9 0v12M0 6h18" stroke="#fff" strokeWidth="4" /><path d="M9 0v12M0 6h18" stroke="#c8102e" strokeWidth="2.2" /></>,
  US: <><rect width="18" height="12" fill="#fff" /><path d="M0 1h18M0 3h18M0 5h18M0 7h18M0 9h18M0 11h18" stroke="#b22234" strokeWidth="1" /><rect width="8" height="6.5" fill="#3c3b6e" /></>,
  FR: <><rect width="6" height="12" fill="#0055a4" /><rect x="6" width="6" height="12" fill="#fff" /><rect x="12" width="6" height="12" fill="#ef4135" /></>,
  IT: <><rect width="6" height="12" fill="#009246" /><rect x="6" width="6" height="12" fill="#fff" /><rect x="12" width="6" height="12" fill="#ce2b37" /></>,
  JP: <><rect width="18" height="12" fill="#fff" /><circle cx="9" cy="6" r="3.4" fill="#bc002d" /></>,
  AE: <><rect width="18" height="12" fill="#fff" /><rect width="18" height="4" fill="#00732f" /><rect y="8" width="18" height="4" fill="#000" /><rect width="5" height="12" fill="#ff0000" /></>,
  DE: <><rect width="18" height="4" fill="#000" /><rect y="4" width="18" height="4" fill="#dd0000" /><rect y="8" width="18" height="4" fill="#ffce00" /></>,
  ES: <><rect width="18" height="12" fill="#aa151b" /><rect y="3" width="18" height="6" fill="#f1bf00" /></>,
  NG: <><rect width="18" height="12" fill="#fff" /><rect width="6" height="12" fill="#008751" /><rect x="12" width="6" height="12" fill="#008751" /></>,
  KR: <><rect width="18" height="12" fill="#fff" /><circle cx="9" cy="6" r="2.6" fill="#cd2e3a" /><path d="M6.4 6a2.6 2.6 0 0 0 5.2 0z" fill="#0047a0" /></>,
};

export function Flag({ code }: { code: string | null }): React.ReactElement | null {
  if (code === null || FLAGS[code] === undefined) return null;
  return (
    <svg className="sv-cu-fl" width="18" height="12" viewBox="0 0 18 12" role="img" aria-label={code}>
      <g>{FLAGS[code]}</g>
      <rect width="18" height="12" fill="none" stroke="rgba(0,0,0,.18)" />
    </svg>
  );
}

/** His `I('lock')`: the app's copy of his icon set has none, so its two paths are here, as his file draws them. */
export function LockIcon({ s = 15, sw = 2 }: { s?: number; sw?: number }): React.ReactElement {
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20" /><path d="M12 6v6l4 2" />
    </svg>
  );
}
