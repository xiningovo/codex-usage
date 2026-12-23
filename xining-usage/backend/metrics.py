"""Read numeric Codex usage from local SQLite indexes and plain or compressed log files."""
from pathlib import Path
from collections import Counter, defaultdict
from functools import lru_cache
from contextlib import closing, contextmanager
from datetime import datetime,date
import os, sqlite3, json, io, hashlib, time, tempfile
import zstandard as zstd
from segments import events as segment_events, header, lineage, inherited, FIELDS
home=Path(os.getenv('CODEX_HOME') or (Path.home()/'.codex')).resolve()
_PHASE={'task_started':'working','task_complete':'complete','turn_aborted':'interrupted',
        'task_aborted':'interrupted','task_failed':'interrupted','turn_failed':'interrupted'}
_MARKS=tuple(b'"'+k.encode()+b'"' for k in (*_PHASE,'token_count'))

def _read_marker(line):
    # Only top-level local lifecycle markers. Never forward message or tool contents.
    head=line[:256]
    if b'"event_msg"' not in head or not any(marker in head for marker in _MARKS):
        return None
    try:
        e=json.loads(line)
        if e.get('type')!='event_msg':return None
        p=e['payload']
        kind=p.get('type')
        if kind=='token_count':
            info=p.get('info')
            if info:info['_sample_ms']=int(datetime.fromisoformat(e['timestamp']).timestamp()*1000)
            return kind,info
        if kind in _PHASE:
            return kind,dict(state=_PHASE[kind],at=int(datetime.fromisoformat(e['timestamp']).timestamp()*1000))
    except (ValueError,KeyError,TypeError,AttributeError,OverflowError):pass
    return None

def inherited_output(info):
    # A resumed log can begin with earlier turns. Only the first recorded
    # step belongs to the first observable speed interval.
    total=(info.get('total_token_usage') or {}).get('output_tokens')
    step=(info.get('last_token_usage') or {}).get('output_tokens')
    return total-step if isinstance(total,int) and isinstance(step,int) and 0<=step<=total else 0

@lru_cache(256)
def usage(path,size,mtime):
    latest=prior=phase=None
    start=False
    continued=bool(header(path,size,mtime)[2])
    first=None
    if Path(path).suffix=='.zst':
        end=None
        with rows_from(path) as stream:
            for row in stream:
                marker=_read_marker(row)
                if not marker:continue
                kind,value=marker
                if kind=='task_started' and latest:
                    prior=latest['total_token_usage']['total_tokens']
                if kind=='token_count' and value:
                    if continued and first is None:
                        first=value
                        prior=inherited(value)[0]
                    latest=value
                elif kind in _PHASE:
                    phase=value
                    if kind=='task_complete':end=value['at']
        if end and phase:phase['lastComplete']=end
        return latest,prior or 0,phase
    samples=[];initial_output=0
    def finish(previous):
        # Walk back to the first occurrence of each output count: repeated
        # quota-only records must never increase the apparent decoding speed.
        if phase and len(samples)==2 and samples[-1][1]>phase.get('priorOutput',0):
            (end,n),(begin,b)=samples
            if end>begin>=phase.get('start',0) and n>b:
                phase['sample']=[end,end-begin,n-b]
        return latest,previous,phase
    with open(path,'rb') as f:
        buf=b''
        while size:
            n=min(65536,size);size-=n;f.seek(size)
            lines=(f.read(n)+buf).split(b'\n')
            if size:buf=lines.pop(0)
            for line in reversed(lines):
                marker=_read_marker(line)
                if not marker:continue
                kind,value=marker
                if kind in _PHASE and phase is None:phase=value
                if kind=='task_complete' and phase is not None:
                    phase.setdefault('lastComplete',value['at'])
                if kind=='task_started':
                    if not start:phase['start']=value['at']
                    start=True
                if kind=='token_count' and value:
                    if start:
                        prior=value['total_token_usage']['total_tokens']
                        phase['priorOutput']=value['total_token_usage'].get('output_tokens',0)
                        if latest is None:latest=value
                        return finish(prior)
                    if latest is None:latest=value
                    first=value
                    initial_output=inherited_output(value)
                    count=value['total_token_usage'].get('output_tokens')
                    if isinstance(count,int) and count>0:
                        if samples and samples[-1][1]==count:samples[-1][0]=value['_sample_ms']
                        elif len(samples)<2:samples.append([value['_sample_ms'],count])
    if phase and start:phase["priorOutput"]=initial_output
    return finish(inherited(first)[0] if continued and first else 0)


