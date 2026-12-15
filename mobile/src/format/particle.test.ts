import windingData from '@/data/generated/winding.json';
import { withObject, withSubject } from './particle';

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

describe('withObject', () => {
  it('uses 을 after a final consonant and 를 after a vowel', () => {
    expect(withObject('일지')).toBe('일지를');
    expect(withObject('코스')).toBe('코스를');
    expect(withObject('차량')).toBe('차량을');
    expect(withObject('정밀 궤적')).toBe('정밀 궤적을');
  });

  it('falls back to 을(를) when the last character is not a Hangul syllable', () => {
    expect(withObject('Route 66')).toBe('Route 66을(를)');
  });
});
