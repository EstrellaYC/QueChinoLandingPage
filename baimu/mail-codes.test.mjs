import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import initSqlJs from 'sql.js/dist/sql-asm.js'
import {accountRoute,resolveIdentity} from './account.mjs'
import {emailCodesReady} from './mail-codes.mjs'

const SQL=await initSqlJs()
const schema=readFileSync(new URL('./drizzle/0001_auth.sql',import.meta.url),'utf8')
const origin='https://school.example.test',email='student@example.test',password='local testing only'
const path=origin+'/baimu/api/account'
const request=(purpose='signup',extra={})=>({action:'requestCode',purpose,email,...extra})
const signup=otp=>({action:'signup',email,password,otp})
const expected={ok:true,expiresIn:600,retryAfter:60}

function fixture(t){
 const db=new SQL.Database()
 db.run(schema)
 t.after(()=>db.close())
 let now=Date.UTC(2030,2,5,10)
 t.mock.method(Date,'now',()=>now)
 const advance=ms=>{now+=ms}
 const outbox=[],pending=[]
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  assert.equal(url,'https://api.resend.com/emails')
  assert.equal(init.method,'POST')
  assert.equal(init.redirect,'error')
  assert.equal(init.headers.Authorization,'Bearer test-only')
  const body=JSON.parse(init.body)
  assert.equal(body.from,'Báimù <baimu@quechino.com>')
  const otp=body.text.split('\n\n')[2]
  assert.match(otp,/^\d{6}$/)
  assert.equal(body.subject.includes(otp),false)
  outbox.push({...body,otp,key:init.headers['Idempotency-Key']})
  return Response.json({id:'offline'})
 })
 const env={RESEND_API_KEY:'test-only',MAIL_CODE_SECRET:'a'.repeat(40),
  sendAfterCommit:task=>pending.push(task),
  DB:{prepare:sql=>({bind(...values){
   const run=()=>{
    const s=db.prepare(sql)
    try{
     s.bind(values)
     return s.step()?s.getAsObject():null
    }finally{s.free()}
   }
   return {first:run,run}
  }}),async batch(jobs){for(const j of jobs)j.run()}}
 }
 const send=async(body,cookie='',ip='192.0.2.10')=>{
  const res=await accountRoute(new Request(path,{method:'POST',
   headers:{origin,cookie,'Content-Type':'application/json'},body:JSON.stringify(body)}),env,ip)
  return {status:res.status,json:await res.json(),cookie:res.headers.get('set-cookie')?.split(';')[0]}
 }
 const identity=cookie=>resolveIdentity(new Request(path,{headers:{cookie}}),env)
 const deliver=async()=>{await pending.shift()();return outbox.at(-1)}
 return {env,db,advance,outbox,pending,send,identity,deliver}
}

test('Correo · alta verificada después de confirmar el envío, recuperación de un uso y sesiones revocadas',async t=>{
 const {db,env,send,identity,deliver,outbox,pending}=fixture(t)
 assert.ok(emailCodesReady(env))
 const start=await send(request('signup',{email:'  STUDENT@EXAMPLE.TEST ',lang:'zh'}))
 assert.deepEqual(start.json,expected)
 assert.equal(start.cookie,undefined)
 assert.equal(outbox.length,0)
 assert.equal(pending.length,1)
 assert.equal(db.exec('SELECT * FROM auth_users').length,0)
 const letter=await deliver()
 assert.match(letter.subject,/验证/)
 assert.deepEqual(letter.to,[email])
 const state=JSON.parse(db.exec('SELECT body FROM auth_states')[0].values[0][0])
 assert.deepEqual(Object.keys(state).sort(),['nonce','proof','tries'])
 assert.equal((await send(signup())).json.error,'otp')
 assert.equal((await send({...signup(letter.otp),email:'another@example.test'})).json.error,'otp')
 assert.equal((await send({...signup(letter.otp),action:'recover'})).json.error,'otp')
 assert.equal(db.exec('SELECT * FROM auth_users').length,0)
 const user=await send(signup(letter.otp))
 assert.deepEqual(user.json,{ok:true})
 assert.equal((await identity(user.cookie)).email,email)
 assert.equal((await send(signup(letter.otp))).json.error,'otp')
 assert.deepEqual((await send(request('recover',{lang:'en'}))).json,expected)
 const mail=await deliver()
 assert.match(mail.subject,/Reset/)
 const reset={action:'recover',email,otp:mail.otp,password:'different test password'}
 const changed=await send(reset)
 assert.deepEqual(changed.json,{ok:true})
 assert.equal(await identity(user.cookie),null)
 assert.equal((await identity(changed.cookie)).email,email)
 assert.equal((await send(reset)).json.error,'otp')
 assert.equal((await send({action:'signin',email,password})).status,401)
 assert.equal((await send({action:'signin',email,password:reset.password})).status,200)
})

