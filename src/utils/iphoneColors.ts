/**
 * The colours Apple sold each iPhone in, with Apple's names, so Mobile Stock In offers only the colours of the model.
 * Models that share a design share the list (12 and 12 mini, 15 and 15 Plus, 17 Pro and 17 Pro Max ...).
 */
const COLORS: Record<string, string[]> = {
  'X': ['Silver', 'Space Gray'],
  'XS': ['Gold', 'Silver', 'Space Gray'],
  'XR': ['Black', 'White', 'Blue', 'Yellow', 'Coral', '(PRODUCT)RED'],
  '11': ['Black', 'White', 'Green', 'Yellow', 'Purple', '(PRODUCT)RED'],
  '11 Pro': ['Midnight Green', 'Space Gray', 'Silver', 'Gold'],
  // SE (2nd generation, 2020) and SE (3rd generation, 2022)
  'SE': ['Black', 'White', 'Midnight', 'Starlight', '(PRODUCT)RED'],
  '12': ['Black', 'White', 'Blue', 'Green', 'Purple', '(PRODUCT)RED'],
  '12 Pro': ['Graphite', 'Silver', 'Gold', 'Pacific Blue'],
  '13': ['Midnight', 'Starlight', 'Blue', 'Pink', 'Green', '(PRODUCT)RED'],
  '13 Pro': ['Graphite', 'Gold', 'Silver', 'Sierra Blue', 'Alpine Green'],
  '14': ['Midnight', 'Starlight', 'Blue', 'Purple', 'Yellow', '(PRODUCT)RED'],
  '14 Pro': ['Space Black', 'Silver', 'Gold', 'Deep Purple'],
  '15': ['Black', 'Blue', 'Green', 'Yellow', 'Pink'],
  '15 Pro': ['Black Titanium', 'White Titanium', 'Blue Titanium', 'Natural Titanium'],
  '16': ['Black', 'White', 'Pink', 'Teal', 'Ultramarine'],
  '16 Pro': ['Black Titanium', 'White Titanium', 'Natural Titanium', 'Desert Titanium'],
  '16e': ['Black', 'White'],
  '17': ['Black', 'White', 'Mist Blue', 'Sage', 'Lavender'],
  'Air': ['Space Black', 'Cloud White', 'Light Gold', 'Sky Blue'],
  '17 Pro': ['Silver', 'Cosmic Orange', 'Deep Blue'],
  '17e': ['Black', 'White', 'Soft Pink'],
  '18 Pro': ['Deep Black', 'Silver', 'Glacier Blue', 'Burgundy'],
};

/** The iPhone model in a name or model text ("Apple iPhone 13 Pro Max 256GB" → "13 Pro"), as a key of the list */
export function iphoneColorKey(text: string): string | null {
  // an identifier the phone reports ("iPhone14,2") is not a model name
  const m = text.match(/iphone\s*(\d{1,2}e?|x[sr]?|se|air)\b(?!,)\s*(pro\s*max|pro|plus|max|mini)?/i);
  if (!m) return null;
  const g = m[1];
  const gen = /^air$/i.test(g) ? 'Air' : /^\d+e$/i.test(g) ? `${g.slice(0, -1)}e` : g.toUpperCase();
  // "Pro" and "Pro Max" share a design; XS Max is an XS
  const pro = /pro|max/i.test(m[2] ?? '') && gen !== 'XS';
  const key = pro ? `${gen} Pro` : gen;
  return key in COLORS ? key : null;
}

/** The colours of the iPhone named in the text, or null when it is not an iPhone this list knows (then the colour is typed) */
export function iphoneColors(text: string): string[] | null {
  const key = iphoneColorKey(text);
  return key ? COLORS[key] : null;
}
