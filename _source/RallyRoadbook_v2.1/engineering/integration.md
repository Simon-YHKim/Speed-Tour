# 네이티브 앱 구현 순서와 저장 계약

React Native + TypeScript + Expo 개발 빌드를 기준으로 한다. 서버 가입·원격 푸시 발송 인프라 없이 기기 한 대에서 코스 검색, 인근 알림, 주행 기록, 이력 조회를 수행한다. 링크는 패키지 루트 기준이다.

## 구현 순서

| 순서 | 코딩 세션의 작업 | 통과 기준 |
|---|---|---|
| 1. 카탈로그와 UI | 분류·사용 자격은 data/classification.json으로 판정한다. data/mobile-catalog.json의 실좌표 장소·선형, `data/alert-anchors.json`의 방문 알림 후보, `data/archive-previews.json`의 감상용 자료를 독립 저장소로 노출한다. 공간 인덱스는 공용 선형과 장소 ID로만 만든다. 에셋은 번들에 넣고, 거리·속도·시간·한글 텍스트는 앱이 그린다. | 네트워크를 끈 첫 실행에서 검색·상세·인제 체험 가능. 감상용 자료는 기기 지역 등록·타이밍 대상 0건 |
| 2. 상태 기계와 센서 | `expo-location`, `expo-task-manager`를 기기 어댑터로 둔다. 데모는 분리한 fake provider와 메모리 저장소를 사용한다. 전경 위치 이벤트 → 정규화 → 위치 품질 → 경로 매칭 → 유한 상태 기계 → UI 순으로 연결한다. | 정차 0, 측정 불가 —, 모의·실제 명확히 구분. 화면 회전·탭 전환으로 구독·세션·타이머가 두 번 생성되지 않음 |
| 3. 알림 | OS 권한과 채널 설정을 읽고 20개 슬롯을 배정한다. 지역 이벤트 → SQLite 방문 상태 전이 → 로컬 알림 outbox → 탭 → 장소 상세 순으로 연결한다. 알림 상세는 `engineering/nearby.md`. | 인제 세 레이아웃에서 알림 한 건. 사용자가 미리 선택한 먼 여행 목적지도 등록. 거절·강제 종료 후의 상태 표시가 실제와 일치 |
| 4. 주행과 시간 | 공도에서는 드라이브 로그, 서킷에서는 명시적 기록 시작 후 지원 레이아웃에 한해 랩 감지를 적용한다. `engineering/timing.md`, `tests/timing-fixtures.json`의 입력·시계·오차 규칙을 앱 모듈에 이식한다. | Python 계산 예제와 실제 도메인 모듈이 같은 사례를 통과. 임시 계측선은 참고 랩, 공도 랩과 모의 PB는 0건 |
| 5. 영속화와 복구 | 아래 SQL·원자적 처리 규칙으로 기록 목록, 결과, 상세, 삭제를 연결한다. 원시 이동 경로 저장은 기본 꺼짐. 앱이 초기화되는 동안 도착한 콜백·탭은 마이그레이션 완료 후 처리한다. | 같은 콜백 재전달·두 화면의 동시 저장·비정상 종료 복원에서 결과 1건. 지난 기록의 레이아웃·계측선 버전 유지 |
| 6. 현장 승인 | iOS 및 Android 개발·출시 후보 빌드로 잠금 알림, 기기 센서, 주행 복구를 검증한다. 현장 합격 전 임시 계측선을 제품 데이터에서 승격하지 않는다. | 기기·OS별 결과와 레이아웃별 계측 검증 근거가 기록됨. 최종 점검표는 패키지의 인수 시험 문서 참조 |

**권장 경계**는 `adapters/location`, `adapters/notifications`, `domain/proximity`, `domain/matching`, `domain/timing`, `storage`, `features`다. Expo 콜백은 정규화된 이벤트를 전달하고, 도메인은 수신 자료와 이전 상태에서 결정을 돌려준다. 화면은 타이머를 계산하거나 지역 등록 성공 여부를 추정하지 않는다. `source=device|demo`는 데이터 유입부에서 태깅한다. 기기 API가 명시한 mocked 위치와 QA 재생도 데모 저장소를 사용한다. 원격 테스트나 모바일 OS의 모든 위조 위치를 기술적으로 식별한다고 표시하지 않는다.

