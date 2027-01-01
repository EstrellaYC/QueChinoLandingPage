import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import initSqlJs from 'sql.js/dist/sql-asm.js'
import {postgresDB} from './postgres.mjs'
import {teachingRoute,teachingKit} from './teaching.mjs'
import {teacherDesk} from './teacher-desk.mjs'

const SQL=await initSqlJs()
const schema=readFileSync(new URL('./drizzle/0000_store.sql',import.meta.url),'utf8')
const origin='https://example.test'
const teacher={id:'teacher',admin:true}
const library={read:async()=>JSON.stringify({levels:[{id:1,title:'Saludos',lessons:[1,2,3].map(id=>({
 id,title:'Ejemplo '+id,part:'A',page:id,wb:id+1,goal:'Saludar.',dialogue:[['你好！','Nǐ hǎo!','¡Hola!']],
 note:'Tonos.',practice:'Saluda.',homework:'Graba un saludo.',prompts:['Saluda.']
}))}]})}

function fixture(t,postgres=false){
 const db=new SQL.Database()
 t.after(()=>db.close())
 db.run(schema)
 db.run("INSERT INTO version_lock VALUES(1,0,'-')")
 function prepare(sql,args=[]){
  function run(){
   const stmt=db.prepare(sql)
   try{
    stmt.bind(args)
    const results=[]
    while(stmt.step())results.push(stmt.getAsObject())
    return {results,meta:{changes:db.getRowsModified()}}
   }finally{stmt.free()}
  }
  return {run,bind:(...values)=>prepare(sql,values),first:()=>run().results[0]}
 }
 const sqlite={prepare,batch(statements){
  db.run('BEGIN')
  try{const result=statements.map(s=>s.run());db.run('COMMIT');return result}
  catch(error){db.run('ROLLBACK');throw error}
 }}
 // Exercise the actual postgresDB parameter and transaction adapter without
 // connecting to a service. The test engine evaluates its SQL against SQLite.
 const client={
  async connect(){return this},release(){},
  async query(sql,args=[]){
   if(/^(BEGIN|COMMIT|ROLLBACK)/.test(sql)){db.run(sql.split(' ')[0]);return {}}
   assert.match(sql,/baimu\.(docs|version_lock)/)
   const local=sql.replaceAll('baimu.','').replace(/\$\d+/g,'?')
    .replaceAll("(body::json ->> 'studentId')","json_extract(body,'$.studentId')")
   const {results,meta}=prepare(local,args).run()
   return {command:sql.split(' ')[0],rows:results,rowCount:meta.changes}
  }
 }
 const env={BAIMU_ORIGIN:origin,PAYMENT_MODE:'live',DB:postgres?postgresDB(client):sqlite,LIBRARY:library}
 const put=r=>db.run('INSERT OR REPLACE INTO docs(id,kind,owner,body) VALUES(?,?,?,?)',[r.id,r.kind,r.owner??'',JSON.stringify(r)])
 const read=id=>JSON.parse(prepare('SELECT body FROM docs WHERE id=?',[id]).first()?.body??'null')
 const profile=id=>({id,kind:'student',mode:'live',owner:'login-'+id,subject:'zh'})
 const order=(id,day,studentId='pupil')=>({id,kind:'order',mode:'live',owner:profile(studentId).owner,
  type:'one',subject:'zh',studentId,packageLesson:true,status:'paid',start:new Date(Date.UTC(2030,1,day,14)).toISOString()})
 for(const r of [profile('pupil'),profile('other'),order('third',3),order('first',1),order('second',2),order('other-class',1,'other')])put(r)
 async function send(id,body,identity=teacher,headers={}){
  const request=new Request(origin+'/baimu/api/teaching'+(id?'?id='+encodeURIComponent(id):''),{
   method:body?'POST':'GET',headers:{origin,'content-type':'application/json',...headers},
   body:body?JSON.stringify(body):undefined
  })
  const res=await teachingRoute(request,env,identity)
  assert.match(res.headers.get('cache-control'),/no-store/)
  return {status:res.status,...await res.json()}
 }
 const data=(id='first',revision=0,extra={})=>({id,studentId:read(id).studentId,expectedStart:read(id).start,
  revision,action:'save',level:1,unit:'1',targetUnit:'',autonomy:2,focus:'general',strengths:'Saluda',
  goal:'Presentación',nextGoal:'Conversar',review:'',notes:'privado-xyz',...extra})
 return {env,send,data,put,read,order}
}

