import windingData from '@/data/generated/winding.json';
import { withSubject } from './particle';

describe('withSubject', () => {
  it('uses 이 after a final consonant and 가 after a vowel', () => {
    expect(withSubject('인제 스피디움')).toBe('인제 스피디움이');
    expect(withSubject('삽당령')).toBe('삽당령이');
    expect(withSubject('헌화로')).toBe('헌화로가');
    expect(withSubject('제주 1100도로')).toBe('제주 1100도로가');
  });

  it('falls back to 이(가) when the last character is not a Hangul syllable', () => {
    expect(withSubject('Route 66')).toBe('Route 66이(가)');
    expect(withSubject('')).toBe('이(가)');
  });

  it('gives every catalog course a definite particle', () => {
    for (const venue of windingData.venues) expect(withSubject(venue.name)).not.toMatch(/\(가\)$/);
  });
});
