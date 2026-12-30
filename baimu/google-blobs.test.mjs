import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash,createHmac} from 'node:crypto'
import {blobApp} from './blob-store.mjs'
import {livePackages} from './live-packages.mjs'
import {tariffs} from './tariffs.mjs'
import {calendarKey} from './calendar-vault.mjs'

test('Blobs · dos arranques simultáneos conservan una sola clave de Calendar fuera del archivo de alumnos',async()=>{
 let value=null
 const vault={
  get:async(name,opts)=>{
   assert.equal(name,'calendar/v1')
   assert.equal(opts.consistency,'strong')
   return value
  },
  set:async(name,secret,opts)=>{
   assert.equal(name,'calendar/v1')
   assert.equal(opts.onlyIfNew,true)
   value??=secret
  }
 }
 const [a,b]=await Promise.all([calendarKey(vault),calendarKey(vault)])
 assert.match(a,/^[a-f0-9]{64}$/)
 assert.equal(a,b)
 assert.equal(a,await calendarKey(vault))
 value='corrupt'
 await assert.rejects(calendarKey(vault))
 assert.equal(value,'corrupt')
})

// All sessions, credentials, responses and Google events in this file are local fixtures.
const origin='https://www.quechino.com'
const api=origin+'/baimu/api/'
const callback=api+'google/callback'
const email='example@example.test'
const oauth={clientId:'123456789-localtest.apps.googleusercontent.com',clientSecret:'local-test-client-only'}
const meet='https://meet.google.com/abc-defg-hij'
const digest=(text,format='hex')=>createHash('sha256').update(text).digest(format)
const authScopes=['https://www.googleapis.com/auth/calendar.freebusy','https://www.googleapis.com/auth/calendar.events.owned']
function memoryStore(){
 let bytes,version=0
 return {
  conflicts:0,
  contains:text=>bytes?.includes(text),
  async getWithMetadata(key,options){
   assert.equal(key,'school.sqlite')
   assert.equal(options.type,'arrayBuffer')
   return bytes?{etag:String(version),data:Uint8Array.from(bytes).buffer}:null
  },
  async set(key,value,condition){
   assert.equal(key,'school.sqlite')
   if(this.conflicts>0){this.conflicts--;return {modified:false}}
   if(condition.onlyIfNew?bytes:condition.onlyIfMatch!==String(version))return {modified:false}
   bytes=Buffer.from(new Uint8Array(value))
   version++
   return {modified:true}
  }
 }
}

function mockGoogle(t,store){
 const calls={codes:[],refreshes:0,busy:[],blocks:[],writes:[],unknown:[]}
 const refresh='fixture-refresh-never-plaintext'
 let event
 t.mock.method(globalThis,'fetch',async(url,options={})=>{
  const target=new URL(url),method=options.method||'GET'
  const authorization=new Headers(options.headers).get('Authorization')
  if(target.href==='https://oauth2.googleapis.com/token'&&method==='POST'){
   const form=new URLSearchParams(options.body)
   assert.equal(form.get('client_id'),oauth.clientId)
   assert.equal(form.get('client_secret'),oauth.clientSecret)
   if(form.get('grant_type')==='authorization_code'){
    calls.codes.push(form)
    return Response.json({refresh_token:refresh,access_token:'local-login',scope:authScopes.join(' ')})
   }
   assert.equal(form.get('grant_type'),'refresh_token')
   assert.equal(form.get('refresh_token'),refresh)
   calls.refreshes++
   return Response.json({access_token:'local-calendar',expires_in:3600})
  }
  if(target.href==='https://openidconnect.googleapis.com/v1/userinfo'){
   assert.equal(authorization,'Bearer local-login')
   return Response.json({email,email_verified:true,sub:'local-google-owner'})
  }
  if(target.origin==='https://www.googleapis.com'){
   assert.equal(authorization,'Bearer local-calendar')
   const events='/calendar/v3/calendars/primary/events'
   if(target.pathname==='/calendar/v3/freeBusy'&&method==='POST'){
    const query=JSON.parse(options.body)
    assert.deepEqual(query.items,[{id:'primary'}])
    calls.busy.push(query)
    return Response.json({calendars:{primary:{busy:calls.blocks}}})
   }
   if(target.pathname.startsWith(events+'/')&&method==='GET'){
    return event&&target.pathname===events+'/'+event.id?Response.json(event):new Response(null,{status:404})
   }
   if((method==='POST'&&target.pathname===events)||(method==='PATCH'&&event&&target.pathname===events+'/'+event.id)){
    const body=JSON.parse(options.body)
    const id=(body.id||event.id).slice('baimu'.length)
    // Check the durable snapshot, not the worker's in-flight SQL transaction.
    calls.writes.push({method,body,committed:store.contains(id)&&store.contains(body.start.dateTime)})
    assert.equal(target.searchParams.get('conferenceDataVersion'),'1')
    assert.equal(target.searchParams.get('sendUpdates'),'none')
    if(method==='PATCH')assert.equal(new Headers(options.headers).get('If-Match'),event.etag)
    event={...event,...body,status:'confirmed',etag:'"rev'+calls.writes.length+'"',hangoutLink:meet,
     htmlLink:'https://calendar.google.com/calendar/event?eid=example'}
    return Response.json(event)
   }
  }
  calls.unknown.push(method+' '+target.origin+target.pathname)
  throw Error('Unexpected request in offline Google fixture')
 })
 t.after(()=>assert.deepEqual(calls.unknown,[]))
 return calls
}

