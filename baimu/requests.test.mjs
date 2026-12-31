import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {test} from 'node:test'
import {blobApp} from './blob-store.mjs'

const origin='https://example.test'
const form={service:'group',lang:'es',name:'Ana Silva',email:'ana.inbox@example.test',
 details:'Nivel HSK 1 · miércoles 17:00\nMi objetivo es conversar.',consent:true}

// Each test uses a private SQLite image and the production compare-and-swap adapter.
function fixture(t){
 let bytes,version=0
 const store={
  async getWithMetadata(key,opts){
   assert.equal(key,'school.sqlite')
   assert.equal(opts.type,'arrayBuffer')
   return bytes?{data:bytes.slice().buffer,etag:String(version)}:null
  },
  async set(key,data,condition){
   assert.equal(key,'school.sqlite')
   const modified=condition.onlyIfNew?!bytes:condition.onlyIfMatch===String(version)
   if(modified){bytes=new Uint8Array(data);version++}
   return {modified}
  }
 }
 const env={BAIMU_ORIGIN:origin,PAYMENT_MODE:'live'}
 const now=Date.now()
 t.mock.method(Date,'now',()=>now)
 const network=t.mock.method(globalThis,'fetch',async()=>{throw Error('No external requests in local tests')})
 t.after(()=>assert.equal(network.mock.callCount(),0))
 async function send({path='requests',cookie='',body,method=body===undefined?'GET':'POST',headers={},ip='192.0.2.1'}={}){
  const req=new Request(origin+'/baimu/api/'+path,{method,headers:{origin,'content-type':'application/json',cookie,...headers},
    body:typeof body==='string'?body:JSON.stringify(body)})
  return blobApp(req,env,{ip},store)
 }
 async function expect(status,opts){
  const res=await send(opts)
  assert.equal(res.status,status,opts?.path||'requests')
  assert.match(res.headers.get('cache-control')||'',/no-store/)
  return res.json()
 }
 async function signup(name){
  const response=await send({path:'account',body:{action:'signup',email:name+'@example.test',password:'request-test-only-password'}})
  assert.equal(response.status,200)
  return response.headers.get('set-cookie').split(';')[0]
 }
 async function owner(){
  const cookie=await signup('teacher')
  const {accountRef}=await expect(200,{path:'portal?admin=1',cookie})
  assert.match(accountRef,/^QC-[0-9A-F]{32}$/)
  env.BAIMU_OWNER_DIGEST=createHash('sha256').update(accountRef).digest('hex')
  return cookie
 }
 return {signup,owner,expect}
}

test('Solicitudes · alta pública idempotente y bandeja exclusiva del profesor',async t=>{
 const {signup,owner,expect}=fixture(t)
 const teacher=await owner(),student=await signup('student')
 assert.deepEqual(await expect(200,{cookie:teacher}),{requests:[],more:false})
 const untrusted={...form,email:'  ANA.INBOX@example.test ',name:' Ana Silva ',details:' '+form.details+'\n',
  state:'done',kind:'order',admin:true,paid:true,reference:'client-value',id:'fake-id'}
 const [first,retry]=await Promise.all([expect(200,{body:untrusted}),expect(200,{cookie:student,body:form})])
 assert.deepEqual(first,retry)
 assert.deepEqual(Object.keys(first).sort(),['id','ok'])
 assert.equal(first.ok,true)
 assert.match(first.id,/^[a-f0-9]{12}$/)
 const inbox=await expect(200,{cookie:teacher})
 assert.equal(inbox.more,false)
 assert.equal(inbox.requests.length,1)
 const [item]=inbox.requests
 assert.match(item.id,/^inq_[0-9a-f]{32}$/)
 assert.equal(item.reference,first.id)
 assert.equal(item.kind,'inquiry')
 assert.equal(item.state,'new')
 for(const [key,value] of Object.entries(form))assert.equal(item[key],value)
 assert.equal(item.admin,undefined)
 assert.equal(item.paid,undefined)
 for(const cookie of ['',student]){
  for(const path of ['requests','requests?state=done','requests?admin=1&id='+item.id]){
   assert.deepEqual(await expect(403,{cookie,path}),{error:'closed'})
  }
  for(const path of ['portal','config','availability']){
   const visible=JSON.stringify(await expect(200,{path,cookie}))
   for(const privateValue of [item.id,item.reference,item.email,item.name,'Mi objetivo es conversar.']){
    assert.equal(visible.includes(privateValue),false,path)
   }
  }
  for(const id of [item.id,first.id]){
   assert.deepEqual(await expect(403,{cookie,body:{action:'setState',id,state:'done'}}),{error:'closed'})
  }
 }
 const dashboard=await expect(200,{cookie:teacher,path:'admin'})
 assert.deepEqual(dashboard.orders,[])
 assert.deepEqual(dashboard.students,[])
 assert.equal(JSON.stringify(dashboard).includes(item.details),false)
 const setState=state=>expect(200,{cookie:teacher,body:{action:'setState',id:item.id,state}})
 const done=()=>expect(200,{cookie:teacher,path:'requests?state=done'})
 assert.deepEqual(await setState('done'),{ok:true})
 assert.deepEqual(await expect(200,{body:form}),first)
 assert.deepEqual(await expect(200,{cookie:teacher}),{requests:[],more:false})
 const closed=(await done()).requests
 assert.equal(closed.length,1)
 assert.equal(closed[0].state,'done')
 assert.equal(closed[0].reference,first.id)
 assert.deepEqual(await setState('new'),{ok:true})
 assert.deepEqual(await done(),{requests:[],more:false})
 assert.equal((await expect(200,{cookie:teacher})).requests[0].id,item.id)
 await expect(200,{path:'account',cookie:teacher,body:{action:'signout'}})
 await expect(403,{cookie:teacher})
})

