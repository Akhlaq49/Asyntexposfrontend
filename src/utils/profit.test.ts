import { describe, expect, it } from 'vitest';
import { profitOf } from './profit';

describe('profitOf', () => {
  it('is the sale price minus the purchase price, for the quantity', () => {
    expect(profitOf('150000', '175000')).toEqual({ perPiece: 25000, total: 25000, percent: 16.7 });
    expect(profitOf('200', '350', 10)).toEqual({ perPiece: 150, total: 1500, percent: 75 });
  });
  it('shows a loss as a negative amount', () => {
    expect(profitOf('1000', '900', 2)).toEqual({ perPiece: -100, total: -200, percent: -10 });
  });
  it('is nothing until both prices are typed', () => {
    expect(profitOf('', '900')).toBeNull();
    expect(profitOf('1000', '')).toBeNull();
    expect(profitOf('0', '900')).toBeNull();
  });
});
