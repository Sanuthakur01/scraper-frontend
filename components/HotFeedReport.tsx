'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useApi } from '@/lib/api';
import { formatDateTime, formatTime, istDayOf, periodParams, periodQuery, type Period } from '@/lib/format';
import { courseNames } from '@/lib/hotFeedFilters';
import { breakdown, latest, needsFeedback, pairId, postLink, reportSummary, shared, type Assignment, type FeedReport } from '@/lib/hotFeedReport';
import { ACTIVITY_PERIODS, csvCell, istStamp, REMARKS, remarkName } from '@/lib/performance';
import { ArrowRightIcon, CheckIcon, ChevronLeftIcon, ClockIcon, DownloadIcon, ExternalIcon, FlameIcon, MessageIcon, SendIcon } from './Icons';
import { SectionError } from './PageParts';
import PeriodTabs from './PeriodTabs';
import styles from './HotFeedReport.module.css';

const viewNames = { filtered:'Filtered', nonfiltered:'Non-filtered', all:'Total' };
const sets = ['filtered','nonfiltered'] as const;
type Summary = ReturnType<typeof reportSummary>;
const course = (r:Assignment) => r.courses.map(c=>courseNames[c]).sort().join(' + ') || 'Unclassified';
const groupBy = {
  Staff: (r:Assignment)=>r.staff,
  Course: course,
  Student: (r:Assignment)=>r.student,
  View: (r:Assignment)=>viewNames[r.view],
};
const outcomes = ['Active','With feedback','Pending','CV shared','Done without feedback','Repeated pairs','Removed','All records'] as const;
type Outcome = typeof outcomes[number];
const outcome = (r:Assignment) => {
  const last = latest(r);
  return last ? remarkName(last.status, r.field) : 'Pending';
};
const percent = (n:number) => Number(n.toFixed(1))+'%';
const count = (n:number, singular:string, plural=singular+'s') => n+' '+(n===1?singular:plural);
const empty: Assignment[] = [];

function download(rows:Assignment[], report:FeedReport) {
  const lines = [['Assigned IST','Staff','Student','Contact type','Contact','Company','HR or author','Position','Course','View',
    'Post','Post state','Assignment','Removed IST','Removed by','Latest feedback','Note','Feedback by','Feedback IST','Feedback history']];
  for (const r of rows) {
    const last=latest(r);
    lines.push([istStamp(r.assignedAt),r.staff,r.student,r.field,r.value,r.company,r.hrName,r.position,course(r),viewNames[r.view],
      postLink(r),r.closed?'Done':'Open',r.endedAt?'Removed':'Active',r.endedAt?istStamp(r.endedAt):'',r.endedBy,
      last?outcome(r):r.endedAt?'':'Pending', last?.note||'',last?.by||'',last?istStamp(last.at):'',
      r.history.map(h=>[istStamp(h.at),h.by,remarkName(h.status,r.field),h.note].filter(Boolean).join(' · ')).join('\n')]);
  }
  const csv = lines.map(line=>line.map(v=>csvCell(/^\s*[=+@-]/.test(v)?"'"+v:v)).join(',')).join('\r\n');
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
  a.download='hot-feed-review-'+report.from+'-to-'+report.to+'.csv';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}

function Meter({value}:{value:number}) {
  return <span className={styles.meter} aria-hidden="true"><span style={{width:value+'%'}}/></span>;
}

