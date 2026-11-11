/**
 * WHICH ADDRESSES THE SERVER MAY CONNECT TO, decided inside DNS lookup.
 *
 * ── WHY INSIDE `lookup` ──
 *
 * Resolving a name, checking the answer and then connecting by NAME leaves a
 * window in which DNS can answer differently (rebinding). The function below is
 * handed to `node:https` as its `lookup`, so the address checked is the address
 * Node connects to. Since Node 20 `autoSelectFamily` is on and Node may call it
 * with `{ all: true }` expecting an ARRAY; both callback shapes are supported,
 * and EVERY address returned is checked, not just the first — an answer of
 * `[public, private]` is refused outright.
 *
 * ── THE LIST ──
 *
 * Every IANA special-purpose range that is not ordinary public unicast, built
 * once with `node:net`'s `BlockList`. The cloud metadata addresses
 * 169.254.169.254, fd00:ec2::254 and 100.100.100.200 all fall inside it. For
 * mapped, NAT64 and 6to4 forms the embedded IPv4 address is also checked
 * against the IPv4 list (those prefixes are blocked whole as well; the second
 * check keeps the rule true if a prefix is ever narrowed).
 */
import { BlockList, isIP } from 'node:net';
import { lookup as dnsLookupDefault, type LookupAddress } from 'node:dns';

const V4 = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const;

const V6 = [
  ['::', 128], ['::1', 128], ['::', 96], ['::ffff:0:0', 96], ['64:ff9b::', 96], ['64:ff9b:1::', 48],
  ['100::', 64], ['2001::', 32], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20], ['5f00::', 16],
  ['fc00::', 7], ['fe80::', 10], ['fec0::', 10], ['ff00::', 8],
] as const;

export const BLOCKED_RANGES: { v4: readonly (readonly [string, number])[]; v6: readonly (readonly [string, number])[] } = {
  v4: V4, v6: V6,
};

const v4List = new BlockList();
for (const [net, prefix] of V4) v4List.addSubnet(net, prefix, 'ipv4');
const v6List = new BlockList();
for (const [net, prefix] of V6) v6List.addSubnet(net, prefix, 'ipv6');

/** Sixteen bytes of an IPv6 address, or null when it does not parse. */
function v6Bytes(address: string): number[] | null {
  let text = address;
  const tail: number[] = [];
  const dotted = /(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  if (dotted?.[1] !== undefined) {
    const parts = dotted[1].split('.').map(Number);
    if (parts.some((p) => p > 255)) return null;
    tail.push(...parts);
    text = text.slice(0, -dotted[1].length) + '0:0';
  }
  const halves = text.split('::');
  if (halves.length > 2) return null;
  const parse = (s: string): number[] => (s === '' ? [] : s.split(':').map((h) => Number.parseInt(h, 16)));
  const head = parse(halves[0] ?? '');
  const rest = halves.length === 2 ? parse(halves[1] ?? '') : [];
  const fill = 8 - head.length - rest.length;
  if (fill < 0 || (halves.length === 1 && fill !== 0)) return null;
  const groups = [...head, ...Array<number>(fill).fill(0), ...rest];
  const bytes = groups.flatMap((g) => [(g >> 8) & 0xff, g & 0xff]);
  if (tail.length === 4) bytes.splice(12, 4, ...tail);
  return bytes.length === 16 && bytes.every((b) => Number.isInteger(b) && b >= 0) ? bytes : null;
}

/** The IPv4 address inside an IPv4-mapped, NAT64 or 6to4 address. */
export function embeddedIPv4(address: string): string | null {
  const b = v6Bytes(address);
  if (b === null) return null;
  const quad = (o: number): string => [b[o], b[o + 1], b[o + 2], b[o + 3]].join('.');
  const zero = (from: number, to: number): boolean => b.slice(from, to).every((x) => x === 0);
  // ::ffff:a.b.c.d (mapped) and ::a.b.c.d (compatible)
  if (zero(0, 10) && ((b[10] === 0xff && b[11] === 0xff) || (b[10] === 0 && b[11] === 0))) return quad(12);
  // 64:ff9b::/96 (NAT64)
  if (b[0] === 0x00 && b[1] === 0x64 && b[2] === 0xff && b[3] === 0x9b && zero(4, 12)) return quad(12);
  // 2002:WWXX:YYZZ::/48 (6to4)
  if (b[0] === 0x20 && b[1] === 0x02) return quad(2);
  return null;
}

export function isBlockedAddress(raw: string): boolean {
  const address = raw.split('%')[0] ?? raw;
  const family = isIP(address);
  if (family === 4) return v4List.check(address, 'ipv4');
  if (family === 6) {
    if (v6List.check(address, 'ipv6')) return true;
    const inner = embeddedIPv4(address);
    return inner !== null && v4List.check(inner, 'ipv4');
  }
  // Not an IP address at all: refuse rather than guess.
  return true;
}

export class BlockedAddressError extends Error {
  constructor(readonly host: string) {
    super(`refusing to connect: ${host} resolved to an address that is not public`);
    this.name = 'BlockedAddressError';
  }
}

/** `dns.lookup` with `{ all: true }` — the shape the guard calls. A test passes its own. */
export type DnsLookupAll = (
  hostname: string,
  options: { all: true },
  callback: (error: NodeJS.ErrnoException | null, addresses: LookupAddress[]) => void,
) => void;

export const defaultDnsLookup: DnsLookupAll = (hostname, options, callback) => {
  dnsLookupDefault(hostname, options, callback);
};

/** Node's `lookup` option signature: the callback is single-address or array, by `options.all`. */
export type GuardedLookup = (
  hostname: string,
  options: { all?: boolean; family?: number | string } | number,
  callback: (error: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void,
) => void;

/**
 * Resolve through `dnsLookup`, refuse if ANY answer is blocked, then answer in
 * the shape Node asked for.
 */
export function guardedLookup(dnsLookup: DnsLookupAll): GuardedLookup {
  return (hostname, options, callback) => {
    const all = typeof options === 'object' && options.all === true;
    dnsLookup(hostname, { all: true }, (error, addresses) => {
      if (error !== null) { callback(error, all ? [] : ''); return; }
      if (addresses.length === 0 || addresses.some((a) => isBlockedAddress(a.address))) {
        callback(new BlockedAddressError(hostname), all ? [] : '');
        return;
      }
      if (all) { callback(null, addresses); return; }
      const first = addresses[0];
      if (first === undefined) { callback(new BlockedAddressError(hostname), ''); return; }
      callback(null, first.address, first.family);
    });
  };
}
