import {test} from 'node:test'
import assert from 'node:assert/strict'
import {blobApp} from './blob-store.mjs'
import {createHash,createHmac} from 'node:crypto'
import {tariffs} from './tariffs.mjs'

const origin='https://www.quechino.com'
const env={BAIMU_ORIGIN:origin,PAYMENT_MODE:'live',OPEN_PACKAGES:'live',STRIPE_WEBHOOK_SECRET:'whsec_test',STRIPE_RESTRICTED_KEY:'rk_live_test',GOOGLE_CLIENT_ID:'sample',GOOGLE_CLIENT_SECRET:'sample'}
function fakeStore(){
 let bytes=null,version=0
 return {
  attempts:0,
  async getWithMetadata(key,opts){
   assert.equal(key,'school.sqlite')
   assert.equal(opts.type,'arrayBuffer')
   return bytes?{data:bytes.slice().buffer,etag:String(version)}:null
  },
  async set(key,data,condition){
   this.attempts++
   assert.ok(data instanceof ArrayBuffer)
   assert.equal(key,'school.sqlite')
   const modified=condition.onlyIfNew?!bytes:condition.onlyIfMatch===String(version)
   if(modified){bytes=new Uint8Array(data);version++}
   return {modified}
  }
 }
}
function send(store,path,data,cookie=''){
 const req=new Request(origin+'/baimu/api/'+path,{method:data?'POST':'GET',headers:{origin,'content-type':'application/json',cookie},body:data?JSON.stringify(data):undefined})
 return blobApp(req,env,{ip:'192.0.2.1'},store)
}
const student=n=>({email:n+'@example.test',password:'local-test-only-123',action:'signup'})
const profile=name=>({action:'register',subject:'zh',name,market:'mx',lang:'es',zone:'America/Mexico_City'})
const cookie=res=>res.headers.get('set-cookie').split(';')[0]
const portal=async(store,id)=>(await send(store,'portal',null,id)).json()

test('Administración · una sesión de alumno abre el acceso docente sin exponer el panel ni su API',async()=>{
 const store=fakeStore()
 const teacher=cookie(await send(store,'account',student('teacher')))
 const learner=cookie(await send(store,'account',student('learner')))
 const {accountRef}=await (await send(store,'portal?admin=1',null,teacher)).json()
 const settings={...env,BAIMU_OWNER_DIGEST:createHash('sha256').update(accountRef).digest('hex')}
 const visit=(path,cookie,method='GET')=>blobApp(new Request(origin+'/baimu/'+path,{method,headers:{cookie}}),settings,{ip:'192.0.2.1'},store)
 for(const path of ['admin','admin.html','admin/']){
  for(const session of [learner,'']){
   const response=await visit(path,session)
   assert.equal(response.status,302,path)
   assert.match(response.headers.get('cache-control'),/no-store/)
   const target=new URL(response.headers.get('location'),origin)
   assert.equal(target.origin,origin)
   assert.equal(target.pathname,'/baimu/alumno.html')
   assert.equal(target.searchParams.get('admin'),'1')
  }
  const panel=await visit(path,teacher)
  assert.equal(panel.status,200)
  assert.match(panel.headers.get('content-type'),/^text\/html/)
  assert.match(await panel.text(),/\/baimu\/admin\.js/)
 }
 for(const session of [learner,'']){
  assert.equal((await visit('admin',session,'HEAD')).status,302)
  assert.equal((await visit('admin',session,'POST')).status,403)
  const api=await visit('api/admin',session)
  assert.equal(api.status,403)
  assert.equal(api.headers.get('location'),null)
  assert.deepEqual(await api.json(),{error:'closed'})
 }
 assert.equal((await portal(store,learner)).signedIn,true)
})

