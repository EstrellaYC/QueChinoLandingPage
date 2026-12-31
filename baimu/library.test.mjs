import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {test} from 'node:test'
import {privateShelf,libraryRoute,libraryAccess} from './library.mjs'
import {edition} from './edition.mjs'
import {previousFiles} from './previous-edition.mjs'

const hash=data=>createHash('sha256').update(data).digest('hex')
const encode=text=>new TextEncoder().encode(text)
const base='https://example.test/baimu/api/library'

function fixture(previousFiles){
 const blobs=new Map()
 const store={
  async getMetadata(key){return blobs.has(key)?{etag:'fixture'}:null},
  async get(key,options){
   assert.equal(options.type,'arrayBuffer')
   return blobs.get(key)?.slice(0)??null
  },
  async set(key,body,options){
   assert.equal(options.onlyIfNew,true)
   if(blobs.has(key))return {modified:false}
   blobs.set(key,body.slice(0))
   return {modified:true}
  }
 }
 const token='a'.repeat(64)
 const parts=[encode('{"levels":[{"id":1}]}'),encode('%PDF-1.7\n'),Uint8Array.of(0,128,255,37,37,69,79,70)]
 const file=(id,level,type,chunks)=>({id,level,type,size:chunks.reduce((total,c)=>total+c.length,0),
  parts:chunks.map(c=>({size:c.length,sha:hash(c)}))})
 const files=[file('lessons',0,'lessons',[parts[0]]),file('v1-book',1,'book',parts.slice(1))]
 const shelf=privateShelf(store,{files,publisher:hash(token)},previousFiles)
 function post(part,body,authorization='Bearer '+token,length=body?.length??0){
  return shelf.install(new Request(base+'/install?part='+part,{method:'POST',body,
   headers:{authorization,'content-length':String(length)}}))
 }
 const upload=index=>post(hash(parts[index]),parts[index])
 const identity={id:'fake-owner',admin:true}
 const DB={prepare(){return {bind(id,kind,owner){
  const row={id,kind,owner,mode:'live',studentId:'fake-profile',paused:false}
  return {first:async()=>({body:JSON.stringify(row)})}
 }}}}
 const get=(path,init)=>libraryRoute(new Request(base+path,init),{DB,LIBRARY:shelf},identity)
 return {shelf,parts,blobs,post,upload,get,files}
}

test('Biblioteca · la instalación solo acepta partes del despliegue con autorización, tamaño y contenido correctos',async()=>{
 const {shelf,parts,blobs,post,upload}=fixture()
 const chunk=parts[0],id=hash(chunk)
 assert.equal((await shelf.install(new Request(base))).status,405)
 for(const auth of ['','Bearer '+'b'.repeat(64)]){
  for(const key of [id,'status','pending','finish'])assert.equal((await post(key,chunk,auth)).status,403)
 }
 assert.equal((await post(hash('other'),chunk)).status,404)
 assert.equal((await post(id,chunk,undefined,chunk.length+1)).status,413)
 assert.equal((await post(id,chunk.slice(1),undefined,chunk.length)).status,422)
 assert.equal((await post(id,new Uint8Array(chunk.length))).status,422)
 assert.equal(blobs.size,0)
 assert.deepEqual(await (await upload(0)).json(),{verified:id})
 assert.equal(blobs.size,1)
 assert.equal(await shelf.ready(),false)
})

test('Biblioteca · la edición parcial queda cerrada y los PDF se ensamblan en orden al publicar',async()=>{
 const {shelf,parts,blobs,post,upload,get}=fixture()
 for(const i of [2,0])assert.equal((await upload(i)).status,200)
 assert.equal((await post('finish')).status,409)
 assert.equal((await (await post('status')).json()).ready,false)
 for(const path of ['','/lessons','/books/v1-book.pdf'])assert.equal((await get(path)).status,503)
 assert.equal((await upload(1)).status,200)
 assert.equal(await shelf.ready(),false)
 const complete=await (await post('finish')).json()
 assert.equal(complete.ready,true)
 assert.equal(await shelf.ready(),true)
 assert.deepEqual(await (await post('status')).json(),complete)
 const catalog=await (await get('')).json()
 assert.deepEqual(catalog.books,[{id:'v1-book',level:1,type:'book',size:parts[1].length+parts[2].length}])
 assert.deepEqual(await (await get('/lessons')).json(),{levels:[{id:1}]})
 const response=await get('/books/v1-book.pdf')
 assert.equal(response.status,200)
 assert.deepEqual(new Uint8Array(await response.arrayBuffer()),Uint8Array.from([...parts[1],...parts[2]]))
 const snapshot=structuredClone(blobs)
 assert.equal((await upload(1)).status,409)
 assert.equal((await post('finish')).status,409)
 assert.deepEqual(blobs,snapshot)
})

