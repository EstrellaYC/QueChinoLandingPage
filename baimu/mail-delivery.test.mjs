import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {blobApp} from './blob-store.mjs'

const origin='https://www.quechino.com'
const email='local@example.test',password='for offline tests only'
const request={action:'requestCode',email,purpose:'signup',lang:'es'}
function fixture(conflicts=0){
 let bytes,version=0
 const store={
  async getWithMetadata(){
   return bytes?{data:Uint8Array.from(bytes).buffer,etag:String(version)}:null
  },
  async set(name,value,condition){
   if(conflicts>0){conflicts--;return {modified:false}}
   if(condition.onlyIfNew?bytes:condition.onlyIfMatch!==String(version))return {modified:false}
   bytes=Buffer.from(new Uint8Array(value));version++
   return {modified:true}
  }
 }
 const env={BAIMU_ORIGIN:origin,PAYMENT_MODE:'live',RESEND_API_KEY:'testing-only',MAIL_CODE_SECRET:'c'.repeat(64)}
 const send=(path,body,cookie='')=>blobApp(new Request(origin+'/baimu/api/'+path,{
  method:body?'POST':'GET',headers:{origin,cookie,'content-type':'application/json'},
  body:body?JSON.stringify(body):undefined
 }),env,{ip:'192.0.2.2'},store)
 return {env,send,revision:()=>version}
}

test('El correo sale una sola vez tras guardar el registro aunque Blobs reintente',async t=>{
 const {env,send,revision}=fixture(1)
 const sent=[]
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  assert.equal(url,'https://api.resend.com/emails')
  assert.equal(revision(),1)
  const message=JSON.parse(options.body)
  assert.equal(message.from,'Báimù <baimu@quechino.com>')
  sent.push(message.text.split('\n\n')[2])
  return Response.json({id:'ok'})
 })
 const result=await send('account',request)
 assert.equal(result.status,200)
 assert.equal(sent.length,1)
 assert.match(sent[0],/^\d{6}$/)
 const signup=await send('account',{action:'signup',email,password,otp:sent[0]})
 assert.equal(signup.status,200)
 assert.deepEqual(await signup.json(),{ok:true})
 const cookie=signup.headers.get('set-cookie').split(';')[0]
 const portal=await (await send('portal',null,cookie)).json()
 assert.equal(portal.signedIn,true)
 assert.equal(portal.emailCodes,true)
 assert.equal(portal.emailVerificationPending,false)
 assert.equal(portal.libraryAccess,false)
 assert.equal(JSON.stringify(portal).includes(env.RESEND_API_KEY),false)
 assert.equal(JSON.stringify(portal).includes(env.MAIL_CODE_SECRET),false)
 env.REQUIRE_EMAIL_CODES=true
 delete env.MAIL_CODE_SECRET
 assert.equal((await send('account',{action:'signup',email:'other@example.test',password})).status,503)
 assert.equal((await send('account',{action:'signin',email,password})).status,200)
 assert.equal(sent.length,1)
})

test('No se anuncia un envío si el proveedor falla o si no se puede guardar el código',async t=>{
 let calls=0
 t.mock.method(globalThis,'fetch',async()=>{calls++;return new Response(null,{status:403})})
 const blocked=await fixture(3).send('account',request)
 assert.equal(blocked.ok,false)
 assert.equal(calls,0)
 const {env,send}=fixture()
 const failed=await send('account',request)
 assert.equal(failed.status,503)
 assert.equal(failed.headers.get('set-cookie'),null)
 assert.equal(calls,1)
 delete env.RESEND_API_KEY
 const portal=await (await send('portal')).json()
 assert.equal(portal.emailCodes,false)
 assert.equal(portal.signedIn,false)
 assert.equal((await send('account',request)).status,503)
 assert.equal(calls,1)
})

test('Producción fija el organizador de Meet en la cuenta de Báimù',()=>{
 const source=readFileSync(new URL('../netlify/functions/baimu.mjs',import.meta.url),'utf8')
 const digest=createHash('sha256').update('baimu/teacher/email/v1/baimu@quechino.com').digest('hex')
 assert.ok(source.includes("env.GOOGLE_TEACHER_DIGEST='"+digest+"'"))
 assert.ok(source.includes("env.GOOGLE_TEACHER_EMAIL='baimu@quechino.com'"))
})
