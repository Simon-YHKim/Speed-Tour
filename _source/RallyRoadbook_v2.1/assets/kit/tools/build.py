"""Regenerate the Roadbook arcade vector masters. No source font or stock shapes."""
from pathlib import Path
import json
from html import escape

ROOT=Path(__file__).resolve().parents[1]
INK,PAPER,C,W,A='#101722','#F4F1E8','#57D7F2','#FF9C57','#FFE083'
manifest=[]
def path(d,col='none',stroke=None,width=2):
    return f'<path d="{d}" fill="{col}"'+(f' stroke="{stroke}" stroke-width="{width}" stroke-linejoin="round" stroke-linecap="round"' if stroke else '')+'/>'
def line(d,color=PAPER,width=2):
    return path(d,'none',color,width)
def fill(d,color=PAPER): return path(d,color)
def dot(x,y,r=1.4,color=PAPER): return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{color}"/>'
def ring(x,y,r=3,color=PAPER,width=2): return f'<circle cx="{x}" cy="{y}" r="{r}" fill="none" stroke="{color}" stroke-width="{width}"/>'
def asset(group,key,label,w,h,body,desc,anchor=None,slt=None):
    svg=f'svg/{group}/{key}.svg'
    p=ROOT/svg;p.parent.mkdir(exist_ok=True,parents=True)
    svg_text=f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" aria-labelledby="title desc"><title id="title">{escape(label)}</title><desc id="desc">{escape(desc)}</desc>{body}</svg>'''
    p.write_text(svg_text+'\n')
    item={'id':key,'group':group,'ko':label,'purpose':desc,'width':w,'height':h,'svg':svg,'png':{str(scale):f'png/{group}/{key}{"" if scale==1 else "@"+str(scale)+"x"}.png' for scale in (1,2,3)}}
    if anchor:item['anchor']=anchor
    if slt:item['contentRect']=slt
    manifest.append(item)
def ic(key,label,body,role='공통'):
    asset('icons',key,label,32,32,body,f'{role} · {label}. 이름을 별도의 접근성 레이블로 제공.')
