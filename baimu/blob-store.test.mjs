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

test('Biblioteca · el catálogo, las lecciones y el PDF exigen perfil y sesión vigente, sin exigir pago',async t=>{
 const {store,reads,pdf,manifest,signup,get,catalog,denied}=libraryFixture(t)
 await denied('',401)
 const ada=await signup('ada')
 await denied(ada,403)
 assert.equal((await send(store,'portal',profile('Ada'),ada)).status,200)
 const study=await (await send(store,'study',null,ada)).json()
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
 const {store,signup,catalog,mark}=libraryFixture(t)
 const ada=await signup('ada'),leo=await signup('leo')
 assert.equal((await send(store,'portal',profile('Ada'),ada)).status,200)
 assert.equal((await send(store,'portal',profile('Leo'),leo)).status,200)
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
 const {store,signup,catalog,mark,denied}=libraryFixture(t)
 const teacher=await signup('teacher'),ada=await signup('ada')
 const {accountRef}=await (await send(store,'portal?admin=1',null,teacher)).json()
 env.BAIMU_OWNER_DIGEST=createHash('sha256').update(accountRef).digest('hex')
 assert.equal((await send(store,'portal',profile('Ada'),ada)).status,200)
 const {account}=await catalog(ada)
 const pause=paused=>send(store,'admin',{action:'pauseStudent',id:account,paused},teacher)
 assert.equal((await mark(ada,account,'1-5')).status,200)
 assert.equal((await pause(true)).status,200)
 await denied(ada,403)
 assert.equal((await mark(ada,account,'1-7')).status,403)
 assert.equal((await pause(false)).status,200)
 assert.deepEqual((await catalog(ada)).done,['1-5'])
})
