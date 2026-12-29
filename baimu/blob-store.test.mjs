import {test} from 'node:test'
import assert from 'node:assert/strict'
import {blobApp} from './blob-store.mjs'
import {createHash} from 'node:crypto'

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
 assert.equal((await send(store,'admin',null,teacher)).status,200)
 assert.equal((await send(store,'admin?admin=1&ref='+ref,null,other)).status,403)
 assert.equal((await send(store,'admin',null,'baimu_session='+ref)).status,403)
 const differentBrowser=cookie(await send(store,'account',{...student('teacher'),action:'signin'}))
 assert.equal((await read(differentBrowser)).accountRef,ref)
 assert.equal((await read(differentBrowser)).isOwner,true)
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
 assert.equal((await send(store,'stripe',{})).status,503)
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
