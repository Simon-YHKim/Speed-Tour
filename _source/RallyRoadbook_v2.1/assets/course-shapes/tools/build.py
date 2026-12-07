"""Paint fixed-aspect visual previews from archive XY; never construct a GPS track."""
import bisect
import collections
import hashlib
import json
import math
from pathlib import Path
import re
import shutil
from xml.etree import ElementTree as ET

ROOT=Path(__file__).resolve().parents[1]
DATA=ROOT.parent.parent/'data'
OUT=ROOT/'svg'
OUT.mkdir(parents=True,exist_ok=True)
VERSION='2.0'
TRANSFORM_NOTE='2026-12-07 · RallyRoadbook에서 원자료 p의 모든 점을 원래 순서로 사용. 이동·등방 확대/축소로 320×192 캔버스에 맞추고 용도별 선색을 적용. 회전·좌우 반전 또는 출입점·계측선·진행 방향 마커 추가 없음.'
THEMES={'실제 도로':('road','#FF9C57'),'실제 서킷':('circuit','#57D7F2')}
SHARED=('archive','#FFE083')
WIDTH,HEIGHT,PAD=320,192,14

def read(p): return json.loads(p.read_text())
def write(p,d): p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
bundle=read(DATA/'archive-previews.json')
courses={r['id']:r for r in read(DATA/'mobile-catalog.json')['courses']}
catalog={r['id']:r for r in bundle['catalog']}

def extents(points):
    xs,ys=zip(*points)
    return min(xs),min(ys),max(xs),max(ys)
def normalize(points):
    left,top,right,bottom=extents(points)
    factor=1000/max(right-left,bottom-top)
    return [((x-left)*factor,(y-top)*factor) for x,y in points]
def samples(points,n=1024):
    distances=[0]
    for p,q in zip(points,points[1:]):
        distances.append(distances[-1]+math.dist(p,q))
    length=distances[-1]
    assert length>0
    result=[]
    for i in range(n):
        dist=i*length/(n-1)
        seg=max(0,min(len(points)-2,bisect.bisect_right(distances,dist)-1))
        weight=(dist-distances[seg])/(distances[seg+1]-distances[seg]) if distances[seg+1]>distances[seg] else 0
        result.append(tuple(a+(b-a)*weight for a,b in zip(points[seg],points[seg+1])))
    return result
def orientation(p,physical):
    if physical is None:
        return {'status':'sourceOrientationUnverified','comparisonKey':None}
    geo=physical['coords']
    avg_lat=sum(row[1] for row in geo)/len(geo)
    scale_x=math.cos(math.radians(avg_lat))
    geo_north=normalize([(lon*scale_x,-lat) for lon,lat in geo])
    maxerr=max(math.dist(a,b) for a,b in zip(samples(normalize(p)),samples(geo_north)))
    return {'status':'matchedNorthUp' if maxerr<1 else 'sourceOrientationUnverified','comparisonKey':physical['id'],'samplePositions':1024,'maxErrorPer1000':round(maxerr,5)}
def n(v): return format(v,'.12g')
def seg(name,count):
    simple=re.sub(r'[^a-zA-Z0-9_-]+','-',name).strip('-').lower()[:70]
    suffix=hashlib.sha256(name.encode()).hexdigest()[:14]
    return (simple+'-' if simple else '')+suffix+(f'-{count}' if count>1 else '')

