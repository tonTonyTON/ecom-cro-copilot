import { describe, expect, it } from 'vitest';
import { MAX_CONTEXT_LENGTH, MAX_IMAGE_BYTES } from '../server/config.ts';
import { validateAuditRequest } from '../server/security/validation.ts';

const PNG_HEADER = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_HEADER = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);

/** Pads a header with zeros so the total length is `size` bytes, and returns base64. */
function fakeImageBase64(header: Buffer, size = 64): string {
  return Buffer.concat([header, Buffer.alloc(Math.max(0, size - header.length))]).toString('base64');
}

function bodyWithImage(data: string, mimeType: string): unknown {
  return { images: [{ data, mimeType }] };
}

describe('validateAuditRequest: images', () => {
  it('accepts a PNG with matching magic bytes', () => {
    const result = validateAuditRequest(bodyWithImage(fakeImageBase64(PNG_HEADER), 'image/png'));
    expect(result.ok).toBe(true);
  });

  it('accepts a JPEG with matching magic bytes', () => {
    const result = validateAuditRequest(bodyWithImage(fakeImageBase64(JPEG_HEADER), 'image/jpeg'));
    expect(result.ok).toBe(true);
  });

  it('rejects a text file renamed/declared as PNG', () => {
    const text = Buffer.from('This is definitely not an image, just some plain text.').toString('base64');
    const result = validateAuditRequest(bodyWithImage(text, 'image/png'));
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.error).toMatch(/does not match/i);
  });

  it('rejects a JPEG payload declared as PNG', () => {
    const result = validateAuditRequest(bodyWithImage(fakeImageBase64(JPEG_HEADER), 'image/png'));
    expect(result.ok).toBe(false);
  });

  it('rejects an unsupported mime type', () => {
    const result = validateAuditRequest(bodyWithImage(fakeImageBase64(PNG_HEADER), 'image/gif'));
    expect(result.ok).toBe(false);
  });

  it('rejects malformed base64', () => {
    const result = validateAuditRequest(bodyWithImage('not*base64!', 'image/png'));
    expect(result.ok).toBe(false);
  });

  it('rejects an image larger than 4 MB', () => {
    const data = fakeImageBase64(PNG_HEADER, MAX_IMAGE_BYTES + 1);
    const result = validateAuditRequest(bodyWithImage(data, 'image/png'));
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.error).toMatch(/4 MB/);
  });

  it('accepts an image of exactly 4 MB', () => {
    const data = fakeImageBase64(PNG_HEADER, MAX_IMAGE_BYTES);
    expect(validateAuditRequest(bodyWithImage(data, 'image/png')).ok).toBe(true);
  });

  it('rejects more than 2 images', () => {
    const img = { data: fakeImageBase64(PNG_HEADER), mimeType: 'image/png' };
    expect(validateAuditRequest({ images: [img, img, img] }).ok).toBe(false);
  });
});

describe('validateAuditRequest: context and input presence', () => {
  it('rejects an over-long context', () => {
    const result = validateAuditRequest({
      url: 'https://shop.example.com',
      context: 'x'.repeat(MAX_CONTEXT_LENGTH + 1),
    });
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.error).toMatch(/too long/i);
  });

  it('accepts a context at the limit', () => {
    const result = validateAuditRequest({
      url: 'https://shop.example.com',
      context: 'x'.repeat(MAX_CONTEXT_LENGTH),
    });
    expect(result.ok).toBe(true);
  });

  it('requires a URL or at least one screenshot', () => {
    expect(validateAuditRequest({}).ok).toBe(false);
    expect(validateAuditRequest(null).ok).toBe(false);
  });
});

describe('validateAuditRequest: funnel (optional)', () => {
  const base = { url: 'https://shop.example.com' };

  it('stays backward compatible when funnel is absent', () => {
    const result = validateAuditRequest(base);
    expect(result).toMatchObject({ ok: true });
    if (result.ok) expect(result.value.funnel).toBeUndefined();
  });

  it('accepts a valid funnel and normalizes currency', () => {
    const result = validateAuditRequest({
      ...base,
      funnel: { sessions: 10000, productViews: 6000, addToCart: 500, checkoutStart: 200, purchases: 100, avgOrderValue: 150.5, currency: 'pln' },
    });
    expect(result).toMatchObject({ ok: true });
    if (result.ok) {
      expect(result.value.funnel?.purchases).toBe(100);
      expect(result.value.funnel?.currency).toBe('PLN');
    }
  });

  it.each([
    ['negative number', { sessions: -1 }],
    ['string number', { sessions: '100' }],
    ['NaN-like', { sessions: null, purchases: 'abc' }],
    ['later step above earlier step', { sessions: 100, productViews: 500 }],
    ['bad currency', { sessions: 100, currency: 'not a currency!!' }],
  ])('rejects %s', (_name, funnel) => {
    expect(validateAuditRequest({ ...base, funnel }).ok).toBe(false);
  });

  it('treats an empty funnel object as absent', () => {
    const result = validateAuditRequest({ ...base, funnel: {} });
    expect(result).toMatchObject({ ok: true });
    if (result.ok) expect(result.value.funnel).toBeUndefined();
  });
});
