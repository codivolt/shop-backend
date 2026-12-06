const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

/**
 * Converts any common Iranian mobile format to the canonical `09xxxxxxxxx`
 * form: Persian/Arabic digits, spaces/dashes, `+98`, `0098` and bare `9xx...`.
 */
export function normalizePhone(input: string): string {
  if (!input) return '';

  const latin = input
    .trim()
    .replace(/[۰-۹]/g, (digit) => String(PERSIAN_DIGITS.indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String(ARABIC_DIGITS.indexOf(digit)))
    .replace(/[\s\-()]/g, '');

  if (latin.startsWith('+98')) return `0${latin.slice(3)}`;
  if (latin.startsWith('0098')) return `0${latin.slice(4)}`;
  if (latin.startsWith('98') && latin.length === 12)
    return `0${latin.slice(2)}`;
  if (latin.length === 10 && latin.startsWith('9')) return `0${latin}`;

  return latin;
}

/** Returns every stored representation of a phone number worth matching. */
export function phoneLookupVariants(phone: string): string[] {
  const normalized = normalizePhone(phone);
  if (!normalized) return [];

  return Array.from(
    new Set([normalized, `+98${normalized.slice(1)}`, normalized.slice(1)]),
  );
}
