// Run on the same compiled worker as production. No Stripe calls or stored students.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHmac} from 'node:crypto'
import initSqlJs from 'sql.js/dist/sql-asm.js'
import core from './dist/server/index.js'
import schema from './dist/server/schema.js'

const SQL=await initSqlJs()
const origin='https://example.test'
const secret='whsec_review_fixture'
const teacher={id:'teacher',admin:true}
const buyer={id:'student',email:'student@example.test'}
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
 const env={DB:{prepare,batch:list=>list.map(s=>s.run())},CLASS_TAX_MODE:'inclusive',
  PAYMENT_MODE:'test',OPEN_PACKAGES:'test',STRIPE_WEBHOOK_SECRET:secret,
  STRIPE_LINKS_JSON:JSON.stringify({mx_12:{id:'plink_sample',url:'https://buy.stripe.com/test_sample',
   total:499900,currency:'mxn',taxMode:'inclusive'}})}
 const now=Math.floor(Date.now()/1000)
 const start=now-70*60
 const pack={mode:'test',owner:buyer.id,id:'a'.repeat(48),kind:'pack',status:'pending',studentId:'student-id',
  subject:'zh',market:'mx',count:12,total:499900,currency:'mxn',lessonMinutes:60,taxMode:'inclusive',
  linkId:'plink_sample',created:start*1000,until:(start+35*60)*1000,url:'https://buy.stripe.com/test_sample'}
 const student={mode:'test',owner:buyer.id,id:pack.studentId,kind:'student',subject:'zh',market:'mx',
  lang:'es',zone:'America/Mexico_City',name:'Prueba',email:buyer.email}
 const access={mode:'test',owner:buyer.id,id:'login_test_'+buyer.id,kind:'access',studentId:student.id}
 for(const r of [student,access,pack]){
  db.run('INSERT INTO docs (id,kind,owner,body) VALUES(?,?,?,?)',[r.id,r.kind,r.owner,JSON.stringify(r)])
 }
 const readPack=()=>JSON.parse(prepare('SELECT body FROM docs WHERE id=?',[pack.id]).first().body)
 const request=async(path,actor,body,headers={})=>{
  const req=new Request(origin+'/api/'+path,{method:body?'POST':'GET',
   headers:{origin,'content-type':'application/json',...headers},body:body?JSON.stringify(body):undefined})
  const response=await core.fetch(req,env,{},actor)
  return {status:response.status,...await response.json()}
 }
 let index=0
 const send=async({session='one',intent=session,minute=36,processing=false,asyncPaid=false,tax='complete'}={})=>{
  const object={id:'cs_test_'+session,object:'checkout.session',mode:'payment',payment_link:pack.linkId,
   client_reference_id:pack.id,payment_intent:'pi_'+intent,amount_total:pack.total,amount_subtotal:pack.total,
   currency:pack.currency,total_details:{amount_tax:68952},automatic_tax:{enabled:true,status:tax},livemode:false,
   status:'complete',payment_status:processing?'unpaid':'paid'}
  const msg={type:asyncPaid?'checkout.session.async_payment_succeeded':'checkout.session.completed',
   id:'evt_fixture_'+(++index),created:start+60*minute,livemode:false,data:{object}}
  const signature=createHmac('sha256',secret).update(now+'.'+JSON.stringify(msg)).digest('hex')
  const result=await request('stripe',{},msg,{'stripe-signature':'t='+now+',v1='+signature})
  assert.equal(result.status,200)
 }
 return {send,readPack,view:()=>request('portal',buyer),resolve:(id,refunded)=>request('admin',teacher,
  {action:'resolvePayment',id,refunded}),alerts:async()=>(await request('admin',teacher)).paymentReviews}
}

test('Enlace vencido · revisar sin acreditar ni volver a ofrecer la URL, incluso tras reintentos y reembolso',async t=>{
 const {send,readPack,view,resolve,alerts}=fixture(t)
 await send()
 await send()
 const reviews=await alerts()
 assert.equal(reviews.length,1)
 const [review]=reviews
 assert.equal(review.reason,'late_uncredited')
 assert.equal(review.hold,true)
 assert.equal(readPack().holdId,review.id)
 assert.equal(readPack().url,undefined)
 assert.equal((await view()).student.balance,0)
 assert.equal((await view()).purchases[0].review,true)
 assert.equal((await view()).pendingUrl,undefined)
 assert.equal((await resolve(review.id,false)).status,409)
 assert.equal((await resolve(review.id,true)).status,200)
 await send()
 await send({processing:true,minute:12})
 assert.equal(readPack().status,'refunded')
 assert.equal((await view()).student.balance,0)
 assert.deepEqual(await alerts(),[])
})

test('Pago diferido · solo el intento iniciado en plazo recibe clases al confirmarse',async t=>{
 const {send,view,alerts,readPack}=fixture(t)
 await send({minute:12,processing:true})
 await send({session:'other',minute:10,processing:true})
 await send({session:'other',asyncPaid:true})
 await send({intent:'otherIntent',asyncPaid:true})
 assert.equal((await view()).student.balance,0)
 assert.equal((await alerts()).length,2)
 await send({asyncPaid:true})
 await send({asyncPaid:true})
 assert.equal((await view()).student.balance,12)
 assert.equal(readPack().paymentIntent,'pi_one')
 assert.equal((await alerts()).length,2)
})

test('Pago diferido · una sesión iniciada tarde nunca se beneficia de la excepción',async t=>{
 const {send,view,alerts}=fixture(t)
 await send({processing:true})
 await send({asyncPaid:true,minute:50})
 await send({session:'other',processing:true,minute:15})
 await send({intent:'other',processing:true,minute:10})
 await send({asyncPaid:true,minute:50})
 assert.equal((await view()).student.balance,0)
 assert.equal((await alerts())[0].hold,true)
})

test('Entrega fuera de orden · solo el mismo intento firmado en plazo concilia el éxito diferido',async t=>{
 const {send,view,alerts}=fixture(t)
 await send({asyncPaid:true})
 assert.equal((await view()).student.balance,0)
 await send({minute:14,processing:true})
 await send({asyncPaid:true})
 assert.equal((await view()).student.balance,12)
 assert.deepEqual(await alerts(),[])
})

test('La entrega tardía de un pago creado dentro del plazo respeta la marca de Stripe',async t=>{
 const {send,view,alerts}=fixture(t)
 await send({minute:34})
 assert.equal((await view()).student.balance,12)
 assert.deepEqual(await alerts(),[])
})

test('Un cálculo de IVA incompleto sigue sin acreditar clases',async t=>{
 const {send,view,alerts}=fixture(t)
 await send({minute:12,tax:'failed'})
 assert.equal((await view()).student.balance,0)
 assert.equal((await alerts())[0].reason,'amount')
})
