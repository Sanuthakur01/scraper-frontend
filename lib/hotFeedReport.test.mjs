import { test } from 'node:test';
import assert from 'node:assert/strict';
import { breakdown, totals } from './hotFeedReport.ts';

test('active counts use only the latest remark and keep distinct students, contacts and posts separate',()=>{
  const base={post:'1',student:'Student A',field:'phone',key:'123',staff:'Sam',history:[],closed:true};
  const rows=[base,{...base,post:'2',history:[{status:'cv-shared'},{status:'other',note:'Call later'}]},
    {...base,student:'Student B',history:[{status:'busy'},{status:'cv-shared'}]},
    {...base,staff:'Kim',field:'email',endedAt:'2026-12-18',history:[{status:'cv-shared'}]}];
  const s=totals(rows);
  assert.deepEqual([s.active.length,s.removed,s.reviewed,s.pending.length,s.cv,s.donePending],[3,1,2,1,1,1]);
  assert.deepEqual([s.posts,s.students,s.contacts,s.pairs,s.phones,s.emails],[2,2,1,2,3,0]);
  assert.equal(breakdown(rows,r=>r.staff).length,1);
  assert.deepEqual(breakdown(rows,r=>r.student).map(g=>[g.name,g.active.length,g.pending.length]),[['Student A',2,1],['Student B',1,0]]);
  assert.equal(totals([]).completion,0);
});
