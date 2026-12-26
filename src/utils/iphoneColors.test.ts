import { describe, expect, it } from 'vitest';
import { iphoneColorKey, iphoneColors } from './iphoneColors';

describe('iphoneColors', () => {
  it('finds the model in a name and gives its colours', () => {
    expect(iphoneColorKey('Apple iPhone 13 Pro Max 256GB')).toBe('13 Pro');
    expect(iphoneColorKey('iPhone 15 Plus')).toBe('15');
    expect(iphoneColorKey('iPhone 12 mini')).toBe('12');
    expect(iphoneColorKey('iPhone XS Max')).toBe('XS');
    expect(iphoneColorKey('iPhone XR 64GB')).toBe('XR');
    expect(iphoneColorKey('iPhone 16e')).toBe('16e');
    expect(iphoneColorKey('iPhone 17e 256GB')).toBe('17e');
    expect(iphoneColorKey('Apple iPhone Air')).toBe('Air');
    expect(iphoneColors('iPhone 17 Pro Max')).toEqual(['Silver', 'Cosmic Orange', 'Deep Blue']);
    expect(iphoneColors('iPhone 18 Pro')).toContain('Burgundy');
  });
  it('gives nothing for a phone it does not know, so the colour is typed', () => {
    expect(iphoneColors('vivo V2310')).toBeNull();
    expect(iphoneColors('iPhone 8')).toBeNull();
    expect(iphoneColors('')).toBeNull();
    expect(iphoneColors('iPhone18,1')).toBeNull();
  });
});
