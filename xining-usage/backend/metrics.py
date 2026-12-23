"""Read numeric Codex usage from local SQLite indexes and plain or compressed log files."""
from pathlib import Path
from collections import Counter, defaultdict
from functools import lru_cache
from bisect import bisect_right
from contextlib import closing, contextmanager
from datetime import datetime,date
import os, sqlite3, json, io, hashlib, time, tempfile, re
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

def account_windows(binding=None):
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
        if binding is not None:binding.append(marker)
        return tuple(sorted(samples))
    except (KeyError,OSError,sqlite3.Error,ValueError,TypeError):
        return ()


@lru_cache(16)
def _window_index(links):
    result=defaultdict(set)
    for slot,reset in links:
        for second in range(reset-2,reset+3):result[second].add(slot)
    return result


def _reset(rate,when,minutes):
    if not isinstance(rate,dict) or rate.get('limit_id')!='codex':return 0
    values=[v for k in ('primary','secondary') if isinstance(v:=rate.get(k),dict)
            and v.get('window_minutes')==minutes]
    if len(values)!=1:return 0
    t=values[0].get('resets_at')
    used=values[0].get('used_percent')
    if (type(t) is not int or not 0<t-when<=minutes*60+2 or type(used) not in (int,float)
            or not 0<=used<=100):return 0
    return t

def _direct_slot(t,links):
    slots=_window_index(links).get(t,()) if t else ()
    return next(iter(slots)) if len(slots)==1 else 0

def account_slot(rate,when,links):
    return _direct_slot(_reset(rate,when,10080),links)

# CC Switch records successful provider changes, not the actual account of a
# request already in flight. Use a switch only to corroborate a weekly window.
_SWITCH=re.compile(r'\[(\d{4}-\d\d-\d\d)\]\[(\d\d:\d\d:\d\d)\]\[INFO\]'
                   r'\[cc_switch_lib::services::provider\] \[SWITCH\] codex 切到 (.+?) 完成')

def _cc_providers(root,marker):
    # Match the exact four route bindings and order used by the quota snapshots.
    # No OAuth files, settings_config, request payloads or account names.
    state=root/'live-state.json'
    if state.stat().st_size>1048576:return {}
    stack=json.loads(state.read_bytes())['apps']['claude']['stack']
    with closing(sqlite3.connect((root/'cc-switch.db').as_uri()+'?mode=ro',uri=True,timeout=.25)) as db:
        db.execute('BEGIN')
        port,=db.execute("SELECT listen_port FROM proxy_config WHERE app_type='claude'").fetchone()
        bindings=db.execute("""
            SELECT app_type,id,json_extract(meta,'$.authBinding.accountId') FROM providers
            WHERE ((app_type='claude' AND name GLOB 'Dragon Warm [1234]' AND category='third_party')
             OR (app_type='codex' AND category='official'))
             AND json_extract(meta,'$.authBinding.source')='managed_account'
             AND json_extract(meta,'$.authBinding.authProvider')='codex_oauth'
            ORDER BY name""").fetchall()
    rows=[(pid,a) for app,pid,a in bindings if app=='claude']
    slots={a:i for i,(_,a) in enumerate(rows,1)}
    official={pid:a for app,pid,a in bindings if app=='codex'}
    if (len(rows)!=4 or len(slots)!=4 or len(official)!=4 or not all(slots) or
        set(official.values())!=set(slots) or set(stack['members'])!={p for p,_ in rows}):return {}
    keys={v:k for k,v in stack['keys'].items()}
    models=['ccs-claude-'+keys[p]+'--gpt-6-luna' for p,_ in rows]
    pin=hashlib.sha256(json.dumps([rows,models,port],sort_keys=True).encode()).hexdigest()
    if marker!=pin.encode():return {}
    return {pid:slots[a] for pid,a in official.items()}

def _cc_switches(root,marker):
    """Keep only local timestamps and anonymous slot numbers. Zero closes a span."""
    try:
        providers=_cc_providers(root,marker)
        if not providers:return ()
        changes={}
        with (root/'logs/cc-switch.log').open('rb') as log:
            if log.seek(0,2)>8*1024*1024:
                log.seek(-8*1024*1024,2)
                log.readline()
            else:log.seek(0)
            for line in log:
                if b'[SWITCH] codex ' not in line:continue
                match=_SWITCH.fullmatch(line.decode('utf8','replace').rstrip())
                if not match:continue
                ts=int(datetime.fromisoformat(match[1]+'T'+match[2]).timestamp())
                slot=providers.get(match[3],0)
                changes[ts]=slot if changes.get(ts,slot)==slot else 0
        # A login observed without a completed provider change is a boundary
        # only. Never use the fingerprint, infer the new account or extend a span.
        login=root/'codex-login-history.json'
        if login.is_file():
            if login.stat().st_size>262144:return ()
            for entry in json.loads(login.read_bytes()):
                ms=entry['sinceMs']
                if type(ms) is not int or ms<=0:return ()
                at=ms//1000
                if not any(t in changes for t in range(at-2,at+3)):changes[at]=0
        return tuple(sorted(changes.items())) if any(changes.values()) else ()
    except (OSError,ValueError,TypeError,KeyError,IndexError,AttributeError,OverflowError,sqlite3.Error):
        return ()