test('La referencia de la cuenta solo identifica al titular y no funciona como credencial',async t=>{
 const store=fakeStore()
 const path='portal?admin=1'
 const read=async id=>(await send(store,path,null,id)).json()
 const teacher=cookie(await send(store,'account',student('teacher')))
 const other=cookie(await send(store,'account',student('guest')))
 const ref=(await read(teacher)).accountRef
 assert.match(ref,/^QC-[0-9A-F]{32}$/)
 assert.notEqual((await read(other)).accountRef,ref)
 assert.equal((await read('')).accountRef,undefined)
 assert.equal((await portal(store,teacher)).accountRef,undefined)
 assert.equal((await send(store,'admin',null,teacher)).status,403)
 env.BAIMU_OWNER_DIGEST=createHash('sha256').update(ref).digest('hex')
 t.after(()=>{delete env.BAIMU_OWNER_DIGEST})
 assert.equal((await read(teacher)).isOwner,true)
 const dashboard=await send(store,'admin',null,teacher)
 assert.equal(dashboard.status,200)
 assert.equal((await dashboard.json()).teacherEmail,student('teacher').email)
 assert.equal((await read(other)).teacherEmail,undefined)
 assert.equal((await read('')).teacherEmail,undefined)
 assert.equal((await (await send(store,'config')).json()).teacherEmail,undefined)
 assert.equal((await send(store,'admin?admin=1&ref='+ref,null,other)).status,403)
 assert.equal((await send(store,'admin',null,'baimu_session='+ref)).status,403)
 const differentBrowser=cookie(await send(store,'account',{...student('teacher'),action:'signin'}))
 assert.equal((await read(differentBrowser)).accountRef,ref)
 assert.equal((await read(differentBrowser)).isOwner,true)
})

test('Blobs · los dos profesores conservan acceso y cada sesión solo ve su propio correo de ingreso',async t=>{
 const store=fakeStore()
 const read=async id=>(await send(store,'portal?admin=1',null,id)).json()
 const users=[]
 for(const name of ['first','second','other']){
  const id=cookie(await send(store,'account',student(name)))
  const info=await read(id)
  assert.equal(info.loginEmail,student(name).email)
  assert.equal(info.isOwner,false)
  assert.equal((await portal(store,id)).loginEmail,undefined)
  users.push({id,name,ref:info.accountRef})
 }
 const digest=ref=>createHash('sha256').update(ref).digest('hex')
 env.BAIMU_OWNER_DIGEST=digest(users[0].ref)
 env.BAIMU_ADDITIONAL_OWNER_DIGEST=digest(users[1].ref)
 env.GOOGLE_VAULT_KEY='a'.repeat(64)
 t.after(()=>{delete env.BAIMU_OWNER_DIGEST;delete env.BAIMU_ADDITIONAL_OWNER_DIGEST;delete env.GOOGLE_VAULT_KEY})
 for(const {id,name} of users.slice(0,2)){
  assert.equal((await read(id)).isOwner,true)
  const panel=await send(store,'admin',null,id)
  assert.equal(panel.status,200)
  const admin=await panel.json()
  assert.equal(admin.teacherEmail,student(name).email)
  assert.equal(admin.loginEmail,undefined)
  assert.equal((await send(store,'google/check',{},id)).status,503)
  assert.equal((await send(store,'mail/setup',{},id)).status,409)
 }
 assert.equal((await read('')).loginEmail,undefined)
 assert.equal((await read(users[2].id)).isOwner,false)
 assert.equal((await send(store,'google/check',{},users[2].id)).status,403)
 assert.equal((await send(store,'mail/setup',{},users[2].id)).status,403)
 assert.equal((await send(store,'mail/setup',{})).status,403)
 assert.equal((await send(store,'admin?admin=1&ref='+users[1].ref,null,users[2].id)).status,403)
 assert.equal((await send(store,'admin',null,'baimu_session='+users[1].ref)).status,403)
})

test('Blobs · altas simultáneas conservan ambas cuentas y los perfiles quedan aislados',async()=>{
 const store=fakeStore()
 const [a,b]=await Promise.all([send(store,'account',student('ada')),send(store,'account',student('leo'))])
 assert.equal(a.status,200)
 assert.equal(b.status,200)
 assert.equal(store.attempts,3)
 const [ada,leo]=[cookie(a),cookie(b)]
 assert.equal((await send(store,'portal',profile('Ada'),ada)).status,200)
 assert.equal((await send(store,'portal',profile('Leo'),leo)).status,200)
 const saved=store.attempts
 const info=await portal(store,ada)
 assert.equal(info.student.name,'Ada')
 assert.equal((await portal(store,leo)).student.name,'Leo')
 assert.equal(info.ready,false)
 assert.deepEqual(info.providers,[])
 assert.equal(info.canBuy,false)
 assert.equal((await send(store,'admin',null,ada)).status,403)
 assert.equal((await send(store,'google/start',{},ada)).status,503)
 assert.equal((await send(store,'stripe',{})).status,400)
 assert.equal(store.attempts,saved)
 assert.equal((await send(store,'account',{action:'signout'},ada)).status,200)
 assert.equal((await portal(store,ada)).signedIn,false)
 assert.equal((await portal(store,leo)).signedIn,true)
})

