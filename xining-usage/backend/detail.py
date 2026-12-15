"""Numeric per-thread timeline. Never include prompts, paths, IDs or response text."""
from contextlib import closing
from datetime import datetime, timedelta
from hashlib import sha256
import json
import sqlite3
from metrics import inherited_output,log_file,rows_from,_PHASE,_MARKS

def alias(tid):
    return sha256(('usage-v1:'+str(tid)).encode()).hexdigest()[:16]

def daily_times(intervals):
    # Count normal completions on the end date. Split and merge parallel spans at midnight.
    result={}
    last=0
    for start,end in sorted(intervals):
        day=str(datetime.fromtimestamp(end).date())
        result.setdefault(day,[0,0])[0]+=1
        cursor=max(last,start)
        last=max(last,end)
        while cursor<end:
            d=datetime.fromtimestamp(cursor).date()
            until=min(datetime.combine(d+timedelta(days=1),datetime.min.time()).timestamp(),end)
            if until<=cursor:break
            result.setdefault(str(d),[0,0])[1]+=until-cursor
            cursor=until
    return {d:[n,round(t)] for d,(n,t) in result.items()}

def difference(baseline,last,when):
    if not baseline or not last or baseline[0]>=last[0]:return None
    if last[2] is None or baseline[2] is None or abs(last[2]-baseline[2])>60 or last[2]*1000<=when or last[1]<baseline[1]:
        return None
    return round(last[1]-baseline[1],3)

def timeline(db,key,date=None):
    if date is not None and datetime.strptime(date,'%Y-%m-%d').date().isoformat()!=date:
        raise ValueError('Invalid day')
    with closing(sqlite3.connect(db.as_uri()+'?mode=ro',uri=True,timeout=1)) as c:
        path=next((path for tid,path in c.execute('select id,rollout_path from threads') if alias(tid)==key),None)
    if path is None:raise ValueError('Unknown conversation')
    points=[];turns=[];total=0;turn=None;seen={};cut=False
    speeds=[];output=0;previous=None
    marks=(*_MARKS,b'"compacted"',b'"context_compacted"')
    with rows_from(log_file(path)) as stream:
        for line in stream:
            head=line[:256]
            if b'"event_msg"' not in head and b'"compacted"' not in head:continue
            if not any(mark in head for mark in marks):continue
            try:
                e=json.loads(line)
                p=e.get('payload') or {};kind=p.get('type')
                if e['type']=='compacted' or kind=='context_compacted':
                    cut=True
                    continue
                if e['type']!='event_msg':continue
                moment=datetime.fromisoformat(e['timestamp'])
                ts=int(moment.timestamp()*1000)
                matched=date is None or str(moment.astimezone().date())==date
                if kind=='task_started':
                    start=ts;base=total;base_out=output;previous=None
                    turn=[start,None,None,None,None,'working']
                    if matched:turns.append(turn)
                    prior={k:v for k,v in seen.items() if 0<=ts-v[0]<=1800000}
                    first={};latest={}
                elif kind in _PHASE and turn is not None:
                    turn[1]=max(0,ts-start);turn[5]=_PHASE[kind]
                    for i,m in enumerate((300,10080)):
                        turn[i+3]=difference(prior.get(m) or first.get(m),latest.get(m),ts)
                    turn=None
                if kind!='token_count':continue
                limits=p.get('rate_limits') or {}
                if limits.get('limit_id') in ('codex',None):
                    for k in ('primary','secondary'):
                        row=limits.get(k) or {}
                        m=row.get('window_minutes');used=row.get('used_percent')
                        if m in (300,10080) and isinstance(used,(int,float)) and 0<=used<=100:
                            seen[m]=(ts,used,row.get('resets_at'))
                            if turn is not None:
                                first.setdefault(m,seen[m]);latest[m]=seen[m]
                info=p.get('info') or {}
                n=(info.get('total_token_usage') or {}).get('total_tokens')
                if not isinstance(n,int) or n<total:continue
                # Advance the high-water mark even on other dates. Split a
                # crossing turn by the local date of each recorded increment.
                if total==0 and turn is not None:
                    base_out=inherited_output(info)
                delta=n-total
                total=n
                value_out=(info.get('total_token_usage') or {}).get('output_tokens')
                if isinstance(value_out,int) and value_out>output:
                    output=value_out
                    if turn is not None and ts>start and output>base_out:
                        if matched:
                            span=ts-previous[0] if previous and ts>previous[0] else None
                            speeds.append([ts,start,output-base_out,span,output-previous[1] if span else None])
                        previous=(ts,output)
                if not matched:
                    cut=False
                    continue
                if date is not None:
                    if turn is None:
                        if delta:turns.append([ts,None,delta,None,None,'unassigned'])
                    elif delta:
                        if not turns or turns[-1] is not turn:turns.append(turn)
                        turn[2]=(turn[2] or 0)+delta
                elif turn is not None:turn[2]=total-base
                value=info.get('last_token_usage') or {}
                used=value.get('total_tokens')
                if used is not None and info.get('last_usage_includes_reasoning') is False:
                    used+=value.get('reasoning_output_tokens') or 0
                cap=info.get('model_context_window')
                if isinstance(used,int) and isinstance(cap,int) and cap>0:
                    if not points or cut or points[-1][1:3]!=[used,cap]:
                        points.append([ts,used,cap,cut])
                    cut=False
            except (ValueError,KeyError,TypeError,AttributeError,OverflowError):continue
    if date is not None:
        return dict(turns=turns[::-1],points=points,count=len(turns),speeds=speeds[-600:])
    return dict(turns=turns[-500:][::-1],points=points[-600:],count=len(turns),speeds=speeds[-600:])