# The paired category shapes use different silhouettes at every density.
ic('circuit','서킷',line('M5 19 12 7h12l3 4-4 6-5 1-4 7H7l-2-3Z',C,3.4)+fill('m20 5 3 0-4 6h-3z',PAPER),'서킷')
ic('winding','와인딩 로드',line('m5 25 7-6h8c4 0 5-5 1-6l-5-1c-3-1-2-5 1-5h9',W,3.4)+fill('m22 4 4 3-5 3z',PAPER),'와인딩')
ic('home','모드 선택',line('M4 15 16 5l12 10M8 13v13h6v-8h5v8h6V13')+line('m24 6 3 0v4',A))
ic('map','주변 지도',line('m3.5 8 8-3 9 3 8-3v19l-8 3-9-3-8 3ZM11.5 5v19m9-16v19')+dot(16,15,2,A))
ic('archive','코스 아카이브',line('m5 10 5-5h17l-4 5ZM6 12h19v14H6zM11 17h9')+line('M10 22h4',A))
ic('journal','내 기록',line('M7 5h17l2 2v20H7ZM11 6v20M15 12h7m-7 5h6m-6 5h4')+line('M4 11h5m-5 7h5',A))
ic('saved','저장한 코스',line('M8 5h16v22l-8-5-8 5Z')+line('M13 10h6',A))
ic('search','검색',ring(13.4,13,7.5)+line('m19 19 7.5 7.5',A,3))
ic('filter','필터',line('M4 8h24M4 16h24M4 24h24')+fill('M9 5h4v6H9zM20 13h4v6h-4zM12 21h4v6h-4z',A))
ic('settings','설정',line('m13 5 1-2h4l1 3 4 2 3-1 2 4-2 2v5l2 2-2 4-3-1-4 2-1 3h-4l-1-3-4-2-3 1-2-4 2-2v-5l-2-2 2-4 3 1z')+ring(16,15.5,4,A))
ic('nearby','근접 알림',line('M7 21h18l-3-4v-4a6 6 0 0 0-12 0v4zM13 25q3 4 6 0')+line('m4 13 2-5m22 5-2-5',A))
ic('alert-muted','알림 끔',line('M7 21h15m0-5v-3a6 6 0 0 0-10-5m-2 5v4l-3 4m6 4q3 4 6 0')+line('M5 4 27 27',W,2.6))
ic('gps','GPS 수신',ring(16,16,7.5)+line('M16 3v6m0 14v6M3 16h6m14 0h6')+dot(16,16,2.6,A))
ic('gps-weak','GPS 신호 불안정',line('M12 8a8 8 0 0 1 12 9m-3 5a8 8 0 0 1-13-8M16 3v5m0 16v5M3 16h5m16 0h5')+line('m5 4 22 23',W))
ic('navigation','진행 방향',path('M16 3 27 27l-11-6-11 6Z',A,INK,1.4)+line('M16 9v10',INK,1.5))
ic('entry','진입점',line('M17 6h9v20h-9')+line('M4 16h15m-6-6 6 6-6 6',A,2.6))
ic('exit','진출점',line('M14 6H5v20h9')+line('M12 16h15m-6-6 6 6-6 6',A,2.6))
ic('swap-direction','방향 전환',line('M5 11h21m-6-5 6 5-6 5')+line('M27 22H6m6-5-6 5 6 5',W))
ic('gate','계측선',line('M5 27V11l4-5h14l4 5v16',C,2.4)+line('M8 22h3m3 0h4m3 0h3',PAPER,2))
ic('pit','피트',line('M4 26V12l12-7 12 7v14M8 26h16')+line('M12 23V13h6a3 3 0 1 1 0 6h-6',C,2.5),'서킷')
ic('lap','랩',line('M24 9a11 10 0 1 0 2 11',C,2.3)+line('M24 4v6h-6',C)+fill('m13 12 7 4-7 4z',PAPER),'서킷')
ic('timer','계측 시간',ring(16,18,8.8,C,2.3)+line('M13 4h6m-3 0v4m7 2 2-2M16 18l4-5',PAPER),'서킷')
ic('sector','구간 표시',line('M5 23 12 9l5 9 5-7 5 10',C,2.3)+dot(5,23,2)+dot(17,18,2)+dot(27,21,2),'서킷')
ic('checkered-flag','체커기',line('M7 28V5m0 2q5-4 10-1t9 0v12q-4 2-9-1t-10 1')+fill('m10 7 4-.9v4l-4 1zm4 3 4 1.5v4L14 14zm4-3.5 4 1v4l-4-1zm4 5 3-.5v4l-3 .7z',C),'서킷')
ic('pause','일시정지',fill('M9 7h5v18H9zM18 7h5v18h-5z',PAPER))
ic('play','재개',path('M9 5 26 16 9 27Z',A,INK,1.1))
ic('stop','종료',path('M9 6h14l3 3v14l-3 3H9l-3-3V9z',PAPER,INK,1.2))
ic('rest','휴식',line('M5 12h16v7a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6Zm16 1h3a3 3 0 1 1 0 6h-3M4 28h21')+line('m10 8 1-4m5 4 1-4',W),'와인딩')
ic('bend-left','왼쪽 굽이',line('M22 27v-8a8 8 0 0 0-8-8H6m6-6-6 6 6 6',W,3.1),'와인딩')
ic('bend-right','오른쪽 굽이',line('M10 27v-8a8 8 0 0 1 8-8h8m-6-6 6 6-6 6',W,3.1),'와인딩')
ic('straight','직진',line('M16 27V5m-8 8 8-8 8 8',W,3.1),'와인딩')
ic('hairpin','급굽이',line('M7 26V13a8 8 0 0 1 16 0v9m-5-5 5 6 5-6',W,2.9),'와인딩')
ic('destination','지정 목적지',line('M5 27V8m0 1 6-3 7 3 8-2-3 6 3 4-8 2-7-3-6 3')+dot(6,27,1.8,A))
ic('voice','음성',line('M5 12h5l7-6v20l-7-6H5zM21 11q5 5 0 10')+line('M25 7q8 9 0 18',A))
ic('haptic','진동',line('M12 5h8l2 2v18l-2 2h-8l-2-2V7z')+line('M6 11q-3 5 0 10m20-10q3 5 0 10',A))
ic('offline','오프라인 자료',line('M5 24v3h22v-3m-18-5h14a4 4 0 0 0 0-8 7 7 0 0 0-13-1 5 5 0 0 0-1 9')+line('M16 15v8m-4-4 4 4 4-4',A))
ic('location-privacy','경로 보관',line('m16 3 10 4v8q0 8-10 13Q6 23 6 15V7z')+line('M12 16h8v6h-8zm2 0v-2a2 2 0 0 1 4 0v2',A,1.8))
ic('info','정보',ring(16,16,11)+dot(16,10,1.6,A)+line('M16 15v7',A,2.8))
ic('warning','주의',path('m16 4 13 23H3z','none',W,2.2)+line('M16 12v7',W,2.5)+dot(16,23,1.3,W))
ic('ready','준비 완료',path('m16 3 11 5-1 11-10 9-10-9L5 8z','none',A,2.1)+line('m10 15 4 4 8-9',A,2.6))
ic('reference','참고 기록',line('M7 26V5h16l3 3v18zM11 10h9m-9 4h9')+line('M11 21q2-4 5-1t6-1',A))
ic('compare','랩 비교',line('M5 5v21h22M9 18l5-6 5 4 7-8',C,2.1)+line('M9 22h4m3-2 4-1m3-1 3-1',PAPER,1.5),'서킷')
ic('distance','이동 거리',dot(6,23,2,W)+line('M10 23h9a4 4 0 0 0 0-8h-5a4 4 0 0 1 0-8h8',W,2.2)+fill('m22 4 6 3-6 3z',PAPER),'와인딩')
ic('clock','경과 시간',ring(16,16,10.8)+line('M16 9v8l5 3',W,2.4),'와인딩')
ic('note','메모',line('M5 6h16v5M5 6v21h20v-9M9 11h7m-7 5h4')+line('m15 22 1-6L25 7l3 3-9 10z',W,2))
ic('external-map','외부 지도',line('M23 17v9H6V8h9')+line('M17 6h10v10M13 20 27 6',A,2.4))
ic('layers','레이아웃',line('m4 10 12-6 12 6-12 6zM4 16l12 6 12-6M4 22l12 6 12-6',C,2),'서킷')
ic('cloudless','자료 없음',line('M6 7h19v19H6zM10 11h5M10 16h3')+line('m17 17 7 7m0-7-7 7',W))
ic('preview','프리뷰',line('M4 7h24v17H4zm7 21h10')+fill('m13 11 8 5-8 5z',A))
ic('sound-off','음소거',line('M4 12h5l7-6v20l-7-6H4z')+line('m21 12 7 8m0-8-7 8',W))
ic('return','뒤로',line('M27 17H6m8-8-8 8 8 8',PAPER,2.6))
ic('forward','상세 열기',line('m11 6 10 10-10 10',A,2.8))
ic('close','닫기',line('m7 7 18 18M25 7 7 25',PAPER,2.5))
ic('check','선택됨',line('m5 17 7 7L27 7',A,2.8))
ic('favorite','즐겨찾기',path('m16 3 4 8 9 2-7 6 1 9-7-4-8 4 1-9-7-6 10-2z','none',A,2))
ic('refresh','다시 찾기',line('M7 12a10 10 0 0 1 16-3l3 3m0-7v7h-7M25 20a10 10 0 0 1-16 3l-3-3m0 7v-7h7'))
ic('lock','보호됨',line('M7 14h18v13H7zM11 14v-4a5 5 0 0 1 10 0v4')+line('M16 18v5',A))
ic('waypoint','경유 지점',path('M16 3a9 9 0 0 0-9 9c0 6 9 16 9 16s9-10 9-16a9 9 0 0 0-9-9z','none',PAPER,2)+ring(16,12,3,A,1.8))
ic('mode-both','전체 카테고리',line('M4 13 9 6h8l2 3-4 6H6z',C,2.3)+line('m12 26 5-5h5c3 0 4-4 1-4l-3-1c-2 0-1-4 2-4h4',W,2.3))
# Compact labels for catalogue provenance and capability filters.
ic('source-collection','출처 컬렉션',line('M4 8h9l3 3h12v15H4z')+line('M8 16h15m-15 5h9',A))
ic('badge-fiction','가상 코스',path('m16 3 11 6v13l-11 6-11-6V9z','none',A,2)+line('m6 9 10 6 10-6m-10 6v11',A,1.7))
ic('badge-verified','검증된 계측',path('m16 3 4 3h5l1 5 3 4-3 4-1 5h-5l-4 4-4-4H7l-1-5-3-4 3-4 1-5h5z','none',C,1.8)+line('m10 15 4 4 8-8',C,2.3),'서킷')
ic('recovery','기록 복구',line('M8 6h15l3 3v18H8V6m4 0v7h8V6')+line('M4 19h10m-4-4 4 4-4 4',A))
# HUD base surfaces are optically aligned to half-pixels and have no embedded text.
def hud(key,label,w,h,body,desc,anchor=None,slt=None): asset('hud',key,label,w,h,body,desc,anchor,slt)
for key,label,col,code in [('circuit','서킷',C,'M8 8h17l-5 6H8z'),('winding','와인딩',W,'M8 8h7l-5 6H3zm11 0h7l-5 6h-7z')]:
    hud('panel-'+key,label+' HUD 패널',300,106,
        path('M15 1H299V88l-16 17H1V15z',INK,col,1.5)+fill(code,col)+line('M34 8h245',PAPER,0.9)+line('M6 99h270',col,1.3),
        '타이머·속도 등 동적 텍스트용 패널. 별도 네이티브 텍스트를 얹는다.',slt=[20,20,260,71])
    hud('vehicle-'+key,label+' 현재 위치',40,48,
        path('M20 2 35 37l-7 5-8-6-8 6-7-5Z',INK,PAPER,1.5)+fill('M20 6 31 33l-11-7-11 7Z',col)+line('M20 11v13',INK,1.7)+(fill('M17 36h6l-3 4z',col) if key=='circuit' else fill('m16 35 4-2 4 2-4 2z',col)),
        '지도 위 차량 진행 방향. 0도는 북쪽, 소스의 중앙 기준점을 차량 좌표에 맞춘다.',[20,24])
    hud('card-'+key,label+' 코스 카드',288,64,
        path('M12 1H287v51l-11 11H1V12z',INK,col,1.4)+fill('M2 20 13 9h9L2 30z',col)+line('M32 57h226',col,.8)+fill('m265 54 8-8h5l-8 8z',col),
        '코스 목록 공통 카드. 텍스트와 섬네일은 별도 레이어.',slt=[26,9,231,43])
    hud('mode-tab-'+key,label+' 모드 탭',144,42,path('M10 1h133l-10 40H1V12Z',INK,col,1.5)+fill('M4 34h116l-3 5H4z',col),
        '선택된 모드 탭. 아이콘과 모드명은 렌더러가 공급한다.',slt=[11,4,111,27])
