import sys,json,collections
sys.argv=[sys.argv[0]]
sys.path.insert(0,'/Users/williamlin/Documents/Claude Code/nfsnl模型替换/tools')
import toolbox_gen_assets as G
from multiprocessing import Pool
def scan(keys):
    out=[]
    for k in keys:
        base=k[:-len('/events.lua')]
        try: ev=G.lua(k)
        except Exception: continue
        for r in (ev.get('RaceEvents') or {}).values():
            ops=r.get('Opponents') or {}
            ok=f"{base}/opponents/{r.get('EventId')}.lua"
            if not ops or ok not in G.pack().files: continue
            try: side=G.lua(ok)
            except Exception: continue
            for j,o in ops.items():
                cs=((side.get('Opponents') or {}).get(j) or {}).get('CarSpecs')
                if cs: out.append((o.get('OpponentId'),o.get('CarCardId'),cs))
    return out
if __name__=='__main__':
    keys=[k for k in G.pack().files if k.startswith('/published/data/') and k.endswith('/events.lua')]
    import os
    if os.path.exists('ts/rows.json'): rows=json.load(open('ts/rows.json'))
    else:
        with Pool(8) as pl: rows=sum(pl.map(scan,[keys[i::8] for i in range(8)]),[])
        json.dump(rows,open('ts/rows.json','w'))
    crews=G.sbin('/published/data/opponents_crews.sb')
    cc={}
    def walk(o):
        if isinstance(o,dict):
            if o.get('OpponentId') and o.get('CarCardId'): cc[o['OpponentId']]=o['CarCardId']
            for v in o.values(): walk(v)
        elif isinstance(o,list):
            for v in o: walk(v)
    walk(crews)
    out=[(cid or cc.get(oid),cs) for oid,cid,cs in rows]
    print(len(rows),sum(1 for c,_ in out if c))
    json.dump(out,open('ts/aispecs.json','w'))
    import re as _re
    if True:
        rows_done=True
    cars=json.loads(_re.sub(r',(\s*[\]}])',r'\1',G.dec('/published/data/car_data/cars.json').decode('utf-8-sig')))
    json.dump({c['carId']:c['curveId'] for c in cars['Root']},open('ts/card2curve.json','w'))
    cv=G.sbin('/published/data/car_stat_curves.sb'); json.dump(cv,open('ts/curves.json','w'))
    print(list(cv.keys()))