## 스키마 운영

- `engineering/storage.sql`은 **실제 기록용 DB의 0 → 1 마이그레이션**이다. SQLite 3.37 이상에서 실행되는 `STRICT` 테이블을 사용한다. 연결마다 `PRAGMA foreign_keys=ON`과 적절한 `busy_timeout`을 적용하고, 최초 파일 DB에서 WAL을 설정한다. `PRAGMA user_version`이 0인 새 DB에만 이 스크립트를 적용한다. 값이 1이면 engineering/storage-v2.sql의 1 → 2를 적용하고, 2이면 engineering/storage-v3.sql의 2 → 3 이관을 적용하고 3이면 모든 이관을 건너뛴다. 3보다 높은 버전은 읽기 전용 안내로 복구한다. G06의 무제한 저장 목록은 saved_venues, 지오펜스 우선순위 4곳은 venue_preference.favorite_rank, W08 일지 메모는 session_note를 쓴다. 과거 수동 즐겨찾기 네 곳은 저장 목록으로 승계한다. 웹 프리뷰와 데모에는 이 실기록 DB 핸들을 전달하지 않는다.
- 앱·백그라운드 진입점 모두 단일 마이그레이션 진입점을 거친다. 스크립트가 자체 `BEGIN IMMEDIATE`/COMMIT을 포함하므로 별도 외부 트랜잭션으로 중첩하지 않는다. 별도 실행 컨텍스트가 동시에 v0를 봤다면, 잠금 대기 뒤 이미 완료된 경우 DB를 다시 열어 버전을 확인한다. 마이그레이션 실패 후에는 열려 있는 트랜잭션을 롤백하고 원래 DB를 유지한다.
- `sessions`는 관측한 경과·이동·정차·미확인 시간을 정수 ms로 함께 저장한다. 매 쓰기에서 **경과 = 이동 + 정차 + 미확인**이 성립한다. 속도 없음이나 신호 단절은 미확인 시간이다. 경과 자체를 결정할 수 없는 재부팅 간극은 `elapsed_complete=0`으로 표시하고 표시값을 ‘확인된 구간 합계’로 바꾼다. 벽시계 차이로 간극을 채우지 않는다. 한 기기에 활성 세션 1개를 유지한다.
- `gate_calibration`의 복합 키는 레이아웃 ID·레이아웃 버전·계측선 ID·계측선 버전·방향이다. 현재 제품 데이터에서 인제 풀·북은 각자 독립된 `provisional` 행이다. 남 코스는 해당 계측선이 없다. 검증 통과 시 현장 근거 ID와 검토 시각이 포함된 **새 버전**을 추가한다. 기존 참고 랩의 소급 승격을 차단한다. 좌표를 공유해도 다른 레이아웃의 PB는 합치지 않는다.
- 실기록 DB는 `source='device'`만 수용한다. `laps`는 활성 서킷 세션과 등록된 계측선이 있어야 쓸 수 있다. `valid`는 철회되지 않은 `field_verified` 게이트에서만 허용된다. 비교 가능한 개인 최고는 `personal_bests` 뷰에서 같은 복합 키 × `pb_eligible=1`의 최소값으로 조회한다. 세션 종료 직전 랩을 반영할 때 **랩 INSERT 다음 세션 종료 UPDATE** 순서를 하나의 트랜잭션으로 묶는다.
- DB는 코스 주행의 형상을 판정하지 않는다. 방향·선 통과·중간 경유점·피트·지속성 판정은 타이밍 모듈이 수행한 뒤 그 결과를 쓴다. 무단으로 `field_verified` 행을 합성해서 실제 개통하는 코드는 두지 않는다. 테스트용 검증 행은 새 메모리 DB에서만 생성한다.

## 시계와 동시 처리

