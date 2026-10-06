/**
 * The ellipse arithmetic every girth model stands on. Its own module so
 * `body-girth.ts` (the model) and `body-engine.ts` (the body) can both use it
 * without importing each other.
 */

/** Ramanujan II. Accurate to parts per million for any aspect a body has. */
export function ellipsePerimeter(a: number, b: number): number {
  const h = ((a - b) / (a + b)) ** 2;
  return Math.PI * (a + b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
}

/** The perimeter of an ellipse of half-width 1 and half-depth k. Between 4
 * (a flat ribbon, k -> 0) and 2π (a circle, k = 1). */
export function perimeterFactor(k: number): number {
  return ellipsePerimeter(1, k);
}
