import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Text, TextInput, View } from 'react-native';

import {
  fetchMember, joinMember, leaveMember, MemberError, memberStatus, renameMember, type MemberInfo,
} from '@/adapters/member';
import { s } from '@/proximity/NearbyPage';
import { color, font, minTarget, space } from '@/theme';
import { CatalogOption } from '@/ui/CatalogOption';

type State = { kind: 'loading' } | { kind: 'not_configured' } | { kind: 'guest' } | { kind: 'member'; info: MemberInfo | null };

const input = { minHeight: minTarget, padding: space.sm, borderWidth: 1, borderColor: color.line,
  backgroundColor: color.base, color: color.paper, fontSize: font.body } as const;

const failure: Record<string, string> = {
  invite_rejected: '초대 코드를 확인해 주세요. 이미 쓴 코드, 만료되거나 취소된 코드는 쓸 수 없어요.',
  invalid_nickname: '닉네임은 1~20자로 적어 주세요. 새로 가입할 때는 닉네임이 필요해요.',
  not_configured: '이 빌드에는 회원 서버가 설정되지 않았어요.',
  not_member: '이 기기는 회원으로 등록돼 있지 않아요. 탈퇴했거나 다른 기기로 옮겼다면 초대 코드로 다시 가입해 주세요.',
  timeout: '서버 응답이 늦어요. 잠시 뒤 다시 해 주세요.',
  upstream: '서버가 요청을 처리하지 못했어요. 잠시 뒤 다시 해 주세요.',
  bad_response: '서버가 요청을 처리하지 못했어요. 잠시 뒤 다시 해 주세요.',
};
const message = (error: unknown) => failure[error instanceof MemberError ? error.kind : ''] ??
  '서버에 연결하지 못했어요. 연결을 확인한 뒤 다시 해 주세요.';

function joinedOn(ms: number) {
  const day = new Date(ms);
  return `${day.getFullYear()}.${String(day.getMonth() + 1).padStart(2, '0')}.${String(day.getDate()).padStart(2, '0')}`;
}