test('Biblioteca · sirve la edición anterior completa hasta verificar el último archivo nuevo',async()=>{
 const old=structuredClone(fixture().files)
 const oldLessons=encode('{"levels":[{"id":1,"old":true}]}')
 const oldPDF=encode('%PDF-1.7 ejemplo')
 for(const [i,content] of [oldLessons,oldPDF].entries()){
  old[i].parts=[{sha:hash(content),size:content.length}]
  old[i].size=content.length
 }
 const {blobs,parts,upload,post,get}=fixture(old)
 for(const content of [oldLessons,oldPDF])blobs.set('part/'+hash(content),content.buffer)
 assert.equal((await get('')).status,503)
 blobs.set('ready/'+hash(JSON.stringify(old)),'complete')
 await upload(0)
 await upload(1)
 assert.deepEqual((await (await post('pending')).json()).pending,[hash(parts[2])])
 assert.equal((await post('finish')).status,409)
 assert.equal((await (await get('')).json()).books[0].size,oldPDF.length)
 const prior=(await (await get('')).json()).version
 assert.equal((await get('/lessons?version='+prior)).status,200)
 assert.equal((await (await get('/lessons')).json()).levels[0].old,true)
 assert.equal(await (await get('/books/v1-book.pdf')).text(),'%PDF-1.7 ejemplo')
 await upload(2)
 assert.equal((await (await get('/lessons')).json()).levels[0].old,true)
 assert.equal((await post('finish')).status,200)
 assert.equal((await get('/lessons?version='+prior)).status,409)
 const latest=(await (await get('')).json()).version
 assert.equal((await get('/lessons?version='+latest)).status,200)
 assert.deepEqual(await (await get('/lessons')).json(),{levels:[{id:1}]})
 assert.equal((await (await get('')).json()).books[0].size,parts[1].length+parts[2].length)
})

test('Biblioteca · se recuperan las lecciones largas sin truncar texto multibyte y las planas por nivel',async()=>{
 const source=encode('{"title":"笔画"}'),pdf=encode('%PDF-1.7 ejemplo')
 const files=[{id:'lessons',level:0,type:'lessons',parts:[source.slice(0,11),source.slice(11)]},
  {id:'v7-writing',level:7,type:'writing',parts:[pdf]}]
 const parts=new Map()
 for(const file of files){
  file.size=file.parts.reduce((sum,p)=>sum+p.byteLength,0)
  file.parts=file.parts.map(p=>{
   const sha=hash(p)
   parts.set('part/'+sha,p.buffer)
   return {size:p.byteLength,sha}
  })
 }
 const shelf=privateShelf({get:async key=>parts.get(key),getMetadata:async()=>({})},{files})
 const DB={prepare(){return {bind(id,kind,owner){
  return {first:async()=>({body:JSON.stringify({id,kind,owner,mode:'live',studentId:'profile'})})}
 }}}}
 const get=path=>libraryRoute(new Request(base+path),{DB,LIBRARY:shelf},{id:'user',admin:true})
 assert.equal((await (await get('/lessons')).json()).title,'笔画')
 assert.equal((await get('/books/v1-writing.pdf')).status,404)
 assert.equal(await (await get('/books/v7-writing.pdf?download=1')).text(),'%PDF-1.7 ejemplo')
})

test('Biblioteca · los visores PDF autorizados pueden consultar la longitud y pedir rangos de bytes',async()=>{
 const {parts,upload,post,get}=fixture()
 for(const i of [0,1,2])await upload(i)
 await post('finish')
 const pdf=Uint8Array.from([...parts[1],...parts[2]])
 const url='/books/v1-book.pdf?download=1'
 const head=await get(url,{method:'HEAD'})
 assert.equal(head.status,200)
 assert.equal(head.body,null)
 assert.equal(head.headers.get('content-length'),String(pdf.length))
 for(const [range,first,last] of [['bytes=0-2',0,2],['bytes=6-13',6,13],['bytes=9-',9,16],['bytes=-3',14,16]]){
  const res=await get(url,{headers:{Range:range}})
  assert.equal(res.status,206)
  assert.equal(res.headers.get('content-range'),'bytes '+first+'-'+last+'/'+pdf.length)
  assert.deepEqual(new Uint8Array(await res.arrayBuffer()),pdf.slice(first,last+1))
 }
 assert.equal((await get(url,{headers:{Range:'bytes=400-'}})).status,416)
})

