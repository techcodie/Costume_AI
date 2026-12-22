/**
 * WHAT A GLYPH STANDS FOR, READ FROM THE FONT THAT DRAWS IT.
 *
 * An OpenType font says which character each plain glyph is (`cmap`), and how
 * a shaped glyph is made from plain ones (`GSUB`): // Devanagari क + virama ->
 * the half form क्, र + virama -> the reph, Arabic beh -> its initial form.
 * Run backwards, those rules read a shaped glyph as the letters it was made
 * from. Nothing here knows a font by name.
 *
 * The rules are read backwards only as far as they answer. A glyph several
 * different texts could have made has SEVERAL readings, and the caller treats
 * that as not knowing.
 */
export type Readings = Map<number, ReadonlySet<string>>;

interface Rule { from: number[]; to: number; tags: ReadonlySet<string> }

/** One virama per Indic block, Devanagari to Sinhala. */
const VIRAMA = /^[\u094d\u09cd\u0a4d\u0acd\u0b4d\u0bcd\u0c4d\u0ccd\u0d4d\u0dca]$/u;
/** Features that say WHICH letters a glyph is. The others vary its shape beside its neighbours. */
const IDENTITY_FEATURES = new Set([
  'ccmp', 'locl', 'nukt', 'akhn', 'rphf', 'rkrf', 'pref', 'blwf', 'abvf', 'half', 'pstf', 'vatu', 'cjct',
  'init', 'medi', 'fina', 'isol', 'med2', 'fin2', 'fin3', 'ljmo', 'vjmo', 'tjmo', 'rlig', 'liga',
]);
const MAX_READINGS = 16;
const MAX_ROUNDS = 8;
/** The largest font measured, a whole Korean one, takes 261,067. One that needs this many is damaged or hostile. */
const MAX_READS = 2_000_000;
/** Rounds of setting unclear glyphs aside before every unclear glyph is set aside at once. */
const MAX_PASSES = 40;

export class FontTables {
  private readonly view: DataView;
  private readonly tables = new Map<string, number>();

