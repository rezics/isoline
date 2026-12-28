"""Offline build for the 2026-12-29 sample. Python 3.9+, standard library."""
import argparse
import csv
import io
import json
import math
import re
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'derived'
def require(ok, msg):
    if not ok:
        raise ValueError(msg)
def load(name):
    return json.loads((ROOT/'data'/name).read_text(encoding='utf-8'))
def unique(rows, field, n):
    out = {x[field]: x for x in rows}
    require(len(out) == len(rows) == n, field)
    return out
def norm(s):
    return re.sub('[^a-z]', '', s.lower())

def cut(items, box=(0, 0, 1, 1)):
    """Stable binary treemap. Input order is preserved."""
    if len(items) == 1:
        return {items[0][0]: box}
    x,y,w,h = box
    total = math.fsum(p for _,p in items)
    prefix = 0
    splits = []
    for i,(_,p) in enumerate(items[:-1], 1):
        prefix += p
        splits.append((abs(prefix/total - 0.5), i, prefix/total))
    _,i,s = min(splits)
    if w >= h:
        a,b = (x,y,w*s,h), (x+w*s,y,w*(1-s),h)
    else:
        a,b = (x,y,w,h*s), (x,y+h*s,w,h*(1-s))
    return {**cut(items[:i], a), **cut(items[i:], b)}

def layout(rows, title):
    groups = defaultdict(list)
    for g,code,name,weight in sorted(rows):
        require(weight > 0, code)
        groups[g].append((code,weight))
    parents = cut([(g,math.fsum(p for _,p in v)) for g,v in groups.items()])
    boxes = {}
    for g,items in groups.items():
        boxes.update(cut(items, parents[g]))
    total = math.fsum(r[3] for r in rows)
    result = []
    for group,code,name,weight in sorted(rows):
        x,y,w,h = boxes[code]
        require(0<=x<x+w<=1+1e-10 and 0<=y<y+h<=1+1e-10, code)
        require(abs(w*h-weight/total)<1e-10,code)
        for a in result:
            dx=min(a['x']+a['w'], x+w)-max(a['x'], x)
            dy=min(a['y']+a['h'], y+h)-max(a['y'], y)
            require(min(dx,dy)<1e-10,'overlap '+code)
        result.append(dict(id=code,group=group,label=name,x=x,y=y,w=w,h=h))
    require(abs(math.fsum(r['w']*r['h'] for r in result)-1)<1e-10, title)
    return dict(weighting=title, cells=result)