test('Blobs · un conflicto persistente nunca devuelve una sesión no guardada',async()=>{
 const store=fakeStore()
 let attempts=0
 store.set=async()=>{attempts++;return {modified:false}}
 const res=await send(store,'account',student('temporary'))
 assert.equal(res.status,503)
 assert.equal(attempts,3)
 assert.equal(res.headers.get('set-cookie'),null)
})

test('Blobs · sin escrituras al leer o si el almacenamiento falla',async()=>{
 const store=fakeStore()
 assert.equal((await send(store,'config')).status,200)
 assert.equal((await portal(store,'')).signedIn,false)
 assert.equal(store.attempts,0)
 store.getWithMetadata=async()=>{throw Error('offline')}
 assert.equal((await send(store,'account',student('offline'))).status,503)
 assert.equal(store.attempts,0)
})

function libraryFixture(t){
 const store=fakeStore(),reads=[]
 const bytes=text=>new TextEncoder().encode(text)
 const manifest={levels:[{id:1}]},pdf='%PDF-1.7 test'
 const saved=['LIBRARY','BAIMU_OWNER_DIGEST'].map(k=>[k,Object.getOwnPropertyDescriptor(env,k)])
 t.after(()=>{
  for(const [k,desc] of saved){
   if(desc)Object.defineProperty(env,k,desc)
   else delete env[k]
  }
 })
 env.LIBRARY={
  books:[{id:'v1-book',level:1,type:'book',size:13}],
  async read(key){
   reads.push(key)
   return bytes(key==='lessons'?JSON.stringify(manifest):pdf)
  }
 }
 const signup=async name=>cookie(await send(store,'account',student(name)))
 async function get(session,path='library',status=200){
  const res=await send(store,path,null,session)
  assert.equal(res.status,status,path)
  assert.match(res.headers.get('cache-control')||'',/no-store/i,path)
  return res
 }
 const catalog=async session=>(await get(session)).json()
 const mark=(session,account,lesson)=>send(store,'portal',{action:'courseProgress',account,lesson},session)
 async function denied(session,status){
  const before=reads.length
  for(const path of ['library','library/lessons','library/books/v1-book.pdf','library/books/v7-writing.pdf']){
   await get(session,path,status)
  }
  assert.equal(reads.length,before,'Solo se leen archivos privados una vez autorizado el perfil')
 }
 return {store,reads,pdf,manifest,signup,get,catalog,mark,denied}
}

test('Biblioteca · solo el docente o el alumno con pago confirmado reciben libros, lecciones y descargas',async t=>{
 const {store,ada,leo,teacher,reads,pdf,manifest,signup,get,catalog,denied,buy,sale,mark}=await paymentFixture(t)
 await denied('',401)
 await denied(await signup('sinperfil'),403)
 assert.equal((await catalog(teacher)).readOnly,true)
 assert.equal((await portal(store,teacher)).libraryAccess,true)
 const study=await (await send(store,'study',null,ada)).json()
 await denied(ada,402)
 assert.equal((await mark(ada,study.account,'1-1')).status,402)
 const session=sale(await buy())
 await denied(ada,402)
 assert.equal((await postEvent(store,{...session,payment_status:'unpaid'})).status,200)
 await denied(ada,402)
 assert.equal((await portal(store,ada)).libraryAccess,false)
 assert.equal((await postEvent(store,session,{event:'checkout.session.async_payment_succeeded'})).status,200)
 assert.equal((await portal(store,ada)).libraryAccess,true)
 await denied(leo,402)
 const info=await catalog(ada)
 assert.ok(study.account)
 assert.equal(info.account,study.account)
 assert.deepEqual(info.done,[])
 assert.deepEqual(info.books.map(x=>x.id),['v1-book'])
 assert.deepEqual(await (await get(ada,'library/lessons')).json(),manifest)
 const book=await get(ada,'library/books/v1-book.pdf')
 assert.match(book.headers.get('content-type'),/^application\/pdf\b/i)
 assert.equal(await book.text(),pdf)
 const before=reads.length
 await get(ada,'library/books/inexistente.pdf',404)
 await get(ada,'library/books/v1-teacher.pdf',404)
 await get(ada,'library/books/v1-keys.pdf',404)
 assert.equal(reads.length,before)
 assert.equal((await send(store,'account',{action:'signout'},ada)).status,200)
 await denied(ada,401)
})

