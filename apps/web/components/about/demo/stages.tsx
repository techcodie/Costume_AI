/**
 * Each demo's stage, by the demo's id. The type is the guard: every demo
 * with steps must have exactly one stage here, and a Coming soon demo's id is
 * not a key, so giving one a stage does not compile.
 */
import type { StagedDemoId } from '../../../lib/demo-studio';
import { AiArticles, AiCloset, AiImage, AiLibrary, AiResearch } from './stages-ai';
import { CoDirectory, CoRooms } from './stages-co';
import { CpEmbroideries, CpGarments, CpPrints } from './stages-cp';
import { CsAudio, CsResearch, CsWrite } from './stages-cs';
import { DsMapping, DsMerch, DsMoodMerch, DsPinterest, DsStyling } from './stages-ds';
import { GgFind, GgHire, GgLeads, GgWishlist } from './stages-gg';
import { MyCharacters, MyPlan, MyProjects, MySizes, MyVideo } from './stages-my';
import { OpBilling, OpDirectory, OpInventory, OpVouchers } from './stages-op';
import { PpMou, PpNotepad, PpProposal, PpTemplates } from './stages-pp';
import { ShBrowse, ShRent, ShSell, ShShop } from './stages-sh';
import { SsBudget, SsBy, SsDesign, SsReference, SsScript } from './stages-ss';

export const STAGES: { readonly [K in StagedDemoId]: () => React.ReactElement } = {
  'my-projects': MyProjects, 'my-plan': MyPlan, 'my-video': MyVideo, 'my-characters': MyCharacters, 'my-sizes': MySizes,
  'ss-script': SsScript, 'ss-reference': SsReference, 'ss-design': SsDesign, 'ss-by': SsBy, 'ss-budget': SsBudget,
  'ds-styling': DsStyling, 'ds-pinterest': DsPinterest, 'ds-moodmerch': DsMoodMerch, 'ds-merch': DsMerch, 'ds-mapping': DsMapping,
  'cs-research': CsResearch, 'cs-write': CsWrite, 'cs-audio': CsAudio,
  'op-billing': OpBilling, 'op-vouchers': OpVouchers, 'op-inventory': OpInventory, 'op-directory': OpDirectory,
  'cp-garments': CpGarments, 'cp-embroideries': CpEmbroideries, 'cp-prints': CpPrints,
  'sh-shop': ShShop, 'sh-browse': ShBrowse, 'sh-sell': ShSell, 'sh-rent': ShRent,
  'co-rooms': CoRooms, 'co-directory': CoDirectory,
  'gg-hire': GgHire, 'gg-find': GgFind, 'gg-leads': GgLeads, 'gg-wishlist': GgWishlist,
  'ai-research': AiResearch, 'ai-image': AiImage, 'ai-library': AiLibrary, 'ai-closet': AiCloset, 'ai-articles': AiArticles,
  'pp-notepad': PpNotepad, 'pp-proposal': PpProposal, 'pp-templates': PpTemplates, 'pp-mou': PpMou,
};
