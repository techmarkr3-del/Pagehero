/**
 * Client copy of the promotional-wording check in server/src/lib/templateValidation.ts.
 * The server check is authoritative; keep this word list in step with it.
 */
const PROMO_WORDS = [
  'sale', 'discount', '% off', 'percent off', 'limited time', 'buy now', 'shop now', 'promo', 'coupon', 'deal',
  'offer ends', 'free gift', 'special offer', 'black friday', 'cyber monday', 'flash sale', 'exclusive offer',
  'save big', 'act now', 'don’t miss', "don't miss", 'hurry', 'clearance', 'lowest price', 'best price', 'bogo',
];

export function detectPromotional(text: string): string[] {
  const t = text.toLowerCase();
  return PROMO_WORDS.filter((w) => t.includes(w));
}
