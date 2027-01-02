// Run with PGlite installed, or set PGLITE_URL to its module URL.
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {test} from 'node:test'

test('study group limits and moderation',async()=>{
 const {PGlite}=await import(process.env.PGLITE_URL||'@electric-sql/pglite')
 const db=new PGlite()
 try{
   await db.exec(`
     create role anon; create role authenticated;
     create schema biglittle; create schema auth;
     create function auth.uid() returns int language sql as $$select current_setting('test.viewer')::int$$;
     create table public.people(id int primary key,user_id int,name text);
     insert into people select i,i,'Student '||i from generate_series(1,5) i;
     create table biglittle.projects(id int,owner int,pitch jsonb);
   `)
   const sql=readFileSync(new URL('../supabase/study_groups.sql',import.meta.url),'utf8')
   await db.exec(sql)
   await db.exec(sql)
   const query=async(q,params=[])=>(await db.query(q,params)).rows
   async function act(user,op,data={}){
     await db.exec("set role authenticated; set test.viewer='"+user+"'")
     try{return (await query('select public.biglittle_study($1,$2) as result',[op,JSON.stringify(data)]))[0].result}
     finally{await db.exec('reset role')}
   }
   const create=(slot=16)=>act(1,'create',{course:'CS 1331',focus:'Recursion',weekly:[16],location:'Library',slot})
   const join=id=>act(2,'join',{id,weekly:[16]})
   const accept=id=>act(1,'accept',{id,member:2})
   const report=(user,id)=>act(user,'report',{id,reason:'Spam or advertising',details:'Example'})
   const queue=()=>query('select * from biglittle.study_review_queue')
   const review=(id,decision)=>query('select biglittle.review_study_group($1,$2)',[id,decision])
   const unscheduled=await create(null), pending=await create()
   await join(unscheduled);await accept(unscheduled);await join(pending)
   const active=[]
   for(let i=0;i<3;i++){
     const id=await create()
     active.push(id)
     await join(id);await accept(id)
   }
   await assert.rejects(create(),/three active/)
   await assert.rejects(accept(pending),/three active/)
   await assert.rejects(act(2,'schedule',{id:unscheduled,slot:18}),/three active/)
   const [a,b,c]=active
   await assert.rejects(act(2,'close',{id:a}),/unavailable/)
   await act(1,'close',{id:a})
   await accept(pending)
   assert.equal((await query("select * from biglittle.rooms_for(2) where room_key='s'||$1",[String(a)])).length,0)
   await assert.rejects(report(1,b),/unavailable/)
   await assert.rejects(act(2,'report',{id:b,reason:'Other'}),/check constraint/)
   await report(2,b);await report(2,b)
   assert.equal((await queue())[0].flagged,false)
   await report(3,b)
   assert.equal((await queue())[0].flagged,true)
   assert.equal((await act(2,'list')).find(g=>g.id===b).reported,true)
   assert.equal((await act(1,'list')).find(g=>g.id===b).reported,false)
   await db.exec('set role authenticated')
   await assert.rejects(queue(),/permission denied/)
   await assert.rejects(review(b,'confirm'),/permission denied/)
   await db.exec('reset role')
   await review(b,'dismiss')
   assert.equal((await queue()).length,0)
   await report(4,b);await review(b,'confirm')
   await create()
   await report(3,c);await review(c,'confirm')
   await assert.rejects(create(),/paused/)
   await assert.rejects(act(3,'join',{id:b,weekly:[16]}),/unavailable/)
   await db.exec("update biglittle.study_groups set violation_at=violation_at-interval '31 days'")
   await create()
 }finally{await db.close()}
})