ET.register_namespace('','http://www.w3.org/2000/svg')
S='{http://www.w3.org/2000/svg}'
keys=collections.defaultdict(list)
rows=[]
for v in bundle['views']:
    points=v['p']
    assert len(points)>1 and all(len(t)==2 and all(type(k) in [float,int] and math.isfinite(k) for k in t) for t in points)
    key=v['key']; venue=v['id']; index=len(keys[key])+1
    f='svg/'+seg(key,index)+'.svg'
    name=catalog.get(venue,{}).get('name',venue); label=v['label']
    theme,col=THEMES.get(v['type'],SHARED)
    physical=courses.get(key)
    boundary=orientation(points,physical)
    l,t,r,b=extents(points); w=r-l;h=b-t
    scale=min((WIDTH-PAD*2)/w if w else math.inf,(HEIGHT-PAD*2)/h if h else math.inf)
    assert math.isfinite(scale) and scale>0
    offset_x=(WIDTH-w*scale)/2-l*scale
    offset_y=(HEIGHT-h*scale)/2-t*scale
    provenance={i:v[i] for i in ['src','sources','credit','license','note']}
    provenance['changes']=TRANSFORM_NOTE
    record={'key':key,'occurrence':index,'venueId':venue,'name':name,'label':label,'originalType':v['type'],'svg':f,'theme':theme,'color':col,
            'coordinates':'normalized-drawing-xy','orientation':boundary,'pointCount':len(points),
            'sourceLayout':{k:v[k] for k in ['c','s','d','dir','km','roundTrip'] if k in v},
            'physicalCourseKey':physical['id'] if physical else None,
            'catalogLiveGpsEligible':bool(physical and physical['drivable']),'grantsDrivingOrTimingPermission':False,
            'rights':provenance}
    if 'by-sa' in v['license']:
        record['rights']['derivativeLicense']=v['license']
    svg=ET.Element(S+'svg',{'viewBox':'0 0 320 192','width':'320','height':'192','preserveAspectRatio':'xMidYMid meet','role':'img','aria-labelledby':'shape-title shape-desc'})
    ET.SubElement(svg,S+'title',{'id':'shape-title'}).text=f'{name} · {label}'
    ori='연결된 지리 선형과 북쪽 방향 대조됨.' if boundary['status']=='matchedNorthUp' else '원 도면 방향. 실제 북쪽 미확인.'
    ET.SubElement(svg,S+'desc',{'id':'shape-desc'}).text=f"{v['type']} 형태 프리뷰. {ori} {v['credit']}"
    ET.SubElement(svg,S+'metadata').text=json.dumps(record,ensure_ascii=False,separators=(',',':'))
    g=ET.SubElement(svg,S+'g',{'transform':f'translate({n(offset_x)} {n(offset_y)}) scale({n(scale)})'})
    # Copy points exactly. Reconnect only when the duplicate closing point is present in upstream data.
    ET.SubElement(g,S+'polyline',{'id':'centerline','points':' '.join(n(x)+','+n(y) for x,y in points),'fill':'none','stroke':col,'stroke-width':n(2.8/scale),'stroke-linejoin':'round','stroke-linecap':'round'})
    (ROOT/f).write_text(ET.tostring(svg,encoding='unicode')+'\n')
    keys[key].append(f);rows.append(record)

write(ROOT/'key-to-file.json',keys)
write(ROOT/'manifest.json',{'version':VERSION,'sourceCoordinateSystem':bundle['coordinateSystem'],'viewBox':[0,0,WIDTH,HEIGHT],'changes':TRANSFORM_NOTE,'items':rows})
(ROOT/'registry.ts').write_text('// Optional registry for projects that import SVG as components via Metro.\nexport const courseShapes = {\n'+''.join('  '+json.dumps(k)+': ['+', '.join('require('+json.dumps('./'+p)+')'for p in v)+'],\n'for k,v in keys.items())+'} as const;\nexport type CourseShapeKey = keyof typeof courseShapes;\n')
print('total',len(rows),'unique keys',len(keys))
print('themes',collections.Counter(r['theme'] for r in rows))
print('orientation',collections.Counter(r['orientation']['status'] for r in rows))
print('live GPS candidates',sum(r['catalogLiveGpsEligible'] for r in rows))
for txt in ['ATTRIBUTION.md','F1-circuits-MIT.txt','GT-Telemetry-MIT.txt']:
    (ROOT/'rights').mkdir(exist_ok=True)
    shutil.copyfile(DATA/txt,ROOT/'rights'/txt)
