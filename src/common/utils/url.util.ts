/** Accepts absolute http(s) URLs or root-relative paths (uploads); blocks
 * `javascript:`, `data:` and other schemes that could be abused downstream. */
export const SAFE_IMAGE_URL_PATTERN = /^(?:https?:\/\/[^\s]+|\/(?!\/)[^\s]*)$/;

export const SAFE_IMAGE_URL_MESSAGE = 'آدرس تصویر معتبر نیست';
