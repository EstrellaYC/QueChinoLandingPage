import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import initSqlJs from 'sql.js/dist/sql-asm.js'
import schema from './dist/server/schema.js'
import {blobApp} from './blob-store.mjs'
import {canReview,feedbackLesson,feedbackTarget} from './public/feedback.js'
import {feedbackInvite} from './public/feedback-admin.js'

const SQL=await initSqlJs()
const origin='https://www.quechino.com'
const path='feedback?id=lesson'
const student={id:'learner',kind:'student',mode:'live',owner:'alice',subject:'zh',lang:'es',market:'mx',name:'Learner'}
const order={id:'lesson',kind:'order',mode:'live',studentId:student.id,owner:student.owner,type:'one',subject:'zh',
 packageLesson:true,synced:true,status:'paid',start:'2020-01-01T15:00:00Z',end:'2020-01-01T16:00:00Z'}
const data={rating:3,privateComment:'solo para el profe',review:'Me gustaron los ejemplos.',consent:true,revision:0}
const submit=(action,revision)=>({action,revision})
const digest=v=>createHash('sha256').update(v).digest('hex')

function fixture(mods={},s={},mode='live'){
 const db=new SQL.Database()
 db.exec(schema)
 db.run("INSERT INTO version_lock VALUES(1,0,'-')")
 for(const actor of ['alice','other','teacher']){
  db.run("INSERT INTO auth_users VALUES(?,?,?,'','',1,0)",[actor,'email:'+actor+'@example.test',actor+'@example.test'])
  db.run('INSERT INTO auth_sessions VALUES(?,?,1,?)',[digest(digest('test-'+actor)),actor,Date.now()+3600000])
 }
 const put=x=>db.run('INSERT INTO docs VALUES(?,?,?,?)',[x.id,x.kind,x.owner,JSON.stringify(x)])
 put({...order,...mods})
 put({...student,...s})
 put({kind:'access',owner:'alice',mode:'live',id:'login_live_alice',studentId:student.id})
 let version=1,bytes=db.export().buffer
 db.close()
 const store={
  async getWithMetadata(){return {data:bytes.slice(0),etag:String(version)}},
  async set(key,data,opts){
   if(opts.onlyIfMatch!==String(version))return {modified:false}
   version++
   bytes=data
   return {modified:true}
  }
 }
 const env={BAIMU_ORIGIN:origin,PAYMENT_MODE:mode,BAIMU_ADMIN_ID:'teacher'}
 return async function send(route,user='',body,options={}){
  const headers={'Content-Type':'application/json',origin,...(user?{cookie:'baimu_session='+digest('test-'+user)}:{}),...options}
  const request=new Request(origin+'/baimu/api/'+route,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined})
  const response=await blobApp(request,env,{ip:'127.0.0.1'},store)
  assert.match(response.headers.get('cache-control'),/no-store/)
  return {status:response.status,value:await response.json()}
 }
}

test('one completed lesson, private feedback, teacher approval and withdrawal',async()=>{
 const send=fixture()
 assert.deepEqual((await send(path,'alice')).value,{feedback:null})
 assert.deepEqual((await send('reviews')).value,{reviews:[]})
 assert.equal((await send(path,'alice',data)).value.feedback.published,false)
 assert.deepEqual((await send('reviews')).value,{reviews:[]})
 const {items}= (await send('feedback','teacher')).value
 assert.equal(items.length,1)
 assert.equal(items[0].privateComment,data.privateComment)
 assert.equal(items[0].id,order.id)
 assert.equal((await send(path,'alice',data)).status,409)
 assert.equal((await send(path,'teacher',submit('publish',1))).value.feedback.published,true)
 assert.deepEqual((await send('reviews')).value,{reviews:[{text:data.review}]})
 assert.equal((await send(path,'teacher',submit('unpublish',2))).status,200)
 assert.deepEqual((await send('reviews')).value,{reviews:[]})
 assert.equal((await send(path,'teacher',submit('publish',3))).status,200)
 assert.equal((await send(path,'alice',{...data,revision:4,review:'Otra reseña'})).status,200)
 assert.deepEqual((await send('reviews')).value,{reviews:[]})
 assert.equal((await send(path,'teacher',submit('publish',4))).status,409)
 assert.equal((await send(path,'teacher',submit('publish',5))).status,200)
 assert.equal((await send(path,'alice',{...data,consent:false,revision:6})).status,200)
 assert.equal((await send(path,'teacher',submit('publish',7))).status,400)
 assert.deepEqual((await send('reviews')).value,{reviews:[]})
 assert.equal((await send(path,'alice')).value.feedback.revision,7)
 assert.equal((await send(path,'teacher')).value.feedback.review,'')
 assert.equal((await send('feedback','teacher')).value.items[0].review,'')
 assert.equal((await send('feedback','teacher')).value.items.length,1)
})