hud('plate-shared','공통 상태 표시판',224,44,path('M8 1h215v34l-8 8H1V8z',INK,A,1.4)+fill('M2 8 9 1h12L2 20z',A)+line('M9 37h199',A,0.9),'알림·GPS 상태 한 줄 텍스트 배경.',slt=[21,7,180,24])
hud('button-primary','기본 행동 버튼',224,52,fill('M12 0h212v39l-13 13H0V12z',A)+line('M5 45h201l10-10',INK,1.5)+fill('m203 12 6 5-8 7 2-6-4-1z',INK),'기본 행동용 채움 형태. 잉크색 레이블을 컨테이너 중앙에 얹는다.',slt=[19,9,168,31])
hud('button-secondary','보조 행동 버튼',224,52,path('M12 1h211v38l-12 12H1V12z',INK,PAPER,1.5)+line('M6 45h19',PAPER,1.2),'보조 행동 버튼용 외곽선. 밝은 레이블과 함께 사용.',slt=[17,9,189,31])
hud('button-focus','패드 초점 링',236,64,line('M2 23V12L12 2h44M234 40v12l-10 10h-44',A,3)+line('M227 3h6v6M3 55v6h6',PAPER,1.5),'선택 시 버튼 바깥에 겹쳐 표시. 히트 영역은 원본 컨트롤이 유지.')
hud('button-disabled','비활성 버튼',224,52,path('M12 1h211v38l-12 12H1V12z',INK,'#74929A',1.1)+line('m194 36 10-10m-4 10 10-10','#74929A',1.3),'비활성 사유를 별도 레이블로 제공. 단색에서도 보이는 두 해치가 있음.',slt=[17,9,170,31])
hud('map-frame','미니맵 테두리',184,144,line('M1 43V14L14 1h63m106 34v94l-14 14h-52',PAPER,1.4)+line('M3 115v23h24M156 3h22v14',A,2)+fill('m10 11 7-7h13l-7 7z',A),'투명한 중앙에 실제 코스 선과 지도 핀을 넣는다.',slt=[11,12,162,120])
hud('pin-entry','지도 진입점 핀',32,42,path('m16 40-5-9H5V6l4-4h18v29h-6z',INK,A,1.8)+line('M8 16h13m-5-5 5 5-5 5',A,2.7),'방문 진입점 또는 방향별 진입점 좌표. 아래 꼭짓점이 좌표다.',[16,40])
hud('pin-exit','지도 진출점 핀',32,42,path('m16 40-5-9H5V6l4-4h18v29h-6z',INK,PAPER,1.8)+line('M9 9v14M10 11h12l-4 4 4 4H10',PAPER,1.7),'방향별 진출점 좌표. 다 닫힌 도착 깃발 형태로 진입 핀과 구분.',[16,40])
hud('pin-track-gate','서킷 계측선 마커',42,42,path('M21 2 40 21 21 40 2 21z',INK,C,1.8)+line('M11 27V15l3-3h14l3 3v12',C,1.7)+fill('M14 21h4v4h-4zm4-4h4v4h-4zm4 4h4v4h-4zm4-4h3v4h-3z',PAPER),'계측선 시각화용 중심 마커. 실제 선의 점 좌표와 진행 방향은 데이터에서 읽는다.',[21,21])
hud('pin-pit','피트 위치 핀',32,42,path('m16 40-5-9H4V7l5-5h19v29h-7z',INK,C,1.8)+line('M12 23V10h6a4 4 0 0 1 0 8h-6',C,2.4),'피트 위치 마커. 아래 꼭짓점을 지도 좌표에 둔다.',[16,40])
hud('toast-nearby','근접 알림 배너',328,76,path('M13 1h314v62l-12 12H1V13z',INK,A,1.5)+fill('M1 17 17 1h10L1 27z',A)+line('M52 12v50',A,1)+fill('m16 45 5-6v-7c0-9 12-9 12 0v7l4 6zm7 3h8q-4 7-8 0z',A),'앱 내부 근접 알림. 실제 OS 알림은 네이티브 템플릿에 아이콘과 텍스트를 전달한다.',slt=[64,9,238,56])
hud('rule-divider','정보 행 구분선',236,8,line('M1 6h220l5-4h9',PAPER,.9)+fill('M2 2h15l-4 4H2z',A),'브리핑 정보 행·세션 결과 제목 아래 가로 구분선.')
hud('gps-levels','GPS 신호 레벨 틀',72,24,path('M3 21v-5h7v5zm13 0V12h7v9zm13 0V8h7v13zm13 0V4h7v17z',INK,A,1.3)+line('M56 6h11m-11 6h8m-8 6h5',PAPER,1.2),'GPS 상태용 중립 외곽선. 실제 품질과 레이블은 센서 상태로 갱신.',slt=[2,3,48,18])
hud('sample-track-line','서킷 경로 범례',96,24,line('M3 17h25l12-10h23l8 7h21',INK,6)+line('M3 17h25l12-10h23l8 7h21',C,2.7),'실제 좌표에서 그려질 센터라인의 범례용 표본. 특정 서킷의 형상을 나타내지 않는다.')
hud('sample-road-line','와인딩 경로 범례',96,24,line('M3 16h22q8 0 13-6t14-3l11 6q4 3 11 3h18',INK,6)+line('M3 16h22q8 0 13-6t14-3l11 6q4 3 11 3h18',W,2.7)+line('m20 13 4 3-4 3m51-6 4 3-4 3',PAPER,1.4),'실제 경로 궤적에 겹칠 진행 방향의 범례용 표본.')
hud('lap-progress','랩 진행 막대 틀',240,16,path('M8 2h230l-6 12H2z',INK,C,1.2)+line('m61 3-4 9m63-9-4 9m63-9-4 9',C,1),'랩 위치 표시용 빈 트랙. 계측된 구간이 없는 경우 세부 구간 레이블을 만들지 않는다.',slt=[9,4,221,8])
hud('slope-plate','굽이 안내 패널',96,76,path('M10 1h85v64L85 75H1V10z',INK,W,1.5)+line('M8 66h17',W,2)+fill('m72 8 5-5h6l-5 5z',W),'실제 다음 굽이가 있으면 방향 아이콘을 중앙에 올린다. 신호가 약하면 상태 문구로 대체.',slt=[13,10,66,52])
hud('micro-status','상태 배지 틀',88,28,path('M7 1h80v19l-7 7H1V7z',INK,A,1)+fill('M6 9h4v10H6z',A),'참고·대기·선택 등 작은 보조 상태. 옆에 별도의 글자를 둔다.',slt=[15,3,65,20])
# Distinct slashed-ribbon monogram, and a hand-drawn extended block alphabet.
mark=fill('M2 42 13 13 29 3h30L47 25H31l11 19H30L18 25l7-8h17l3-5H30l-9 6-9 24Z',A)+fill('m37 47 11-3 10-17h-9z',PAPER)
asset('brand','roadbook-mark','로드북 심벌',62,50,mark,'경로가 접히며 생기는 R과 두 개의 리본. 앱 내부 헤더·선택 화면 전용 심벌.')
glyph={
 'R':'M0 20V0h12l4 4v5l-4 4 5 7h-6l-6-9h5l2-2V6l-2-2H5v16Z',
 'A':'M0 20 7 0h6l4 20h-5l-1-5H6l-1 5zM7.4 11h3l-1-6z',
 'L':'M0 0h5v16h10v4H0z',
 'Y':'M0 0h5l4 8 4-8h5l-7 13v7H6v-7z',
 'O':'M4 0h9l4 4v12l-4 4H4l-4-4V4zM5 6v8l2 2h4l1-2V6l-2-2H7z',
 'D':'M0 0h10l7 6v8l-7 6H0zM5 4v12h4l3-4V8L9 4z',
 'B':'M0 0h12l4 3v5l-3 2 4 2v5l-4 3H0zM5 4v4h5l2-1V5l-2-1zM5 12v4h6l1-1v-2l-2-1z',
 'K':'M0 0h5v8l7-8h6l-9 10 9 10h-6l-7-8v8H0z'
}
def word(value,x,y,scale,colour):
    cells=[];advance=0
    for ch in value:
        if ch==' ':advance+=6;continue
        cells.append(f'<path transform="translate({advance} 0)" fill-rule="evenodd" fill="{colour}" d="{glyph[ch]}"/>')
        advance+=18
    return f'<g transform="translate({x} {y}) scale({scale}) skewX(-10)">'+''.join(cells)+'</g>'
