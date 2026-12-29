"""Publicar solo las vistas públicas. Si falla una consulta, conservar el despliegue previo."""
import concurrent.futures as futures
import json,pathlib,time,urllib.request,urllib.parse
root='https://llego-la-luz.woodyhorn256.chatgpt.site/api/'
out=pathlib.Path('web/datos')
out.mkdir(parents=True,exist_ok=True)
def load(pair):
    name,query=pair
    for i in range(3):
        try:
            with urllib.request.urlopen(root+query,timeout=32) as r:
                if r.status!=200:raise ValueError(name)
                data=json.load(r)
            if not isinstance(data,(dict,list)) or isinstance(data,dict) and 'error' in data:raise ValueError(name)
            break
        except Exception:
            if i==2:raise
            time.sleep(2+i)
    def clean(x):
        if isinstance(x,dict):return {k:clean(v) for k,v in x.items() if k.lower() not in ('device','ip','token','authorization','endpoint','secret','auth','p256dh','key','hash','email','id')}
        if isinstance(x,list):return [clean(v) for v in x]
        return x
    if name=='watch':
        if len(data['rows'])!=2 or abs(time.time()*1000-data['time'])>600000:raise ValueError('Lectura antigua')
        safe=clean(data)
        for i,row in enumerate(safe['rows'],1):
            row['id']=i
            for k in ['expected','at','validUntil']:row[k]=row.get(k) or 0
            if row['state'] not in ('on','off') or row['validUntil']<=data['time']:row['state']='unknown'
        (out.parent/'estado.json').write_text(json.dumps(safe,separators=(',',':')))
        return
    if name.startswith('status') and abs(time.time()*1000-data['serverTime'])>600000:raise ValueError(name)
    (out/(name+'.json')).write_text(json.dumps({'time':int(time.time()*1000),'data':clean(data)},ensure_ascii=False,separators=(',',':')))
load(('watch','watch'))
queries={k:k for k in ('official','overview','compare','grid')}
for key in ('notices','zones'):queries[key]=key+'?municipality=Urbano+Noris'
for i,z in enumerate(['','urbano noris 1','urbano noris 2']):
    q=urllib.parse.urlencode({'municipality':'Urbano Noris','zone':z})
    queries['status'+str(i)]='status?'+q
    for d in [1,7,30]:queries[f'history{i}-{d}']='history?'+q+'&days='+str(d)
with futures.ThreadPoolExecutor(4) as pool:list(pool.map(load,queries.items()))
