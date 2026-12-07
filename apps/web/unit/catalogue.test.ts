/**
 * SIR'S INVENTORY SHEET'S FIGURES, AND ITS EXCEL FILE.
 *
 * His KPIs, his computed Price and his "below MOQ" are worked from the rows;
 * the export is a real zip whose every part's CRC-32 is checked against
 * Node's own, so a file Excel would refuse cannot pass.
 */
import { crc32 as nodeCrc32 } from 'node:zlib';

import { describe, expect, it } from 'vitest';

import { exportRows, groups, low, priceMinor, stats, visible, type Product, type SheetColumn } from '../lib/catalogue';
import { columnLetter, crc32, workbook } from '../lib/xlsx';

const LAYOUT: SheetColumn[] = [
  { key: 'cat', label: 'Product category', kind: 't', width: 150 }, { key: 'name', label: 'Product name', kind: 't', width: 210 },
  { key: 'qty', label: 'Qty', kind: 'n', width: 70 }, { key: 'loc', label: 'Location', kind: 't', width: 150 },
  { key: 'moq', label: 'MOQ', kind: 'n', width: 70 }, { key: 'pb', label: 'Price before GST', kind: 'n', width: 120 },
  { key: 'gst', label: 'GST %', kind: 'g', width: 80 }, { key: 'price', label: 'Price', kind: 'c', width: 100 },
  { key: 'x_0a1b2c3d', label: 'Fabric width', kind: 'n', width: 120 },
];
const product = (over: Partial<Product>): Product => ({
  id: 'p', position: 0, category: null, name: null, brand: null, sku: null, hsn: null, quantity: null, unit: null, sizes: null, color: null,
  supplier: null, location: null, moq: null, rateMinor: null, currency: 'INR', gstRate: null, description: null, extra: {}, images: [], ...over,
});
const silk = product({ id: 'a', category: 'Fabric', name: 'Raw silk, 44 in', quantity: 120, moq: 30, rateMinor: 78000, gstRate: 5, location: 'Main store', extra: { x_0a1b2c3d: 44 } });
const lace = product({ id: 'b', category: 'Trims', name: 'Zari border lace', quantity: 22, moq: 40, rateMinor: 9500, gstRate: null, location: 'Main store' });
const blank = product({ id: 'c' });

describe('his figures, from the rows', () => {
  it('his four KPIs: products, units, stock value before GST, below MOQ', () => {
    expect(stats([silk, lace, blank])).toEqual({ n: 3, units: 142, value: { INR: 120 * 78000 + 22 * 9500 }, below: 1 });
  });
  it('his Price is price × (1 + GST%) only while both are given and both columns are on the sheet', () => {
    expect(priceMinor(silk, LAYOUT)).toBe(81900);
    expect(priceMinor(lace, LAYOUT)).toBeNull();
    expect(priceMinor(silk, LAYOUT.filter((c) => c.key !== 'gst'))).toBeNull();
  });
  it('below MOQ needs a count: a product nobody counts is never low', () => {
    expect([low(silk), low(lace), low(blank)]).toEqual([false, true, false]);
  });
  it('the filters and the search read every column, his and a person’s', () => {
    expect(visible([silk, lace, blank], LAYOUT, 'zari', '', 'all').map((p) => p.id)).toEqual(['b']);
    expect(visible([silk, lace, blank], LAYOUT, '44', '', 'all').map((p) => p.id)).toEqual(['a']);
    expect(visible([silk, lace, blank], LAYOUT, '', 'Fabric', 'all').map((p) => p.id)).toEqual(['a']);
    expect(visible([silk, lace, blank], LAYOUT, '', '', 'low').map((p) => p.id)).toEqual(['b']);
  });
  it('his grouped views: an empty cell is Unassigned, largest value first', () => {
    expect(groups([silk, lace, blank], 'loc').map((g) => [g.key, g.stats.n])).toEqual([['Main store', 2], ['Unassigned', 1]]);
  });
});

describe('his Excel export', () => {
  it('columns are lettered A … Z, AA', () => {
    expect([columnLetter(0), columnLetter(25), columnLetter(26), columnLetter(27)]).toEqual(['A', 'Z', 'AA', 'AB']);
  });
  it('the rows are the sheet’s, with his Price computed and the price in rupees', () => {
    expect(exportRows(LAYOUT, [silk])).toEqual([['Fabric', 'Raw silk, 44 in', 120, 'Main store', 30, 780, 5, 819, 44]]);
  });
  it('is a zip whose every part carries the right CRC-32, with the sheet’s cells in it', () => {
    const bytes = workbook('Inventory', LAYOUT, exportRows(LAYOUT, [silk, lace]));
    expect([bytes[0], bytes[1], bytes[2], bytes[3]]).toEqual([0x50, 0x4b, 0x03, 0x04]);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const names: string[] = [];
    let at = 0;
    while (view.getUint32(at, true) === 0x04034b50) {
      const crc = view.getUint32(at + 14, true);
      const size = view.getUint32(at + 18, true);
      const nameLen = view.getUint16(at + 26, true);
      const name = new TextDecoder().decode(bytes.subarray(at + 30, at + 30 + nameLen));
      const data = bytes.subarray(at + 30 + nameLen, at + 30 + nameLen + size);
      expect(crc, name).toBe(nodeCrc32(data));
      expect(crc32(data)).toBe(nodeCrc32(data));
      names.push(name);
      if (name === 'xl/worksheets/sheet1.xml') {
        const sheet = new TextDecoder().decode(data);
        expect(sheet).toContain('<t>Price before GST</t>');
        expect(sheet).toContain('<c r="H2"><v>819</v></c>');
        expect(sheet).toContain('Zari border lace');
      }
      at += 30 + nameLen + size;
    }
    expect(names).toEqual(['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/worksheets/sheet1.xml']);
  });
});