test('Acceso docente y validación del perfil, modalidad y reserva',async t=>{
 const {env,send,data,order,put}=fixture(t)
 for(const identity of [null,{id:'login-pupil'},{admin:true}]){
  assert.equal((await send('first',null,identity)).status,403)
  assert.equal((await send('first',data(),identity)).status,403)
 }
 assert.equal((await send('first',data(),teacher,{origin:'https://invalid.test'})).status,403)
 assert.equal((await send('first',data(),teacher,{'content-type':'text/plain'})).status,415)
 assert.equal((await send('second',data())).status,400)
 assert.equal((await send(null)).status,400)
 assert.equal((await send('missing')).status,404)
 for(const change of [{status:'refunded'},{mode:'test'},{subject:'es'},{type:'group'},{packageLesson:false},
   {owner:'login-other'},{studentId:'missing'}]){
  put({...order('bad',5),...change})
  assert.equal((await send('bad')).status,404)
  assert.equal(await teachingKit(env,'bad'),null)
 }
 env.PAYMENT_MODE='test'
 assert.equal((await send('first')).status,404)
})

for(const pg of [false,true])test((pg?'Adaptador PostgreSQL':'SQLite')+' · adjuntar conserva notas y guardar conserva el material',async t=>{
 const {env,send,data,read,put}=fixture(t,pg)
 const original=read('first')
 env.suggestedKit=async order=>order.id==='first'?'negocios':''
 const initial=await send('first')
 assert.equal(initial.record,null)
 assert.equal(initial.suggestedKit,'negocios')
 assert.equal(await teachingKit(env,'first'),null)
 const attach=(id,revision,kit)=>send(id,data(id,revision,{action:'attach',kit}))
 assert.equal((await attach('first',0,'conversacion')).status,403)
 assert.equal((await attach('other-class',0,'negocios')).status,403)
 const first=await attach('first',0,'negocios')
 assert.equal(first.status,200)
 assert.equal(first.record.savedAt,null)
 assert.equal(first.record.notes,'')
 assert.equal(first.record.revision,1)
 assert.deepEqual(first.history,[])
 assert.equal(first.next,null)
 assert.equal(await teachingKit(env,'first'),'negocios')
 const saved=await send(null,data('first',1,{kit:'conversacion'}))
 assert.equal(saved.status,200)
 assert.equal(saved.record.kit,'negocios')
 assert.equal(saved.record.notes,'privado-xyz')
 assert.ok(saved.record.savedAt>0)
 assert.equal(saved.record.revision,2)
 const removed=await send('first',data('first',2,{action:'attach',kit:'',notes:'changed',level:7}))
 assert.deepEqual(removed.record,{...saved.record,kit:'',revision:3})
 assert.equal(await teachingKit(env,'first'),null)
 assert.deepEqual(read('first'),original)
 const privateDoc=read('lessonNote:first')
 assert.equal(privateDoc.owner,'private:teaching')
 assert.equal(privateDoc.orderId,'first')
 assert.ok(!JSON.stringify(privateDoc).includes('Ejemplo'))
 assert.ok(!JSON.stringify(read('pupil')).includes('privado-xyz'))
 assert.equal((await attach('first',3,'negocios')).status,200)
 put({...original,status:'cancelled'})
 assert.equal(await teachingKit(env,'first'),null)
})

test('El plan solo se asigna a la siguiente reserva y sigue el orden actual de la agenda',async t=>{
 const {send,data,read,put}=fixture(t)
 const one=await send('first',data())
 assert.equal(one.status,200)
 assert.ok(one.next)
 assert.equal(one.plan,null)
 assert.equal(one.options[1][0].unit,'1')
 assert.deepEqual(Object.keys(one.options),['1','2','3','4','5','6','7'])
 assert.deepEqual((await send('second')).plan,one.next)
 const kit=await send('second',data('second',0,{action:'attach',kit:'conversacion'}))
 assert.deepEqual(kit.plan,one.next)
 const pending=await send('third')
 assert.equal(pending.previous.id,'first')
 assert.equal(pending.plan,null)
 assert.equal(pending.history.length,1)
 assert.equal((await send('other-class')).previous,null)
 const two=await send('second',data('second',1,{unit:'2',targetUnit:'3',review:'Tonos'}))
 assert.equal(two.status,200)
 assert.deepEqual((await send('third')).plan,two.next)
 assert.deepEqual((await send('third')).history.map(r=>r.unit),['1','2'])
 assert.equal((await send('first')).history.length,1)
 const moved={...read('second'),start:'2030-02-04T14:00:00.000Z'}
 put(moved)
 assert.deepEqual((await send('third')).plan,one.next)
 const changed=await send('second')
 assert.equal(changed.record.start,moved.start)
 assert.equal(changed.record.kit,'conversacion')
 assert.equal(changed.plan,null)
})