test('Biblioteca · solo se completan clases válidas del perfil propio sin duplicar ni sobrescribir el aula',async t=>{
 const {store,ada,leo,catalog,mark,buy,sale}=await paymentFixture(t)
 assert.equal((await postEvent(store,sale(await buy()))).status,200)
 assert.equal((await postEvent(store,{...sale(await buy(leo)),id:'cs_live_leo',payment_intent:'pi_leo'})).status,200)
 const {account}=await catalog(ada)
 assert.notEqual(account,(await catalog(leo)).account)
 const saved=await send(store,'portal',{action:'saveStudy',account,subject:'zh',done:[0],answers:[],revision:0},ada)
 assert.equal(saved.status,200)
 const {progress}=await saved.json()
 assert.deepEqual(progress.done,[0])
 for(const lesson of ['1-1','1-1','7-11']){
  const result=await mark(ada,account,lesson)
  assert.equal(result.status,200)
  assert.deepEqual((await result.json()).done,lesson==='1-1'?['1-1']:['1-1','7-11'])
 }
 assert.ok([401,403,409].includes((await mark(leo,account,'1-2')).status))
 for(const lesson of ['0-1','8-1','1-0','1-6','1-12','1-1extra','1-o0','7-o11','1-f12','2-f1','1-f0','6-b6','4-c12']){
  assert.ok([400,422].includes((await mark(ada,account,lesson)).status),lesson)
 }
 assert.deepEqual((await catalog(leo)).done,[])
 assert.deepEqual((await catalog(ada)).done,['1-1','7-11'])
 for(const lesson of ['1-f1','1-f11','7-o10','1-o1','1-f1','1-b1','7-c11'])assert.equal((await mark(ada,account,lesson)).status,200)
 assert.deepEqual((await catalog(ada)).done,['1-1','7-11','1-f1','1-f11','7-o10','1-o1','1-b1','7-c11'])
 assert.deepEqual((await (await send(store,'study',null,ada)).json()).progress,progress)
})

test('Biblioteca · pausar un perfil bloquea de inmediato la lectura y el progreso hasta reactivarlo',async t=>{
 const {store,ada,teacher,catalog,mark,denied,buy,sale}=await paymentFixture(t)
 assert.equal((await postEvent(store,sale(await buy()))).status,200)
 const {account}=await catalog(ada)
 const pause=paused=>send(store,'admin',{action:'pauseStudent',id:account,paused},teacher)
 assert.equal((await mark(ada,account,'1-5')).status,200)
 assert.equal((await pause(true)).status,200)
 await denied(ada,403)
 assert.equal((await mark(ada,account,'1-7')).status,403)
 assert.equal((await pause(false)).status,200)
 assert.deepEqual((await catalog(ada)).done,['1-5'])
})

test('Biblioteca · un reembolso total impide volver a descargar o guardar progreso sin borrar el historial',async t=>{
 const {store,ada,catalog,mark,denied,buy,sale,reads}=await paymentFixture(t)
 const session=sale(await buy())
 await postEvent(store,session)
 const {account}=await catalog(ada)
 assert.equal((await mark(ada,account,'1-1')).status,200)
 const refund=amount=>postEvent(store,{object:'charge',payment_intent:session.payment_intent,livemode:true,
  amount_refunded:amount,currency:session.currency},{event:'charge.refunded'})
 assert.equal((await refund(5000)).status,200)
 assert.equal((await portal(store,ada)).libraryAccess,true)
 assert.equal((await refund(session.amount_total)).status,200)
 await denied(ada,402)
 assert.equal((await portal(store,ada)).libraryAccess,false)
 assert.equal((await mark(ada,account,'1-2')).status,402)
 for(const method of ['GET','HEAD']){
  const response=await blobApp(new Request(origin+'/baimu/api/library/books/v1-book.pdf?download=1',{
   method,headers:{cookie:ada,Range:'bytes=0-30'}}),env,{},store)
  assert.equal(response.status,402)
  assert.equal(response.headers.has('content-range'),false)
  assert.equal(response.headers.has('content-disposition'),false)
  if(method==='HEAD')assert.equal(response.body,null)
 }
 assert.deepEqual(reads,[])
 await postEvent(store,{...sale(await buy()),id:'cs_another',payment_intent:'pi_another'})
 assert.deepEqual((await catalog(ada)).done,['1-1'])
})