test('feedback is scoped to its student and never writable through the public feed',async()=>{
 const send=fixture()
 assert.equal((await send(path)).status,401)
 assert.equal((await send(path,'other')).status,404)
 assert.equal((await send(path,'other',data)).status,404)
 assert.equal((await send('feedback','alice')).status,403)
 assert.equal((await send(path,'alice',submit('publish',0))).status,400)
 assert.equal((await send(path,'alice',data,{origin:'https://invalid.test'})).status,403)
 assert.equal((await send(path,'alice',data,{'Content-Type':'text/plain'})).status,415)
 assert.equal((await send('reviews','teacher',data)).status,405)
 assert.equal((await send(path+'&id=other','alice')).status,400)
 for(const invalid of [{rating:0},{rating:6},{rating:2.5},{rating:'4'},{consent:1},{review:'  '},{privateComment:'a'.repeat(601)},{review:'a'.repeat(501)},{published:true},{id:'other'}])
  assert.equal((await send(path,'alice',{...data,...invalid})).status,400)
 assert.equal((await send(path,'alice',{...data,privateComment:'',review:'',consent:false})).status,200)
 assert.equal((await send(path,'teacher',submit('publish',1))).status,400)
 assert.equal((await send(path,'alice',{...data,review:'contact@example.test',revision:1})).status,200)
 assert.equal((await send(path,'teacher',submit('publish',2))).status,400)
 assert.equal((await send(path,'other')).status,404)
 assert.deepEqual((await send('reviews')).value,{reviews:[]})
})

test('reject pending, future, test, different owner and unsynced lessons',async()=>{
 for(const change of [{mode:'test'},{type:'group'},{synced:false},{owner:'other'},{studentId:'invalid'},
  {status:'pending'},{packageLesson:false},{issue:true},{end:'2099-01-01T16:00:00Z'}]){
  const send=fixture(change)
  assert.equal((await send(path,'alice',data)).status,404)
 }
 assert.equal((await fixture({},{paused:true})(path,'alice',data)).status,403)
 assert.equal((await fixture({},{},'test')(path,'alice',data)).status,404)
})

test('a competing edit cannot publish the wrong revision',async()=>{
 const send=fixture()
 const attempt=await Promise.all([send(path,'alice',data),send(path,'alice',{...data,review:'nueva'})])
 assert.deepEqual(attempt.map(x=>x.status).sort(),[200,409])
 assert.equal((await send('feedback','teacher')).value.items.length,1)
})

test('feedback links only select matching completed classes on this account',()=>{
 const past={...order,status:'confirmed'}
 const future={...past,id:'future',start:'2099-01-01T15:00:00Z',end:'2099-01-01T16:00:00Z'}
 const profile={student,lessons:[future,past]}
 const target=feedbackTarget({hash:'#opinion-'+Date.parse(past.start)})
 assert.equal(feedbackLesson(profile,target),past)
 assert.equal(feedbackLesson(profile,'latest'),past)
 assert.equal(feedbackLesson(profile,String(Date.parse(future.start))),undefined)
 assert.equal(feedbackLesson(profile,'9999999999999'),undefined)
 assert.equal(canReview(profile,{...past,status:'issue'}),false)
 assert.equal(feedbackTarget({hash:'#opinion-xyz'}),'')
 assert.equal(feedbackTarget({search:'?opinion='+target}),target)
})

test('teacher email opens a single draft with the same invitation and the correct next step',t=>{
 const el=(tag,attrs,...children)=>({tag,attrs,children})
 const ui={el,box:(css,...c)=>el('div',{class:css},...c),txt:x=>x,btn:x=>x}
 const lesson={...order,status:'confirmed'}
 const profile={...student,email:'ada+mx@example.org',name:'Ada Pérez',lessons:[lesson]}
 const loc=Object.getOwnPropertyDescriptor(globalThis,'location')
 Object.defineProperty(globalThis,'location',{value:{origin},configurable:true})
 t.after(()=>{if(loc)Object.defineProperty(globalThis,'location',loc);else delete globalThis.location})
 const render=(props,lang='es')=>feedbackInvite({...ui,student:{...profile,...props},order:{...order,lang}})
 const body=(props,lang)=>{
  const invite=render(props,lang)
  const link=new URL(invite.children.at(-1).children[0].attrs.href)
  assert.equal(link.protocol,'mailto:')
  assert.equal(decodeURIComponent(link.pathname),profile.email)
  assert.deepEqual([...link.searchParams.keys()],['subject','body'])
  const msg=link.searchParams.get('body').replaceAll('\r\n','\n')
  assert.equal(msg,invite.children[2].children[0])
  assert.ok(msg.includes('market=mx#opinion-'+Date.parse(order.start)))
  assert.ok(!msg.includes(profile.email))
  return msg
 }
 assert.match(body({balance:0}),/Ada![\s\S]*volver a verte/)
 assert.match(body({balance:2}),/horarios/)
 assert.match(body({lessons:[lesson,{...lesson,id:'next',start:'2099-02-01T10:00:00Z'}]}),/Nos vemos en la próxima/)
 assert.match(body({},'en'),/leave a review/)
 assert.match(body({},'zh'),/评价/)
 assert.equal(render({email:'bad@example.org?bcc=extra@example.org'}).children.at(-1).children[0],false)
 assert.equal(render({paused:true}),null)
})
