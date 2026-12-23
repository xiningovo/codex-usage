"""Read the active lineage of a local Codex conversation, oldest segment first."""
from pathlib import Path
from functools import lru_cache
from typing import NamedTuple
import json
import re

FIELDS=('total_tokens','input_tokens','cached_input_tokens','output_tokens')

class Part(NamedTuple):
    path: Path
    size: int
    modified: int
    key: str
    stop: int | None
    ordinal: int | None
    continued: bool

@lru_cache(512)
def header(path,size,modified):
    # Do not retain the header, which can include local instructions.
    from metrics import rows_from
    with rows_from(path) as rows:
        line=rows.readline(4*1024*1024)
    try:
        if b'"session_meta"' not in line[:256]:return None,None,None
        row=json.loads(line)
        if row['type']!='session_meta':return None,None,None
        meta=row['payload']
        base=meta.get('history_base')
        link=None
        if isinstance(base,dict):
            link=(base.get('thread_id'),base.get('end_byte_offset'),base.get('end_ordinal_exclusive'))
        return meta.get('session_id') or meta.get('id'),meta.get('id'),link
    except (ValueError,TypeError,KeyError,AttributeError):return None,None,None

def identity(path,root):
    stem=path.name.removesuffix('.zst').removesuffix('.jsonl')
    if root and '-'+root+'_' in stem:
        return stem.rsplit('_',1)[-1]
    return root

def lineage(file,tid=None):
    # A filename contains the stable session ID and, after a continuation,
    # the distinct segment ID. Only follow explicit links inside this session.
    from metrics import home,valid_log,zstd
    st=file.stat()
    root,_,link=header(file,st.st_size,st.st_mtime_ns)
    if not isinstance(root,str) or not re.fullmatch(r'[a-zA-Z0-9-]{1,100}',root):root=None
    key=identity(file,root) if root and (tid is None or tid==root) else tid
    parts=[Part(file,st.st_size,st.st_mtime_ns,key,None,None,bool(link))]
    if not link or not root or (tid and root!=tid):return tuple(parts)
    found={}
    for folder in (home/'sessions',home/'archived_sessions'):
        for p in folder.rglob('rollout-*'+root+'*.jsonl*'):
            if not (p.name.endswith('.jsonl') or p.name.endswith('.jsonl.zst')):continue
            stem=p.name.removesuffix('.zst').removesuffix('.jsonl')
            if not stem.endswith('-'+root) and '-'+root+'_' not in stem:continue
            found.setdefault(identity(p,root),[]).append(p)
    seen={key}
    while link:
        target,offset,ordinal=link
        if not isinstance(target,str) or target in seen:break
        if type(offset) is not int or offset<=0:break
        if ordinal is not None and (type(ordinal) is not int or ordinal<0):break
        for p in sorted(found.get(target,()),key=lambda p:p.suffix=='.zst'):
            try:
                if not valid_log(str(p)):continue
                st=p.stat()
                if p.suffix!='.zst' and st.st_size<offset:continue
                owner,_,parent=header(p,st.st_size,st.st_mtime_ns)
                if owner!=root:continue
            except (OSError,zstd.ZstdError):continue
            parts.append(Part(p,st.st_size,st.st_mtime_ns,target,offset,ordinal,bool(parent)))
            seen.add(target)
            link=parent
            break
        else:break
    return tuple(reversed(parts))

def inherited(info):
    # If the previous file is unavailable, only the last measured increment
    # can be dated safely. Leave the remainder in the undated lifetime total.
    a=info.get('total_token_usage') or {}
    step=info.get('last_token_usage') or {}
    def prior(k):
        total=a.get(k) or 0
        v=step.get(k)
        return total-v if isinstance(v,int) and 0<=v<=total else total
    return [prior(k) for k in FIELDS]

def _read(part):
    from metrics import rows_from,_MARKS
    wanted=(*_MARKS,b'"turn_context"',b'"user_message"',b'"agent_message"',b'"compacted"',b'"context_compacted"')
    with rows_from(part.path) as rows:
        pos=0
        for line in rows:
            pos+=len(line)
            if part.stop is not None and pos>part.stop:break
            if not any(key in line[:256] for key in wanted):continue
            try:
                row=json.loads(line)
                if part.ordinal is not None and row.get('ordinal',-1)>=part.ordinal:break
                p=row['payload']
                if row['type']=='event_msg':
                    kind=p.get('type')
                    if kind=='token_count':
                        item=dict(type=kind,info=p.get('info'),rate_limits=p.get('rate_limits'))
                    else:
                        item=dict(type=kind)
                elif row['type']=='turn_context':item=dict(model=p.get('model'))
                elif row['type']=='compacted':item={}
                else:continue
                yield dict(type=row['type'],timestamp=row.get('timestamp'),payload=item)
            except (ValueError,KeyError,TypeError,AttributeError):
                # A writer may still be appending the final line. Only report
                # a broken, terminated counter and never retain its contents.
                if line.endswith(b'\n') and b'"token_count"' in line[:256]:
                    yield dict(type='invalid_count',payload={})

@lru_cache(24)
def _prefix(part):
    # Keep only numeric events, model labels and lifecycle markers. A growing
    # live file must not cause large, immutable parent logs to be parsed again.
    return tuple(_read(part))

def events(parts):
    for part in parts:
        yield from (_prefix(part) if part.stop is not None else _read(part))
