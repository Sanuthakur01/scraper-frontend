import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterPosts, inView, matchesCourse, selectedContacts } from './hotFeedFilters.ts';

const now = Date.parse('2026-12-18T06:00:00Z');
test('copy checked posts in feed order, skipping missing details and private notes',()=>{
  const rows=[
    {id:'a',contacts:[{field:'phone',value:'111'},{field:'phone',value:'222',source:'Apollo'},
      {field:'email',value:'hr@test.example'},{field:'email',value:'jobs@test.example'}],
      company:'Example Ltd',hrName:'Ravi',notes:[{text:'private'}]},
    {id:'b',contacts:[],hrName:'Unselected'},
    {id:'c',contacts:[]},
    {id:'d',contacts:[{field:'email',value:'hello@test.example'}]},
  ];
  const copied=selectedContacts(rows,new Set(['d','a','c']));
  assert.equal(copied.count,2);
  assert.equal(copied.text,
    '1. Phone no. -- 111, 222 (Apollo)\nEmail -- hr@test.example, jobs@test.example\nCompany name -- Example Ltd\nHR name -- Ravi\n\n2. Email -- hello@test.example');
  assert.deepEqual(selectedContacts(rows,new Set()),{count:0,text:''});
});
const base = { courses:['data-analyst','data-science'], cities:['Pune'], experienceBand:'2',
  leftOutBy:null, postedAt:new Date(now).toISOString(), position:'Data Analyst', notes:[], contacts:[] };
const posts = [base,
  {...base, courses:['production-support'],isSre:true, leftOutBy:'senior',experienceBand:'5'},
  {...base, courses:[], leftOutBy:'no-course'},
  {...base, postedAt:new Date(now-86400001).toISOString()},
];
test('the two views partition all posts and both courses can find a shared post',()=>{
  const subset = v=>posts.filter(p=>inView(p,v));
  assert.deepEqual(subset('filtered'),[base,posts[3]]);
  assert.deepEqual(subset('nonfiltered'),[posts[1],posts[2]]);
  assert.deepEqual(subset('all'),posts);
  assert.ok(matchesCourse(posts[1],'production-support'));
  assert.ok(matchesCourse(posts[1],'sre'));
  assert.ok(matchesCourse(posts[2],'unclassified'));
  assert.ok(matchesCourse(base,'data-science'));
  assert.ok(matchesCourse(base,'data-analyst'));
});
test('course, search, city, experience and publication window work together',()=>{
  const f={course:'data-analyst',city:'Pune',exp:'2',hours:24,now,search:'analyst pune'};
  assert.deepEqual(filterPosts(posts,f),[base]);
  for(const change of [{course:'sre'},{exp:'1'},{city:'Mumbai'},{search:'developer'}]){
    assert.deepEqual(filterPosts(posts,{...f,...change}),[]);
  }
});
