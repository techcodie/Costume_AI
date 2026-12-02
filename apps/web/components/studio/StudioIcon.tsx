import { SV_COLOUR } from '../../lib/studio';
import { STUDIO_ICONS, type StudioIconName } from '../../lib/studio-icons';

/** The teacher's `ic(name, size, stroke)`: one stroke icon from his set, drawn exactly as his file draws it. */
export function StudioIcon({ n, s = 18, sw = 1.8 }: { n: StudioIconName; s?: number; sw?: number }): React.ReactElement {
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {STUDIO_ICONS[n].split('|').map((d) => <path key={d} d={d} />)}
    </svg>
  );
}

/** His `rsIcon('doc')`: the Costume AI Research mark (a document with a pen), with his animation classes. */
export function ResearchIcon({ s = 20 }: { s?: number }): React.ReactElement {
  return (
    <svg className="sv-rsflip" width={s} height={s} viewBox="0 0 26 26" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <defs>
        <linearGradient id="rsg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={SV_COLOUR.research} /><stop offset="1" stopColor={SV_COLOUR.researchDeep} /></linearGradient>
      </defs>
      <g transform="translate(-.4 0) scale(.95)">
        <g className="sv-rfa">
          <path d="M9 2.4 12 5.4 15 2.4 16.6 8 14.3 11.4 19.4 22H4.6L9.7 11.4 7.4 8z" fill="url(#rsg)" />
          <path d="M9.9 11.6h4.2" stroke="#fff" strokeOpacity=".55" strokeWidth="1.3" />
          <path d="M7.4 17c3 1.3 6.2 1.3 9.2 0" stroke="#fff" strokeOpacity=".35" strokeWidth="1.1" />
        </g>
        <g className="sv-rfb">
          <path d="M6.4 2.8h7.8l4.6 4.6v13.4a1.2 1.2 0 0 1-1.2 1.2H6.4a1.2 1.2 0 0 1-1.2-1.2V4a1.2 1.2 0 0 1 1.2-1.2z" fill={SV_COLOUR.researchPaper} stroke={SV_COLOUR.researchInk} strokeWidth="1.6" />
          <path d="M14.2 2.8v4.8h4.6" stroke={SV_COLOUR.researchInk} strokeWidth="1.4" />
          <path d="M8.6 12h7M8.6 15.2h7M8.6 18.2h4" stroke={SV_COLOUR.research} strokeWidth="1.5" />
        </g>
      </g>
      <g transform="translate(5.2 4.6) scale(.82)">
        <path className="sv-inkl" d="M9.4 22.6h5.4" stroke={SV_COLOUR.research} strokeWidth="1.7" />
        <g className="sv-pen" stroke={SV_COLOUR.research} strokeWidth="1.9" fill={SV_COLOUR.researchPaper}>
          <path d="M20.4 11.4a1.7 1.7 0 0 1 0 2.4l-6.3 6.3-3.2.7.7-3.2 6.3-6.2a1.7 1.7 0 0 1 2.5 0z" />
        </g>
      </g>
    </svg>
  );
}

/** His `WA(size)`: the WhatsApp mark, filled in the current colour. */
export function WhatsAppIcon({ s = 16 }: { s?: number }): React.ReactElement {
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
    </svg>
  );
}