/** Settings panel for membership: join with an invite code, then see usage, rename or leave. */
export function MemberPanel({ busy }: { busy: boolean }) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [invite, setInvite] = useState('');
  const [nickname, setNickname] = useState('');
  const [mode, setMode] = useState<'view' | 'rename' | 'leave'>('view');
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState('');

  useFocusEffect(useCallback(() => {
    let active = true;
    setNotice('');
    (async () => {
      const status = await memberStatus();
      if (status !== 'member') {
        if (active) setState({ kind: status === 'not_configured' ? 'not_configured' : 'guest' });
        return;
      }
      if (active) setState({ kind: 'member', info: null });
      try {
        const info = await fetchMember();
        if (active) setState({ kind: 'member', info });
      } catch (error) {
        if (!active) return;
        if (error instanceof MemberError && error.kind === 'not_member') setState({ kind: 'guest' });
        else setNotice('회원 정보를 받지 못했어요. 연결을 확인해 주세요.');
      }
    })();
    return () => { active = false; };
  }, []));

  async function run(work: () => Promise<void>) {
    setWorking(true);
    setNotice('');
    try {
      await work();
    } catch (error) {
      if (error instanceof MemberError && error.kind === 'not_member') {
        setState({ kind: 'guest' });
        setMode('view');
      }
      setNotice(message(error));
    } finally {
      setWorking(false);
    }
  }

  const locked = busy || working;
  let body;
  if (state.kind === 'loading') body = <Text style={s.caption}>회원 상태 확인 중</Text>;
  else if (state.kind === 'not_configured') body = <Text style={s.caption}>{failure.not_configured}</Text>;
  else if (state.kind === 'guest') body = <>
    <Text style={s.caption}>실시간 교통과 코스 게시판을 쓸 때만 가입이 필요해요. 탐색과 일지 기록, 차량 등록은 가입 없이 사용할 수 있어요.</Text>
    <Text style={s.caption}>초대 코드로 가입하면 서버에 교통 닉네임, 무작위 기기 식별값, 가입·마지막 접속 시각, 월 조회 수를 저장해요. 게시판에 직접 올린 코스 말고는 위치와 주행 기록을 보내지 않아요.</Text>
    <TextInput accessibilityLabel="초대 코드" value={invite} editable={!locked} autoCapitalize="characters" autoCorrect={false}
      placeholder="XXXX-XXXX-XXXX-XXXX" placeholderTextColor={color.mutedText} onChangeText={setInvite} style={input} />
    <TextInput accessibilityLabel="닉네임, 기기 교체 코드면 비워도 돼요" value={nickname} editable={!locked} maxLength={20}
      placeholder="교통 닉네임 (기기 교체 시 선택)" placeholderTextColor={color.mutedText} onChangeText={setNickname} style={input} />
    <CatalogOption label={working ? '가입 중' : '초대 코드로 가입'} disabledLabel={working ? '가입 중' : '초대 코드를 넣어 주세요'}
      disabled={locked || !invite.trim()} onPress={() => void run(async () => {
        const info = await joinMember(invite, nickname);
        setInvite('');
        setNickname('');
        setState({ kind: 'member', info });
      })} />
  </>;
  else {
    const { info } = state;
    body = <>
      <Text style={s.name}>{info ? info.nickname : '회원'}</Text>
      {info && <Text style={s.caption}>{`가입 ${joinedOn(info.joinedAt)} · 이번 달 실시간 조회 ${info.used}/${info.monthlyLimit}회`}</Text>}
      {info?.status === 'suspended' && <Text accessibilityRole="alert" style={s.caption}>관리자가 이 계정의 실시간 교통 이용을 멈췄어요.</Text>}
      {info && info.status !== 'suspended' && info.used >= info.monthlyLimit &&
        <Text accessibilityRole="alert" style={s.caption}>이번 달 내 실시간 조회 한도를 다 썼어요.</Text>}
      <Text style={s.caption}>5분 안에 누군가 조회한 코스는 조회 수에 세지 않아요.</Text>
      {mode === 'rename' && <>
        <TextInput accessibilityLabel="새 닉네임" value={nickname} editable={!locked} maxLength={20}
          placeholder="새 닉네임" placeholderTextColor={color.mutedText} onChangeText={setNickname} style={input} />
        <View style={s.choices}>
          <CatalogOption label="저장" disabledLabel="저장 중" disabled={locked || !nickname.trim()} onPress={() => void run(async () => {
            setState({ kind: 'member', info: await renameMember(nickname) });
            setNickname('');
            setMode('view');
          })} />
          <CatalogOption label="취소" disabled={working} disabledLabel="취소" onPress={() => setMode('view')} />
        </View>
      </>}
      {mode === 'leave' && <>
        <Text accessibilityRole="alert" style={s.caption}>탈퇴하면 서버의 회원 정보와 조회 수, 게시판에 올린 코스와 신고를 지워요. 다시 쓰려면 새 초대 코드가 필요해요.</Text>
        <Text style={s.caption}>이 기기의 드라이버 카드와 차량, 일지는 그대로 남아요.</Text>
        <View style={s.choices}>
          <CatalogOption label="탈퇴 확정" disabledLabel="탈퇴 중" disabled={locked} onPress={() => void run(async () => {
            await leaveMember();
            setMode('view');
            setState({ kind: 'guest' });
          })} />
          <CatalogOption label="취소" disabled={working} disabledLabel="취소" onPress={() => setMode('view')} />
        </View>
      </>}
      {mode === 'view' && <View style={s.choices}>
        <CatalogOption label="닉네임 변경" disabled={locked || !info} disabledLabel="닉네임 변경 · 정보 확인 중"
          onPress={() => { setNickname(info?.nickname ?? ''); setMode('rename'); }} />
        <CatalogOption label="회원 탈퇴" disabled={locked} disabledLabel="회원 탈퇴 · 처리 중" onPress={() => setMode('leave')} />
      </View>}
    </>;
  }

  return <View style={s.panel}>
    <Text accessibilityRole="header" style={s.name}>회원 · 실시간 교통</Text>
    <Text style={s.caption}>교통 닉네임과 이 기기의 드라이버 이름은 따로 관리해요.</Text>
    {body}
    {!!notice && <Text accessibilityRole="alert" style={s.caption}>{notice}</Text>}
  </View>;
}