**시각은 세 종류를 구분한다.** UTC는 기록 목록 표시·알림 재전송 억제용이다. 랩·구간 소요 시간에는 측정시점의 연속 시계값과 `clockEpochId`를 쓴다. JS 콜백 도착 시각은 전달 지연을 진단하는 보조값으로 둔다. 화면 타이머는 현재 유효한 단조 시계 두 값의 차이로 다시 그릴 수 있으며, `setInterval` 호출 횟수는 기록으로 저장하지 않는다.

Android에서 네이티브 브리지를 사용할 수 있으면 부팅 기준 `Location.getElapsedRealtimeNanos()`를 ms로 정규화한다. Expo 샘플이 UTC만 제공하는 환경에서는 네이티브 어댑터가 측정 UTC와 동시의 UTC·연속 시계 쌍을 대조해 변환 신뢰도를 제공해야 한다. 원본 측정 시각이나 매핑 연속성을 입증하지 못한 배치 콜백은 검증 PB로 쓰지 않는다. iOS·Android 모두 재부팅, 시계 보정 또는 프로세스 재시작 후 같은 시계 영역인지 불명확하면 새 epoch를 열고 이전 랩을 `CLOCK_BREAK` 또는 `INTERRUPTED`로 닫는다. 당시의 벽시계 조정이 연속 시계로 측정된 정상 랩 시간을 바꾸지 않아야 한다.

**동시 콜백 흐름**

1. 같은 native sample/event를 전경·백그라운드에서 재수신할 수 있다. 좌표를 포함하지 않는 안정적 키(발생원·세션·epoch·원본 이벤트 일련번호 또는 발급된 명령 UUID)를 부여한다. 사용자가 결과 버튼을 두 번 탭해도 동일 세션의 종료 명령은 같은 키를 사용한다.
2. 쓰기 전용 큐에서 `db.withExclusiveTransactionAsync(async txn => …)`을 쓴다. 모든 쿼리를 `txn`으로 실행한다. `session_applied_event`의 중복 INSERT는 `ON CONFLICT(session_id,event_key) DO NOTHING`으로 확인한다. 반영 행이 0이면 기존 결과를 반환한다. 제약 오류 전체를 무시하는 `INSERT OR IGNORE`는 쓰지 않는다.
3. 최신 revision과 상태를 읽고 변경값·완료 랩·체크포인트·원시 좌표(동의 시에만)를 같은 트랜잭션에 반영한다. 세션 UPDATE는 기존 revision과 active 상태를 조건으로 검사한다. 충돌 시 **전체 롤백**한 뒤 다시 읽어 처리한다. 다른 연결의 `SQLITE_BUSY`는 짧고 상한 있는 재시도 대상으로만 처리한다.
4. 프로세스 재시작 시 활성 세션과 체크포인트를 읽는다. 네이티브 수집이 동일한 epoch에서 연속성을 보증하면 이어간다. 그 외에는 확인된 합계와 중단 사유를 보존하고 새 구간 또는 새 세션으로 시작한다. 첫 새 샘플이 예전 계측선과 보간되지 않도록 랩 통과 검출기를 재무장한다.
5. 지역 알림의 DB 트랜잭션과 OS 알림 발행 사이에는 원자적 커밋이 없다. 방문 키로 outbox를 먼저 점유하고, 명시적 거부와 결과 불명을 구분한다. 결과 불명 상태의 동일 방문에 중복 전송하지 않는다. 상세는 `engineering/nearby.md`를 따른다.

## 선택적 원시 경로와 삭제

기기 위치는 RAM에서 매칭한 후 기본적으로 버린다. 실시간 위치가 화면에 보이는 것과 이동 궤적의 영속 저장은 별개다. `preferences.trace_enabled` 및 **해당 세션의** `trace_opted_in`이 모두 켜졌을 때에만 `trace_samples`에 새 샘플을 저장한다. 설정을 끄면 진행 중인 동의도 해제되며, 설정을 다시 켜더라도 현 세션에 새 동의가 필요하다. 이전에 동의해 저장한 기록은 사용자가 기록 상세에서 개별 궤적 삭제 또는 전체 세션 삭제를 선택할 수 있게 한다.

