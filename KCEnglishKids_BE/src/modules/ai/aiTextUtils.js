// Provider formatting is presentation data; normalize harmless arrows/line breaks,
// while keeping markup and other control characters subject to validation.
const aiText = (value) =>
  typeof value === 'string'
    ? value
        .replace(/[\r\n\t]/g, ' ')
        .replace(/(?:-|–|—)>/g, '→')
        .replace(/=>/g, '⇒')
        .replace(/ +/g, ' ')
        .trim()
    : value;

const cleanLabel = (value, limit) =>
  String(value || '')
    .replace(/[\p{Cc}\p{Cf}]/gu, '')
    .trim()
    .slice(0, limit);

const boundedText = (value, max = 1500) =>
  typeof value === 'string' &&
  value.trim().length > 0 &&
  value.length <= max &&
  !/[<>\p{Cc}]/u.test(value);

module.exports = {
  aiText,
  cleanLabel,
  boundedText
};