async function fixture(t){
 const store=memoryStore()
 const calls=mockGoogle(t,store)
 const links={}
 for(const [market,rate] of Object.entries(tariffs))for(const [n,total] of Object.entries(rate.plans)){
  links[market+'_'+n]={id:'plink_'+market+n,url:'https://buy.stripe.com/example'+market+n,
   total,currency:rate.currency,taxMode:'inclusive'}
 }
 const env={...await livePackages({get:async()=>null}),BAIMU_ORIGIN:origin,GOOGLE_VAULT_KEY:'a'.repeat(64),
  GOOGLE_TEACHER_EMAIL:email,OPEN_PACKAGES:'live',STRIPE_WEBHOOK_SECRET:'whsec_local',
  STRIPE_ACCOUNT_LABEL:'Local fixture',STRIPE_LINKS_JSON:JSON.stringify(links)}
 const send=(path,cookie='',data,headers={})=>blobApp(new Request(api+path,{
  method:data?'POST':'GET',headers:{origin,cookie,'content-type':'application/json',...headers},
  body:data?JSON.stringify(data):undefined
 }),env,{ip:'192.0.2.1'},store)
 async function read(path,cookie,data){
  const response=await send(path,cookie,data)
  assert.equal(response.status,200,path)
  return response.json()
 }
 async function signup(name){
  const result=await send('account','',{email:name+'@example.test',password:'local-only-password',action:'signup'})
  assert.equal(result.status,200)
  return result.headers.get('set-cookie').split(';')[0]
 }
 const teacher=await signup('teacher'),student=await signup('student')
 const {accountRef}=await read('portal?admin=1',teacher)
 env.BAIMU_OWNER_DIGEST=digest(accountRef)
 const admin=()=>read('admin',teacher)
 const portal=data=>read('portal',student,data)
 const start=async()=>new URL((await read('google/start',teacher,oauth)).url)
 const finish=(state,user=teacher)=>send('google/callback?code=fixture-code&state='+encodeURIComponent(state),user)
 return {env,calls,store,teacher,student,send,read,admin,portal,start,finish}
}

test('Blobs · solo el profesor inicia y completa la autorización de Google, con estado y PKCE de un solo uso',async t=>{
 const {admin,teacher,student,send,read,start,finish,calls,store}=await fixture(t)
 const {google}=await admin()
 assert.equal(google.available,true)
 assert.equal(google.connected,false)
 assert.equal(google.preferredAccount,email)
 assert.equal(google.redirectUri,callback)
 for(const who of ['',student]){
  assert.equal((await send('google/start',who,oauth)).status,403)
  assert.equal((await send('google/check',who,{})).status,403)
 }
 const url=await start(),params=url.searchParams
 assert.equal(url.origin+url.pathname,'https://accounts.google.com/o/oauth2/v2/auth')
 assert.equal(params.get('redirect_uri'),callback)
 assert.equal(params.get('login_hint'),email)
 assert.equal(params.get('access_type'),'offline')
 assert.equal(params.get('client_id'),oauth.clientId)
 assert.equal(params.get('code_challenge_method'),'S256')
 assert.deepEqual(new Set(params.get('scope').split(' ')),new Set([...authScopes,'openid','email']))
 assert.equal(params.has('client_secret'),false)
 const state=params.get('state')
 assert.ok(state?.length>=32)
 assert.equal(store.contains(oauth.clientSecret),false)
 assert.equal((await finish(state,student)).status,403)
 const redirect=async(value,outcome)=>{
  const res=await finish(value)
  assert.equal(res.status,303)
  assert.equal(res.headers.get('location'),origin+'/baimu/admin?google='+outcome+'#ajustes')
 }
 await redirect(state+'x','failed')
 assert.equal(calls.codes.length,0)
 store.conflicts=1
 await redirect(state,'connected')
 await redirect(state,'failed')
 assert.equal(calls.codes.length,1)
 const [form]=calls.codes
 assert.equal(form.get('redirect_uri'),callback)
 assert.equal(form.get('code'),'fixture-code')
 assert.equal(digest(form.get('code_verifier'),'base64url'),params.get('code_challenge'))
 assert.equal(store.contains('fixture-refresh-never-plaintext'),false)
 const before=calls.busy.length
 assert.equal((await read('google/check',teacher,{})).ok,true)
 assert.ok(calls.busy.length>before)
 const panel=await admin()
 assert.equal(panel.google.connected,true)
 assert.equal(panel.google.account,email)
 assert.equal(panel.google.issue,false)
 assert.doesNotMatch(JSON.stringify(panel),/local-test-client-only|fixture-refresh-never-plaintext|local-calendar/)
 assert.equal((await send('google/disconnect',student,{})).status,403)
})

