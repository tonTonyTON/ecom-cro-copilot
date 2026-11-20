import dns from 'node:dns';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { extractLightweightMetadata } from '../server/services/scrape.ts';

const fetchMock = vi.fn();

function redirectTo(location: string, status = 302): Response {
  return new Response(null, { status, headers: { location } });
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(dns.promises, 'lookup').mockResolvedValue([
    { address: '93.184.216.34', family: 4 },
  ] as unknown as Awaited<ReturnType<typeof dns.promises.lookup>>);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('extractLightweightMetadata: redirects', () => {
  it.each([
    ['private IPv4', 'http://192.168.1.1/admin'],
    ['loopback', 'http://127.0.0.1/'],
    ['cloud metadata', 'http://169.254.169.254/latest/meta-data/'],
    ['IPv4-mapped IPv6 loopback', 'http://[::ffff:127.0.0.1]/'],
    ['localhost', 'http://localhost/'],
  ])('does not follow a redirect to %s', async (_name, target) => {
    fetchMock.mockResolvedValueOnce(redirectTo(target));

    const result = await extractLightweightMetadata('https://shop.example.com/');

    expect(result.fetchStatus).toBe('error');
    expect(fetchMock).toHaveBeenCalledTimes(1); // the private hop is never requested
  });

  it('blocks a redirect whose hostname resolves to a private address', async () => {
    fetchMock.mockResolvedValueOnce(redirectTo('https://evil.example.com/'));
    vi.mocked(dns.promises.lookup)
      .mockResolvedValueOnce([{ address: '93.184.216.34', family: 4 }] as never)
      .mockResolvedValueOnce([{ address: '10.0.0.5', family: 4 }] as never);

    const result = await extractLightweightMetadata('https://shop.example.com/');

    expect(result.fetchStatus).toBe('error');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('extractLightweightMetadata: HTTP status handling', () => {
  it.each([429, 503])('reports HTTP %i as blocked', async (status) => {
    fetchMock.mockResolvedValueOnce(new Response('busy', { status }));

    const result = await extractLightweightMetadata('https://shop.example.com/');

    expect(result.fetchStatus).toBe('blocked');
    expect(result.httpStatus).toBe(status);
    expect(result.warnings[0]?.code).toBe('metadata_blocked');
  });
});
