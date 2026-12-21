/**
 * WHERE EACH STAND-IN PHOTOGRAPH'S BODY IS — measured off the pictures in
 * public/stand-ins/ when they were made, never typed or tuned. A replaced
 * picture needs its numbers measured again, not adjusted.
 *
 * Every picture is in the mannequin's frame (900 x 1200, crown y 58, soles y
 * 1138, centre x 450). Per region: `y` is the height of the tape and
 * `halfWidth` how far the body reaches from the centre line there, both as
 * fractions of the frame — the units `DEFAULT_BANDS` uses for the mannequin.
 * Front and back: the torso, read as the garment between the arms; the thigh
 * to the outer edge of the legs. Side: the body's depth at the heights the
 * same figure's front was measured at, with the band's own centre `cx`.
 *
 * `stand-in-photos.spec.ts` reads every picture in the browser and holds
 * these numbers against it, so a replaced picture with stale numbers fails.
 */
import type { WarpRegion } from './body-warp';

/** `cx`, on a profile only: where the band's centre is. A side view is not symmetric about any line. */
type Bands = Readonly<Record<WarpRegion, { y: number; halfWidth: number; cx?: number }>>;

export const STAND_IN_GEOMETRY: Readonly<Record<string, Readonly<Record<'front' | 'side' | 'back', Bands>>>> = {
  'woman-slim': {
    front: { shoulder: { y: 0.22, halfWidth: 0.1322 }, chest: { y: 0.2867, halfWidth: 0.1133 }, waist: { y: 0.39, halfWidth: 0.0911 }, hip: { y: 0.5092, halfWidth: 0.1222 }, thigh: { y: 0.6192, halfWidth: 0.11 } },
    side: { shoulder: { y: 0.22, halfWidth: 0.0506, cx: 0.5261 }, chest: { y: 0.2867, halfWidth: 0.0717, cx: 0.4994 }, waist: { y: 0.39, halfWidth: 0.0606, cx: 0.4917 }, hip: { y: 0.5092, halfWidth: 0.0706, cx: 0.5161 }, thigh: { y: 0.6192, halfWidth: 0.0478, cx: 0.5122 } },
    back: { shoulder: { y: 0.2183, halfWidth: 0.1322 }, chest: { y: 0.2867, halfWidth: 0.1089 }, waist: { y: 0.39, halfWidth: 0.0933 }, hip: { y: 0.5092, halfWidth: 0.1267 }, thigh: { y: 0.6192, halfWidth: 0.1156 } },
  },
  'woman-regular': {
    front: { shoulder: { y: 0.225, halfWidth: 0.1456 }, chest: { y: 0.2867, halfWidth: 0.1189 }, waist: { y: 0.3583, halfWidth: 0.0978 }, hip: { y: 0.5225, halfWidth: 0.1433 }, thigh: { y: 0.6192, halfWidth: 0.1256 } },
    side: { shoulder: { y: 0.225, halfWidth: 0.055, cx: 0.525 }, chest: { y: 0.2867, halfWidth: 0.0856, cx: 0.4989 }, waist: { y: 0.3583, halfWidth: 0.0739, cx: 0.4894 }, hip: { y: 0.5225, halfWidth: 0.0767, cx: 0.5078 }, thigh: { y: 0.6192, halfWidth: 0.0567, cx: 0.5044 } },
    back: { shoulder: { y: 0.2233, halfWidth: 0.1456 }, chest: { y: 0.2867, halfWidth: 0.12 }, waist: { y: 0.3592, halfWidth: 0.0989 }, hip: { y: 0.5275, halfWidth: 0.1467 }, thigh: { y: 0.6192, halfWidth: 0.13 } },
  },
  'woman-curvy': {
    front: { shoulder: { y: 0.2258, halfWidth: 0.1478 }, chest: { y: 0.2867, halfWidth: 0.1278 }, waist: { y: 0.3608, halfWidth: 0.0967 }, hip: { y: 0.5092, halfWidth: 0.1578 }, thigh: { y: 0.6192, halfWidth: 0.1322 } },
    side: { shoulder: { y: 0.2258, halfWidth: 0.0611, cx: 0.53 }, chest: { y: 0.2867, halfWidth: 0.0922, cx: 0.4978 }, waist: { y: 0.3608, halfWidth: 0.0756, cx: 0.4922 }, hip: { y: 0.5092, halfWidth: 0.085, cx: 0.5194 }, thigh: { y: 0.6192, halfWidth: 0.0583, cx: 0.5106 } },
    back: { shoulder: { y: 0.2233, halfWidth: 0.1511 }, chest: { y: 0.2867, halfWidth: 0.1222 }, waist: { y: 0.3592, halfWidth: 0.0978 }, hip: { y: 0.52, halfWidth: 0.16 }, thigh: { y: 0.6192, halfWidth: 0.1367 } },
  },
  'woman-plus': {
    front: { shoulder: { y: 0.2283, halfWidth: 0.1611 }, chest: { y: 0.2867, halfWidth: 0.1378 }, waist: { y: 0.39, halfWidth: 0.1367 }, hip: { y: 0.5442, halfWidth: 0.1622 }, thigh: { y: 0.6192, halfWidth: 0.1367 } },
    side: { shoulder: { y: 0.2283, halfWidth: 0.0678, cx: 0.5344 }, chest: { y: 0.2867, halfWidth: 0.1028, cx: 0.5028 }, waist: { y: 0.39, halfWidth: 0.0939, cx: 0.485 }, hip: { y: 0.5442, halfWidth: 0.0833, cx: 0.5122 }, thigh: { y: 0.6192, halfWidth: 0.0672, cx: 0.5183 } },
    back: { shoulder: { y: 0.2283, halfWidth: 0.1622 }, chest: { y: 0.2867, halfWidth: 0.1333 }, waist: { y: 0.39, halfWidth: 0.1344 }, hip: { y: 0.5158, halfWidth: 0.1678 }, thigh: { y: 0.6192, halfWidth: 0.1444 } },
  },
  'man-slim': {
    front: { shoulder: { y: 0.2175, halfWidth: 0.1356 }, chest: { y: 0.2867, halfWidth: 0.1178 }, waist: { y: 0.3633, halfWidth: 0.0933 }, hip: { y: 0.5158, halfWidth: 0.1189 }, thigh: { y: 0.6192, halfWidth: 0.1133 } },
    side: { shoulder: { y: 0.2175, halfWidth: 0.0544, cx: 0.52 }, chest: { y: 0.2867, halfWidth: 0.075, cx: 0.5028 }, waist: { y: 0.3633, halfWidth: 0.07, cx: 0.4956 }, hip: { y: 0.5158, halfWidth: 0.0667, cx: 0.5022 }, thigh: { y: 0.6192, halfWidth: 0.0472, cx: 0.505 } },
    back: { shoulder: { y: 0.2142, halfWidth: 0.1389 }, chest: { y: 0.2867, halfWidth: 0.1211 }, waist: { y: 0.3742, halfWidth: 0.0956 }, hip: { y: 0.5317, halfWidth: 0.12 }, thigh: { y: 0.6192, halfWidth: 0.1144 } },
  },
  'man-regular': {
    front: { shoulder: { y: 0.2217, halfWidth: 0.1467 }, chest: { y: 0.2867, halfWidth: 0.13 }, waist: { y: 0.355, halfWidth: 0.1033 }, hip: { y: 0.5117, halfWidth: 0.1244 }, thigh: { y: 0.6192, halfWidth: 0.1167 } },
    side: { shoulder: { y: 0.2217, halfWidth: 0.0606, cx: 0.5206 }, chest: { y: 0.2867, halfWidth: 0.0817, cx: 0.5061 }, waist: { y: 0.355, halfWidth: 0.0783, cx: 0.4961 }, hip: { y: 0.5117, halfWidth: 0.0778, cx: 0.5033 }, thigh: { y: 0.6192, halfWidth: 0.0517, cx: 0.5083 } },
    back: { shoulder: { y: 0.2225, halfWidth: 0.1489 }, chest: { y: 0.2867, halfWidth: 0.1311 }, waist: { y: 0.365, halfWidth: 0.1044 }, hip: { y: 0.52, halfWidth: 0.1289 }, thigh: { y: 0.6192, halfWidth: 0.1222 } },
  },
  'man-athletic': {
    front: { shoulder: { y: 0.2225, halfWidth: 0.1489 }, chest: { y: 0.2867, halfWidth: 0.1233 }, waist: { y: 0.3683, halfWidth: 0.0956 }, hip: { y: 0.5358, halfWidth: 0.1311 }, thigh: { y: 0.6192, halfWidth: 0.1289 } },
    side: { shoulder: { y: 0.2225, halfWidth: 0.065, cx: 0.5183 }, chest: { y: 0.2867, halfWidth: 0.0856, cx: 0.5033 }, waist: { y: 0.3683, halfWidth: 0.08, cx: 0.4967 }, hip: { y: 0.5358, halfWidth: 0.065, cx: 0.4928 }, thigh: { y: 0.6192, halfWidth: 0.0533, cx: 0.5044 } },
    back: { shoulder: { y: 0.2233, halfWidth: 0.1456 }, chest: { y: 0.2867, halfWidth: 0.1289 }, waist: { y: 0.3758, halfWidth: 0.0967 }, hip: { y: 0.54, halfWidth: 0.1322 }, thigh: { y: 0.6192, halfWidth: 0.13 } },
  },
  'man-plus': {
    front: { shoulder: { y: 0.2258, halfWidth: 0.1844 }, chest: { y: 0.2867, halfWidth: 0.1611 }, waist: { y: 0.39, halfWidth: 0.1578 }, hip: { y: 0.5192, halfWidth: 0.1611 }, thigh: { y: 0.6192, halfWidth: 0.1478 } },
    side: { shoulder: { y: 0.2258, halfWidth: 0.0839, cx: 0.5328 }, chest: { y: 0.2867, halfWidth: 0.1106, cx: 0.515 }, waist: { y: 0.39, halfWidth: 0.1267, cx: 0.4811 }, hip: { y: 0.5192, halfWidth: 0.1128, cx: 0.5172 }, thigh: { y: 0.6192, halfWidth: 0.0722, cx: 0.5178 } },
    back: { shoulder: { y: 0.2283, halfWidth: 0.1833 }, chest: { y: 0.2867, halfWidth: 0.1589 }, waist: { y: 0.355, halfWidth: 0.1422 }, hip: { y: 0.5158, halfWidth: 0.16 }, thigh: { y: 0.6192, halfWidth: 0.1489 } },
  },
};