def valid_log(path):
    try:
        f=Path(os.path.normpath(path.removeprefix('\\\\?\\'))).resolve()
        return (f.suffix=='.jsonl' or f.name.endswith('.jsonl.zst')) and any(
            f.is_relative_to((home/x).resolve()) for x in ('sessions','archived_sessions'))
    except (OSError,ValueError,TypeError,AttributeError):return False

def log_file(path):
    # The index can store either the archive itself or the former plain path.
    if not valid_log(path):raise FileNotFoundError
    original=Path(path)
    if original.is_file():return original
    if original.suffix=='.zst':raise FileNotFoundError
    packed=original.with_suffix('.jsonl.zst').resolve()
    if packed.parent!=original.resolve().parent or packed.name!=original.name+'.zst':
        raise FileNotFoundError
    return packed

@contextmanager
def rows_from(path):
    with open(path,'rb') as raw:
        if Path(path).suffix!='.zst':
            yield raw
            return
        reader=zstd.ZstdDecompressor().stream_reader(raw,read_across_frames=True)
        with io.BufferedReader(reader,buffer_size=256*1024) as stream:
            yield stream

def parse(path,size,mtime):
    return parse_parts(lineage(Path(path)))[:4]

def parse_parts(parts):
    return _ledger(parts)[:5]

def _increments(values,prior,step):
    """Never charge a missing counter's catch-up to the next hour."""
    tokens=values[0]-prior[0]
    exact_step=step.get('total_tokens')==tokens
    def delta(index):
        after,before=values[index],prior[index]
        if after is not None and before is not None and after>=before:
            return after-before
        amount=step.get(FIELDS[index]) if exact_step else None
        return amount if type(amount) is int and 0<=amount<=tokens else None
    inputs,hits,out=delta(1),delta(2),delta(3)
    known=inputs if inputs is not None and hits is not None and hits<=inputs else 0
    return tokens,inputs or 0,known,hits if known else 0,out or 0