// All identities, links, orders, signatures and balances below are local fixtures.
function postEvent(store,object,{event='checkout.session.completed',secret=env.STRIPE_WEBHOOK_SECRET,
 mode=true,age=0,suffix='',options=env}={}){
 const stamp=Math.floor(Date.now()/1000)-age
 const body=JSON.stringify({object:'event',type:event,id:'evt_example',livemode:mode,
  created:stamp,data:{object}},null,2)+'\n'
 const signed=createHmac('sha256',secret).update(stamp+'.'+body).digest('hex')
 const req=new Request(origin+'/baimu/api/stripe',{method:'POST',body:body+suffix,
  headers:{'content-type':'application/json','stripe-signature':'t='+stamp+',v1='+signed}})
 return blobApp(req,options,{},store)
}

async function paymentFixture(t){
 const library=libraryFixture(t)
 const {store,signup}=library
 const network=t.mock.method(globalThis,'fetch',async()=>{throw Error('No external calls during replay')})
 t.after(()=>assert.equal(network.mock.callCount(),0))
 const teacher=await signup('owner'),ada=await signup('ada'),leo=await signup('leo')
 const {accountRef}=await (await send(store,'portal?admin=1',null,teacher)).json()
 env.BAIMU_OWNER_DIGEST=createHash('sha256').update(accountRef).digest('hex')
 for(const [session,name] of [[ada,'Ada'],[leo,'Leo']]){
  assert.equal((await send(store,'portal',profile(name),session)).status,200)
 }
 const {account}=await (await send(store,'study',null,ada)).json()
 assert.equal((await portal(store,ada)).canBuy,false)
 const links={}
 for(const m of ['mx','intl'])for(const n of [1,4,8,12]){
  links[m+'_'+n]={id:'plink_'+m+n,url:'https://buy.stripe.com/example'+m+n,
   total:tariffs[m].plans[n],taxMode:'inclusive',currency:tariffs[m].currency}
 }
 env.STRIPE_LINKS_JSON=JSON.stringify(links)
 env.STRIPE_ACCOUNT_LABEL='Quechino fixture'
 t.after(()=>{delete env.STRIPE_LINKS_JSON;delete env.STRIPE_ACCOUNT_LABEL})
 const admin=async()=>(await send(store,'admin',null,teacher)).json()
 const {settings,policyDraft,stripeAccount}=await admin()
 assert.equal(stripeAccount,env.STRIPE_ACCOUNT_LABEL)
 const activate={action:'settings',settings:{...settings,salesOpen:true,policy:policyDraft}}
 assert.equal((await send(store,'admin',activate,ada)).status,403)
 assert.equal((await send(store,'admin',activate,teacher)).status,200)
 const view=await portal(store,ada)
 assert.equal(view.canBuy,true)
 assert.equal(view.taxMode,'inclusive')
 assert.equal(view.plans[12],499900)
 const data={action:'buy',subject:'zh',market:'mx',lang:'es',accept:true,count:12,amount:499900,
  unitPrice:60000,lessonMinutes:60,policyVersion:view.policyVersion,taxMode:'inclusive'}
 const buy=async(who=ada)=>{
  const response=await send(store,'portal',data,who)
  assert.equal(response.status,200)
  return (await response.json()).url
 }
 const sale=url=>({
  object:'checkout.session',id:'cs_live_example',mode:'payment',livemode:true,payment_link:links.mx_12.id,
  status:'complete',payment_status:'paid',payment_intent:'pi_example',currency:'mxn',
  client_reference_id:new URL(url).searchParams.get('client_reference_id'),
  amount_total:499900,amount_subtotal:499900,total_details:{amount_tax:68952,amount_discount:0,amount_shipping:0},
  automatic_tax:{enabled:true,status:'complete'},metadata:{description:'课 · Baímù'}
 })
 return {...library,ada,leo,teacher,account,admin,buy,data,sale}
}

