const firstSyllable = 0xac00;
const lastSyllable = 0xd7a3;
const finals = 28;

/** Appends the subject particle: 이 after a final consonant, 가 after a vowel, 이(가) when it cannot tell. */
export function withSubject(word: string) {
  const trimmed = word.trimEnd();
  const code = trimmed.charCodeAt(trimmed.length - 1);
  if (!(code >= firstSyllable && code <= lastSyllable)) return word + '이(가)';
  return word + ((code - firstSyllable) % finals ? '이' : '가');
}