test('Correo · 5 intentos, enfriamiento de 60 segundos, caducidad de 10 minutos y cupo por dirección',async t=>{
 const {send,advance,deliver,pending}=fixture(t)
 await send(request())
 const first=await deliver()
 assert.match(first.subject,/Confirma/)
 const wrong=first.otp==='000000'?'000001':'000000'
 for(let i=0;i<5;i++)assert.equal((await send(signup(wrong))).json.error,'otp')
 assert.equal((await send(signup(first.otp))).json.error,'otp')
 advance(59999)
 assert.equal((await send(request())).status,429)
 assert.equal(pending.length,0)
 advance(1)
 assert.equal((await send(request())).status,200)
 const second=await deliver()
 assert.notEqual(second.key,first.key)
 advance(600000)
 assert.equal((await send(signup(second.otp))).json.error,'otp')
 for(let i=0;i<2;i++){
  assert.equal((await send(request())).status,200)
  advance(60000)
 }
 assert.equal((await send(request(),'','192.0.2.11')).status,429)
})

test('Correo · cupo por IP sin bloquear el inicio de sesión normal',async t=>{
 const {send,pending}=fixture(t)
 for(let i=0;i<20;i++){
  assert.deepEqual((await send(request('recover',{email:'absent'+i+'@example.test'}))).json,expected)
 }
 assert.equal(pending.length,0)
 assert.equal((await send(request())).status,429)
 assert.equal((await send({action:'signin',email,password})).status,401)
 assert.equal((await send(request(),'','192.0.2.11')).status,200)
})

test('Correo · el código anterior solo se sustituye tras verificar la cuenta desde la sesión del alumno',async t=>{
 const {env,send,identity,deliver,pending}=fixture(t)
 delete env.RESEND_API_KEY
 assert.equal(emailCodesReady(env),false)
 assert.equal((await send(request())).status,503)
 assert.equal((await send(signup('000000'))).status,503)
 const first=await send(signup())
 assert.ok(first.json.recoveryCode)
 env.RESEND_API_KEY='test-only'
 assert.deepEqual((await send(request('recover'))).json,expected)
 assert.equal(pending.length,0)
 const oldRecovery=await send({action:'recover',email,password,recoveryCode:first.json.recoveryCode})
 assert.ok(oldRecovery.json.recoveryCode)
 assert.equal(await identity(first.cookie),null)
 assert.equal((await identity(oldRecovery.cookie)).emailVerificationPending,true)
 assert.equal((await send(request('verify'))).status,401)
 assert.equal((await send(request('verify',{email:'someone@example.test'}),oldRecovery.cookie)).status,401)
 assert.deepEqual((await send(request('verify'),oldRecovery.cookie)).json,expected)
 const letter=await deliver()
 const verify={action:'verifyEmail',email,otp:letter.otp}
 assert.equal((await send(verify)).status,401)
 assert.equal((await send(verify,oldRecovery.cookie)).status,200)
 assert.equal((await identity(oldRecovery.cookie)).email,email)
 assert.equal((await send({action:'recover',email,password,recoveryCode:oldRecovery.json.recoveryCode})).status,401)
 assert.equal((await send({action:'signin',email,password})).status,200)
})

test('Correo · sin programa de entrega se rechaza el envío y el error del proveedor no expone claves',async t=>{
 const {env,send,pending}=fixture(t)
 const schedule=env.sendAfterCommit
 delete env.sendAfterCommit
 assert.equal((await send(request())).status,503)
 env.sendAfterCommit=schedule
 assert.deepEqual((await send(request())).json,expected)
 globalThis.fetch.mock.mockImplementationOnce(async()=>new Response('private test detail',{status:403}))
 await assert.rejects(pending.shift()(),{message:'Email delivery unavailable'})
})
