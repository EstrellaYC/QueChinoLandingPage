import test from 'node:test'
import assert from 'node:assert/strict'
import {setupSender} from './mail-vault.mjs'

const origin='https://www.quechino.com'
const endpoint=origin+'/baimu/api/mail/setup'
const key='re_offline-fixture_1234567890'
const admin={admin:true,email:'owner@example.test'}
const receipt='455f680c-bf3c-4461-80e3-6c1d404ce713'

function fixture(t){
 const calls=[],writes=[],reads=[]
 let stored=null
 const store={
  async get(...args){reads.push(args);return stored},
  async set(...args){
   writes.push(args)
   if(stored!==null)return {modified:false}
   stored=args[1]
   return {modified:true}
  }
 }
 t.mock.method(globalThis,'fetch',async(url,init)=>{
  calls.push({url,...init})
  return Response.json({id:receipt})
 })
 async function send({url=endpoint,identity=admin,method='POST',headers={},body=JSON.stringify({key})}={}){
  const req=new Request(url,{method,headers:{origin,'content-type':'application/json; charset=utf-8',...headers},body:method==='GET'?undefined:body})
  const response=await setupSender(req,identity,store)
  assert.equal(response.headers.get('cache-control'),'private, no-store')
  assert.deepEqual(await response.json(),response.ok?{ok:true}:{error:'unavailable'})
  return response.status
 }
 return {send,store,calls,writes,reads,set:value=>{stored=value}}
}

test('Remitente · solo el docente puede activar desde la ruta y el origen exactos, con cuerpo limitado',async t=>{
 const {send,reads,calls,writes}=fixture(t)
 for(const [input,status] of [
  [{identity:null},403],[{identity:{admin:false}},403],[{identity:{admin:'true'}},403],
  [{method:'GET'},405],[{url:endpoint+'?a=1'},404],[{url:endpoint.replace('www.','')},404],
  [{headers:{origin:origin+'.invalid'}},403],[{headers:{'content-type':'text/plain'}},415],
  [{body:'{'},400],[{body:'null'},400],[{body:JSON.stringify({key,to:'other@example.test'})},400],
  [{body:JSON.stringify({key:key+'\n'})},400],[{body:JSON.stringify({key:'re_bad'})},400],
  [{headers:{'content-length':'513'}},413],[{body:'界'.repeat(171)},413]
 ])assert.equal(await send(input),status)
 assert.equal(reads.length+calls.length+writes.length,0)
})

test('Remitente · envío fijo sin datos del profesor, activación única y sin reemplazar lo guardado',async t=>{
 const {send,calls,writes,reads}=fixture(t)
 assert.equal(await send(),200)
 assert.deepEqual(reads,[['sender/v1',{type:'text',consistency:'strong'}]])
 assert.deepEqual(writes,[['sender/v1',key,{onlyIfNew:true}]])
 const [call]=calls
 assert.equal(call.url,'https://api.resend.com/emails')
 assert.equal(call.method,'POST')
 assert.equal(call.redirect,'error')
 assert.equal(call.headers.Authorization,'Bearer '+key)
 assert.match(call.headers['Idempotency-Key'],/^baimu-sender-[a-f0-9]{64}$/)
 const mail=JSON.parse(call.body)
 assert.equal(mail.from,'Báimù <baimu@quechino.com>')
 assert.deepEqual(mail.to,['baimu@quechino.com'])
 assert.deepEqual(Object.keys(mail).sort(),['from','subject','text','to'])
 assert.ok(!call.body.includes(key)&&!call.body.includes(admin.email))
 assert.equal(await send({body:JSON.stringify({key:key+'Other'})}),409)
 assert.equal(calls.length,1)
 assert.equal(writes.length,1)
})

test('Remitente · errores remotos o recibos sin identificador válido nunca activan la clave',async t=>{
 const {send,writes,store}=fixture(t)
 for(const reply of [()=>new Response(key,{status:403}),()=>Response.json({id:key}),()=>Response.json({})]){
  globalThis.fetch.mock.mockImplementationOnce(reply)
  assert.equal(await send(),502)
 }
 globalThis.fetch.mock.mockImplementationOnce(()=>{throw Error(key)})
 assert.equal(await send(),503)
 store.get=async()=>{throw Error(key)}
 assert.equal(await send(),503)
 assert.equal(writes.length,0)
})

test('Remitente · reintentos conservan la clave de idempotencia y los conflictos no pisan al ganador',async t=>{
 const {send,calls,store,set}=fixture(t)
 const write=store.set
 store.set=async()=>{throw Error(key)}
 assert.equal(await send(),503)
 store.set=async(...args)=>{set('another');return write(...args)}
 assert.equal(await send(),409)
 assert.equal(calls[0].headers['Idempotency-Key'],calls[1].headers['Idempotency-Key'])
 assert.equal(await store.get('sender/v1'),'another')
})