test('Sin biblioteca se conservan las fichas y los adjuntos. Los planes se regeneran al recuperarse',async t=>{
 const {env,send,data}=fixture(t)
 env.LIBRARY=undefined
 const result=await send('first',data())
 assert.equal(result.status,200)
 assert.equal(result.next,null)
 assert.deepEqual(result.options[1],[])
 env.LIBRARY={read:async()=>{throw Error('temporal')}}
 const attached=await send('first',data('first',1,{action:'attach',kit:'negocios'}))
 assert.equal(attached.record.kit,'negocios')
 assert.equal(await teachingKit(env,'first'),'negocios')
 env.LIBRARY={read:async()=>JSON.stringify({levels:[{id:1,lessons:[{id:1,title:'Sin páginas'}]}]})}
 const revised=await send('first',data('first',2,{notes:'Aún se puede escribir'}))
 assert.equal(revised.status,200)
 assert.equal(revised.next,null)
 env.LIBRARY=library
 assert.ok((await send('second')).plan)
 const pending=await send('second',data('second',0,{level:0,unit:'',autonomy:null}))
 assert.equal(pending.status,200)
 assert.equal(pending.next,null)
})

test('Rechaza ediciones inválidas o ajenas y detecta dos cambios simultáneos',async t=>{
 const {send,data,read}=fixture(t)
 for(const change of [{studentId:'other'},{expectedStart:'stale'},{revision:1}]){
  assert.equal((await send('first',{...data(),...change})).status,409)
 }
 for(const change of [{action:'other'},{action:'attach',kit:'otro'},{unit:'invalid'},{targetUnit:'99'},
   {level:8},{level:0,unit:'1'},{autonomy:3},{focus:'otro'},{review:1},{goal:'x'.repeat(1001)},{notes:'x'.repeat(2401)}]){
  assert.equal((await send('first',{...data(),...change})).status,400,JSON.stringify(change).slice(0,40))
 }
 assert.equal(read('lessonNote:first'),null)
 const results=await Promise.all([send('first',data()),send('first',data('first',0,{notes:'otro'}))])
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409])
 const note=results.find(r=>r.status===200).record
 assert.deepEqual((await send('first')).record,note)
 assert.equal((await send('first',data())).status,409)
 assert.equal((await send('first',data('first',1,{goal:'x'.repeat(1000),notes:'x'.repeat(2400)}))).status,200)
})

test('El visor docente comprueba la reserva y excluye las notas de la pantalla compartida',async t=>{
 const {env,read,put,data}=fixture(t)
 const first={...read('first'),name:'Ejemplo',goal:'Prueba'}
 put(first)
 const match=createHash('sha256').update(JSON.stringify(['ejemplo',Date.parse(first.start),'prueba'])).digest('hex')
 env.TEACHING_FILES={
  ready:async()=>true,books:[{id:'negocios-screen',size:4}],
  read:async key=>key==='matches'?JSON.stringify([{match,kit:'negocios'}]):'DEMO'
 }
 const open=(path,identity=teacher,body)=>teacherDesk(new Request(origin+'/baimu/api/teaching'+path,{
  method:body?'POST':'GET',headers:{origin,'content-type':'application/json'},body:body?JSON.stringify(body):undefined
 }),env,identity)
 const pdf='/screen.pdf?id=first'
 assert.equal((await open(pdf)).status,404)
 const added=await open('',teacher,data('first',0,{action:'attach',kit:'negocios'}))
 assert.equal(added.status,200)
 assert.equal(await (await open(pdf)).text(),'DEMO')
 assert.equal((await open('/screen.pdf?id=second')).status,404)
 assert.equal((await open('',teacher,data('first',1))).status,200)
 for(const path of [pdf,'/screen?id=first&which=next','/guide?id=first&which=next','?id=first']){
  for(const identity of [{id:'login-pupil'},null])assert.equal((await open(path,identity)).status,403)
 }
 const screen=await open('/screen?id=second&which=plan')
 assert.equal(screen.status,200)
 assert.match(screen.headers.get('cache-control'),/no-store/)
 const html=await screen.text()
 assert.match(html,/Práctica en clase/)
 assert.doesNotMatch(html,/privado-xyz|Guía privada|teacherGuide|<script/)
})
