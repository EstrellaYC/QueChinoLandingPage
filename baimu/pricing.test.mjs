// Run after "cd baimu && node build.mjs". All payment and calendar calls are local fakes.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHmac} from 'node:crypto'
import initSqlJs from 'sql.js/dist/sql-asm.js'
import core from './dist/server/index.js'
import schema from './dist/server/schema.js'
import {tariffs} from './tariffs.mjs'
import {googleSyncEvent} from './google-events.mjs'

const origin='https://example.test'
const secret='whsec_local_fixture'
const SQL=await initSqlJs()

function fixture(t){
 const db=new SQL.Database()
 t.after(()=>db.close())
 db.run(schema)
 const prepare=(sql,args=[])=>{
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
 const DB={prepare,batch:list=>list.map(s=>s.run())}
 const env={DB,CLASS_TAX_MODE:'inclusive',PAYMENT_MODE:'test',OPEN_PACKAGES:'test',
  STRIPE_RESTRICTED_KEY:'rk_test_local_fixture',STRIPE_WEBHOOK_SECRET:secret}
 const identity={id:'student',email:'student@example.test'}
 const request=async(path,params,actor=identity,headers={})=>{
  const req=new Request(origin+'/api/'+path,{method:params?'POST':'GET',
   headers:{origin,'content-type':'application/json',...headers},body:params?JSON.stringify(params):undefined})
  const response=await core.fetch(req,env,{},actor)
  return {status:response.status,...await response.json()}
 }
 const records=kind=>prepare('SELECT body FROM docs WHERE kind=?',[kind]).run().results.map(r=>JSON.parse(r.body))
 const sendEvent=async pack=>{
  const object={id:pack.session,object:'checkout.session',payment_link:null,metadata:{orderId:pack.id},
   mode:'payment',status:'complete',payment_status:'paid',payment_intent:'pi_fixture',livemode:false,
   amount_total:pack.total,amount_subtotal:pack.total,currency:pack.currency,automatic_tax:{enabled:true,status:'complete'}}
  const msg={type:'checkout.session.completed',id:'evt_fixture',livemode:false,data:{object}}
  const at=Math.floor(Date.now()/1000)
  const signature=createHmac('sha256',secret).update(at+'.'+JSON.stringify(msg)).digest('hex')
  return request('stripe',msg,{}, {'stripe-signature':'t='+at+',v1='+signature})
 }
 return {request,records,sendEvent,db}
}

test('Server, private dashboard and public availability agree on both markets',async t=>{
 const {request}=fixture(t)
 const config=await request('config')
 assert.deepEqual(config.tariffs,tariffs)
 assert.deepEqual(tariffs.mx.plans,{1:60000,4:200000,8:360000,12:499900})
 assert.deepEqual(tariffs.intl.plans,{1:3300,4:11200,8:20000,12:27000})
 assert.equal(config.settings.prices.one,60000)
 assert.equal((await request('availability')).lessonMinutes,60)
 for(const region of ['mx','intl']){
  const rates=tariffs[region]
  assert.equal('trial' in rates,false)
  const view=await request('portal?subject=zh&market='+region)
  assert.equal(view.lessonMinutes,60)
  assert.deepEqual(view.plans,rates.plans)
 }
 const admin=await request('admin',null,{id:'teacher',admin:true})
 assert.deepEqual(admin.tariffs,tariffs)
 for(const p of Object.values(admin.policyDraft))assert.match(p,/60 (min|分)/)
})

test('A single inclusive charge of 4,999 MXN buys 12 full hours, including after moving one lesson',async t=>{
 const {request,records,sendEvent,db}=fixture(t)
 const teacher={id:'teacher',admin:true}
 const {settings,policyDraft}=await request('admin',null,teacher)
 const saved=await request('admin',{action:'settings',settings:{...settings,salesOpen:true,policy:policyDraft}},teacher)
 assert.equal(saved.status,200)
 const profile={market:'mx',subject:'zh',lang:'es'}
 assert.equal((await request('portal',{...profile,action:'register',name:'Estudiante',zone:'America/Mexico_City'})).status,200)
 const view=await request('portal')
 const buy={...profile,action:'buy',count:12,unitPrice:view.unitPrice,amount:view.plans[12],lessonMinutes:view.lessonMinutes,
  accept:true,policyVersion:view.policyVersion,taxMode:view.taxMode}
 const calls=[]
 t.mock.method(globalThis,'fetch',async(url,{body})=>{
  calls.push({url,body})
  return Response.json({id:'cs_test_fixture',url:'https://checkout.stripe.com/test',livemode:false,
   client_reference_id:body.get('client_reference_id'),amount_total:499900,currency:'mxn'})
 })
 for(const invalid of [{amount:570000},{amount:480000},{amount:499896},{lessonMinutes:50}]){
  assert.equal((await request('portal',{...buy,...invalid})).status,409)
 }
 assert.equal(calls.length,0)
 const purchase=await request('portal',buy)
 assert.equal(purchase.status,200)
 const [{body,url}]=calls
 assert.equal(url,'https://api.stripe.com/v1/checkout/sessions')
 assert.equal(body.get('line_items[0][quantity]'),'1')
 assert.equal(body.get('line_items[0][price_data][unit_amount]'),'499900')
 assert.equal(body.get('line_items[0][price_data][tax_behavior]'),'inclusive')
 assert.match(body.get('line_items[0][price_data][product_data][name]'),/12 × 60 min/)
 const [pack]=records('pack')
 assert.equal(pack.lessonMinutes,60)
 assert.equal((await request('portal')).pendingUrl,purchase.url)
 const setPending=p=>db.run('UPDATE docs SET body=? WHERE id=?',[JSON.stringify(p),p.id])
 setPending({...pack,total:570000,lessonMinutes:50})
 assert.equal((await request('portal')).pendingUrl,undefined)
 assert.equal((await request('portal',buy)).status,409)
 setPending(pack)
 assert.equal((await request('portal',buy)).url,purchase.url)
 assert.equal(calls.length,1)
 assert.equal((await sendEvent(pack)).status,200)
 assert.equal((await sendEvent(pack)).status,200)
 const paid=await request('portal')
 assert.equal(paid.student.balance,12)
 assert.equal(paid.purchases[0].total,499900)
 const [first,second]=paid.slots
 assert.equal((await request('portal',{action:'book',start:first,goal:'Viajes'})).status,200)
 const booked=await request('portal')
 assert.equal(booked.student.balance,11)
 assert.equal(booked.slots.includes(first),false)
 const [lesson]=booked.lessons
 assert.equal(Date.parse(lesson.end)-Date.parse(first),3600000)
 assert.equal((await request('portal',{action:'move',id:lesson.id,previousStart:first,start:second})).status,200)
 const moved=await request('portal')
 assert.equal(moved.student.balance,11)
 assert.equal(moved.slots.includes(first),true)
 assert.equal(moved.slots.includes(second),false)
 assert.equal(Date.parse(moved.lessons[0].end)-Date.parse(second),3600000)
})

test('Meet preserves a 60-minute booking and accepts previous 50-minute appointments',async()=>{
 for(const minutes of [50,60]){
  const start='2030-01-02T15:00:00.000Z',end=new Date(Date.parse(start)+minutes*60000).toISOString()
  const order={id:'f'.repeat(48),start,end}
  const confirm=async(_path,opts)=>{
   if(!opts.method)throw Object.assign(Error(),{status:404})
   assert.equal(opts.body.end.dateTime,end)
   return {...opts.body,status:'confirmed',hangoutLink:'https://meet.google.com/abc-defg-hij'}
  }
  const synced=await googleSyncEvent(confirm,order)
  assert.equal(synced.meet,'https://meet.google.com/abc-defg-hij')
 }
})
