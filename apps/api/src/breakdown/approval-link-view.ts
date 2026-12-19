/**
 * WHAT A DIRECTOR'S LINK SHOWS OF ITS VERSION (0233) — the pure half.
 *
 * A link is a bearer credential, and it can be forwarded: to an assistant, into
 * a group chat. So its holder is told what the document prints and nothing more
 * about the studio's people: no account ids, no addresses (a person with no
 * display name is named by their part in the version), nobody else it was sent
 * to, and of the links made for the version only this one. Built field by
 * field, never by spreading the studio's summary, so a field added there does
 * not reach a link holder without somebody choosing to send it.
 */
import type { ApprovalDecision, ApprovalLink, ApprovalSummary } from '../routes/breakdown-approvals.js';

/** A decision as a link holder reads it: who, by name only. */
export type LinkDecision = Omit<ApprovalDecision, 'by'> & { by: { userId: null; name: string } };

export interface LinkHolderSummary {
  id: string;
  projectId: string;
  projectTitle: string;
  version: number;
  scriptId: string | null;
  scriptDeleted: boolean;
  scriptFilename: string | null;
  sceneCount: number;
  sentAt: string;
  sentBy: { name: string };
  message: string | null;
  /** Always empty: who else the version went to is the studio's to know. */
  to: never[];
  /** This link alone. */
  links: ApprovalLink[];
  decisions: LinkDecision[];
  state: ApprovalSummary['state'];
  newer: ApprovalSummary['newer'];
}

/** A person's name for a link holder: their display name, or their part in this version — never their address. */
export function linkPersonName(display: string | null, part: string): string {
  return display !== null && display.trim() !== '' ? display.trim() : part;
}

/** The studio's summary of a version, narrowed to what the holder of link `linkId` reads. */
export function linkHolderSummary(s: ApprovalSummary, linkId: string): LinkHolderSummary {
  return {
    id: s.id,
    projectId: s.projectId,
    projectTitle: s.projectTitle,
    version: s.version,
    scriptId: s.scriptId,
    scriptDeleted: s.scriptDeleted,
    scriptFilename: s.scriptFilename,
    sceneCount: s.sceneCount,
    sentAt: s.sentAt,
    sentBy: { name: s.sentBy.name },
    message: s.message,
    to: [],
    links: s.links
      .filter((l) => l.id === linkId)
      .map((l) => ({ id: l.id, name: l.name, expiresAt: l.expiresAt, firstOpenedAt: l.firstOpenedAt, revokedAt: l.revokedAt })),
    decisions: s.decisions.map((d) => ({
      id: d.id, kind: d.kind, by: { userId: null, name: d.by.name }, viaLink: d.viaLink, asRole: d.asRole, comment: d.comment, at: d.at,
    })),
    state: s.state,
    newer: s.newer,
  };
}