test('Blobs · sin modo y firma configurados no se habilita el webhook, y no se aceptan cuerpos alterados',async()=>{
 const store=fakeStore()
 for(const options of [{...env,PAYMENT_MODE:undefined},{...env,STRIPE_WEBHOOK_SECRET:undefined}]){
  assert.equal((await postEvent(store,{},{options})).status,503)
 }
 assert.equal((await send(store,'stripe')).status,405)
 assert.equal((await send(store,'stripe',{})).status,400)
 for(const options of [{secret:'whsec_other'},{age:900},{suffix:' '},{mode:false}]){
  assert.equal((await postEvent(store,{},options)).status,400)
 }
 assert.equal((await postEvent(store,{payload:'x'.repeat(1048576)})).status,413)
 assert.equal(store.attempts,0)
})

test('Blobs · dos compras concurrentes y entregas repetidas acreditan una sola vez sin cambiar de perfil',async t=>{
 const {store,ada,leo,account,catalog,buy,data,sale,admin,mark}=await paymentFixture(t)
 assert.equal((await send(store,'portal',data)).status,401)
 assert.equal((await send(store,'portal',{...data,amount:480000},ada)).status,409)
 const [first,second]=await Promise.all([buy(),buy()])
 assert.equal(first,second)
 assert.match(first,/^https:\/\/buy\.stripe\.com\/examplemx12\?client_reference_id=[0-9a-f]{48}$/)
 const session=sale(first)
 const before=await portal(store,ada)
 assert.equal(before.student.balance,0)
 assert.equal(before.pendingUrl,first)
 const original=store.set.bind(store)
 let conflict=true
 store.set=async(...args)=>{
  if(conflict){conflict=false;return {modified:false}}
  return original(...args)
 }
 const results=await Promise.all([postEvent(store,session),postEvent(store,session),postEvent(store,session)])
 assert.deepEqual(results.map(r=>r.status),[200,200,200])
 assert.equal(conflict,false)
 const credited=await portal(store,ada)
 assert.equal(credited.student.balance,12)
 assert.equal(credited.pendingUrl,undefined)
 assert.equal(credited.purchases.length,1)
 assert.equal(credited.purchases[0].total,499900)
 assert.equal((await portal(store,leo)).student.balance,0)
 assert.equal((await catalog(ada)).account,account)
 assert.equal((await mark(ada,account,'1-1')).status,200)
 assert.deepEqual((await catalog(ada)).done,['1-1'])
 assert.equal((await postEvent(store,{...session,id:'cs_live_again',payment_intent:'pi_again'})).status,200)
 assert.equal((await portal(store,ada)).student.balance,12)
 assert.deepEqual((await admin()).paymentReviews.map(x=>x.reason),['duplicate'])
})

test('Blobs · el pago habilita la reserva y el cambio en ambas agendas sin cobrar dos clases',async t=>{
 env.TEACHING_SCHEDULE=JSON.stringify({zone:'America/Mexico_City',days:[1,2,3,4,5],hours:[9,10,11,17,18,19]})
 t.after(()=>{delete env.TEACHING_SCHEDULE})
 const {store,ada,leo,buy,sale,admin}=await paymentFixture(t)
 const session=sale(await buy())
 assert.equal((await portal(store,ada)).student.balance,0)
 assert.equal((await postEvent(store,session)).status,200)
 const {slots,student}=await portal(store,ada)
 assert.equal(student.balance,12)
 assert.ok(slots.length>=4)
 const [first,second]=slots.slice(2)
 const post=payload=>send(store,'portal',{subject:'zh',market:'mx',...payload},ada)
 assert.equal((await post({action:'book',start:first,goal:'Viajes'})).status,200)
 const booked=await portal(store,ada)
 assert.equal(booked.student.balance,11)
 const [lesson]=booked.lessons
 assert.equal(lesson.status,'confirmed')
 assert.deepEqual((await admin()).orders.map(o=>o.start),[first])
 assert.equal((await portal(store,leo)).slots.includes(first),false)
 assert.equal((await post({action:'move',id:lesson.id,previousStart:first,start:second})).status,200)
 assert.equal((await postEvent(store,session)).status,200)
 const moved=await portal(store,ada)
 assert.equal(moved.student.balance,11)
 assert.equal(moved.purchases.length,1)
 assert.deepEqual(moved.lessons.map(o=>o.start),[second])
 assert.equal(Date.parse(moved.lessons[0].end)-Date.parse(second),3600000)
 assert.deepEqual((await admin()).orders.map(o=>o.start),[second])
 const other=await portal(store,leo)
 assert.equal(other.slots.includes(first),true)
 assert.equal(other.slots.includes(second),false)
})

