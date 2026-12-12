/**
 * WHERE A PRODUCT STANDS ON THE SHOP, said after every save. The storefront shows a Live product of a Verified brand
 * and nothing else (app.shop_storefront, 0178), so "saved" is not "on the Shop", and a product added as Pending under
 * a Pending brand was stored and then seen nowhere (sir, 13 December 2026: "it took info, but didn't reflect on shop
 * page"). The sentence names what keeps it off and what to click.
 */
export function whereOnShop(status: string, brand: { name: string; status: string } | undefined): string {
  if (status === 'Live' && brand?.status === 'Verified') return 'it is on the Shop now';
  const why: string[] = [];
  if (status === 'Pending') why.push('it is waiting for approval (Approve it in Products)');
  else if (status !== 'Live') why.push(`it is ${status} (set its status to Live)`);
  if (brand === undefined) why.push('its brand could not be read');
  else if (brand.status === 'Suspended') why.push(`${brand.name} is suspended`);
  else if (brand.status !== 'Verified') why.push(`${brand.name} is not verified yet (Verify it in Brands)`);
  return `not on the Shop yet: ${why.join('; and ')}`;
}
