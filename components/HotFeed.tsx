'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useApi } from '@/lib/api';
import { useDataView } from '@/lib/dataView';
import { experienceBands, experienceRangeText, formatExperience, LEFT_OUT_LABELS } from '@/lib/format';
import { contactBlock, courseNames, filterPosts, inView, matchesCourse, selectedContacts } from '@/lib/hotFeedFilters';
import { copyText } from './JobDetailsModal';
import { followUpBody, remarkWords } from '@/lib/performance';
import { useHotFeed, type FeedContact, type FeedPost } from '@/lib/useHotFeed';
import type { SaveState } from '@/lib/useFollowUps';
import { FollowUps, RemarkLog } from './FollowUpControls';
import { CheckIcon, CloseIcon, CopyIcon, DownloadIcon, ExternalIcon, MailIcon, PhoneIcon, SearchIcon, UsersIcon } from './Icons';
import './HotFeed.css';

const date = new Intl.DateTimeFormat('en-IN', { timeZone:'Asia/Kolkata', day:'numeric', month:'short', year:'numeric' });
const time = new Intl.DateTimeFormat('en-IN', { timeZone:'Asia/Kolkata', hour:'numeric', minute:'2-digit', second:'2-digit' });
const stamp = (at:string) => date.format(new Date(at)) + ', ' + time.format(new Date(at)) + ' IST';
const assigned = (p:FeedPost) => p.contacts.some(c => c.outcomes.length);
const hasPending = (p:FeedPost) => p.contacts.some(c => c.outcomes.some(o => !o.status));
const filters = {
  'All posts': (_:FeedPost) => true,
  Hottest: (p:FeedPost) => p.hottest,
  'Email only': (p:FeedPost) => !!p.contacts.length && p.contacts.every(c=>c.field==='email'),
  'Apollo phones': (p:FeedPost) => p.contacts.some(c=>c.source==='Apollo'),
  'To assign': (p:FeedPost) => !p.closed && p.contacts.some(c => !c.outcomes.length),
  'Awaiting feedback': (p:FeedPost) => !p.closed && hasPending(p),
  'Needs review': (p:FeedPost) => !p.closed && p.review,
  'No contact': (p:FeedPost) => !p.contacts.length,
  Done: (p:FeedPost) => p.closed,
};
const contactId = (c:FeedContact) => c.field + ':' + c.key;
const reasons = { ...LEFT_OUT_LABELS, 'no-course':'Course unclear', 'india-unconfirmed':'India location unconfirmed' };
const courseLabel = (p:FeedPost) => p.courses.map(id=>courseNames[id]).join(' · ') || 'Unclassified';
function download(posts:FeedPost[]) {
  const rows = [['Published (IST)','Position','Course','City','Experience','View','Reason','Post','Author','Profile','Phones in post','Emails in post','Apollo phones and source emails','Status','Assignments and feedback','Notes']];
  for (const p of posts) {
    rows.push([stamp(p.postedAt),p.position,courseLabel(p),p.cities.join(', '),formatExperience(p),
      p.leftOutBy?'Non-filtered':'Filtered',p.leftOutBy?reasons[p.leftOutBy]:'',p.url,p.author,p.profile,
      p.contacts.filter(c=>c.field==='phone' && c.source==='LinkedIn').map(c=>c.value).join(', '),
      p.contacts.filter(c=>c.field==='email').map(c=>c.value).join(', '),
      p.contacts.filter(c=>c.source==='Apollo').map(c=>c.value+' via '+c.email).join(', '),
      p.closed?'Done':p.review?'Needs review':assigned(p)?'Assigned':'Open',
      p.contacts.flatMap(c=>c.outcomes.map(o=>c.value+' → '+o.student+' '+(o.history??[]).map(r=>remarkWords(r,c.field)).join(', '))).join('\n'),
      p.notes.map(n=>(n.by.name||n.by.email)+' · '+n.text).join('\n')]);
  }
  const csv = rows.map(row=>row.map(s=>'"'+(/^[\s]*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"').join(',')).join('\r\n');
  const a = document.createElement('a');
  a.href=URL.createObjectURL(new Blob(['\uFEFF',csv],{type:'text/csv;charset=utf-8'}));
  a.download='linkedin-hot-feed.csv';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}

type Lookup = (contact:FeedContact)=>Promise<void>;

function ApolloButton({contact,lookup}:{contact:FeedContact;lookup:Lookup}) {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const state=contact.lookup;
  if (busy || state==='pending') return <small className="hf-origin" role="status">Searching Apollo…</small>;
  if (state==='missing') return <small role="status">Apollo found no verified number</small>;
  const offline=state==='offline';
  const label=state==='failed'?'Retry Apollo lookup':'Add contact from Apollo';
  return <>
    <button className="btn btn-sm hf-apollo" type="button" disabled={offline}
      aria-label={label+' for '+contact.value}
      title={offline?'Ask an admin to connect Apollo':'Look up '+contact.value+' · May use Apollo credits'}
      onClick={async()=>{
        setBusy(true);setError('');
        try { await lookup(contact); }
        catch(e){ setError((e as Error).message); }
        finally { setBusy(false); }
      }}><PhoneIcon size={13}/>{label}</button>
    {offline && <small>Apollo setup required</small>}
    {error ? <small role="alert">{error}</small> : state==='failed' && <small role="alert">Apollo lookup failed</small>}
  </>;
}

function ContactLink({contact:c,lookup}:{contact:FeedContact;lookup:Lookup}) {
  const [copied,setCopied] = useState('');
  return <div className="hf-contact">
    <div><a href={c.field==='phone'?'tel:'+c.value.replace(/[^+\d]/g,''):'mailto:'+c.value}>
      {c.field==='phone'?<PhoneIcon size={13}/>:<MailIcon size={13}/>}{c.value}
    </a>
    <button type="button" className="hf-copy" title={'Copy '+c.value} aria-label={'Copy '+c.value} onClick={async event=>{
      setCopied(await copyText(c.value,event.currentTarget) ? 'Copied' : 'Select to copy');
      setTimeout(()=>setCopied(''),1800);
    }}>{copied||<CopyIcon size={13}/>}</button></div>
    {c.source==='Apollo' && <small className="hf-origin">Apollo · via {c.email}</small>}
    {c.field==='email' && c.lookup && <ApolloButton contact={c} lookup={lookup}/>}
  </div>;
}

type Change = ReturnType<typeof useHotFeed>['change'];
function WorkPanel({post:p,change,lookup}:{post:FeedPost;change:Change;lookup:Lookup}) {
  const [note,setNote]=useState('');
  const [title,setTitle]=useState(p.position);
  const [editing,setEditing]=useState(false);
  const [save,setSave]=useState<SaveState>();
  const [target,setTarget]=useState('');
  const saving=useRef(false);
  const [retry,setRetry]=useState<Record<string,unknown>>();
  async function submit(body:Record<string,unknown>,id='') {
    if(saving.current) return;
    saving.current=true;
    setSave({state:'saving'}); setTarget(id); setRetry(undefined);
    try {
      await change(p,body);
      if(body.action==='note') setNote('');
      if(body.action==='title') setEditing(false);
      setSave({state:'saved'});
    } catch (e) {
      setSave({state:'error',message:(e as Error).message});
      if(body.action==='outcome') setRetry(body);
    } finally { saving.current=false; }
  }
  return <div className="hf-panel">
    <div>
      <div className="hf-line"><strong>Original post</strong>
        <button className="btn btn-sm" onClick={()=>{setTitle(p.position);setEditing(!editing);}}>{editing?'Cancel':p.review?'Confirm position':'Edit position'}</button>
      </div>
      {editing && <form className="hf-form" onSubmit={e=>{e.preventDefault(); void submit({action:'title',title});}}>
        <input className="input" aria-label="Position" value={title} maxLength={180} onChange={e=>setTitle(e.target.value)} required/>
        <button className="btn btn-sm" disabled={save?.state==='saving'}>Confirm hiring</button>
      </form>}
      <div className="hf-text" tabIndex={0}>{p.text}</div>
    </div>
    <div>
      <div className="hf-line"><strong>Assignments & remarks</strong>
        <button className="btn btn-sm" disabled={save?.state==='saving'} onClick={()=>submit({action:p.closed?'reopen':'close'})}><CheckIcon size={14}/>{p.closed?'Reopen':'Mark done'}</button>
      </div>
      {save && <p className="hf-status" role={save.state==='error'?'alert':'status'}>{save.message || (save.state==='saved'?'Saved':'Saving…')}
        {retry && <button className="btn btn-sm" onClick={()=>submit(retry,target)}>Retry</button>}</p>}
      {!p.contacts.length && <p className="muted">No phone or email found. Check the original post or leave a note for the team.</p>}
      {p.contacts.map(c=><fieldset className="hf-assign" key={contactId(c)} disabled={save?.state==='saving'}>
        <ContactLink contact={c} lookup={lookup}/>
        <FollowUps row={c} listId="hf-students" save={target===contactId(c)?save:undefined}
          onChange={op=>void submit({action:'outcome',field:c.field,value:c.value,...followUpBody(op)},contactId(c))}/>
        {c.outcomes.map(o=><small key={o.student}>{o.student} · Assigned by {o.assignedBy.name||o.assignedBy.email} · {stamp(o.assignedAt)}</small>)}
      </fieldset>)}
      {p.archived.length>0 && <details><summary>Previous assignments ({p.archived.length})</summary>
        {p.archived.map((a,i)=><div key={i}>{a.student} · {a.key} · Removed by {a.endedBy.name||a.endedBy.email} · {stamp(a.endedAt)}
          <RemarkLog field={a.field} history={a.history} label={a.student}/></div>)}
      </details>}
      <form className="hf-form" onSubmit={e=>{e.preventDefault(); void submit({action:'note',text:note});}}>
        <input className="input" placeholder="Leave a note for the team…" aria-label="Team note" maxLength={1000} value={note} onChange={e=>setNote(e.target.value)}/>
        <button className="btn btn-sm" disabled={!note.trim()||save?.state==='saving'}>Add note</button>
      </form>
      {p.notes.slice().reverse().map((n,i)=><div className="hf-note" key={i}>{n.text}<small>{n.by.name||n.by.email} · {stamp(n.at)}</small></div>)}
    </div>
  </div>;
}

function SelectionBar({shown, checked, onChange, text, count}:{
  shown:FeedPost[]; checked:Set<string>; onChange:(ids:Set<string>)=>void; text:string; count:number;
}) {
  const [status,setStatus]=useState<'copied'|'blocked'>();
  const checkAll=useRef<HTMLInputElement>(null);
  const available=shown.filter(p=>contactBlock(p));
  const checkedHere=available.filter(p=>checked.has(p.id)).length;
  const all=available.length>0 && checkedHere===available.length;
  useEffect(()=>{
    if (checkAll.current) checkAll.current.indeterminate=checkedHere>0 && !all;
  },[checkedHere,all]);
  useEffect(()=>{setStatus(undefined);},[text]);
  useEffect(()=>{
    if(status!=='copied') return;
    const timer=setTimeout(()=>setStatus(undefined),2200);
    return ()=>clearTimeout(timer);
  },[status]);
  return <div className={'hf-line hf-selection'+(count?' active':'')}>
    <label className="hf-tools">
      <input type="checkbox" ref={checkAll} checked={all} disabled={!available.length}
        onChange={()=>{
          const next=new Set(checked);
          for(const p of available) { if(all) next.delete(p.id); else next.add(p.id); }
          onChange(next);
        }}/>
      Select shown ({available.length})
    </label>
    <div className="hf-tools">
      {count>0 && <button className="btn btn-sm" onClick={()=>onChange(new Set())}>Clear selection</button>}
      <button className="btn btn-sm btn-primary" disabled={!text} onClick={async e=>{
        const ok=await copyText(text,e.currentTarget).catch(()=>false);
        setStatus(ok?'copied':'blocked');
      }}>
        {status==='copied'?<CheckIcon size={15}/>:<CopyIcon size={15}/>}
        <span role="status">{status==='copied'?'Copied':'Copy selected'}{count?' ('+count+')':''}</span>
      </button>
    </div>
    {status==='blocked' && <label className="hf-manual">Clipboard blocked. Select the text below to copy it manually.
      <textarea readOnly value={text} onFocus={e=>e.target.select()}/>
    </label>}
  </div>;
}

type Filter = keyof typeof filters;
export default function HotFeed() {
  const { view, ready } = useDataView();
  const [previousView,setPreviousView] = useState(view);
  const [course,setCourse] = useState('');
  const [city,setCity] = useState('');
  const [exp,setExp] = useState('');
  const [selected,setSelected] = useState<string|null>(null);
  const [checked,setChecked] = useState<Set<string>>(()=>new Set());
  const [filter,setFilter] = useState<Filter>('All posts');
  const [search,setSearch] = useState('');
  const [limit,setLimit] = useState(40);
  const [hours,setHours] = useState(0);
  const [now,setNow] = useState(Date.now);
  useEffect(()=>{
    const timer=setInterval(()=>setNow(Date.now()),30000);
    return ()=>clearInterval(timer);
  },[]);
  const {data,people,live,error,reload,change,lookup} = useHotFeed(selected);
  const students = useApi<string[]>('hot-feed/student-suggestions');
  const restartList = () => { setLimit(40); setSelected(null); setChecked(new Set()); };
  const scoped = useMemo(()=>ready ? (data?.posts??[]).filter(p=>inView(p,view)) : [],[data,view,ready]);
  const cities = useMemo(()=>[...new Set(scoped.flatMap(p=>p.cities))].sort(),[scoped]);
  const bands = data ? experienceBands(data.experience,view) : [];
  if (view==='filtered') bands.push({id:'unknown',label:'Not stated'});
  if (previousView!==view) {
    setPreviousView(view);
    restartList();
    if (!bands.some(b=>b.id===exp)) setExp('');
    if (!cities.includes(city)) setCity('');
    if (view==='filtered' && course==='unclassified') setCourse('');
  }
  const results = useMemo(()=>filterPosts(scoped,{course,city,exp,hours,now,search}),
    [scoped,course,city,exp,hours,now,search]);
  const matched=results.filter(filters[filter]);
  // Keep the open editor mounted if a save moves this post out of its filter.
  const shown=matched.slice(0,limit);
  const visible=[...shown];
  const current=data?.posts.find(p=>p.id===selected);
  const outside=Boolean(current && !visible.includes(current));
  if(current && outside) visible.unshift(current);
  const reset=()=>{setFilter('All posts');setSearch('');setHours(0);setCourse('');setExp('');setCity('');restartList();};
  return <main className="page hf">
    <div className="hf-line hf-top">
      <div><div className="hf-eyebrow">LINKEDIN POSTS · NEWEST FIRST</div><h1>Hot Feed</h1></div>
      <div className="hf-tools"><span className={'hf-live '+(live?'online':'')}>{live?'Live':'Reconnecting'}</span>
        <button className="btn" disabled={!matched.length} onClick={()=>download(matched)}><DownloadIcon size={16}/>Download CSV</button>
      </div>
    </div>
    <p className="muted">{data && <>Filtered posts show an India location. Minimum experience can be {experienceRangeText(data.experience)} years or unstated. </>}Hottest means the post includes a phone number.</p>
    {error && <p role="alert">{error} <button className="btn btn-sm" onClick={reload}>Retry</button></p>}
    {data && <datalist id="hf-students">{students.data?.map(s=><option key={s} value={s}/>)}</datalist>}
    <section className="hf-board" aria-label="LinkedIn hiring posts">
      <div className="hf-bar">
        <div className="hf-tools hf-filters">
          <label className="hf-search"><SearchIcon size={16}/><input type="search" placeholder="Search role, author, phone or student" aria-label="Search posts" value={search} onChange={e=>{setSearch(e.target.value);restartList();}}/></label>
          <select className="hf-range" aria-label="Course" value={course} onChange={e=>{setCourse(e.target.value);restartList();}}>
            <option value="">All courses ({scoped.length})</option>
            {Object.entries(courseNames).map(([id,name])=><option key={id} value={id}>{name} ({scoped.filter(p=>matchesCourse(p,id)).length})</option>)}
            <option value="sre">SRE only ({scoped.filter(p=>p.isSre).length})</option>
            {view!=='filtered' && <option value="unclassified">Unclassified ({scoped.filter(p=>!p.courses.length).length})</option>}
          </select>
          <select className="hf-range" aria-label="City" value={city} onChange={e=>{setCity(e.target.value);restartList();}}>
            <option value="">All cities</option>
            {cities.map(c=><option key={c}>{c}</option>)}
          </select>
          <select className="hf-range" aria-label="Experience" value={exp} onChange={e=>{setExp(e.target.value);restartList();}}>
            <option value="">Any experience</option>
            {bands.map(b=><option key={b.id} value={b.id}>{b.id==='5+'?'More than 5 yrs':b.label}</option>)}
          </select>
          <select className="hf-range" aria-label="Published within" value={hours} onChange={e=>{setHours(Number(e.target.value));setNow(Date.now());restartList();}}>
            <option value={0}>All dates</option><option value={1}>Last hour</option><option value={24}>Last 24 hours</option><option value={168}>Last 7 days</option>
          </select>
          {(course||city||exp||hours>0||search||filter!=='All posts') && <button type="button" className="btn btn-sm" onClick={reset}>Clear filters</button>}
        </div>
        {data && <small role="status">{matched.length} of {scoped.length} posts in {view==='all'?'All':view==='filtered'?'Filtered':'Non-filtered'} · {data.apollo?'Phone lookups may use Apollo credits':'Apollo is not connected'}</small>}
        <div className="hf-tools">{(Object.keys(filters) as Filter[]).map(f=>
          <button key={f} className="hf-chip" aria-pressed={filter===f} onClick={()=>{setFilter(f);restartList();}}>{f} <b>{results.filter(filters[f]).length}</b></button>)}</div>
      </div>
      {shown.length>0 && <SelectionBar shown={shown} checked={checked} onChange={setChecked}
        {...selectedContacts(matched,checked)}/>}
      <div className="hf-grid hf-head"><span>Posted · IST</span><span>Position & post</span><span>Author / HR profile</span><span>Contact details</span><span>Follow-up</span></div>
      {!data && !error && <p role="status" className="hf-empty">Loading posts…</p>}
      {data && !visible.length && <div className="hf-empty">{data.posts.length?'No posts match these filters.':'No posts imported yet.'} <button className="btn btn-sm" onClick={reset}>Clear filters</button></div>}
      {visible.map(p=>{
        const open=selected===p.id;
        const others=[...new Set(people.filter(worker=>worker.id===p.id).map(worker=>worker.name))];
        const names=[...new Set(p.contacts.flatMap(c=>c.outcomes.map(o=>o.student)))];
        const toggle=()=>setSelected(open?null:p.id);
        const findPhone=(c:FeedContact)=>{
          // Keep the result visible when the new phone takes it out of Email only.
          if (filter==='Email only' && !selected) setSelected(p.id);
          return lookup(p,c);
        };
        const canCopy=!!contactBlock(p) && !(open && outside);
        const marked=canCopy && checked.has(p.id);
        return <article key={p.id} className={['hf-row',p.hottest?'is-hot':'',open?'is-open':'',marked?'is-checked':'',others.length?'is-busy':''].join(' ')}>
          <div className="hf-grid">
            <div><label className="hf-mark" title={canCopy?'Select for copying':open && outside?'Outside current results':'No contact details available'}>
              <input type="checkbox" checked={marked} disabled={!canCopy} aria-label={'Select '+(p.position||'post')+' by '+p.author+' for copying'}
                onChange={e=>{
                  const next=new Set(checked);
                  if(e.target.checked) next.add(p.id); else next.delete(p.id);
                  setChecked(next);
                }}/>
              <time dateTime={p.postedAt} title={stamp(p.postedAt)}>{time.format(new Date(p.postedAt))}<small>{date.format(new Date(p.postedAt))}</small></time>
            </label>
              {p.hottest && <span className="hf-tag hot">Hottest</span>}
            </div>
            <div>
              <button className="hf-title" onClick={toggle} aria-expanded={open}>{p.position||'Position unclear'}</button>
              {p.company && <small>{p.company}</small>}
              <small>{[courseLabel(p),...p.cities,p.experienceMin!=null?formatExperience(p):'Experience not stated'].join(' · ')}</small>
              {p.leftOutBy && <small className="hf-review">Non-filtered · {reasons[p.leftOutBy]}</small>}
              {p.review && <small className="hf-review">Needs review</small>}
              <span className="hf-preview">{p.text.slice(0,180)}</span>
              <a href={p.url} target="_blank" rel="noopener noreferrer" onClick={()=>setSelected(p.id)}>View post <ExternalIcon size={12}/></a>
            </div>
            <div>
              {p.profile?<a href={p.profile} target="_blank" rel="noopener noreferrer" onClick={()=>setSelected(p.id)}>{p.author} <ExternalIcon size={12}/></a>:p.author}
              {p.profile && !p.profile.includes('/in/') && <small>Company page</small>}
              {p.hrName && p.hrName!==p.author && <small>HR · {p.hrName}</small>}
              <small className="hf-preview" title={p.headline}>{p.headline}</small>
            </div>
            <div>{p.contacts.map(c=><ContactLink key={contactId(c)} contact={c} lookup={findPhone}/>)}{!p.contacts.length && <small>No contact found</small>}</div>
            <div>
              {others.length>0 && <span className="hf-busy">{others.join(', ')} working here</span>}
              {p.closed && <span className="hf-tag">Done</span>}
              {names.length>0 && <small>{names.join(', ')} · {hasPending(p)?'Awaiting feedback':p.contacts.some(c=>!c.outcomes.length)?'Partly assigned':'Reviewed'}</small>}
              {p.notes.length>0 && <small className="hf-preview">{p.notes.at(-1)?.text}</small>}
              <button className={'btn btn-sm '+(p.hottest&&!open&&!p.closed?'btn-primary':'')} onClick={toggle} aria-expanded={open}>
                {open?<CloseIcon size={13}/>:<UsersIcon size={13}/>}{open?'Close':p.closed?'Details':!p.contacts.length?'Review post':names.length?'Review':'Assign'}
              </button>
              {open && outside && <small>Outside current results</small>}
            </div>
          </div>
          {open && <WorkPanel post={p} change={change} lookup={findPhone}/>}
        </article>;
      })}
      {matched.length>limit && <div className="hf-empty"><button className="btn" onClick={()=>setLimit(n=>n+40)}>Show more · {matched.length-limit} remaining</button></div>}
    </section>
  </main>;
}