test('Biblioteca · la compra pertenece al perfil activo y conserva acceso tras consumir las clases',async()=>{
 const identity={id:'buyer'}
 const student={owner:identity.id,kind:'student',id:'profile',mode:'live',balance:0}
 const pack={kind:'pack',owner:identity.id,studentId:student.id,mode:'live',count:1,status:'paid',
  paymentIntent:'pi_paid',paidAt:1000,session:'cs_paid',total:60000}
 const rows=items=>({results:items.map(item=>({body:JSON.stringify(item)}))})
 const canRead=(overrides={},reviews=[],extra=[],mode='live')=>{
  const DB={prepare:()=>({bind(){}}),batch:async()=>[rows([{...pack,...overrides},...extra]),rows(reviews)]}
  return libraryAccess({DB,PAYMENT_MODE:mode},identity,student)
 }
 assert.equal(await canRead(),true)
 for(const mismatch of [{status:'processing'},{status:'pending'},{status:'failed'},{status:'expired'},{status:'refunded'},
   {mode:'test'},{owner:'another'},{studentId:'other-profile'},{holdId:'review'},{paymentIntent:null},{session:null},
   {count:0},{total:0},{paidAt:null},{kind:'order'}])assert.equal(await canRead(mismatch),false)
 assert.equal(await canRead({},[],[],'test'),false)
 const refund={kind:'paymentReview',mode:'live',paymentIntent:pack.paymentIntent,reason:'refunded',amount:pack.total}
 assert.equal(await canRead({},[refund]),false)
 assert.equal(await canRead({},[{...refund,resolvedAt:20}]),false)
 assert.equal(await canRead({},[{...refund,reason:'dispute'}]),false)
 assert.equal(await canRead({},[{...refund,amount:pack.total-1}]),true)
 assert.equal(await canRead({},[refund],[{...pack,paymentIntent:'pi_other'}]),true)
})

test('Biblioteca · rechaza libros desconocidos y lecturas con una parte ausente o dañada',async()=>{
 const {shelf,parts,blobs,post,upload}=fixture()
 for(const i of [0,1,2])await upload(i)
 assert.equal((await post('finish')).status,200)
 await assert.rejects(shelf.read('missing'))
 const key='part/'+hash(parts[2])
 blobs.set(key,new ArrayBuffer(parts[2].length))
 await assert.rejects(shelf.read('v1-book'))
 blobs.delete(key)
 await assert.rejects(shelf.read('v1-book'))
})

test('Biblioteca · el índice desplegado solo contiene huellas y metadatos de las lecciones y los 28 libros',()=>{
 const sha=/^[0-9a-f]{64}$/
 assert.deepEqual(Object.keys(edition).sort(),['files','publisher'])
 assert.match(edition.publisher,sha)
 const expected=['lessons']
 for(let i=1;i<=7;i++)for(const type of ['book','workbook','practice','writing'])expected.push('v'+i+'-'+type)
 assert.deepEqual(previousFiles.map(f=>f.id),expected)
 assert.equal(hash(JSON.stringify(previousFiles)),'da8971d3e04a3b0f83a26875fb09b13dc14894a2e7e626887ffc24cbc91f93c7')
 assert.equal(hash(JSON.stringify(edition.files)),'0b05ef77d71324b730bdb4e22e649ee434e70f26eefa59eb78d30cd81374d8a1')
 assert.deepEqual(edition.files.map(f=>f.id).sort(),expected.sort())
 for(const f of [...edition.files,...previousFiles]){
  assert.deepEqual(Object.keys(f).sort(),['id','level','parts','size','type'])
  if(f.id==='lessons'){
   assert.equal(f.type,'lessons')
   assert.equal(f.level,0)
  }else{
   assert.ok(Number.isInteger(f.level)&&f.level>=1&&f.level<=7)
   assert.equal(f.id,'v'+f.level+'-'+f.type)
  }
  assert.ok(f.parts.length>0)
  assert.equal(f.size,f.parts.reduce((sum,part)=>sum+part.size,0))
  for(const part of f.parts){
   assert.deepEqual(Object.keys(part).sort(),['sha','size'])
   assert.match(part.sha,sha)
   assert.ok(Number.isSafeInteger(part.size)&&part.size>0&&part.size<=3600000)
  }
 }
})