test('Solicitudes · valida el consentimiento, los datos, el origen y las acciones sin guardar basura',async t=>{
 const {expect,owner}=fixture(t)
 const cookie=await owner()
 for(const change of [{name:' '},{name:'A'},{name:'A'.repeat(91)},{name:'Ana\nOtra'},
   {email:'sin-arroba'},{email:'a@b.c,otro@b.c'},{email:'a'.repeat(255)+'@b.c'},
   {service:'private'},{lang:'fr'},{consent:false},{consent:'true'},{details:'corto'},
   {details:'。'.repeat(1201)},{details:'mensaje\u0000 privado'}]){
  await expect(400,{body:{...form,...change}})
 }
 for(const body of ['{','[]','null','"texto"'])await expect(400,{body})
 await expect(405,{method:'DELETE',cookie})
 await expect(403,{body:form,headers:{origin:'https://other.example'}})
 await expect(415,{body:form,headers:{'content-type':'text/plain'}})
 await expect(413,{body:' '.repeat(8200)})
 for(const query of ['state=bot','page=-1','page=1.5','page=100001'])await expect(400,{path:'requests?'+query,cookie})
 const update={action:'setState',state:'done',id:'inq_'+'a'.repeat(32)}
 for(const change of [{action:'delete'},{state:'other'},{id:'public-reference'}]){
  await expect(400,{cookie,body:{...update,...change}})
 }
 assert.deepEqual(await expect(404,{cookie,body:update}),{error:'missing'})
 assert.deepEqual(await expect(200,{cookie}),{requests:[],more:false})
})

test('Solicitudes · paginación por fecha, todos los servicios y límite por dirección de red',async t=>{
 const {expect,owner}=fixture(t)
 const cookie=await owner(),ids=[]
 const make=i=>({...form,service:['group','course','mentoring','interpretation'][i%4],
  lang:['es','en','zh'][i%3],email:'student'+i+'@example.test',details:'我的目标是学习西班牙语 '+i})
 for(let i=0;i<21;i++){
  const ip=i<15?'192.0.2.11':'192.0.2.12'
  ids.push((await expect(200,{ip,body:make(i)})).id)
 }
 assert.deepEqual(await expect(429,{ip:'192.0.2.11',body:make(23)}),{error:'rate'})
 const first=await expect(200,{cookie}),last=await expect(200,{path:'requests?page=1',cookie})
 assert.equal(first.more,true)
 assert.equal(first.requests.length,20)
 assert.equal(last.more,false)
 assert.deepEqual([...first.requests,...last.requests].map(x=>x.reference),ids.reverse())
})

test('Solicitudes · el límite por correo se comparte entre redes y normaliza mayúsculas',async t=>{
 const {expect}=fixture(t)
 for(let i=0;i<8;i++)await expect(200,{body:{...form,details:form.details+' '+i}})
 assert.deepEqual(await expect(429,{ip:'192.0.2.30',body:{...form,email:form.email.toUpperCase()}}),{error:'rate'})
})
