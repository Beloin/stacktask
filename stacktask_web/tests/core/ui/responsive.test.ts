import { describe, expect, it } from 'vitest';
import { isWideLayout, WIDE_LAYOUT_BREAKPOINT } from '../../../src/ui/hooks/useResponsiveLayout';

describe('responsive layout logic', () => {
  it('uses 900px breakpoint', () => {
    expect(WIDE_LAYOUT_BREAKPOINT).toBe(900);
  });

  it('treats narrow widths as drawer layout', () => {
    expect(isWideLayout(320)).toBe(false);
    expect(isWideLayout(899)).toBe(false);
  });

  it('treats wide widths as persistent rail layout', () => {
    expect(isWideLayout(900)).toBe(true);
    expect(isWideLayout(1280)).toBe(true);
  });
});