로그·오류 보고·알림 본문·딥링크·상태 스냅숏·체크포인트에는 위경도와 원시 위치 객체를 쓰지 않는다. 특히 `console.log(location)`, 지도/외부 분석 SDK의 자동 위치 첨부, 내비게이션 상태 직렬화로 좌표가 유출되지 않게 한다. 내장 코스 좌표와 계측선은 공개 지도 자료이며, 사용자 이동 원본과 파일·테이블을 분리한다. 전체 세션 삭제는 외래키로 랩·샘플·체크포인트·실행 영수증을 함께 제거하고 PB를 재집계한다. 민감한 SQLite DB의 기기 백업과 덤프·내보내기 정책도 릴리스 빌드에서 확인한다.

## 실행 가능한 저장소 점검

아래 코드는 0 → 1 기본 저장소의 무결성 시험이다. 이어서 패키지 루트에서 python3 tests/verify-v2.py로 1 → 2 이관 및 v2 분류·저장·메모를 확인한다. 기기에 실제 기록을 만들지 않으며, 실기기 위치·알림·주행 검증을 대체하지 않는다.

```bash
python3 - <<'PY'
from pathlib import Path
import sqlite3

db = sqlite3.connect(":memory:", isolation_level=None)
db.executescript(Path("engineering/storage.sql").read_text(encoding="utf-8"))
run = db.execute
def reject(sql, args=()):
    try: run(sql, args)
    except sqlite3.IntegrityError: return
    raise AssertionError("Expected rejection: " + sql)

assert run("PRAGMA user_version").fetchone() == (1,)
assert run("PRAGMA foreign_keys").fetchone() == (1,)
run("INSERT INTO sessions(session_id,mode,started_utc_ms) VALUES ('road','road',1000)")
reject("INSERT INTO sessions(session_id,mode,source,status,started_utc_ms,ended_utc_ms) VALUES ('x','road','demo','completed',1000,1100)")
reject("UPDATE sessions SET elapsed_ms=1 WHERE session_id='road'")
reject("INSERT INTO trace_samples VALUES ('road','boot1',5,38,128,4)")
run("UPDATE preferences SET trace_enabled=1")
run("UPDATE sessions SET trace_opted_in=1 WHERE session_id='road'")
run("INSERT INTO trace_samples VALUES ('road','boot1',5,38,128,4)")
run("UPDATE preferences SET trace_enabled=0")
run("UPDATE preferences SET trace_enabled=1")
reject("INSERT INTO trace_samples VALUES ('road','boot1',6,38,128,4)")
lap = "INSERT INTO laps VALUES (?,1,'boot1',1000,140700,139700,?,?,?)"
reject(lap, ('road','valid','VALID',1))
run("UPDATE sessions SET status='completed',ended_utc_ms=81000,elapsed_ms=80000,moving_ms=35000,stopped_ms=30000,unknown_ms=15000 WHERE session_id='road'")
run("INSERT INTO session_applied_event VALUES ('road','end-v1')")
reject("INSERT INTO session_applied_event VALUES ('road','end-v1')")
seed = "INSERT INTO gate_calibration VALUES ('full','L1','finish',?,'cw',?,?,?,NULL)"
run(seed, ('G1','provisional',None,None))
run(seed, ('G2-test-only','field_verified',1,'synthetic-fixture-only'))
new = """INSERT INTO sessions(session_id,mode,layout_id,layout_version,gate_id,gate_version,direction,started_utc_ms)
    VALUES (?,'circuit','full','L1','finish',?,'cw',1000)"""
run(new, ('reference','G1'))
reject(lap, ('reference','valid','VALID',1))
run(lap, ('reference','estimated','REFERENCE',0))
assert not run("SELECT * FROM personal_bests").fetchall()
run("UPDATE sessions SET status='completed',ended_utc_ms=201000 WHERE session_id='reference'")
run(new, ('verified','G2-test-only'))
run(lap, ('verified','valid','VALID',1))
assert run("SELECT gate_version,best_ms FROM personal_bests").fetchall() == [('G2-test-only',139700)]
run("UPDATE gate_calibration SET withdrawn_utc_ms=300000 WHERE gate_version='G2-test-only'")
assert not run("SELECT * FROM personal_bests").fetchall()
run("DELETE FROM sessions WHERE session_id='road'")
assert not run("SELECT * FROM trace_samples").fetchall()
assert not run("PRAGMA foreign_key_check").fetchall()
assert run("PRAGMA integrity_check").fetchone() == ('ok',)
from tempfile import TemporaryDirectory
with TemporaryDirectory() as tmp:
    path = str(Path(tmp) / 'recovery.sqlite')
    def connect():
        handle = sqlite3.connect(path, timeout=0, isolation_level=None)
        handle.execute('PRAGMA foreign_keys = ON')
        return handle
    a, b = connect(), connect()
    a.execute('PRAGMA journal_mode = WAL')
    a.executescript(Path('engineering/storage.sql').read_text(encoding='utf-8'))
    a.execute("INSERT INTO sessions(session_id,mode,started_utc_ms) VALUES ('s','road',1000)")
    a.execute("BEGIN IMMEDIATE")
    a.execute("INSERT INTO session_applied_event VALUES ('s','E1')")
    try: b.execute("BEGIN IMMEDIATE")
    except sqlite3.OperationalError as exc: assert 'locked' in str(exc)
    else: raise AssertionError('Expected a single writer')
    a.close()   # Uncommitted event and partial work must not survive.
    b.execute("BEGIN IMMEDIATE")
    assert not b.execute("SELECT * FROM session_applied_event").fetchall()
    b.execute("INSERT INTO session_applied_event VALUES ('s','E1')")
    b.execute("UPDATE sessions SET elapsed_ms=1000, moving_ms=1000, revision=1 WHERE session_id='s' AND revision=0")
    b.execute("COMMIT")
    b.close()
    c = connect()
    assert c.execute("INSERT INTO session_applied_event VALUES ('s','E1') ON CONFLICT(session_id,event_key) DO NOTHING").rowcount == 0
    assert c.execute("SELECT elapsed_ms,revision FROM sessions WHERE session_id='s'").fetchone() == (1000,1)
    c.close()
print("PASS — storage v1, consent, clock totals, real-only, lap mode, PB revision, idempotency, cascades, crash replay")
PY
```

