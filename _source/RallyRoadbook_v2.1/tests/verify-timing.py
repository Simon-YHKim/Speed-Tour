"""독립형 인수 테스트. python verify-timing.py [timing-fixtures.json]"""
import json
import math
import sys
from pathlib import Path

file = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).with_name('timing-fixtures.json')
spec = json.loads(file.read_text(encoding='utf-8'))
gate = spec['gate']
settings = spec['defaults']
center = gate['centerLonLat']
forward, right = gate['forwardENU'], gate['rightENU']
f = 1 / 298.257223563
e2 = f * (2 - f)
phi = math.radians(center[1])
w = 1 - e2 * math.sin(phi)**2
east_scale = math.pi / 180 * 6378137 * math.cos(phi) / math.sqrt(w)
north_scale = math.pi / 180 * 6378137 * (1 - e2) / w**1.5

def local(lonlat):
    return ((lonlat[0] - center[0]) * east_scale, (lonlat[1] - center[1]) * north_scale)

def dot(a,b):
    return sum(x*y for x,y in zip(a,b))

def crossing(case):
    c = case['context']
    if not c['sessionAuthorized']: return 'DRIVE_LOG_ONLY', None
    if c['layoutId'] not in gate['layoutIds']: return 'NO_GATE', None
    if not c['armed']: return 'NOT_ARMED', None
    if not c['sameClockEpoch']: return 'CLOCK_BREAK', None
    if c.get('pitCloser'): return 'PIT', None
    seen_negative = False
    pending = None
    for a,b in zip(case['samples'],case['samples'][1:]):
        dtime = b['monoMs']-a['monoMs']
        if dtime <= 0: return 'TIME_ORDER', None
        if dtime > settings['maxCrossingGapMs']: return 'GAP', None
        if any(k['accuracyM'] is None or not 0 <= k['accuracyM'] <= settings['maxAccuracyM'] for k in (a,b)): return 'POOR_FIX',None
        p,q=local(a['lonLat']),local(b['lonLat'])
        s0,s1=dot(p,forward),dot(q,forward)
        # fixture input rounded to nine decimal degrees.
        s0=0 if abs(s0)<.0001 else s0
        s1=0 if abs(s1)<.0001 else s1
        if s0 <= -settings['minArmNegativeM'] + .0001: seen_negative=True
        if s0 >= settings['confirmPositiveM'] and s1 <= -settings['minArmNegativeM']: return 'WRONG_DIRECTION',None
        if seen_negative and s0<0<=s1:
            frac=-s0/(s1-s0)
            x=[x+frac*(y-x) for x,y in zip(p,q)]
            if abs(dot(x,right)) > gate['halfWidthM']: return 'OUTSIDE_SEGMENT',None
            if (s1-s0)/math.dist(p,q) < math.cos(math.radians(settings['maxDirectionOffsetDeg'])): return 'WRONG_DIRECTION',None
            if (s1-s0)*1000/dtime < settings['minNormalSpeedMps']: return 'UNCONFIRMED',None
            pending=a['monoMs']+frac*dtime
        if pending is not None and s1 >= settings['confirmPositiveM']-.0001: return 'CROSS',pending
        if pending is not None and s1<0: pending=None
    return 'UNCONFIRMED',None

def lap_reducer(case):
    laps=[];start=None;idx=0;interrupted=False;checks=[];identity=False;ratio=0
    def append(dt,status):
        laps.append(dict(lapIndex=idx,durationMs=dt,reason=status,quality=('valid' if status=='VALID' else 'estimated' if status in ('REFERENCE','SIMULATED') else 'invalid'),pbEligible=status=='VALID'))
    for e in case['events']:
        t,op=e['t'],e['op']
        if op=='validForwardCross':
            if start is not None:
                dt=t-start
                if dt<settings['minLapTimeS']*1000:continue
                if interrupted: reason='INTERRUPTED'
                elif checks!=[.25,.5,.75] or not identity or ratio<settings['minLapProgressRatio']:reason='INVALID_LAYOUT'
                elif case['source']!='device':reason='SIMULATED'
                else:reason='REFERENCE' if case['gateStatus']=='provisional' else 'VALID'
                append(dt,reason)
            start=t;idx+=1;interrupted=False;checks=[];identity=False;ratio=0
        elif start is not None:
            if op=='check':checks.append(e['progress'])
            elif op=='identity':identity=True
            elif op=='progress':ratio=e['forwardRatio']
            elif op=='continuityGap':interrupted |= e['durationMs']>settings['maxLapContinuityGapMs']
            elif op in ('pitEnter','stop'):
                append(t-start,'IN_LAP' if op=='pitEnter' else 'PARTIAL')
                start=None
    return dict(laps=laps,activeLapIndex=idx if start is not None else None)

for case in spec['crossings']:
    code,t=crossing(case);expect=case['expected']
    assert code==expect['code'], (case['id'],code,expect)
    if t is not None: assert abs(t-expect['crossingMonoMs']) <= spec['timeToleranceMs'], (case['id'],t)
for case in spec['sessionReductions']:
    assert lap_reducer(case)==case['expected'], (case['id'],lap_reducer(case))
road=spec['drive']; sums={s:0 for s in ['moving','stopped','unknown']}
for i in road['intervals']: sums[i['state']]+=i['t1']-i['t0']
assert sum(sums.values())==road['expected']['elapsedMs'] and road['expected']['lapCount']==0
assert all(sums[k]==road['expected'][k+'Ms'] for k in sums)
print(f"OK: {len(spec['crossings'])} gate cases, {len(spec['sessionReductions'])} lap sessions, 1 road drive")
