"""Create offline, review-only direction candidates; no external services."""
import bisect, collections, csv, json, math
from pathlib import Path
from statistics import median
base=Path(__file__).resolve().parents[1]
pkg=base/'package' if (base/'package').is_dir() else base
data=pkg/'data'
def read(n):return json.loads((data/n).read_text())
def save(n,o):(data/n).write_text(json.dumps(o,ensure_ascii=False,separators=(',',':')))
def xygeo(coords):
 lat0=math.radians(sum(p[1] for p in coords)/len(coords)); a,b=coords[0]
 return [(math.radians((lon-a+180)%360-180)*6371008.8*math.cos(lat0),math.radians(lat-b)*6371008.8) for lon,lat in coords]
def clean(pts):
 out=[]
 for pt in pts:
  if not out or math.dist(pt,out[-1])>.0001:out.append(pt)
 return out
def normpoints(pts):
 xx,yy=zip(*pts);lo=min(xx);top=max(yy);w=max(xx)-lo;h=top-min(yy)
 z=min(286/max(w,1e-7),153/max(h,1e-7)); ox=(310-w*z)/2;oy=(177-h*z)/2
 def one(p):return [round(ox+z*(p[0]-lo),1),round(oy+z*(top-p[1]),1)]
 return one
def simplify(pts,epsilon=.48):
 if len(pts)<3:return pts
 keep={0,len(pts)-1};todo=[(0,len(pts)-1)]
 while todo:
  i,j=todo.pop(); ax,ay=pts[i];bx,by=pts[j];x,y=bx-ax,by-ay
  dd=x*x+y*y; best=epsilon**2;idx=None
  for k in range(i+1,j):
   px,py=pts[k]; t=max(0,min(1,((px-ax)*x+(py-ay)*y)/dd)) if dd else 0
   err=(px-ax-t*x)**2+(py-ay-t*y)**2
   if err>best: best,idx=err,k
  if idx is not None:
   keep.add(idx);todo.extend([(i,idx),(idx,j)])
 return [pts[i] for i in sorted(keep)]
def build(v,phy):
 pts=clean(xygeo(phy['coords']) if phy else [(x,-y) for x,y in v['p']])
 scale='m' if phy else 'fraction'
 cm=[0.]
 for a,b in zip(pts,pts[1:]):cm.append(cm[-1]+math.dist(a,b))
 L=cm[-1]; ref=max(10,min(32,L/160)) if phy else L/145
 near=math.dist(pts[-1],pts[0])
 wrap=bool(v.get('c')) and near<=max(ref*1.6,L*.008)
 if wrap and near>.0001:
  pts.append(pts[0]);cm.append(L+near);L=cm[-1]
 enc=normpoints(pts)
 def coord(m):
  if wrap:m%=L
  i=max(0,min(len(pts)-2,bisect.bisect_right(cm,m)-1))
  q=max(0,min(1,(m-cm[i])/(cm[i+1]-cm[i])))
  a,b=pts[i],pts[i+1];return (a[0]*(1-q)+b[0]*q,a[1]*(1-q)+b[1]*q)
 n=max(32,min(8000,math.ceil(L/(ref/3))));step=L/n
 def angle(i):
  if not wrap and (i*step<ref or i*step>L-ref):return 0
  a,p,b=[coord(i*step+d) for d in [-ref,0,ref]]
  u,w=(p[0]-a[0],p[1]-a[1]),(b[0]-p[0],b[1]-p[1])
  if math.hypot(*u)<1e-7 or math.hypot(*w)<1e-7:return 0
  return math.degrees(math.atan2(u[0]*w[1]-u[1]*w[0],u[0]*w[0]+u[1]*w[1]))
 av=[angle(i) for i in range(n)]; order=list(range(n))
 if wrap:
  pivot=min(order,key=lambda i:abs(av[i]));order=order[pivot:]+order[:pivot]
 groups=[];last=-99
 for t,i in enumerate(order):
  a=av[i]
  if abs(a)<9:continue
  side='L' if a>0 else 'R'
  if groups and side==groups[-1][0] and t-last<=3:groups[-1][1].append(i)
  else:groups.append((side,[i]))
  last=t
 cues=[]; ambiguous=0
 for side,group in groups:
  peak=max(group,key=lambda i:abs(av[i]))
  # Area of heading changes over the local comparison window; geometry classification only.
  swept=sum(abs(av[i]) for i in group)*step/ref
  if abs(av[peak])<13 or swept<18:continue
  # Out-and-back collinear shape: floating point can flip L/R at 180 degrees.
  if abs(av[peak])>=179.99:
   ambiguous+=1
   continue
  frac=round(peak/n,6);kind='큰 굽이' if swept>=85 else '굽이'
  cues.append({'s':side,'k':kind,'p':frac,'xy':enc(coord(peak*step))})
 cues.sort(key=lambda k:k['p'])
 for i,x in enumerate(cues):x['id']='g'+str(i+1).zfill(3)
 return {'venueId':v['id'],'label':v['label'],'sourceType':v['type'],'basis':'geographic' if phy else 'drawing','referenceDirectionKnown':bool(phy['directionKnown'] if phy else v.get('d')),'modeHudCandidate':bool(phy and phy['drivable']),'startKnown':bool(phy.get('startKnown') if phy else v.get('s')),'sourceDirection':v.get('dir') or '', 'closed':bool(v.get('c')),'wrapAnalyzed':wrap,'reversePreview':bool(phy and phy['type']=='실제 도로'),'lineLengthM':round(L,1) if phy else None,'ambiguousTurnsExcluded':ambiguous,'plot':simplify([enc(p) for p in pts]),'notes':cues,'liveGuidanceApproved':False,'source':v.get('src') or '', 'credit':v.get('credit') or '', 'license':v.get('license') or '', 'sourceRefs':v.get('sources') or []}
archive=read('archive-previews.json'); byphys={x['id']:x for x in read('mobile-catalog.json')['courses']}
clas={x['id']:x for x in read('classification.json')['venues']}
results={v['key']:build(v,byphys.get(v['key'])) for v in archive['views']}
index=[]
for v in archive['catalog']:
 cls=clas[v['id']]; keys=cls['archiveViewKeys']
 forms=[results[k] for k in keys]
 status='geo' if any(it['basis']=='geographic' for it in forms) else 'drawing' if forms else 'pin' if v['hasPhysicalPoint'] else 'metadata'
 index.append({'id':v['id'],'name':v['name'],'country':v['country'],'tags':v['tags'],'category':cls['category'],'status':status,'hasPhysicalPoint':v['hasPhysicalPoint'],'layoutKeys':keys,'hudKeys':cls['hudLayoutIds'],'candidateCount':sum(len(o['notes']) for o in forms),'liveGuidanceApproved':False})
stats={'venues':len(index),'layouts':len(results),'byVenueStatus':dict(collections.Counter(v['status'] for v in index)),'byGeometryBasis':dict(collections.Counter(o['basis'] for o in results.values())),'layoutsWithCandidates':sum(bool(o['notes']) for o in results.values()),'notes':sum(len(o['notes']) for o in results.values()),'hudCandidateLayouts':sum(o['modeHudCandidate'] for o in results.values()),'approvedLiveNotePacks':0,'ambiguousTurnsExcluded':sum(o['ambiguousTurnsExcluded'] for o in results.values())}
meta={'version':'2.1','catalogDate':'2026-12-07','generator':'curve-review-1.1','confidence':'unreviewed_draft','stats':stats}
save('codriver-candidates.json',{**meta,'layouts':results})
save('codriver-catalog.json',{**meta,'venues':index})
print(stats)