async function buyLesson({env,portal,send}){
 await portal({action:'register',subject:'zh',name:'Estudiante',market:'mx',lang:'es',zone:'America/Mexico_City'})
 const offer=await portal()
 assert.equal(offer.canBuy,true)
 const {url}=await portal({action:'buy',subject:'zh',market:'mx',lang:'es',accept:true,count:1,
  amount:60000,unitPrice:60000,lessonMinutes:60,policyVersion:offer.policyVersion,taxMode:'inclusive'})
 const created=Math.floor(Date.now()/1000)
 const event={id:'evt_local',object:'event',livemode:true,type:'checkout.session.completed',created,
  data:{object:{id:'cs_local',object:'checkout.session',mode:'payment',livemode:true,payment_link:'plink_mx1',
   client_reference_id:new URL(url).searchParams.get('client_reference_id'),currency:'mxn',status:'complete',
   payment_status:'paid',payment_intent:'pi_local',amount_total:60000,amount_subtotal:60000,
   automatic_tax:{enabled:true,status:'complete'},total_details:{amount_tax:8276,amount_discount:0,amount_shipping:0}}}}
 const signature=createHmac('sha256',env.STRIPE_WEBHOOK_SECRET).update(created+'.'+JSON.stringify(event)).digest('hex')
 assert.equal((await send('stripe','',event,{'stripe-signature':'t='+created+',v1='+signature})).status,200)
 assert.equal((await portal()).student.balance,1)
}

test('Blobs · sin clave de Google se conservan cobros y reservas internas sin emitir solicitudes externas',async t=>{
 const f=await fixture(t)
 delete f.env.GOOGLE_VAULT_KEY
 assert.equal((await f.admin()).google.available,false)
 assert.equal((await f.send('google/start',f.teacher,oauth)).status,503)
 await buyLesson(f)
 const {slots}=await f.portal()
 await f.portal({action:'book',start:slots[2],goal:'Viajes',subject:'zh',market:'mx'})
 const {student,lessons}=await f.portal()
 assert.equal(student.balance,0)
 assert.equal(lessons[0].status,'confirmed')
 assert.ok(!lessons[0].meet)
 assert.equal(globalThis.fetch.mock.callCount(),0)
})

test('Blobs · se respeta la disponibilidad y Meet se crea y reprograma solo después de guardar la reserva',async t=>{
 const f=await fixture(t)
 const {calls,start,finish,admin,portal,read,student,send}=f
 const {slots}=await read('availability')
 const [blocked,first,second]=slots.slice(3,6)
 assert.ok(second)
 calls.blocks=[{start:blocked,end:new Date(Date.parse(blocked)+1800000).toISOString()}]
 const result=await finish((await start()).searchParams.get('state'))
 assert.equal(result.headers.get('location'),origin+'/baimu/admin?google=connected#ajustes')
 assert.equal((await read('availability')).slots.includes(blocked),false)
 await buyLesson(f)
 const book=start=>({action:'book',start,goal:'Viajes',subject:'zh',market:'mx'})
 assert.equal((await send('portal',student,book(blocked))).status,409)
 assert.equal(calls.writes.length,0)
 f.store.conflicts=3
 assert.equal((await send('portal',student,book(first))).status,503)
 assert.equal(calls.writes.length,0)
 assert.equal((await portal()).student.balance,1)
 f.store.conflicts=1
 await portal(book(first))
 const booked=await portal()
 assert.equal(booked.student.balance,0)
 const [lesson]=booked.lessons
 assert.equal(lesson.meet,meet)
 assert.equal(lesson.start,first)
 assert.equal(calls.writes.length,1)
 const [create]=calls.writes
 assert.equal(create.committed,true)
 assert.equal(create.method,'POST')
 assert.equal(create.body.visibility,'private')
 assert.equal(create.body.id,'baimu'+lesson.id)
 assert.equal(create.body.conferenceData.createRequest.conferenceSolutionKey.type,'hangoutsMeet')
 assert.equal(create.body.attendees,undefined)
 await portal({action:'move',id:lesson.id,previousStart:first,start:second,subject:'zh',market:'mx'})
 const moved=await portal(),dashboard=await admin()
 assert.equal(moved.student.balance,0)
 assert.equal(moved.lessons[0].meet,meet)
 assert.equal(moved.lessons[0].start,second)
 assert.deepEqual(dashboard.orders.map(o=>[o.start,o.meet]),[[second,meet]])
 assert.deepEqual(calls.writes.map(w=>[w.method,w.committed]),[['POST',true],['PATCH',true]])
 assert.equal(calls.writes[1].body.conferenceData,undefined)
})