  constructor(bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let i = 0; i < this.u16(4); i += 1) {
      const at = 12 + 16 * i;
      this.tables.set(this.tag(at), this.u32(at + 8));
    }
  }

  private reads = 0;
  /** Every loop over a table reads it, so counting reads bounds them all. */
  private spend(): void {
    this.reads += 1;
    if (this.reads > MAX_READS) throw new Error('font tables too large to read');
  }
  private u16(at: number): number { this.spend(); return this.view.getUint16(at); }
  private u32(at: number): number { this.spend(); return this.view.getUint32(at); }
  private tag(at: number): string { return String.fromCharCode(...[0, 1, 2, 3].map((i) => this.view.getUint8(at + i))); }
  private list(at: number, count: number): number[] { return Array.from({ length: count }, (_, i) => this.u16(at + 2 * i)); }

  get glyphCount(): number {
    const maxp = this.tables.get('maxp');
    return maxp === undefined ? 0 : this.u16(maxp + 4);
  }

  /** Draws nothing. Known for TrueType outlines only; false where it cannot be told. */
  isBlank(glyph: number): boolean {
    const loca = this.tables.get('loca');
    const head = this.tables.get('head');
    if (loca === undefined || head === undefined || !this.tables.has('glyf')) return false;
    return this.u16(head + 50) === 0
      ? this.u16(loca + 2 * glyph) === this.u16(loca + 2 * glyph + 2)
      : this.u32(loca + 4 * glyph) === this.u32(loca + 4 * glyph + 4);
  }

  advance(glyph: number): number {
    const hhea = this.tables.get('hhea');
    const hmtx = this.tables.get('hmtx');
    if (hhea === undefined || hmtx === undefined) return 0;
    return this.u16(hmtx + 4 * Math.min(glyph, this.u16(hhea + 34) - 1));
  }

  /**
   * The CID of each glyph of a CID-keyed CFF font, whose codes are CIDs and
   * not glyph numbers. Null for a font that is not CID-keyed.
   */
  cidOfGlyph(): number[] | null {
    const cff = this.tables.get('CFF ');
    if (cff === undefined) return null;
    const byte = (at: number): number => this.view.getUint8(cff + at);
    const end = (at: number): number => {
      const count = this.u16(cff + at);
      if (count === 0) return at + 2;
      const size = byte(at + 2);
      let last = 0;
      for (let i = 0; i < size; i += 1) last = last * 256 + byte(at + 3 + count * size + i);
      return at + 2 + (count + 1) * size + last;
    };
    const topIndex = end(byte(2));
    const from = topIndex + 3 + 2 * byte(topIndex + 2);
    const to = end(topIndex);
    let operand = 0;
    let charset = 0;
    let cidKeyed = false;
    for (let at = from; at < to;) {
      const b = byte(at);
      at += 1;
      if (b === 28) { operand = this.u16(cff + at); at += 2; }
      else if (b === 29) { operand = this.u32(cff + at); at += 4; }
      else if (b === 30) { while ((byte(at) & 15) !== 15 && byte(at) >> 4 !== 15) at += 1; at += 1; }
      else if (b >= 32 && b <= 246) operand = b - 139;
      else if (b >= 247 && b <= 250) { operand = (b - 247) * 256 + byte(at) + 108; at += 1; }
      else if (b >= 251 && b <= 254) { operand = -(b - 251) * 256 - byte(at) - 108; at += 1; }
      else if (b === 12) { if (byte(at) === 30) cidKeyed = true; at += 1; }
      else if (b === 15) charset = operand;
    }
    if (!cidKeyed) return null;
    const cids = [0];
    const format = byte(charset);
    for (let at = charset + 1; cids.length < this.glyphCount;) {
      const first = this.u16(cff + at);
      const more = format === 0 ? 0 : format === 1 ? byte(at + 2) : this.u16(cff + at + 2);
      for (let i = 0; i <= more; i += 1) cids.push(first + i);
      at += format === 0 ? 2 : format === 1 ? 3 : 4;
    }
    return cids;
  }

  /** The characters each glyph serves directly. */
  characters(): Map<number, string[]> {
    const out = new Map<number, string[]>();
    const cmap = this.tables.get('cmap');
    if (cmap === undefined) return out;
    const add = (code: number, glyph: number): void => {
      if (glyph === 0) return;
      const chars = out.get(glyph) ?? [];
      const c = String.fromCodePoint(code);
      if (!chars.includes(c)) chars.push(c);
      out.set(glyph, chars);
    };
    for (let i = 0; i < this.u16(cmap + 2); i += 1) {
      const platform = this.u16(cmap + 4 + 8 * i);
      const encoding = this.u16(cmap + 6 + 8 * i);
      // Unicode subtables only: a symbol or Mac table numbers its own characters.
      if (platform !== 0 && !(platform === 3 && (encoding === 1 || encoding === 10))) continue;
      const at = cmap + this.u32(cmap + 8 + 8 * i);
      if (this.u16(at) === 4) {
        const segments = this.u16(at + 6) / 2;
        for (let s = 0; s < segments; s += 1) {
          const last = this.u16(at + 14 + 2 * s);
          const first = this.u16(at + 16 + 2 * segments + 2 * s);
          const delta = this.u16(at + 16 + 4 * segments + 2 * s);
          const offsetAt = at + 16 + 6 * segments + 2 * s;
          const offset = this.u16(offsetAt);
          for (let code = first; code <= last && code < 0xffff; code += 1) {
            const glyph = offset === 0 ? code : this.u16(offsetAt + offset + 2 * (code - first));
            add(code, offset !== 0 && glyph === 0 ? 0 : (glyph + delta) & 0xffff);
          }
        }
      } else if (this.u16(at) === 12) {
        for (let g = 0; g < this.u32(at + 12); g += 1) {
          const first = this.u32(at + 16 + 12 * g);
          const last = Math.min(this.u32(at + 20 + 12 * g), 0x10ffff);
          for (let code = first; code <= last; code += 1) add(code, this.u32(at + 24 + 12 * g) + code - first);
        }
      }
    }
    return out;
  }

  private coverage(at: number): number[] {
    const count = this.u16(at + 2);
    if (this.u16(at) === 1) return this.list(at + 4, count);
    const out: number[] = [];
    for (let i = 0; i < count; i += 1) {
      for (let g = this.u16(at + 4 + 6 * i); g <= this.u16(at + 6 + 6 * i); g += 1) out.push(g);
    }
    return out;
  }

  /** The lookups a contextual rule calls on when its context is met. */
  private calledBy(type: number, at: number): number[] {
    const out: number[] = [];
    const records = (from: number, count: number): void => {
      for (let i = 0; i < count; i += 1) out.push(this.u16(from + 2 + 4 * i));
    };
    const format = this.u16(at);
    if (format === 3) {
      if (type === 5) records(at + 6 + 2 * this.u16(at + 2), this.u16(at + 4));
      else {
        let p = at + 2;
        for (let i = 0; i < 3; i += 1) p += 2 + 2 * this.u16(p);
        records(p + 2, this.u16(p));
      }
      return out;
    }
    const sets = at + (format === 1 ? 4 : type === 5 ? 6 : 10);
    for (const offset of this.list(sets + 2, this.u16(sets))) {
      if (offset === 0) continue;
      const set = at + offset;
      for (const rule of this.list(set + 2, this.u16(set))) {
        let p = set + rule;
        if (type === 5) { records(p + 4 + 2 * (this.u16(p) - 1), this.u16(p + 2)); continue; }
        p += 2 + 2 * this.u16(p);
        p += 2 + 2 * (this.u16(p) - 1);
        p += 2 + 2 * this.u16(p);
        records(p + 2, this.u16(p));
      }
    }
    return out;
  }

  /** Every substitution that makes one glyph, and every glyph that is only a piece of another. */
  private substitutions(): { rules: Rule[]; pieces: Set<number> } {
    const rules: Rule[] = [];
    const pieces = new Set<number>();
    const gsub = this.tables.get('GSUB');
    // An offset of 0 is a list that is not there.
    if (gsub === undefined || this.u16(gsub + 6) === 0 || this.u16(gsub + 8) === 0) return { rules, pieces };
    const features = gsub + this.u16(gsub + 6);
    const lookups = gsub + this.u16(gsub + 8);

    const tags = new Map<number, Set<string>>();
    const tagged = (lookup: number, tag: string): void => {
      tags.set(lookup, (tags.get(lookup) ?? new Set<string>()).add(tag));
    };
    for (let i = 0; i < this.u16(features); i += 1) {
      const at = features + this.u16(features + 6 + 6 * i);
      for (const lookup of this.list(at + 4, this.u16(at + 2))) tagged(lookup, this.tag(features + 2 + 6 * i));
    }

    const subtables: { lookup: number; type: number; at: number }[] = [];
    this.list(lookups + 2, this.u16(lookups)).forEach((offset, lookup) => {
      const at = lookups + offset;
      for (const sub of this.list(at + 6, this.u16(at + 4))) {
        const type = this.u16(at);
        // Type 7 wraps another type behind a longer offset.
        subtables.push(type === 7
          ? { lookup, type: this.u16(at + sub + 2), at: at + sub + this.u32(at + sub + 4) }
          : { lookup, type, at: at + sub });
      }
    });
    // A lookup only a context reaches is marked `~` with the feature that owns the context.
    for (let turn = 0; turn < 3; turn += 1) {
      for (const { lookup, type, at } of subtables) {
        if (type !== 5 && type !== 6) continue;
        const own = [...tags.get(lookup) ?? []];
        if (own.length === 0) continue;
        for (const called of this.calledBy(type, at)) for (const tag of own) tagged(called, `~${tag.replace('~', '')}`);
      }
    }

    for (const { lookup, type, at } of subtables) {
      if (type > 4) continue;
      const tagsOf = tags.get(lookup) ?? new Set<string>();
      const format = this.u16(at);
      this.coverage(at + this.u16(at + 2)).forEach((glyph, i) => {
        if (type === 1) {
          const to = format === 1 ? (glyph + this.u16(at + 4)) & 0xffff : this.u16(at + 6 + 2 * i);
          rules.push({ from: [glyph], to, tags: tagsOf });
          return;
        }
        const set = at + this.u16(at + 6 + 2 * i);
        const entries = this.list(set + 2, this.u16(set));
        if (type === 4) {
          for (const offset of entries) {
            const lig = set + offset;
            rules.push({ from: [glyph, ...this.list(lig + 4, this.u16(lig + 2) - 1)], to: this.u16(lig), tags: tagsOf });
          }
        } else if (type === 2 && entries.length > 1) {
          for (const piece of entries) pieces.add(piece);
        } else {
          for (const to of entries) rules.push({ from: [glyph], to, tags: tagsOf });
        }
      });
    }
    return { rules, pieces };
  }

  /**
   * What each glyph can stand for. `mapped` is what the PDF's own text map
   * already says and is not second-guessed.
   *
   * A glyph that could be Arabic is given every reading there is, ranked or
   * not: there the caller takes one only when nothing disagrees.
   */
  readings(mapped: ReadonlyMap<number, string>): { readings: Readings; pieces: ReadonlySet<number> } {
    const known = new Map<number, ReadonlySet<string>>();
    for (const [glyph, chars] of this.characters()) known.set(glyph, new Set([...new Set(chars.map(unshaped))].filter(ordinary(chars))));
    for (const [glyph, text] of mapped) known.set(glyph, new Set([text]));
    const { rules: every, pieces } = this.substitutions();
    const served = new Map<number, Set<string>>();
    for (const [glyph, chars] of this.characters()) served.set(glyph, new Set(chars.map(unshaped)));
    for (const [glyph, text] of mapped) served.set(glyph, (served.get(glyph) ?? new Set<string>()).add(text));
    const anything = [...this.derive(served, every, new Set())].filter(([, r]) => [...r].some((t) => /\p{Script=Arabic}/u.test(t)));

    // OpenType applies the features that say which letters a glyph is before
    // those that vary its shape. A glyph is read by the earliest kind that makes it.
    const rank = (rule: Rule): number => {
      const own = [...rule.tags];
      if (own.some((t) => IDENTITY_FEATURES.has(t.replace('~', '')))) return 0;
      return own.some((t) => !t.startsWith('~')) ? 1 : own.length > 0 ? 2 : 3;
    };
    const best = new Map<number, number>();
    for (const rule of every) best.set(rule.to, Math.min(best.get(rule.to) ?? 9, rank(rule)));
    const rules = every.filter((rule) => rank(rule) === best.get(rule.to) && !known.has(rule.to));

    // Nothing is read THROUGH a glyph that has several readings, or one unclear
    // placeholder would make every ligature it takes part in unclear too.
    const unclear = new Set<number>();
    for (let pass = 0; ; pass += 1) {
      const readings = this.derive(known, rules, unclear);
      const bad = [...readings].filter(([g, r]) => !known.has(g) && !unclear.has(g) && settled(r) === null).map(([g]) => g);
      if (bad.length === 0) return { readings: new Map([...readings, ...anything]), pieces };
      const inherited = new Set(rules.filter((r) => r.from.some((g) => bad.includes(g))).map((r) => r.to));
      const roots = bad.filter((g) => !inherited.has(g));
      for (const g of roots.length > 0 && pass < MAX_PASSES ? roots : bad) unclear.add(g);
    }
  }

  private derive(known: ReadonlyMap<number, ReadonlySet<string>>, rules: readonly Rule[], unclear: ReadonlySet<number>): Readings {
    const out = new Map<number, Set<string>>();
    for (const [glyph, texts] of known) out.set(glyph, new Set(texts));
    for (let round = 0, changed = true; changed && round < MAX_ROUNDS; round += 1) {
      changed = false;
      for (const { from, to, tags } of rules) {
        if (from.some((g) => unclear.has(g))) continue;
        let texts = [''];
        for (const g of from) {
          const next = [...out.get(g) ?? []];
          texts = texts.flatMap((t) => next.map((n) => t + n)).slice(0, MAX_READINGS);
        }
        const readings = out.get(to) ?? new Set<string>();
        const before = readings.size;
        for (const text of texts) if (readings.size < MAX_READINGS) readings.add(belowBase(text, tags));
        if (readings.size === before) continue;
        out.set(to, readings);
        changed = true;
      }
    }
    return out;
  }
}