test('Las notas acompañan la clase al cambiar la hora y solo las lee el docente',async t=>{
 const {store,ada,leo,teacher,buy,sale,admin}=await paymentFixture(t)
 assert.equal((await postEvent(store,sale(await buy()))).status,200)
 const [start,moved]=(await portal(store,ada)).slots.slice(2)
 const post=data=>send(store,'portal',{subject:'zh',market:'mx',...data},ada)
 assert.equal((await post({action:'book',start,goal:'Conversación'})).status,200)
 const {orders:[lesson],students}=await admin()
 assert.ok(students.some(s=>s.id===lesson.studentId&&s.lessons.some(l=>l.id===lesson.id)))
 const endpoint='teaching?id='+lesson.id
 const body={id:lesson.id,action:'save',revision:0,expectedStart:start,studentId:lesson.studentId,level:3,notes:'solo profesorado'}
 for(const actor of ['',ada,leo]){
  for(const path of [endpoint,'teaching/placement.pdf','teaching/screen.pdf?id='+lesson.id,'teaching/guide?which=next&id='+lesson.id]){
   assert.equal((await send(store,path,null,actor)).status,403)
  }
  assert.equal((await send(store,endpoint,body,actor)).status,403)
 }
 assert.equal((await send(store,endpoint,body,teacher)).status,200)
 assert.equal((await post({action:'move',id:lesson.id,previousStart:start,start:moved})).status,200)
 const response=await send(store,endpoint,null,teacher)
 assert.equal(response.status,200)
 assert.match(response.headers.get('cache-control'),/no-store/)
 const {record}=await response.json()
 assert.equal(record.start,moved)
 assert.equal(record.notes,body.notes)
 assert.equal((await send(store,endpoint,{...body,revision:1},teacher)).status,409)
 for(const path of ['portal','study','config']){
  assert.ok(!(await (await send(store,path,null,ada)).text()).includes(body.notes))
 }
 assert.equal((await portal(store,ada)).student.balance,11)
})

test('Blobs · un pago diferido acredita al confirmarse incluso si las ventas ya están cerradas',async t=>{
 const {store,ada,buy,sale}=await paymentFixture(t)
 const session=sale(await buy())
 assert.equal((await postEvent(store,{...session,payment_status:'unpaid'})).status,200)
 const pending=await portal(store,ada)
 assert.equal(pending.student.balance,0)
 assert.equal(pending.pendingUrl,undefined)
 const options={...env,OPEN_PACKAGES:undefined}
 assert.equal((await postEvent(store,session,{event:'checkout.session.async_payment_succeeded',options})).status,200)
 assert.equal((await portal(store,ada)).student.balance,12)
})

test('Blobs · el webhook no confirma una escritura perdida y los cobros erróneos no suman saldo',async t=>{
 const {store,ada,buy,sale}=await paymentFixture(t)
 const session=sale(await buy())
 const original=store.set
 store.set=async()=>{throw Error('offline')}
 assert.equal((await postEvent(store,session)).status,503)
 assert.equal((await portal(store,ada)).student.balance,0)
 store.set=original
 assert.equal((await postEvent(store,{...session,amount_total:499901})).status,200)
 const checked=await portal(store,ada)
 assert.equal(checked.student.balance,0)
 assert.equal(checked.purchases[0].review,true)
 assert.equal((await postEvent(store,session)).status,200)
 assert.equal((await portal(store,ada)).student.balance,12)
})
