import dns from 'node:dns';
import net from 'node:net';
import { ALLOWED_PORTS } from '../config.ts';

/** The URL points at a forbidden destination (private network, bad scheme/port, ...). */
export class UrlBlockedError extends Error {
  constructor(message = 'Please enter a valid public store or marketplace URL.') {
    super(message);
    this.name = 'UrlBlockedError';
  }
}

/** The hostname could not be resolved (not necessarily malicious). */
export class UrlResolutionError extends Error {
  constructor(message = 'Could not resolve the hostname.') {
    super(message);
    this.name = 'UrlResolutionError';
  }
}

// ---------- IPv4 ----------

function parseIPv4(ip: string): [number, number, number, number] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = Number(p);
    if (n > 255) return null;
    nums.push(n);
  }
  return [nums[0], nums[1], nums[2], nums[3]];
}

function isBlockedIPv4Octets(octets: readonly [number, number, number, number]): boolean {
  const [a, b, c] = octets;
  return (
    a === 0 || // 0.0.0.0/8
    a === 10 || // 10.0.0.0/8
    (a === 100 && b >= 64 && b <= 127) || // 100.64.0.0/10 (CGNAT)
    a === 127 || // loopback
    (a === 169 && b === 254) || // link-local / cloud metadata
    (a === 172 && b >= 16 && b <= 31) || // 172.16.0.0/12
    (a === 192 && b === 0 && c === 0) || // 192.0.0.0/24 IETF protocol assignments
    (a === 192 && b === 0 && c === 2) || // TEST-NET-1
    (a === 192 && b === 168) || // 192.168.0.0/16
    (a === 198 && (b === 18 || b === 19)) || // 198.18.0.0/15 benchmarking
    (a === 198 && b === 51 && c === 100) || // TEST-NET-2
    (a === 203 && b === 0 && c === 113) || // TEST-NET-3
    a >= 224 // multicast, reserved, broadcast
  );
}

function isBlockedIPv4(ip: string): boolean {
  const octets = parseIPv4(ip);
  return octets === null ? true : isBlockedIPv4Octets(octets);
}

// ---------- IPv6 ----------

/** Expands an IPv6 literal into 8 16-bit groups, or null if malformed. */
function parseIPv6(input: string): number[] | null {
  let ip = input;
  const zoneIdx = ip.indexOf('%');
  if (zoneIdx !== -1) ip = ip.slice(0, zoneIdx);

  // Embedded IPv4 tail (e.g. ::ffff:1.2.3.4)
  const lastColon = ip.lastIndexOf(':');
  const tail = ip.slice(lastColon + 1);
  if (tail.includes('.')) {
    const v4 = parseIPv4(tail);
    if (!v4) return null;
    const hi = ((v4[0] << 8) | v4[1]).toString(16);
    const lo = ((v4[2] << 8) | v4[3]).toString(16);
    ip = `${ip.slice(0, lastColon + 1)}${hi}:${lo}`;
  }

  const halves = ip.split('::');
  if (halves.length > 2) return null;

  const toGroups = (s: string): number[] | null => {
    if (s === '') return [];
    const out: number[] = [];
    for (const g of s.split(':')) {
      if (!/^[0-9a-fA-F]{1,4}$/.test(g)) return null;
      out.push(parseInt(g, 16));
    }
    return out;
  };

  const head = toGroups(halves[0]);
  if (!head) return null;

  if (halves.length === 1) {
    return head.length === 8 ? head : null;
  }

  const rest = toGroups(halves[1]);
  if (!rest) return null;
  const missing = 8 - head.length - rest.length;
  if (missing < 1) return null;
  return [...head, ...new Array<number>(missing).fill(0), ...rest];
}

