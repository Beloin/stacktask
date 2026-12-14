import { describe, expect, it } from 'vitest';
import { computeStackTargetIndex } from '../../../src/ui/hooks/useCardStack';

describe('stack reorder semantics', () => {
  it('moves down by slot threshold', () => {
    expect(computeStackTargetIndex(0, 0, 4)).toBe(0);
    expect(computeStackTargetIndex(0, 92, 4)).toBe(1);
    expect(computeStackTargetIndex(0, 200, 4)).toBe(2);
  });

  it('moves up by slot threshold', () => {
    expect(computeStackTargetIndex(3, -92, 4)).toBe(2);
    expect(computeStackTargetIndex(3, -300, 4)).toBe(0);
  });

  it('clamps to bounds', () => {
    expect(computeStackTargetIndex(0, -999, 4)).toBe(0);
    expect(computeStackTargetIndex(2, 999, 4)).toBe(3);
  });

  it('handles empty/single', () => {
    expect(computeStackTargetIndex(0, 100, 0)).toBe(0);
    expect(computeStackTargetIndex(0, 100, 1)).toBe(0);
  });
});
