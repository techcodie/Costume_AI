/**
 * List scenes by whether the model ASSIGNED a mood or DECLINED one.
 *
 *   pnpm moods                       every script, counts only
 *   pnpm moods --declined            the scenes the model declined
 *   pnpm moods --assigned            the scenes it gave a mood
 *   pnpm moods --script SCRIPT-A       filter by filename or id, substring match
 *   pnpm moods --full                include the scene body, for reading
 *
 * ── WHY THIS EXISTS ──
 *
 * The first real generation run declined a mood on 30 of 112 scenes in one
 * script and 21 of 84 in the other — 27% and 25%. That is either a fact about
 * screenplays or a gap in a seven-value taxonomy, and the two have completely
 * different fixes. Reviewing them means reading them as a GROUP, and hunting
 * them one card at a time in a contact sheet of 112 is how a reviewer stops
 * after four.
 *
 * DECLINED IS AN ANSWER, NOT AN ABSENCE. `mood_declined` is stored separately
 * from a null tag for exactly this reason — see migration 0008. This CLI is
 * the first consumer that depends on the distinction, and it would be unable
 * to ask the question at all if the two were still the same null.
 *
 * Read-only. It opens no transaction and writes nothing.
 */
import postgres from 'postgres';

const PORT = process.env['POSTGRES_PORT'] ?? '5432';
const URL = process.env['DATABASE_URL'] ?? `postgres://costume:costume@localhost:${PORT}/costume`;

interface Row {
  filename: string | null;
  slug: string;
  scene_index: number;
  page_start: number | null;
  printed_page_start: string | null;
  mood_tag: string | null;
  mood_declined: boolean;
  mood_label: string | null;
  mood_confidence: string | null;
  setting_type: string | null;
  costume_brief: string | null;
  body: string;
  provider: string;
  model: string;
}

function parseArgs(argv: string[]) {
  const o = {
    declined: false, assigned: false, full: false, script: null as string | null,
    limit: 500, help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--declined') o.declined = true;
    else if (a === '--assigned') o.assigned = true;
    else if (a === '--full') o.full = true;
    else if (a === '--script') o.script = argv[++i] ?? null;
    else if (a === '--limit') o.limit = Number(argv[++i] ?? '500');
    else if (a === '-h' || a === '--help') o.help = true;
  }
  return o;
}

const USAGE = `pnpm moods [options]

  --declined         only scenes where the model DECLINED a mood
  --assigned         only scenes where it assigned one
  --script <s>       filter by filename or script id (substring)
  --full             print the scene body too
  --limit <n>        default 500

  With neither --declined nor --assigned, prints per-script counts only.`;

async function main(): Promise<number> {
  const o = parseArgs(process.argv.slice(2));
  if (o.help) { process.stdout.write(`${USAGE}\n`); return 0; }

  const sql = postgres(URL, { max: 2, onnotice: () => {} });
  try {
    // Per-script summary always prints. It is the number the reviewer is
    // actually deciding about, and a list without its denominator is the
    // failure this repo has already met three times — see §4.
    const summary = await sql<{
      filename: string | null; total: number; assigned: number; declined: number; none: number;
    }[]>`
      select sc.filename,
             count(*)::int as total,
             count(*) filter (where a.mood_tag is not null)::int as assigned,
             count(*) filter (where a.mood_declined)::int as declined,
             count(*) filter (where a.mood_tag is null and not a.mood_declined)::int as none
      from scenes s
      join scripts sc on sc.id = s.script_id
      left join scene_analyses a on a.scene_id = s.id and a.is_current
      group by sc.filename order by sc.filename`;

    process.stdout.write(`\n${'SCRIPT'.padEnd(34)} ${'TOTAL'.padStart(6)} ${'ASSIGNED'.padStart(9)} ${'DECLINED'.padStart(9)} ${'NO META'.padStart(8)}\n`);
    process.stdout.write(`${'-'.repeat(70)}\n`);
    for (const r of summary) {
      const pct = r.total === 0 ? 0 : Math.round((100 * r.declined) / r.total);
      process.stdout.write(
        `${(r.filename ?? '(untitled)').padEnd(34)} ${String(r.total).padStart(6)} ` +
        `${String(r.assigned).padStart(9)} ${`${r.declined} (${pct}%)`.padStart(9)} ` +
        `${String(r.none).padStart(8)}\n`,
      );
    }

    if (!o.declined && !o.assigned) {
      process.stdout.write(`\n  --declined or --assigned to list the scenes themselves.\n\n`);
      return 0;
    }

    const rows = await sql<Row[]>`
      select sc.filename, s.slug, s.scene_index, s.page_start, s.printed_page_start,
             a.mood_tag, a.mood_declined, a.mood_label, a.mood_confidence,
             a.setting_type, a.costume_brief, s.body, a.provider, a.model
      from scenes s
      join scripts sc on sc.id = s.script_id
      join scene_analyses a on a.scene_id = s.id and a.is_current
      where ${o.declined ? sql`a.mood_declined` : sql`a.mood_tag is not null`}
        and ${o.script === null
          ? sql`true`
          : sql`(sc.filename ilike ${`%${o.script}%`} or sc.id::text like ${`%${o.script}%`})`}
      order by sc.filename, s.order_key
      limit ${o.limit}`;

    process.stdout.write(
      `\n${o.declined ? 'DECLINED' : 'ASSIGNED'} — ${rows.length} scene(s)\n${'='.repeat(70)}\n`,
    );
    for (const r of rows) {
      const page = r.printed_page_start ?? (r.page_start === null ? '?' : String(r.page_start));
      const mood = r.mood_declined
        ? 'declined'
        : `${r.mood_tag} / ${r.mood_label ?? ''} (${Number(r.mood_confidence ?? 0).toFixed(2)})`;
      process.stdout.write(
        `\n  ${r.filename ?? '(untitled)'}  p${page}  #${r.scene_index}\n` +
        `  ${r.slug}\n` +
        `    mood     ${mood}\n` +
        `    setting  ${r.setting_type ?? '—'}\n` +
        `    brief    ${(r.costume_brief ?? '').slice(0, 160)}${(r.costume_brief ?? '').length > 160 ? '…' : ''}\n`,
      );
      if (o.full) {
        process.stdout.write(`    ── scene ──\n${r.body.split('\n').map((l) => `    ${l}`).join('\n')}\n`);
      }
    }
    process.stdout.write('\n');
    return 0;
  } finally {
    await sql.end();
  }
}

process.exit(await main());