export default function HotFeedReport({period,compact=false}:{period:Period; compact?:boolean}) {
  const router=useRouter();
  const {data,error,loading,reload}=useApi<FeedReport>('hot-feed/report',periodParams(period),{view:'all'});
  const rows=data?.rows??empty;
  const summary=useMemo(()=>reportSummary(rows),[rows]);
  useEffect(()=>{
    const refresh=()=>{if (!document.hidden) reload?.();};
    const timer=setInterval(refresh,60000);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
  },[reload]);
  const problem=error && <SectionError what="Hot Feed report" error={error} onRetry={reload}/>;
  if (compact) return problem || (
    <Link href={'/review?report=hot-feed&'+periodQuery(period)} className={styles.preview}>
      <span className={styles.brand}><span><FlameIcon size={19}/></span><span>Hot Feed report<small>{period.label} · Both views</small></span></span>
      <span className={styles.previewStats}>
        <span><span>View</span><span>Active</span><span>Feedback</span><span>Pending</span><span>CV shared</span></span>
        {(['all',...sets] as const).map(key=>{
          const row=summary[key];
          return <span key={key}>
            <span>{viewNames[key]}</span><b>{data?row.active.length:'—'}</b><b>{data?row.reviewed:'—'}</b>
            <b className={styles.amber}>{data?row.pending.length:'—'}</b><b className={styles.green}>{data?row.cv:'—'}</b>
          </span>;
        })}
      </span>
      <span className={styles.open}>View report <ArrowRightIcon size={16}/></span>
    </Link>
  );

  return <main className={'page '+styles.report}>
    <div className={styles.line}>
      <Link href={'/review?'+periodQuery(period)} className={styles.open}><ChevronLeftIcon size={15}/> Review board</Link>
      <div className={styles.tools}>
        <small>{loading?'Updating…':data?'Updated '+formatTime(data.updatedAt)+' IST':''}</small>
        <button className="btn btn-sm" disabled={loading} onClick={reload}>Refresh</button>
        <button className="btn btn-sm" disabled={!rows.length} onClick={()=>data && download(rows,data)}><DownloadIcon size={14}/>Full CSV</button>
      </div>
    </div>
    <header className={styles.line}>
      <div><h1>Hot Feed report</h1>
        <div className={styles.tools}>Assigned {period.days===1 && !period.from?'today':period.from?'during '+period.label:'in the '+period.label.toLowerCase()} · IST · Filtered + Non-filtered</div>
      </div>
      <PeriodTabs period={period} periods={ACTIVITY_PERIODS} data="changes" last={istDayOf(new Date().toISOString())}
        onChange={query=>router.replace('/review?report=hot-feed&'+query,{scroll:false})}/>
    </header>
    {problem}
    {!data && !error && <p role="status">Loading Hot Feed assignments…</p>}
    {data && !rows.length && <section className="card"><h2>No assignments in either view</h2><p>Try another date range.</p></section>}
    {data && !!rows.length && <ReportBody data={data} summary={summary}/>}
  </main>;
}

