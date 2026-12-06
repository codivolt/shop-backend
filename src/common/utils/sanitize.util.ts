import sanitizeHtml from 'sanitize-html';

// Same subset the storefront renderer allows; stored content is sanitized so
// an admin-supplied payload cannot become executable HTML for any client.
const ALLOWED_TAGS = [
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'ul',
  'ol',
  'li',
  'blockquote',
  'a',
  'h1',
  'h2',
  'h3',
  'h4',
  'code',
  'pre',
  'span',
  'div',
];

const TEXT_ALIGN_ONLY = {
  'text-align': [/^(left|right|center|justify)$/i],
};

const allowedStyles: NonNullable<sanitizeHtml.IOptions['allowedStyles']> = {
  p: TEXT_ALIGN_ONLY,
  div: TEXT_ALIGN_ONLY,
  h1: TEXT_ALIGN_ONLY,
  h2: TEXT_ALIGN_ONLY,
  h3: TEXT_ALIGN_ONLY,
  h4: TEXT_ALIGN_ONLY,
  li: TEXT_ALIGN_ONLY,
  ul: TEXT_ALIGN_ONLY,
  ol: TEXT_ALIGN_ONLY,
  blockquote: TEXT_ALIGN_ONLY,
};

export function sanitizeRichText(html: string): string {
  if (!html) return '';

  const cleaned = sanitizeHtml(html, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      '*': ['dir', 'style'],
      a: ['href', 'rel'],
    },
    allowedStyles,
    transformTags: {
      a: (tagName, attribs) => ({
        tagName,
        attribs: { ...attribs, rel: 'noopener noreferrer' },
      }),
    },
  });

  return cleaned
    .replace(/\sdir="([^"]*)"/gi, (match, value: string) =>
      /^(rtl|ltr)$/i.test(String(value).trim()) ? match : '',
    )
    .trim();
}
