/**
 * SEND PROPOSAL — sir's 7 December page (the top bar's "Send proposal"; his
 * menu's Prepare a proposal · Templates · Sent · Drafts), in his frame: his head
 * (the paper plane, "Send proposal", his four tabs with their counts, ✕ Close)
 * over his editor.
 *
 *   ?tab=prep|tpl|send|drf   which of his tabs is open (Prepare a proposal by default)
 *   ?project=<id>            the production whose proposal is open in the editor
 *                            (the session's current production when none is named)
 *   ?pick=1                  every production to choose from, instead
 *   ?template=<key>          a template chosen before the production was
 *
 * As his page does, Prepare a proposal opens straight onto a production: the
 * one named, or the current one. With neither (or `?pick=1`) it lists every
 * production ("Pick the project — the proposal builds itself from its
 * characters, team, references, tailors, scenes and budget"); choosing one
 * opens its proposal in his editor. The production's own
 * proposal tab (/projects/<id>/proposal) keeps its records view.
 *
 * Everything the editor fills in is read here, from the production's records
 * (lib/proposal.ts, the same reads the proposal tab makes), its details and
 * its kept proposal; nothing is guessed when a read fails — the part says so.
 */
import { PageShell } from '../../../components/PageShell';
import { SendProposal, type OpenProposal } from '../../../components/proposal/SendProposal';
import { ApiUnreachable, NoSession } from '../../../components/StatePanels';
import { feeWithGst, dayLabel, type ProjectDetails } from '../../../lib/project-preview';
import { loadProject } from '../../../lib/project-profile';
import { loadProposal } from '../../../lib/proposal';
import { templateOf, type ProposalFacts } from '../../../lib/proposal-editor';
import { tabOf, type KeptProposal, type ProposalRow } from '../../../lib/proposal-studio';
import { apiFetch, readSession } from '../../../lib/proxy';
import type { Session } from '../../../lib/api';

export const dynamic = 'force-dynamic';

const TITLE = 'Send proposal';

async function read<T>(session: Session, path: string): Promise<T | null> {
  try {
    const r = await apiFetch<T>(session, path);
    return r.ok ? r.body : null;
  } catch {
    return null;
  }
}

const dateOf = (v: string | undefined): string | null => (v === undefined || v === '' ? null : dayLabel(v));

async function openOne(session: Session, id: string): Promise<{ open: OpenProposal } | { problem: string }> {
  const loaded = await loadProject(session, id);
  if (!loaded.ok) return { problem: loaded.status === 404 ? 'No production here has that address.' : 'That production could not be read. Nothing here is guessed.' };
  const p = loaded.value;
  const [data, details, kept] = await Promise.all([
    loadProposal(session, p),
    read<ProjectDetails>(session, `/v1/projects/${p.id}/records/details`),
    read<{ proposal: KeptProposal | null }>(session, `/v1/projects/${p.id}/records/proposal`),
  ]);
  if (kept === null) return { problem: `The proposal for ${p.title} could not be read. Nothing here is guessed; reload to try again.` };
  const record = kept.proposal;
  const fee = details === null ? null : feeWithGst(details.designerFee, details.designerFeeExclGst, details.gstPercent);
  const facts: ProposalFacts = {
    title: p.title,
    typeLabel: p.contentLabel,
    director: p.director,
    house: data.house.state === 'ok' ? data.house.value.name : p.houseName,
    studio: data.studio,
    preparedBy: data.preparedBy,
    note: record?.intro ?? '',
    cast: data.cast.state === 'ok' ? data.cast.value.map((c) => ({ id: c.id, name: c.name, actor: c.actor, scenes: c.scenes })) : null,
    castWhy: data.cast.state === 'none' ? data.cast.why : null,
    scenes: data.scenes.state === 'ok' ? { count: data.scenes.value.scenes.length, script: data.scenes.value.scriptName } : null,
    looks: data.figures.state === 'ok' ? data.figures.value.looks : null,
    budget: data.budget.state === 'ok'
      ? { rows: data.budget.value.byCategory, total: data.budget.value.planned, costumes: data.budget.value.costumes }
      : null,
    budgetWhy: data.budget.state === 'none' ? data.budget.why : null,
    fee: fee === null ? null : fee.gst === null ? fee.fee : `${fee.fee} + ${fee.gst} = ${fee.total ?? ''}`,
    timeline: (record?.timeline ?? []).map((s) => ({ id: s.id, when: s.when, what: s.what })),
    // Unread details fill no dates: a date is drawn only when it was read.
    shoot: { start: dateOf(details?.shootStart), end: dateOf(details?.shootEnd), release: dateOf(details?.release) },
  };
  return {
    open: {
      production: { id: p.id, title: p.title, contentType: p.contentType, houseName: facts.house },
      facts,
      images: data.images.state === 'ok' ? data.images.value.map((i) => ({ id: i.id, url: i.url, label: i.note ?? i.board })) : [],
      record,
    },
  };
}

export default async function SendProposalPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }): Promise<React.ReactElement> {
  const sp = await searchParams;
  const one = (k: string): string | undefined => { const v = sp[k]; return Array.isArray(v) ? v[0] : v; };
  const session = await readSession();
  if (session === null) return <PageShell active="designer-proposal" title={TITLE} crumb="Not signed in"><NoSession /></PageShell>;

  const [picker, list] = await Promise.all([
    read<{ productions: { id: string; title: string; houseName: string | null }[] }>(session, '/v1/proposals/picker'),
    read<{ proposals: ProposalRow[] }>(session, '/v1/proposals/list'),
  ]);
  if (picker === null) return <PageShell active="designer-proposal" title={TITLE} crumb="Could not be read"><ApiUnreachable what="your productions" /></PageShell>;

  /* His page opens straight onto a production's proposal. With none named, the session's current production opens,
     when it is one of the studio's; the editor's own select switches it, and `?pick=1` lists them all. */
  const asked = one('project');
  const tab = tabOf(one('tab'));
  const current = picker.productions.some((p) => p.id === session.projectId) ? session.projectId : null;
  const projectId = asked !== undefined && asked !== '' ? asked : tab === 'prep' && one('pick') !== '1' ? current : null;
  const opened = projectId === null ? null : await openOne(session, projectId);
  const template = templateOf(one('template'))?.key ?? null;

  return (
    <PageShell active="designer-proposal" title={TITLE} crumb="Pitch your costume plan to a producer" bare>
      <div className="sv-abp sv-sup sv-prp s7p-page" data-prop-pg data-testid="s7-proposal">
        <SendProposal
          tab={tab}
          productions={picker.productions.map((p) => ({ id: p.id, title: p.title, houseName: p.houseName }))}
          proposals={list?.proposals ?? null}
          open={opened !== null && 'open' in opened ? opened.open : null}
          openProblem={opened !== null && 'problem' in opened ? opened.problem : null}
          template={template}
        />
      </div>
    </PageShell>
  );
}
