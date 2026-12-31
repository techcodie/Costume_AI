import { describe, expect, it } from 'vitest';

import { httpsLink, matching, parseContacts, vcard, type Contact } from '../lib/directory';

const contact = (name: string, over: Partial<Contact> = {}): Contact => ({
  id: name, category: 'client', name, type: 'Boutique', segment: null, location: null, teamSize: null, description: null,
  response: null, orderValue: null, phone: null, company: null, email: null, linkedin: null, instagram: null, facebook: null,
  youtube: null, indiamart: null, tags: [], saved: false, ...over,
});

describe('the directories', () => {
  it('reads a CSV by its column names, with quotes and commas inside a cell', () => {
    const rows = parseContacts('\uFEFFName,Mobile,Email,Company\r\n"Asante, B.",+91 90000 00000,b@a.example,Loom\r\n,1,x@y.example,\r\nOkafor,,not-an-address,\r\n');
    expect(rows).toEqual([{ name: 'Asante, B.', phone: '+91 90000 00000', email: 'b@a.example', company: 'Loom' }, { name: 'Okafor' }]);
  });

  it('reads back the contact cards it writes', () => {
    const list = [contact('Asante; B', { phone: '123', email: 'b@a.example', company: 'Loom, Ltd' }), contact('Okafor')];
    expect(parseContacts(vcard(list))).toEqual([{ name: 'Asante; B', phone: '123', email: 'b@a.example', company: 'Loom, Ltd' }, { name: 'Okafor' }]);
  });

  it('reads nothing from a file with no name column', () => {
    expect(parseContacts('a,b\n1,2')).toEqual([]);
  });

  it('keeps only https links and filters by words and type', () => {
    expect(httpsLink('linkedin.com/company/x')).toBe('https://linkedin.com/company/x');
    expect(httpsLink('http://a.example')).toBe('https://a.example');
    expect(httpsLink(' ')).toBe('');
    const list = [contact('Aarav', { tags: ['Bridal'] }), contact('Bina', { type: 'Stylist' })];
    expect(matching(list, 'bridal', '').map((c) => c.name)).toEqual(['Aarav']);
    expect(matching(list, '', 'Stylist').map((c) => c.name)).toEqual(['Bina']);
  });
});