asset('brand','roadbook-wordmark','RALLY ROADBOOK 워드마크',250,40,word('RALLY',7,7,1,PAPER)+word('ROADBOOK',104,7,1,A)+fill('M4 32h230l-6 3H3z',PAPER),'직접 그린 개별 글자 윤곽으로 구성된 앱 이름. 배경이 어두운 헤더와 오프닝에 사용.')
asset('brand','roadbook-lockup','심벌·이름 결합형',322,54,'<g transform="translate(2 3)">'+mark+'</g>'+word('RALLY',72,13,1,PAPER)+word('ROADBOOK',169,13,1,A)+fill('M69 41h231l-6 3H68z',PAPER),'기기 시작 화면용 가로 서명. 심벌 옆에서 RALLY ROADBOOK을 한 줄로 읽는다.')
colours={'ink':INK,'paper':PAPER,'circuit':C,'winding':W,'shared':A,'disabled':'#74929A'}
(ROOT/'colors.json').write_text(json.dumps(colours,indent=2)+'\n')
(ROOT/'manifest.json').write_text(json.dumps({'version':'2.0','unit':'logical px','colors':colours,'assets':manifest},ensure_ascii=False,indent=2)+'\n')
# Metro resolves the @2x / @3x siblings automatically.
(ROOT/'registry.ts').write_text('// Generated from manifest.json. Metro selects the device density.\nexport const kit = {\n'+''.join(f'  "{i["id"]}": require("./{i["png"]["1"]}"),\n' for i in manifest)+'} as const;\nexport type KitAssetId = keyof typeof kit;\n')
print(len(manifest))