기술 참조 · [Expo SQLite 트랜잭션과 API](https://docs.expo.dev/versions/latest/sdk/sqlite/) · [Android Location의 시계 도메인](https://developer.android.com/reference/android/location/Location#getElapsedRealtimeNanos())

## 코드라이버 어댑터

전체 코스 노트 조회는 코스/도면 카탈로그에 붙인다. 실제 장치 세션은 별도의 승인된 노트 판본과 진행 방향을 명시해 연다. 확실한 매칭을 얻으면 domain/codriver가 한 이벤트를 만들고 HUD와 어댑터가 이를 공유한다. 한국어 음성을 로컬에서 재생할 수 있는지 정차 화면에서 확인한다. 네이티브 합성 API가 설치형/네트워크 전용 음성을 구분해 주지 않는 환경은 플랫폼 어댑터에서 확인한 뒤 음성을 사용한다. 실기기 무음 전환, 차량 Bluetooth, 전화, 다른 오디오와의 충돌·복귀는 별도로 검증한다. [Expo Speech](https://docs.expo.dev/versions/latest/sdk/speech/) · [Web Speech의 로컬 음성 속성](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesisVoice/localService)

데이터베이스가 2이면 저장 버전 3으로 이관한다. codriver_preferences의 kind는 road 또는 circuit이며 기본값은 visual / normal이다. UI의 음성 선택은 voice_visual로 기록한다. codriver_checkpoint는 조작 확인이 끝난 실제 세션의 판본/레이아웃/방향과 pass_ordinal, 진행 확인을 저장한다. 데모에서는 인메모리 자료를 사용한다. 이미 안내한 feature를 session_applied_event에 선점하는 transaction과 다음 pass 경계 처리·복구는 engineering/codriver.md를 따른다. 기기를 재실행하면 현재 경로를 다시 확인한다. 전체 이관 경로와 중복 방지는 python3 tests/verify-note-storage.py로 확인한다.
