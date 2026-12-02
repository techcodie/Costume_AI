/**
 * THE TEACHER'S MEASUREMENT KNOWLEDGE BASE — copied from his "Production
 * Houses, Budget & Size Universe" (2 December 2026): `KB_G` and `KB`. Each
 * card: its group, whether it is a body or a garment measurement, its name,
 * how to take it, and the drawing his `kbSvg` makes of it.
 *
 * Reference text, his words. The one figure in it ("chest +5 cm … per size is
 * a common jump") is his, and says it is a common rule rather than a standard.
 */
/** His drawing specs. A trailing word is the view (mid, low); his arm rings carry a third number his drawing never reads. */
export type KbDrawing =
  | readonly ['ring', number, number, ...(number | string)[]]
  | readonly ['h', number, number, number, ...string[]]
  | readonly ['v', number, number, number, ...string[]]
  | readonly ['d', number, number, number, number, ...string[]]
  | readonly ['txt', string];

export const KB_GROUPS = ['Neck & collar', 'Shoulder & back', 'Chest & bust', 'Armhole', 'Sleeve & arm', 'Waist', 'Hip & seat', 'Rise & crotch', 'Leg', 'Lengths', 'Fit & ease', 'Grading'] as const;

export const KB: readonly (readonly [string, string, string, string, KbDrawing])[] = [
  ['Neck & collar', 'BODY', 'Neck round', 'Around the base of the neck — sets collar size.', ['ring', 50, 28]],
  ['Neck & collar', 'GARMENT', 'Collar size (shirt)', 'Collar band length, button centre to buttonhole end.', ['ring', 52, 30]],
  ['Neck & collar', 'GARMENT', 'Neck width (HPS to HPS)', 'Across the neck opening, seam to seam at the high point shoulder.', ['h', 46, 82, 118]],
  ['Neck & collar', 'GARMENT', 'Front neck drop', 'From the HPS line straight down to the front neck edge.', ['v', 100, 48, 74]],
  ['Neck & collar', 'GARMENT', 'Hood height & opening', 'HPS to hood top, and the face opening.', ['v', 100, 6, 48]],
  ['Shoulder & back', 'BODY', 'Shoulder width', 'Across the back, shoulder point to shoulder point.', ['h', 62, 42, 158]],
  ['Shoulder & back', 'GARMENT', 'Shoulder slope', 'Vertical drop from HPS to shoulder point.', ['d', 82, 48, 50, 62]],
  ['Shoulder & back', 'BODY + GARMENT', 'Shoulder seam length', 'Along the seam from HPS to shoulder point.', ['d', 82, 48, 44, 62]],
  ['Shoulder & back', 'BODY + GARMENT', 'Across back', 'Across the back between the arm creases.', ['h', 80, 60, 140]],
  ['Shoulder & back', 'BODY + GARMENT', 'Across front', 'Across the chest between the arm creases.', ['h', 78, 60, 140]],
  ['Chest & bust', 'BODY', 'Chest round', 'Fullest part of the chest, tape level under the arms.', ['ring', 92, 56]],
  ['Chest & bust', 'BODY', 'Under-bust', 'Directly under the bust, snug.', ['ring', 106, 50]],
  ['Chest & bust', 'BODY', 'Bust point to point', 'Between the two bust apexes.', ['h', 96, 76, 124]],
  ['Chest & bust', 'BODY', 'Apex height', 'HPS down to the bust apex.', ['v', 76, 52, 96]],
  ['Chest & bust', 'GARMENT', 'Chest (pit to pit)', 'Flat across the garment, underarm to underarm, doubled.', ['h', 90, 52, 148]],
  ['Armhole', 'GARMENT', 'Armhole depth', 'Shoulder seam to the underarm point, straight.', ['v', 60, 56, 100]],
  ['Armhole', 'GARMENT', 'Armhole round', 'Around the armhole seam — drives sleeve cap fit.', ['ring', 92, 16, 60]],
  ['Armhole', 'BODY', 'Scye depth', 'Level of the 7th cervical vertebra to underarm.', ['v', 100, 52, 98]],
  ['Sleeve & arm', 'GARMENT', 'Sleeve length', 'Shoulder point to cuff along the outer arm.', ['d', 60, 60, 40, 118]],
  ['Sleeve & arm', 'BODY', 'Bicep round', 'Fullest part of the upper arm.', ['ring', 84, 12, 50]],
  ['Sleeve & arm', 'BODY', 'Wrist / cuff round', 'Around the wrist bone — sets cuff size.', ['ring', 118, 8, 42]],
  ['Sleeve & arm', 'BODY', 'Elbow round', 'Around the bent elbow.', ['ring', 100, 10, 44]],
  ['Sleeve & arm', 'BODY', 'Underarm length', 'Armpit to wrist, inner arm.', ['v', 50, 90, 122]],
  ['Waist', 'BODY', 'Natural waist', 'Narrowest part of the torso.', ['ring', 50, 44, 'mid']],
  ['Waist', 'BODY', 'Waist to hip', 'Vertical distance, natural waist down to the fullest hip.', ['v', 100, 38, 86, 'mid']],
  ['Waist', 'GARMENT', 'Waistband height', 'Width of the finished waistband.', ['v', 100, 34, 46, 'mid']],
  ['Waist', 'BODY', 'Front waist length', 'HPS over the bust down to the waist.', ['v', 100, 10, 44, 'mid']],
  ['Hip & seat', 'BODY', 'Hip round', 'Fullest part of the hips and seat.', ['ring', 86, 52, 'mid']],
  ['Hip & seat', 'BODY', 'High hip', 'Around the hip bone, 10 cm below waist.', ['ring', 66, 48, 'mid']],
  ['Hip & seat', 'BODY', 'Hip depth', 'Waist to the fullest hip point.', ['v', 60, 44, 86, 'mid']],
  ['Rise & crotch', 'GARMENT', 'Front rise', 'Crotch seam to the top of the waistband, front.', ['v', 100, 20, 76, 'low']],
  ['Rise & crotch', 'GARMENT', 'Back rise', 'Crotch seam to the top of the waistband, back.', ['v', 100, 12, 80, 'low']],
  ['Rise & crotch', 'BODY', 'Crotch depth', 'Seated, chair surface to waist.', ['v', 100, 16, 70, 'low']],
  ['Leg', 'BODY', 'Thigh round', 'Fullest part of the upper thigh.', ['ring', 50, 30, 'low']],
  ['Leg', 'BODY', 'Knee round', 'Around the knee.', ['ring', 92, 24, 'low']],
  ['Leg', 'BODY', 'Inseam', 'Crotch to hem along the inner leg.', ['v', 100, 52, 118, 'low']],
  ['Leg', 'GARMENT', 'Leg opening', 'Flat width of the hem, doubled.', ['h', 118, 76, 124, 'low']],
  ['Lengths', 'GARMENT', 'Top length (HPS)', 'HPS straight down to the hem.', ['v', 100, 48, 118, 'mid']],
  ['Lengths', 'GARMENT', 'Dress length', 'HPS to the dress hem.', ['v', 100, 48, 124, 'low']],
  ['Lengths', 'GARMENT', 'Skirt length', 'Waist to hem.', ['v', 100, 30, 118, 'low']],
  ['Lengths', 'GARMENT', 'Kurta length', 'HPS to kurta hem, usually knee to mid-calf.', ['v', 100, 48, 126, 'low']],
  ['Fit & ease', 'BOTH', 'Ease allowance', 'Extra room added to the body measure so the garment moves.', ['txt', '±']],
  ['Fit & ease', 'GARMENT', 'Fit types', 'Slim, regular and relaxed — typical ease by garment.', ['txt', '◐']],
  ['Fit & ease', 'GARMENT', 'Stretch & recovery', 'How far a knit stretches and how well it returns.', ['txt', '↔']],
  ['Grading', 'GARMENT', 'Grade rule', 'The change in each measurement from one size to the next.', ['txt', 'Δ']],
  ['Grading', 'GARMENT', 'Size jump', 'Chest +5 cm, waist +5 cm, length +1.5 cm per size is a common jump.', ['txt', '⇧']],
  ['Grading', 'GARMENT', 'Pitch points', 'The points on a pattern that move when you grade.', ['txt', '•']],
];
