import { useFocusEffect } from 'expo-router';
import * as Speech from 'expo-speech';
import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';

import type { demoCue } from './preview';

type Playback = 'idle' | 'playing' | 'first' | 'next';
const fallback = '한국어 음성을 사용할 수 없어 화면으로만 표시합니다.';

export function usePreviewSpeech() {
  const [playback, setPlayback] = useState<Playback>('idle');
  const [hidden, setHidden] = useState(false);
  const [message, setMessage] = useState('');
  const token = useRef(0);

  const cancel = useCallback(() => {
    token.current++;
    setPlayback('idle');
    setHidden(false);
    setMessage('');
    void Speech.stop().catch(() => {});
  }, []);

  useFocusEffect(useCallback(() => {
    const change = AppState.addEventListener('change', state => { if (state !== 'active') cancel(); });
    const blur = AppState.addEventListener('blur', cancel);
    return () => { change.remove(); blur.remove(); cancel(); };
  }, [cancel]));

  async function listen(cue: ReturnType<typeof demoCue>, mode: 'plain' | 'rhythm' | 'hidden') {
    const request = ++token.current;
    const current = () => request === token.current;
    function finish(status: string, reveal: boolean) {
      if (!current()) return;
      token.current++;
      setPlayback('idle');
      if (reveal) setHidden(false);
      setMessage(status);
    }
    const fail = () => finish(fallback, true);
    setHidden(mode === 'hidden');
    setPlayback('playing');
    setMessage('');
    try {
      await Speech.stop();
      if (!current()) return;
      const voices = await Speech.getAvailableVoicesAsync();
      if (!current()) return;
      const korean = voices.find(v => /^ko($|[-_])/i.test(v.language) && !/network/i.test(v.identifier));
      if (!korean) return fail();
      if (AppState.currentState !== 'active') return finish('', true);
      const { speech, rate, pitch } = mode === 'plain' ? { speech: cue.speech, rate: 1, pitch: 1 } : cue.rhythm;
      const split = speech.indexOf('이어서');
      const first = speech.indexOf(cue.turn === 'right' ? '오른쪽' : '왼쪽');
      Speech.speak(speech, {
        language: 'ko-KR', voice: korean.identifier, rate, pitch,
        // Engines without word boundaries keep a steady card instead of guessing a delay.
        onBoundary: ({ charIndex }: { charIndex: number }) => {
          if (!current() || mode === 'hidden' || !cue.next || first < 0 || charIndex < first) return;
          setPlayback(split >= 0 && charIndex >= split ? 'next' : 'first');
        },
        onError: fail,
        onStopped: () => finish('', true),
        onDone: () => finish(mode === 'hidden' ? '' : '미리듣기가 끝났어요.', false),
      });
    } catch { fail(); }
  }

  return { cancel, listen, playback, hidden, message };
}
