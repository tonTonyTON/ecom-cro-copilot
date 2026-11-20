import dns from 'node:dns';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UrlBlockedError, assertPublicUrl } from '../server/security/ssrf.ts';

function mockLookup(address: string, family: 4 | 6 = 4): ReturnType<typeof vi.spyOn> {
  return vi
    .spyOn(dns.promises, 'lookup')
    .mockResolvedValue([{ address, family }] as unknown as Awaited<ReturnType<typeof dns.promises.lookup>>);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('assertPublicUrl', () => {
  const blocked: Array<[string, string]> = [
    ['IPv4 loopback', 'http://127.0.0.1/'],
    ['localhost', 'http://localhost/'],
    ['cloud metadata endpoint', 'http://169.254.169.254/latest/meta-data/'],
    ['private LAN address', 'http://192.168.1.1/'],
    ['numeric (decimal) IP 2130706433', 'http://2130706433/'],
    ['IPv6 loopback', 'http://[::1]/'],
    ['IPv4-mapped IPv6 loopback literal', 'http://[::ffff:127.0.0.1]/'],
    ['IPv4-mapped IPv6 loopback (hex form)', 'http://[::ffff:7f00:1]/'],
    ['IPv4-mapped IPv6 metadata endpoint', 'http://[::ffff:169.254.169.254]/'],
    ['6to4 address embedding 127.0.0.1', 'http://[2002:7f00:1::1]/'],
    ['Teredo address', 'http://[2001:0:4136:e378:8000:63bf:3fff:fdd2]/'],
    ['IPv6 unique-local address', 'http://[fd00::1]/'],
    ['non-standard port 8080', 'https://shop.example.com:8080/'],
    ['credentials in URL', 'https://user:pass@shop.example.com/'],
    ['non-http scheme', 'ftp://shop.example.com/'],
  ];

  it.each(blocked)('rejects %s', async (_name, url) => {
    const lookup = mockLookup('93.184.216.34');
    await expect(assertPublicUrl(url)).rejects.toBeInstanceOf(UrlBlockedError);
    // Port/scheme/syntax violations must be caught before any DNS traffic is generated.
    if (!url.includes('shop.example.com:8080')) expect(lookup).not.toHaveBeenCalled();
  });

  it('rejects a public-looking hostname that resolves to a private address', async () => {
    mockLookup('10.0.0.5');
    await expect(assertPublicUrl('https://evil.example.com/')).rejects.toBeInstanceOf(UrlBlockedError);
  });

  it('rejects a hostname that resolves to an IPv4-mapped loopback IPv6 address', async () => {
    mockLookup('::ffff:127.0.0.1', 6);
    await expect(assertPublicUrl('https://evil.example.com/')).rejects.toBeInstanceOf(UrlBlockedError);
  });

  it('allows a valid public domain', async () => {
    mockLookup('93.184.216.34');
    await expect(assertPublicUrl('https://shop.example.com/product/1')).resolves.toBeUndefined();
  });

  it('allows explicit standard ports', async () => {
    mockLookup('93.184.216.34');
    await expect(assertPublicUrl('https://shop.example.com:443/')).resolves.toBeUndefined();
    await expect(assertPublicUrl('http://shop.example.com:80/')).resolves.toBeUndefined();
  });
});
