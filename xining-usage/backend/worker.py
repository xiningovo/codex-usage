"""Local, read-only worker. One JSON request and response per line on inherited pipes."""
import sys
import json
import sqlite3
import time
import re
from contextlib import closing
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from metrics import home, usage, log_file, scan, periods, zstd

from detail import alias,daily_times,timeline
import metrics
import segments

def summary(db):
    extra={'ids':[],'spans':[],'hours':[],'accounts':[],'audit':Counter()}
    records, limit, events = scan(db, with_activity=True,extra=extra)
    projects = {name: '项目 ' + str(i+1) for i, name in enumerate(sorted(set(x[0] for x in records)))}
    groups = []
    for cwd, model, archived, child, by_day in records:
        rows = [[str(d) if d else '', m or model or '未知', v['msg'], v['tok']+v['missing'],
                 v['known'], min(v['known'], v['hit']), v['out'], v['sample_out'], v['sample_ms'], v['samples']] for (d, m), v in by_day.items()]
        groups.append([projects[cwd], archived, child, rows])
    limits = []
    if limit:
        for k in ('primary', 'secondary'):
            row = limit[1].get(k)
            if row and row.get('used_percent') is not None:
                limits.append([limit[0],row.get('window_minutes'),row['used_percent'],row.get('resets_at')])
    now = int(time.time())
    audit=extra['audit']
    audit['dated']=sum(row[3] for g in groups for row in g[3] if row[0])
    audit['hours']=sum(row[3] for row in extra['hours'])
    audit['assigned']=sum(row[3] for row in extra['accounts'] if row[2])
    audit['unassigned']=sum(row[3] for row in extra['accounts'] if not row[2])+audit['undated']
    audit['checkedAt']=int(time.time()*1000)
    return dict(groups=groups, hours=extra['hours'], accounts=extra['accounts'], audit=audit,
                limits=limits, hasActivity=bool(events),
                keys=list(map(alias,extra['ids'])),days=daily_times(extra['spans']),
                activity=periods(events, now), activityUntil=now,
                total=sum(row[3] for group in groups for row in group[3]))

def bar(db, target):
    with closing(sqlite3.connect(db.as_uri()+'?mode=ro',uri=True,timeout=1)) as c:
        c.execute('BEGIN')
        total = c.execute('SELECT coalesce(sum(tokens_used),0) FROM threads').fetchone()[0]
        match = c.execute('SELECT rollout_path, tokens_used FROM threads WHERE id=?',(target,)).fetchone() if target else None
    output = dict(total=total, selected=None)
    if not match:
        return output
    path, count = match
    if count is not None:
        output['selected'] = [count,None,None,None,None,None,None,None]
    try:
        file = log_file(path)
        stat = file.stat()
        info, prior, phase = usage(file,stat.st_size,stat.st_mtime_ns)
        if not info:
            if (phase and phase.get('state')=='working' and phase.get('start')
                    and file.suffix!='.zst' and time.time()-stat.st_mtime<1800):
                output['live']=['working',max(0,int(time.time()*1000)-phase['start']),0]
                output['key']=alias(target)
            return output
        all_use = info['total_token_usage']
        last = info.get('last_token_usage') or {}
        n = all_use['total_tokens']
        used = last.get('total_tokens')
        if used is not None and info.get('last_usage_includes_reasoning') is False:
            used += last.get('reasoning_output_tokens') or 0
        inputs = all_use.get('input_tokens')
        cached = all_use.get('cached_input_tokens')
        ratio = min(1,max(0,cached/inputs)) if inputs and cached is not None else None
        output['key']=alias(target)
        if phase and phase.get('start'):
            end=phase['at'] if phase['state']!='working' else int(time.time()*1000)
            if phase['state']!='working' or time.time()-stat.st_mtime<1800:
                output['live']=[phase['state'],max(0,end-phase['start']),max(0,(all_use.get('output_tokens') or 0)-phase.get('priorOutput',0))]
                sample=phase.get('sample')
                stamp=sample[0] if sample else info.get('_sample_ms')
                if stamp and stamp>phase['start'] and output['live'][2]>0:
                    output['ratePoint']=[stamp,phase['start'],output['live'][2],*(sample[1:] if sample else [None,None])]
                if phase['state']=='working' and sample and 0<=end-sample[0]<15000:
                    output['instant']=sample
        output.update(total=total-(count or 0)+n,
                      selected=[n,max(0,n-prior),ratio,used,info.get('model_context_window'),
                                inputs,cached,all_use.get('output_tokens')])
    except (OSError, ValueError, KeyError, TypeError, zstd.ZstdError):
        pass
    return output

def request(arg):
    target = arg.get('id','')
    if not isinstance(target,str) or not re.fullmatch(r'[A-Za-z0-9_-]{0,100}',target):
        raise ValueError()
    db = max(home.glob('state_*.sqlite'), key=lambda p:p.stat().st_mtime)
    if arg.get('rebuild') is True:
        for fn in (segments.header,segments._prefix,metrics._ledger,metrics._window_index,usage):
            fn.cache_clear()
    if arg.get('detail') and re.fullmatch('[a-f0-9]{16}',target):
        return timeline(db,target,arg.get('date'))
    if arg.get('home') is True and not target:
        return dict(summary(db), selected=None)
    return bar(db,target)

if __name__ == '__main__':
    for line in sys.stdin:
        try:
            response = request(json.loads(line))
            print(json.dumps(response,allow_nan=False,separators=(',',':')),flush=True)
        except Exception as exc:
            print(json.dumps({'error':type(exc).__name__}),flush=True)