function ReportBody({data,summary}:{data:FeedReport;summary:Summary}) {
  const s=summary.all;
  const [group,setGroup]=useState<keyof typeof groupBy>('Staff');
  const [member,setMember]=useState('');
  const [filter,setFilter]=useState<string>('Active');
  const [search,setSearch]=useState('');
  const [limit,setLimit]=useState(40);
  const list=useRef<HTMLElement>(null);
  const groups=breakdown(s.active,groupBy[group]);
  const feedback=breakdown(s.active.filter(r=>!needsFeedback(r)),outcome);
  const pairs=new Map<string,number>();
  for(const r of s.active) pairs.set(pairId(r),(pairs.get(pairId(r))??0)+1);
  const repeated=(r:Assignment)=>(pairs.get(pairId(r))??0)>1;
  const words=search.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const matches=data.rows.filter(r=>{
    if (member && groupBy[group](r)!==member) return false;
    if (filter==='Removed' ? !r.endedAt : filter!=='All records' && r.endedAt) return false;
    if (filter==='With feedback' && needsFeedback(r)) return false;
    if (filter==='Done without feedback' && !(r.closed && needsFeedback(r))) return false;
    if (filter==='Repeated pairs' && !repeated(r)) return false;
    if (filter==='CV shared' && !shared(r)) return false;
    if ((!outcomes.includes(filter as Outcome) || filter==='Pending') && outcome(r)!==filter) return false;
    const text=[r.student,r.staff,r.position,r.company,r.hrName,r.key,r.value,course(r),...r.history.flatMap(h=>[h.note,h.by])].join(' ').toLowerCase();
    return words.every(w=>text.includes(w));
  });
  function show(next:string,name='') {
    setFilter(next);setMember(name);setSearch('');setLimit(40);
    requestAnimationFrame(()=>list.current?.scrollIntoView({block:'start'}));
  }
  const tiles=[
    {label:'Active assignments',value:(r:Summary['all'])=>r.active.length,hint:s.phones+' phones · '+s.emails+' emails',icon:SendIcon,tone:'var(--accent-text)',action:'Active'},
    {label:'With feedback',value:(r:Summary['all'])=>r.reviewed,hint:s.active.length?percent(s.completion)+' reviewed':'No active assignments',icon:MessageIcon,tone:'var(--series-1)',action:'With feedback'},
    {label:'Pending feedback',value:(r:Summary['all'])=>r.pending.length,hint:s.pendingPhones+' phones · '+(s.pending.length-s.pendingPhones)+' emails',icon:ClockIcon,tone:'var(--warn-text)',action:'Pending'},
    {label:'CV shared',value:(r:Summary['all'])=>r.cv,hint:s.reviewed?percent(s.cv*100/s.reviewed)+' of feedback':'No feedback yet',icon:CheckIcon,tone:'var(--good-text)',action:'CV shared'},
  ];
  return <>
    <section className={styles.summary} aria-label="Hot Feed assignment summary">
      <div className={styles.tiles}>{tiles.map(t=><div key={t.action}>
        <button className={styles.total} onClick={()=>show(t.action)}>
          <span><i style={{color:t.tone}}><t.icon size={16}/></i>{t.label}</span>
          <b style={{color:t.tone}}>{t.value(s)}</b>
          <small>{t.hint}</small>
          {t.action==='With feedback' && <Meter value={s.completion}/>}
        </button>
        {sets.map(key=><button key={key} className={styles.subtotal}
          aria-label={viewNames[key]+' · '+t.label+' · '+t.value(summary[key])}
          onClick={()=>{setGroup('View');show(t.action,viewNames[key]);}}>
          {viewNames[key]}<strong>{t.value(summary[key])}</strong>
        </button>)}
      </div>)}</div>
      <div className={styles.foot}>
        <span><button onClick={()=>show('All records')}>{data.rows.length} assigned</button> · <button onClick={()=>show('Removed')}>{s.removed} removed</button></span>
        <span>{count(s.posts,'post')} · {count(s.contacts,'distinct contact')} · {count(s.students,'student')}</span>
      </div>
    </section>
    {(s.donePending>0 || s.pairs<s.active.length) && <div className={styles.alert}>
      <strong>Check first</strong>
      {!!s.donePending && <button onClick={()=>show('Done without feedback')}>{s.donePending} pending on posts marked Done <ArrowRightIcon size={14}/></button>}
      {s.pairs<s.active.length && <button onClick={()=>show('Repeated pairs')}>{count(s.active.filter(repeated).length,'assignment')} across {count([...pairs.values()].filter(n=>n>1).length,'repeated student–contact pair')} <ArrowRightIcon size={14}/></button>}
    </div>}
    <div className={styles.split}>
      <section className={styles.panel}>
        <div className={styles.line}><h2>Assignments</h2>
          <div className="segmented" aria-label="Group assignments" role="group">
            {(Object.keys(groupBy) as (keyof typeof groupBy)[]).map(k=><button key={k} aria-pressed={group===k}
              onClick={()=>{setGroup(k);setMember('');setFilter('Active');setSearch('');setLimit(40);}}>{k}</button>)}
          </div>
        </div>
        <div className={styles.scroll}><table className={styles.table}>
          <thead><tr><th>{group==='Staff'?'Assigned by':group}</th><th>Assigned</th><th>Feedback</th><th>Pending</th><th>CV shared</th></tr></thead>
          <tbody>{groups.map(g=><tr key={g.name}>
            <td><button onClick={()=>show('Active',g.name)}>{g.name}</button><small>{g.phones} phones · {g.emails} emails</small></td>
            <td data-label="Assigned"><button onClick={()=>show('Active',g.name)}>{g.active.length}</button></td>
            <td data-label="Feedback"><button onClick={()=>show('With feedback',g.name)}>{g.reviewed} <small>{percent(g.completion)}</small></button><Meter value={g.completion}/></td>
            <td data-label="Pending"><button className={g.pending.length?styles.amber:''} onClick={()=>show('Pending',g.name)}>{g.pending.length}</button></td>
            <td data-label="CV shared"><button className={g.cv?styles.green:''} onClick={()=>show('CV shared',g.name)}>{g.cv}</button></td>
          </tr>)}</tbody>
        </table></div>
        {!groups.length && <p>No active assignments.</p>}
      </section>
      <section className={styles.panel}>
        <div className={styles.line}><h2>Latest feedback</h2><small>{count(s.reviewed,'result')}</small></div>
        {feedback.map(g=><button className={styles.bar} key={g.name} onClick={()=>show(g.name)}
          data-tone={REMARKS.find(r=>r.id===latest(g.active[0])?.status)?.tone}>
          <span>{g.name}</span><b>{g.active.length}</b><small>{percent(100*g.active.length/s.reviewed)}</small>
          <Meter value={100*g.active.length/s.reviewed}/>
        </button>)}
        {!feedback.length && <p>No feedback recorded yet.</p>}
        <small>Each active assignment counts once, using its most recent remark.</small>
      </section>
    </div>
    <section className={styles.panel+' '+styles.detail} ref={list} aria-label="Assignment details">
      <div className={styles.line}>
        <h2>Assignment details · {matches.length}</h2>
        <button disabled={!matches.length} className="btn btn-sm" onClick={()=>download(matches,data)}><DownloadIcon size={14}/>Export results</button>
      </div>
      <div className={styles.tools}>
        <input className="input" type="search" placeholder="Student, staff, contact or remark" aria-label="Search assignment details" value={search} onChange={e=>{setSearch(e.target.value);setLimit(40);}}/>
        <select aria-label="Assignment status" className="select" value={filter} onChange={e=>{setFilter(e.target.value);setLimit(40);}}>
          {[...new Set([...outcomes,...feedback.map(g=>g.name),filter])].map(label=><option key={label}>{label}</option>)}
        </select>
        {member && <button className="btn btn-sm" onClick={()=>setMember('')}>{member} ×</button>}
        {(filter!=='Active'||member||search) && <button className={styles.open} onClick={()=>show('Active')}>Clear filters</button>}
      </div>
      <div className={styles.scroll}><table className={styles.table}>
        <thead><tr><th>Student / assigned by</th><th>Contact</th><th>Position / company</th><th>Feedback</th></tr></thead>
        <tbody>{matches.slice(0,limit).map(r=><Detail key={r.id} row={r} repeat={!r.endedAt && repeated(r)}/>)}</tbody>
      </table></div>
      {!matches.length && <p>No assignments match these filters.</p>}
      {matches.length>limit && <button className="btn" onClick={()=>setLimit(limit+40)}>Show more · {matches.length-limit} remaining</button>}
    </section>
  </>;
}