def _infer_weeks(samples,links,switches):
    """Learn only repeated reset boundaries. Never infer a slot from time alone."""
    if not switches or not links:return {}
    windows=_window_index(links)
    controls=defaultdict(set)
    spans=defaultdict(dict)
    seen=defaultdict(set)
    conflicts=set()
    for t,start,week,hour in samples:
        i=bisect_right(switches,(t,5))-1
        if i<0:continue
        at,slot=switches[i]
        if (not slot or start<at+5 or t-at<60 or t-at>43200 or
                i+1<len(switches) and switches[i+1][0]-t<=10):continue
        if week in windows:
            if windows[week]=={slot}:controls[slot].add(t)
            elif t-at<=1800:conflicts.add(slot)
            continue
        if t-at>1800:continue
        seen[week].add(slot)
        spans[week,slot,at][t]=hour
    # Direct observations must independently confirm the live slot mapping.
    # Votes are independent switch sessions, never individual token counts.
    votes=defaultdict(list)
    for (week,slot,at),points in spans.items():
        if (slot in conflicts or len(controls[slot])<5 or len(points)<5 or
                max(points)-min(points)<30):continue
        votes[week,slot].append((at,sorted(points.values())[len(points)//2]))
    inferred=defaultdict(set)
    for (week,slot),sessions in votes.items():
        # The first five-hour window must actually have ended by the later
        # switch. Small shifts in a reset clock cannot supply a second vote.
        if len(sessions)<2 or min(h for _,h in sessions)+2>=max(at for at,_ in sessions):continue
        # Reject ambiguous evidence, including nearby reset times within the
        # clock tolerance. A direct observation is never overwritten.
        if any((seen.get(w,set())|windows.get(w,set()))-{slot} for w in range(week-4,week+5)):continue
        for w in range(week-2,week+3):
            if w not in windows:inferred[w].add(slot)
    return {w:next(iter(matches)) for w,matches in inferred.items() if len(matches)==1}

def _reconcile(extra,samples,links,marker):
    switches=_cc_switches(Path.home()/'.cc-switch',marker) if marker and links else ()
    weeks=_infer_weeks(samples,links,switches)
    recovered=unresolved=0
    for row in extra['accounts']:
        week=row.pop()
        indirect=0 if row[2] else weeks.get(week,0)
        if indirect:
            row[2]=indirect
            recovered+=row[3]
        elif not row[2] and week:
            unresolved+=row[3]
        row.append(int(bool(indirect)))
    extra['audit']['ccMatched']=recovered
    extra['audit']['ccUnresolved']=unresolved
    extra['audit']['ccAvailable']=bool(switches)


@lru_cache(180)
def _ledger(parts,links=None):
    days=defaultdict(Counter);last=[0]*4;model=None;limits=None;activity=[];spans=[];start=None
    hours={};accounts={};issues=Counter();samples=[]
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
                    t=int(moment.timestamp())
                    week=_reset(rate,t,10080) if exact and links else 0
                    slot=_direct_slot(week,links)
                    hour=_reset(rate,t,300) if week else 0
                    if week and hour and start and start<=t+1:
                        samples.append((t,int(start),week,hour))
                    named=accounts.setdefault((d,model,slot,week if hour and not slot else 0),[0]*6)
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
    return result if links is None else (*result,accounts,issues,samples)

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
    binding=[];samples=[]
    links=account_windows(binding) if inspect else None
    ahead={}
    if inspect:extra['audit']['linked']=bool(links)
    for path,cwd,model,arch,src,tokens,tid,created in rows:
        if extra is not None:extra['ids'].append(tid)
        parts=();latest=0;hours={};accounts={}
        try:
            parts=lineage(log_file(path),tid)
            if inspect:
                days,lim,activity,spans,latest,hours,accounts,issues,proof=_ledger(parts,links)
                samples.extend(proof)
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
                extra['accounts'].extend([len(records),rows_by_key[d,m],slot,*values,week]
                                         for (d,m,slot,week),values in accounts.items())
        if days:records.append((cwd or '',model,arch,'subagent' in (src or ''),days))
    if inspect:_reconcile(extra,samples,links,binding[0] if binding else None)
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

