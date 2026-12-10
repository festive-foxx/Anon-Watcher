const rules = [
  {
    reason: 'threats or encouragement of violence',
    pattern: /\b(?:i(?: am|'m)? going to|i will|i'll|we will|we're going to)\s+(?:kill|hurt|shoot|attack|stab|bomb)\s+(?:you|them|him|her|everyone)\b/i,
  },
  {
    reason: 'targeted harassment',
    pattern: /\b(?:kill yourself|go die|you should die|hope you die)\b/i,
  },
  {
    reason: 'incitement of hatred or violence',
    pattern: /\b(?:should|deserve to)\s+(?:die|be killed|be exterminated)\b/i,
  },
  {
    reason: 'sexual exploitation-related content',
    pattern: /\b(?:child|children|minor|underage)\b.{0,40}\b(?:sexual|sexually|nude|explicit)\b|\b(?:sexual|sexually|nude|explicit)\b.{0,40}\b(?:child|children|minor|underage)\b/i,
  },
  {
    reason: 'personal contact information',
    pattern: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b|(?:\+\d{1,3}[\s.-]?)?\(?[2-9]\d{2}\)?[\s.-][2-9]\d{2}[\s.-]\d{4}\b/i,
  },
  {
    reason: 'links are not allowed in comments',
    pattern: /\b(?:https?:\/\/|www\.)\S+|\b(?:[a-z0-9-]+\.)+(?:com|net|org|io|co|edu|gov|info|biz|xyz|app|dev|me|tv)\b(?:\/\S*)?/i,
  },
  {
    reason: 'repetitive spam',
    pattern: /\b(\w{2,})(?:\s+\1){5,}\b/i,
  },
];

function moderateComment(body) {
  const normalized = body.normalize('NFKC').replace(/[\u200B-\u200F\uFEFF]/g, '');
  const rule = rules.find(({ pattern }) => pattern.test(normalized));
  return rule ? { allowed: false, reason: rule.reason } : { allowed: true };
}

module.exports = { moderateComment };