def account_windows():
    """Local, explicitly bound weekly reset times only. No account names or login state."""
    try:
        root=Path(os.environ['LOCALAPPDATA'])/'XiningWidgets/direct/warmup/cc-stack-v1'
        marker=(root/'enabled').read_bytes()
        if len(marker)!=64 or any(ch not in b'0123456789abcdef' for ch in marker):return ()
        scope=hashlib.sha256(b'quota-v1:'+marker).digest()[:16]
        with closing(sqlite3.connect((root/'history.sqlite3').as_uri()+'?mode=ro',uri=True,timeout=.3)) as c:
            rows=c.execute('SELECT slot,reset,at FROM windows WHERE scope=? AND minutes=10080 ORDER BY slot',
                           (scope,)).fetchall()
        now=int(time.time())
        if ([i for i,_,_ in rows]!=[1,2,3,4] or any(type(reset) is not int or type(at) is not int
                or not 0<at<reset<=at+604920000 or at>now*1000+5000 for _,reset,at in rows)
                or (root/'enabled').read_bytes()!=marker):return ()
        # A week cannot be inferred by adding or subtracting seven days. Keep
        # only boundaries actually observed under this same route binding.
        samples={(slot,reset//1000) for slot,reset,_ in rows}
        if os.getenv('XI_USAGE_STORAGE'):
            path=Path(os.environ['XI_USAGE_STORAGE'])/'week-links-v1.json'
            if path.is_symlink():return ()
            old=None
            try:
                if path.stat().st_size<65536:
                    old=json.loads(path.read_bytes())
                    if old['scope']==scope.hex():
                        samples.update((i,t) for i,t in old['links'] if type(i) is int and 1<=i<=4
                                       and type(t) is int and now-400*86400<t<=now+604920)
            except (OSError,ValueError,TypeError,KeyError):pass
            saved=dict(scope=scope.hex(),links=[list(v) for v in sorted(samples)])
            if old!=saved:
                try:
                    with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as f:
                        f.write(json.dumps(saved).encode())
                    try:os.replace(f.name,path)
                    finally:Path(f.name).unlink(missing_ok=True)
                except OSError:pass
        return tuple(sorted(samples))
    except (KeyError,OSError,sqlite3.Error,ValueError,TypeError):
        return ()


@lru_cache(16)
def _window_index(links):
    result=defaultdict(set)
    for slot,reset in links:
        for second in range(reset-2,reset+3):result[second].add(slot)
    return result


def account_slot(rate,when,links):
    if not links or not isinstance(rate,dict) or rate.get('limit_id')!='codex':return 0
    weeks=[v for k in ('primary','secondary') if isinstance(v:=rate.get(k),dict)
           and v.get('window_minutes')==10080]
    if len(weeks)!=1:return 0
    t=weeks[0].get('resets_at')
    used=weeks[0].get('used_percent')
    if (type(t) is not int or not 0<t-when<=604802 or type(used) not in (int,float)
            or not 0<=used<=100):return 0
    slots=_window_index(links).get(t,())
    return next(iter(slots)) if len(slots)==1 else 0


@lru_cache(180)
def _ledger(parts,links=None):
    days=defaultdict(Counter);last=[0]*4;model=None;limits=None;activity=[];spans=[];start=None
    hours={};accounts={};issues=Counter()
    anchor=None
    unknown=parts[0].continued
    for e in segment_events(parts):
        try:
            if e['type']=='invalid_count':
                issues['invalid']+=1
                continue
            p=e['payload']
            if e['type']=='turn_context':
                next_model=p.get('model')
                if model and next_model!=model:anchor=None
                model=next_model;continue
            if e['type']!='event_msg':continue
            moment=datetime.fromisoformat(e['timestamp']).astimezone()
            d=moment.date()
            if p['type']=='task_started':
                start=moment.timestamp();anchor=int(start*1000);continue
            if p['type'] in _PHASE and p['type']!='task_complete':
                start=anchor=None;continue
            if p['type']=='task_complete':
                end=moment.timestamp()
                if start is not None and 0<=end-start<7*86400:spans.append((start,end))
                start=anchor=None;continue
            if p['type'] in ('user_message','agent_message'):
                days[d,model]['msg']+=1;continue
            if p['type']!='token_count':continue
            rate=p.get('rate_limits')
            # Unrelated service events may carry two empty windows.
            if isinstance(rate,dict) and rate.get('limit_id') in (None,'codex'):
                valid={}
                for slot in ('primary','secondary'):
                    window=rate.get(slot)
                    if not isinstance(window,dict):continue
                    used=window.get('used_percent')
                    if window.get('window_minutes') in (300,10080) and isinstance(used,(float,int)) and 0<=used<=100:
                        valid[slot]=window
                if valid:limits=(e['timestamp'],valid)
            info=p.get('info')
            if not info:continue
            a=info['total_token_usage']
            if not isinstance(a,dict):
                issues['invalid']+=1
                continue
            vals=[v if type(v) is int and v>=0 else None for v in (a.get(i) for i in FIELDS)]
            if not vals[0]:
                if vals[0] is None:issues['invalid']+=1
                continue
            step=info.get('last_token_usage') or {}
            if not isinstance(step,dict):
                issues['invalid']+=1
                continue
            if unknown:
                last=inherited(info)
                for i in (1,2,3):
                    if type(step.get(FIELDS[i])) is not int:last[i]=None
                unknown=False
            if vals[0]<last[0]:
                issues['backwards']+=1
                continue
            if vals[0]==last[0]:
                # An identical snapshot may restore a previously absent field.
                for i in (1,2,3):
                    if last[i] is None:last[i]=vals[i]
                continue
            if vals[0]>last[0]:
                # One source of truth for the calendar, activity and clock views.
                # Never assign an inherited cumulative balance to this hour.
                tok,inputs,known,cached,out=_increments(vals,last,step)
                activity.append((int(moment.timestamp()),tok))
                c=days[d,model]
                c['tok']+=tok;c['in']+=inputs;c['hit']+=cached;c['out']+=out;c['known']+=known
                bucket=hours.setdefault((d,model,moment.hour),[0]*6)
                for idx,amount in enumerate((tok,inputs,known,cached,out,1)):bucket[idx]+=amount
                if links is not None:
                    # Never credit accumulated catch-up to the latest account.
                    exact=type(step.get('total_tokens')) is int and step['total_tokens']==tok
                    slot=account_slot(rate,int(moment.timestamp()),links) if exact else 0
                    named=accounts.setdefault((d,model,slot),[0]*6)
                    for idx,amount in enumerate((tok,inputs,known,cached,out,1)):named[idx]+=amount
                output=out-(inherited_output(info) if not last[0] else 0)
                if start is not None and output>0:
                    ms=int(moment.timestamp()*1000)
                    if anchor is not None and ms>anchor:
                        c['sample_out']+=output
                        c['sample_ms']+=ms-anchor
                        c['samples']+=1
                    anchor=ms
                last=vals
        except (KeyError,ValueError,TypeError,AttributeError,OverflowError,OSError):
            issues['invalid']+=1
    result=dict(days),limits,tuple(activity),tuple(spans),last[0],hours
    return result if links is None else (*result,accounts,issues)

def scan(db,with_activity=False,extra=None):
    with closing(sqlite3.connect(db.as_uri()+'?mode=ro',uri=True,timeout=1)) as c:
        rows=c.execute('select rollout_path,cwd,model,archived,source,tokens_used,id,created_at from threads order by updated_at desc').fetchall()
    records=[];limits=None;events=[]
    history=defaultdict(dict)
    index=db.parent/'thread_history_1.sqlite'
    if index.is_file():
        try:
            with closing(sqlite3.connect(index.as_uri()+'?mode=ro',uri=True,timeout=1)) as c:
                for tid,day,n in c.execute("select thread_id,date(created_at_ms/1000,'unixepoch','localtime'),count(*) from thread_items where item_type in ('userMessage','agentMessage') group by 1,2"):
                    if day:history[tid][date.fromisoformat(day)]=n
        except (sqlite3.Error, ValueError):
            # A busy or migrated message index should not hide the token data.
            history.clear()
    def messages(parts,tid):
        if not parts:return history.get(tid)
        counts=Counter()
        for part in parts:
            if part.key not in history:continue
            if part.ordinal is None:
                counts.update(history[part.key])
                continue
            # A superseded tail may contain messages that were retried.
            try:
                with closing(sqlite3.connect(index.as_uri()+'?mode=ro',uri=True,timeout=1)) as h:
                    for day,n in h.execute("select date(created_at_ms/1000,'unixepoch','localtime'),count(*) from thread_items where thread_id=? and rollout_ordinal<? and item_type in ('userMessage','agentMessage') group by 1",(part.key,part.ordinal)):
                        if day:counts[date.fromisoformat(day)]+=n
            except (sqlite3.Error,ValueError):counts.update(history[part.key])
        return counts or history.get(tid)
    inspect=extra is not None and 'accounts' in extra
    links=account_windows() if inspect else None
    ahead={}
    if inspect:extra['audit']['linked']=bool(links)
    for path,cwd,model,arch,src,tokens,tid,created in rows:
        if extra is not None:extra['ids'].append(tid)
        parts=();latest=0;hours={};accounts={}
        try:
            parts=lineage(log_file(path),tid)
            if inspect:
                days,lim,activity,spans,latest,hours,accounts,issues=_ledger(parts,links)
                extra['audit'].update(issues)
                if parts[0].continued:extra['audit']['gaps']+=1
            else:days,lim,activity,spans,latest,hours=_ledger(parts)
            if extra is not None and 'subagent' not in (src or ''):extra['spans'].extend(spans)
            if with_activity:events.extend(activity)
        except (OSError,zstd.ZstdError):
            days,lim={},None
            if inspect:extra['audit']['unreadable']+=1
        days={k:Counter(v) for k,v in days.items()}
        counts=messages(parts,tid)
        if counts:
            for vals in days.values():vals['msg']=0
            for day,n in counts.items():days.setdefault((day,model),Counter())['msg']=n
        if not days:days[(datetime.fromtimestamp(created).date(),model)]=Counter()
        missing=max(tokens or 0,latest)-sum(v['tok'] for v in days.values())
        if missing>0:days.setdefault((None,model),Counter())['missing']=missing
        if inspect:
            extra['audit']['undated']+=max(0,missing)
            if latest>(tokens or 0):ahead[tid]=latest
            elif latest and latest<(tokens or 0):extra['audit']['different']+=1
        if lim and (not limits or lim[0]>limits[0]):limits=lim
        if hours and extra is not None and 'hours' in extra:
            # Index rows only in this snapshot, avoiding duplicate dates, model
            # names, paths or conversation IDs. Missing balances have no slot.
            rows_by_key={key:i for i,key in enumerate(days)}
            extra['hours'].extend([len(records),rows_by_key[d,m],hour,*values]
                                  for (d,m,hour),values in hours.items())
            if inspect:
                extra['accounts'].extend([len(records),rows_by_key[d,m],slot,*values]
                                         for (d,m,slot),values in accounts.items())
        if days:records.append((cwd or '',model,arch,'subagent' in (src or ''),days))
    # The index was read before scanning. During a live turn a newer log
    # entry can already have reached SQLite by the time the scan finishes.
    if ahead:
        try:
            with closing(sqlite3.connect(db.as_uri()+'?mode=ro',uri=True,timeout=.3)) as c:
                for tid,n in c.execute('select id,tokens_used from threads'):
                    if tid in ahead and n==ahead[tid]:del ahead[tid]
        except sqlite3.Error:pass
        if ahead:extra['audit']['different']+=len(ahead)
    return (records,limits,events) if with_activity else (records,limits)

def periods(events,now):
    # Half-open rolling intervals (start, end], counting recorded increments only.
    result={}
    for label,count,step in [('24h',24,3600),('7d',7,86400),('30d',30,86400)]:
        values=[0]*count
        for ts,increment in events:
            age=now-ts
            if 0<=age<count*step and increment>0:
                values[count-1-age//step]+=increment
        result[label]=values
    return result