/**
 * // Under OpenType's first Indic script tags a below-base or post-base form is
 * // listed consonant + virama; the text it stands for is virama + consonant.
 */
function belowBase(text: string, tags: ReadonlySet<string>): string {
  const [first = '', second = '', ...rest] = [...text];
  const reversed = rest.length === 0 && VIRAMA.test(second) && [...tags].some((t) => /^~?(blwf|vatu|pstf)$/.test(t));
  return reversed ? second + first : text;
}

/** Arabic presentation forms are drawn shapes of ordinary letters. */
const unshaped = (c: string): string => (/[\ufb50-\ufdff\ufe70-\ufefc]/u.test(c) ? c.normalize('NFKC') : c);

/**
 * One glyph often serves an ordinary character and a stand-in for it: // the
 * Kangxi radical ⽶ and the ideograph 米, the ohm sign and Ω, a no-break space
 * and a space. Where an ordinary one is there, the stand-ins are not readings.
 */
function ordinary(chars: readonly string[]): (c: string) => boolean {
  const standsIn = (c: string): boolean => c.normalize('NFKC') !== c || /[\u2e80-\u2eff\u00ad\u2010\u2011]/u.test(c);
  const some = chars.some((c) => !standsIn(unshaped(c)));
  return (c) => !some || !standsIn(c);
}

/** The one text these readings agree on, or null. Zero-width joiners alone are not a disagreement. */
export function settled(readings: ReadonlySet<string>): string | null {
  const texts = new Set([...readings].map((r) => r.normalize('NFC')));
  const bare = texts.size > 1 ? new Set([...texts].map((t) => t.replace(/[\u200c\u200d]/gu, ''))) : texts;
  const [only] = bare;
  return bare.size === 1 && only !== undefined && only !== '' ? only : null;
}
