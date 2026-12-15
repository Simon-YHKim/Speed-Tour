const firstSyllable = 0xac00;
const lastSyllable = 0xd7a3;
const finals = 28;

/** Picks a particle by the last syllable: `final` after a final consonant, `open` after a vowel, both when unknown. */
function withParticle(word: string, final: string, open: string) {
  const trimmed = word.trimEnd();
  const code = trimmed.charCodeAt(trimmed.length - 1);
  if (!(code >= firstSyllable && code <= lastSyllable)) return `${word}${final}(${open})`;
  return word + ((code - firstSyllable) % finals ? final : open);
}

/** Appends the subject particle: 이 after a final consonant, 가 after a vowel, 이(가) when it cannot tell. */
export const withSubject = (word: string) => withParticle(word, '이', '가');

/** Appends the object particle: 을 after a final consonant, 를 after a vowel, 을(를) when it cannot tell. */
export const withObject = (word: string) => withParticle(word, '을', '를');