function isBlockedIPv6(ip: string): boolean {
  const g = parseIPv6(ip);
  if (!g) return true;

  const firstFiveZero = g[0] === 0 && g[1] === 0 && g[2] === 0 && g[3] === 0 && g[4] === 0;
  const embeddedV4: [number, number, number, number] = [g[6] >> 8, g[6] & 0xff, g[7] >> 8, g[7] & 0xff];

  if (g.every((x) => x === 0)) return true; // ::
  if (g.slice(0, 7).every((x) => x === 0) && g[7] === 1) return true; // ::1
  if (firstFiveZero && g[5] === 0xffff) return isBlockedIPv4Octets(embeddedV4); // ::ffff:a.b.c.d
  if (firstFiveZero && g[5] === 0) return true; // deprecated IPv4-compatible ::a.b.c.d
  if (g[0] === 0x64 && g[1] === 0xff9b && g[2] === 0 && g[3] === 0 && g[4] === 0 && g[5] === 0) {
    return isBlockedIPv4Octets(embeddedV4); // NAT64 64:ff9b::/96
  }
  if (g[0] === 0x64 && g[1] === 0xff9b && g[2] === 1) return true; // 64:ff9b:1::/48 local-use NAT64
  if (g[0] === 0x2002) return isBlockedIPv4Octets([g[1] >> 8, g[1] & 0xff, g[2] >> 8, g[2] & 0xff]); // 6to4 2002::/16
  if (g[0] === 0x2001 && g[1] === 0) return true; // Teredo 2001::/32 (embeds arbitrary IPv4)
  if (g[0] === 0x2001 && g[1] === 0x0db8) return true; // documentation 2001:db8::/32
  if ((g[0] & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((g[0] & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  if ((g[0] & 0xff00) === 0xff00) return true; // ff00::/8 multicast
  return false;
}

export function isBlockedIp(ip: string): boolean {
  const family = net.isIP(ip);
  if (family === 4) return isBlockedIPv4(ip);
  if (family === 6) return isBlockedIPv6(ip);
  return true;
}

// ---------- Hostname ----------

/** Labels such as `2130706433`, `0x7f`, `017` — numeric IP spellings that resolvers may expand. */
function isNumericHostLabel(label: string): boolean {
  return /^(0x[0-9a-f]*|\d+)$/i.test(label);
}

/** Cheap, synchronous hostname checks (no DNS). */
export function isBlockedHostnameSyntax(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/\.$/, '');
  if (lower === '') return true;
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }

  if (lower.startsWith('[') && lower.endsWith(']')) {
    return isBlockedIp(lower.slice(1, -1));
  }
  if (net.isIP(lower) !== 0) return isBlockedIp(lower);

  // Reject any hostname made solely of numeric/hex/octal labels (e.g. 2130706433, 0x7f.1, 0177.0.0.1).
  const labels = lower.split('.');
  if (labels.every(isNumericHostLabel)) return true;

  return false;
}

/**
 * Throws UrlBlockedError unless `url` is http(s) on port 80/443 and every address its hostname
 * resolves to is public.
 *
 * RESIDUAL RISK (DNS rebinding / TOCTOU): the check resolves the hostname here, but `fetch` performs its own
 * resolution afterwards. A hostile DNS server could answer with a public IP for this check and a private IP for
 * the actual connection. Fully closing this requires pinning the connection to the validated address (e.g. a
 * custom `lookup` in an undici Agent or `http.request`). It is mitigated, not eliminated, by: validating every
 * redirect hop, short timeouts, a response-size cap, and never returning fetched content to the caller (only
 * a few extracted metadata fields reach the LLM prompt).
 */
export async function assertPublicUrl(url: string | URL): Promise<void> {
  let parsed: URL;
  try {
    parsed = typeof url === 'string' ? new URL(url) : url;
  } catch {
    throw new UrlBlockedError();
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new UrlBlockedError('Only HTTP and HTTPS URLs are supported.');
  }

  // URL.port is '' for the scheme default (80 for http, 443 for https).
  if (parsed.port !== '' && !ALLOWED_PORTS.has(parsed.port)) {
    throw new UrlBlockedError('Only ports 80 and 443 are allowed.');
  }

  if (parsed.username !== '' || parsed.password !== '') {
    throw new UrlBlockedError();
  }

  const hostname = parsed.hostname;
  if (isBlockedHostnameSyntax(hostname)) {
    throw new UrlBlockedError();
  }

  // IP literals need no DNS lookup (already validated above).
  const bare = hostname.startsWith('[') ? hostname.slice(1, -1) : hostname;
  if (net.isIP(bare) !== 0) return;

  let addresses: dns.LookupAddress[];
  try {
    addresses = await dns.promises.lookup(hostname, { all: true });
  } catch {
    throw new UrlResolutionError();
  }

  if (addresses.length === 0) throw new UrlResolutionError();
  for (const { address } of addresses) {
    if (isBlockedIp(address)) throw new UrlBlockedError();
  }
}