function Detail({row:r,repeat}:{row:Assignment;repeat:boolean}) {
  const last=latest(r);
  return <tr>
    <td><strong>{r.student}</strong><small>{r.staff} · {formatDateTime(r.assignedAt)}</small>{repeat && <small className={styles.amber}>Repeated student and contact</small>}</td>
    <td>{r.value}<small>{r.hrName}</small></td>
    <td><a target="_blank" rel="noopener noreferrer" href={postLink(r)}>{r.position || 'LinkedIn post'} <ExternalIcon size={12}/></a>
      <small>{[r.company,course(r),viewNames[r.view]].filter(Boolean).join(' · ')}</small></td>
    <td>
      {r.endedAt && <small>Removed by {r.endedBy} · {formatDateTime(r.endedAt)}</small>}
      {last ? <><strong className={shared(r)?styles.green:''}>{outcome(r)}</strong>{last.note && <div>{last.note}</div>}
        <small>{last.by} · {formatDateTime(last.at)}</small></> : !r.endedAt && <strong className={styles.amber}>{r.closed?'Pending on Done post':'Pending'}</strong>}
      {r.history.length>1 && <details><summary>Earlier remarks ({r.history.length-1})</summary>
        {r.history.slice(0,-1).map((h,i)=><p key={i}>{remarkName(h.status,r.field)} {h.note}<small>{h.by} · {formatDateTime(h.at)}</small></p>)}
      </details>}
    </td>
  </tr>;
}