def build():
    m = load('Capability-Maps.json')
    b = load('Human-AI-Baselines.json')
    require(m['snapshot']==b['snapshot']=='2026-12-29','snapshot')
    arx=unique(m['research']['categories'],'id',155)
    active=[r for r in arx.values() if not r['alias_of']]
    require(len(active)==149 and all(not arx[r['alias_of']]['alias_of'] for r in arx.values() if r['alias_of']),'aliases')
    n=Counter(r['group'] for r in active)
    require(len(n)==8,'research groups')
    unique(m['onet']['occupations'],'onet_soc',1016)
    emp=m['employment']
    jobs=unique(emp['occupations'],'nem_code',831)
    unique(emp['skills'],'id',17)
    require(sum(r['imputed'] for r in jobs.values())==98,'imputation')
    for r in jobs.values():
        require(len(r['importance'])==17 and all(1<=v<=5 for v in r['importance']), r['nem_code'])
    gdp=unique(m['gdpval']['occupations'],'nem_code',44)
    require(len(set(x['sector'] for x in gdp.values()))==9,'sectors')
    for key,r in gdp.items():
        require([k for k,v in jobs.items() if norm(v['label'])==norm(r['label'])]==[key],key)
    layouts={
        'research':layout([(r['group'],r['id'],r['label'],1/n[r['group']]) for r in active],'equal_groups_equal_leaves'),
        'employment':layout([(c[:2],c,r['label'],r['employment_thousands']) for c,r in jobs.items()],'us_employment_2025'),
        'gdpval':layout([(r['sector'],c,r['label'],1) for c,r in gdp.items()],'equal_occupations')}
    ref={}
    for year in b['imo']['human']:
        edition=year['edition']
        items=unique(year['distributions'],'item',7)
        require(set(items)=={'total',*(f'P{i}' for i in range(1,7))},'IMO items')
        sums={}
        for item,r in items.items():
            f=r['frequency_by_score']
            require(len(f)==(43 if item=='total' else 8) and all(isinstance(t,int) and t>=0 for t in f),item)
            require(sum(f)==r['n']=={2025:630,2026:666}[edition],item)
            sums[item]=sum(i*v for i,v in enumerate(f))
            require(abs(sums[item]/r['n']-r['mean'])<1e-6,'mean')
            for p in (10,50,90):
                q=next(i for i in range(len(f)) if 100*sum(f[:i+1])>=p*r['n'])
                require(q==r[f'p{p}'],'quantile')
        require(sum(sums.values())==2*sums['total'],'score totals')
        ref[edition]=items['total']
    require(set(ref)=={2025,2026},'editions')
    points=[]
    for r in b['imo']['ai']:
        h=ref[r['edition']]
        f=h['frequency_by_score']
        k=r['score']
        lo,eq,hi=sum(f[:k]),f[k],sum(f[k+1:])
        require((lo,eq,hi)==(r['below'],r['tied'],r['above']),'ties')
        require(abs(100*(lo+eq/2)/h['n']-r['midrank_pct'])<=0.00051,'rank')
        points.append([r['document_month'],'IMO-'+str(r['edition']),r['system'],'points_42',k,'contestant_median',h['p50'],k-h['p50'],r['midrank_pct'],r['source']])
    p=b['phybench']
    for r in p['ai']:
        h=p['human']['mean_accuracy_pct']
        require(abs(r['accuracy_pct']-h-r['accuracy_gap_pp'])<1e-7,'physics gap')
        points.append([p['document_month'],'PHYBench-v2-paper',r['system'],'accuracy_pct',r['accuracy_pct'],'student_mean',h,r['accuracy_gap_pp'],None,p['source']])
    g=b['gdpval']
    for r in g['ai']:
        require(0<=r['win_or_tie_pct']<=100,'pairwise')
        points.append([g['document_month'],'GDPval-gold-2025',r['system'],'win_or_tie_pct',r['win_or_tie_pct'],'expert_deliverables',None,None,None,g['score_source']])
    require([len(b[k]['ai']) for k in ('imo','phybench','gdpval')]==[4,19,7],'records')
    points.sort()
    stream=io.StringIO()
    writer=csv.writer(stream,lineterminator='\n')
    writer.writerow(['document_month','series','system','metric','value','reference','reference_value','gap_native','midrank_pct','source'])
    writer.writerows(points)
    timeline=[]
    for i in range(20):
        month=f'{2025+(i+4)//12}-{(i+4)%12+1:02}'
        timeline.append(dict(month=month,added=[j for j,r in enumerate(points) if r[0]==month],available_count=sum(r[0]<=month for r in points)))
    require(timeline[-1]['available_count']==30,'timeline')
    def js(obj):
        return (json.dumps(obj,ensure_ascii=False,indent=2)+'\n').encode()
    return {'layouts.json':js(layouts),'observations.csv':stream.getvalue().encode('utf-8-sig'),
            'document-months.json':js({'mode':'document_month_demo','index_base':0,'months':timeline})}

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--write',action='store_true',help='regenerate the three derived files')
    args=parser.parse_args()
    outputs=build()
    if args.write:
        OUT.mkdir(exist_ok=True)
    for name,payload in outputs.items():
        if args.write:
            (OUT/name).write_bytes(payload)
        else:
            expected=(OUT/name).read_bytes()
            if name.endswith('.json'):
                require(json.loads(expected)==json.loads(payload), name)
            else:
                require(expected.replace(b'\r\n',b'\n')==payload,name)
    print('OK: 3 maps / 1024 cells, 14127 importance ratings, 44 joins, 14 distributions, 30 observations, 20 monthly frames.')
