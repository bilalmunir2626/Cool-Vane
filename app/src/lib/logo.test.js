import { describe, it, expect } from 'vitest';
import { checkLogoFile, fitSize, logoExt, logoPath } from './logo.js';

describe('company logo', () => {
  it('accepts PNG, JPG and WebP up to 10 MB', () => {
    expect(checkLogoFile({ type: 'image/png', size: 2000 })).toBe(null);
    expect(checkLogoFile({ type: 'image/jpeg', size: 10 * 1024 * 1024 })).toBe(null);
    expect(checkLogoFile({ type: 'image/webp', size: 1 })).toBe(null);
  });
  it('refuses other files, huge files, or nothing', () => {
    expect(checkLogoFile({ type: 'image/svg+xml', size: 100 })).toBe('invoices.logo.wrongType');
    expect(checkLogoFile({ type: 'application/pdf', size: 100 })).toBe('invoices.logo.wrongType');
    expect(checkLogoFile({ type: 'image/png', size: 10 * 1024 * 1024 + 1 })).toBe('invoices.logo.tooBig');
    expect(checkLogoFile(null)).toBe('invoices.logo.pickFile');
  });
  it('shrinks to fit 800 x 320 keeping the shape, never enlarges', () => {
    expect(fitSize(1600, 400)).toEqual({ width: 800, height: 200 });
    expect(fitSize(1000, 1000)).toEqual({ width: 320, height: 320 });
    expect(fitSize(300, 100)).toEqual({ width: 300, height: 100 });
    expect(fitSize(5000, 3)).toEqual({ width: 800, height: 1 });
    expect(fitSize(0, 10)).toEqual({ width: 0, height: 0 });
  });
  it('saves inside the company folder with a fresh name', () => {
    expect(logoPath('c1', 'image/webp', 123)).toBe('c1/logo-123.webp');
    expect(logoPath('c1', 'image/jpeg', 5)).toBe('c1/logo-5.jpg');
    expect(logoExt('image/gif')).toBe('png');
  });
});
