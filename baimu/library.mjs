import {createHash} from 'node:crypto'

const headers={'Cache-Control':'private, no-store','Vary':'Cookie','X-Robots-Tag':'noindex, nofollow',
 'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin'}
const json=(data,status=200)=>Response.json(data,{status,headers})
const deny=status=>json({error:status===503?'unavailable':'closed'},status)
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')

// Require a live account and its selected, active student profile on every read.
export async function libraryRoute(req,env,identity){
 if(req.method!=='GET')return deny(405)
 if(!identity?.id)return deny(401)
 const owner=identity.id,mode=env.PAYMENT_MODE==='test'?'test':'live'
 async function record(id,kind){
  if(!id)return null
  const row=await env.DB.prepare('SELECT body FROM docs WHERE id=? AND kind=? AND owner=?').bind(id,kind,owner).first()
  const item=row&&JSON.parse(row.body)
  return item?.owner===owner&&item.mode===mode&&item.kind===kind&&item.id===id?item:null
 }
 const access=await record('login_'+mode+'_'+owner,'access')
 const student=await record(access?.studentId,'student')
 if(!student||student.paused)return deny(403)
 const url=new URL(req.url),path=url.pathname.slice('/baimu/api/library'.length)
 let source=env.LIBRARY
 if(!source)return deny(503)
 // Do not expose a partial edition. The old fingerprints only authorize reads.
 if(source.ready&&!await source.ready()){
  source=source.previous
  if(!source||!await source.ready())return deny(503)
 }
 const match=/^\/books\/(v[1-7]-(?:book|workbook|practice|writing))\.pdf$/.exec(path)
 const book=match&&source.books.find(x=>x.id===match[1])
 if(path&&path!=='/lessons'&&!book)return deny(404)
 if(!path)return json({account:student.id,done:student.courseDone||[],books:source.books,version:source.version})
 if(url.searchParams.has('version')&&url.searchParams.get('version')!==source.version)return deny(409)
 if(path==='/lessons')return new Response(await source.read('lessons'),{headers:{...headers,'Content-Type':'application/json; charset=utf-8'}})
 const file=await source.read(book.id)
 return new Response(file,{headers:{...headers,'Content-Type':'application/pdf',
  'Content-Disposition':(url.searchParams.get('download')==='1'?'attachment':'inline')+'; filename="Baimu-'+book.id+'.pdf"'}})
}

// Only immutable, content-addressed parts from the approved edition can be installed.
// The deployment includes fingerprints, never PDFs, lesson text or the publishing key.
export function privateShelf(store,edition,previousFiles){
 const {files,publisher}=edition
 const marker='ready/'+digest(JSON.stringify(files))
 const key=part=>'part/'+part.sha
 const ready=async()=>!!await store.getMetadata(marker)
 const books=files.filter(f=>f.type!=='lessons').map(({id,level,type,size})=>({id,level,type,size}))
 const parts=new Map(files.flatMap(f=>f.parts.map(p=>[p.sha,p])))
 async function bytes(part){
  const value=await store.get(key(part),{type:'arrayBuffer'})
  if(!value||value.byteLength!==part.size||digest(new Uint8Array(value))!==part.sha)throw Error('Missing or damaged library part')
  return new Uint8Array(value)
 }
 async function read(id){
  const file=files.find(f=>f.id===id)
  if(!file)throw Error('No such title')
  const chunks=await Promise.all(file.parts.map(bytes))
  return new ReadableStream({start(controller){
   for(const chunk of chunks)controller.enqueue(chunk)
   controller.close()
  }})
 }
 async function install(req){
  if(req.method!=='POST')return deny(405)
  const auth=req.headers.get('authorization')||''
  if(!/^Bearer [a-f0-9]{64}$/.test(auth)||digest(auth.slice(7))!==publisher)return deny(403)
  const id=new URL(req.url).searchParams.get('part')
  if(id==='status')return json({ready:await ready(),edition:marker})
  if(id==='pending'){
   const pending=[],queue=[...parts.values()]
   while(queue.length){
    await Promise.all(queue.splice(0,5).map(async part=>{
     if(!await store.getMetadata(key(part)))pending.push(part.sha)
     else await bytes(part)
    }))
   }
   return json({pending,edition:marker})
  }
  if(await ready())return deny(409)
  if(id==='finish'){
   const found=await Promise.all([...parts.values()].map(p=>store.getMetadata(key(p))))
   if(found.some(value=>!value))return deny(409)
   await store.set(marker,'complete',{onlyIfNew:true})
   return json({ready:await ready(),edition:marker})
  }
  const part=parts.get(id)
  if(!part)return deny(404)
  const length=req.headers.get('content-length')
  if((length!==null&&Number(length)!==part.size)||part.size>3600000)return deny(413)
  const payload=await req.arrayBuffer()
  if(payload.byteLength!==part.size||digest(new Uint8Array(payload))!==part.sha)return deny(422)
  await store.set(key(part),payload,{onlyIfNew:true})
  await bytes(part)
  return json({verified:part.sha})
 }
 const previous=previousFiles?.length?privateShelf(store,{files:previousFiles}):null
 return {ready,books,read,install,previous,version:marker.slice(6)}
}
