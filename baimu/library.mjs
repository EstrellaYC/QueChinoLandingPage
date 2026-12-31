import {createHash} from 'node:crypto'

const headers={'Cache-Control':'private, no-store','Vary':'Cookie','X-Robots-Tag':'noindex, nofollow',
 'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin'}
const json=(data,status=200)=>Response.json(data,{status,headers})
const deny=status=>json({error:status===503?'unavailable':status===402?'payment_required':'closed'},status)
const digest=bytes=>createHash('sha256').update(bytes).digest('hex')

// One paid purchase unlocks this profile even after its last lesson is booked.
// Stripe adjustments are separate ledger records, so a paid flag alone is
// insufficient. Read both sides together and never trust browser balances.
export async function libraryAccess(env,identity,student){
 if(!identity?.id)return false
 if(identity.admin)return true
 if(!student||student.owner!==identity.id||student.kind!=='student'||!student.id||
   student.mode!=='live'||student.paused||env.PAYMENT_MODE==='test')return false
 const where="owner=? AND kind='pack' AND json_extract(body,'$.studentId')=? AND json_extract(body,'$.mode')='live' AND json_extract(body,'$.status')='paid'"
 const [packs,reviews]=await env.DB.batch([
  env.DB.prepare('SELECT body FROM docs WHERE '+where).bind(identity.id,student.id),
  env.DB.prepare("SELECT body FROM docs WHERE kind='paymentReview' AND json_extract(body,'$.paymentIntent') IN (SELECT json_extract(body,'$.paymentIntent') FROM docs WHERE "+where+")").bind(identity.id,student.id)
 ])
 const adjustments=reviews.results.map(row=>JSON.parse(row.body))
 return packs.results.some(row=>{
  const p=JSON.parse(row.body)
  if(p.kind!=='pack'||p.mode!=='live'||p.owner!==identity.id||p.studentId!==student.id||
    p.status!=='paid'||p.holdId||p.refundedPayment||!p.paidAt||!p.paymentIntent||!p.session||
    !Number.isSafeInteger(p.count)||p.count<=0||!Number.isSafeInteger(p.total)||p.total<=0)return false
  return !adjustments.some(r=>r.kind==='paymentReview'&&r.mode==='live'&&r.paymentIntent===p.paymentIntent&&
   (r.confirmedRefund||r.reason==='refunded'&&r.amount>=p.total||r.reason==='dispute'&&!r.resolvedAt))
 })
}

function byteRange(value,size){
 const match=/^bytes=(\d*)-(\d*)$/i.exec(value.trim())
 if(!match)return null
 const start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2]))
 const end=match[1]&&match[2]?Math.min(Number(match[2]),size-1):size-1
 return start<=end&&start<size?{start,end}:null
}

export async function libraryRoute(req,env,identity){
 const head=req.method==='HEAD'
 if(!head&&req.method!=='GET')return deny(405)
 const reject=status=>head?new Response(null,{status,headers}):deny(status)
 if(!identity?.id)return reject(401)
 const owner=identity.id,mode=env.PAYMENT_MODE==='test'?'test':'live'
 async function record(id,kind){
  if(!id)return null
  const row=await env.DB.prepare('SELECT body FROM docs WHERE id=? AND kind=? AND owner=?').bind(id,kind,owner).first()
  const item=row&&JSON.parse(row.body)
  return item?.owner===owner&&item.mode===mode&&item.kind===kind&&item.id===id?item:null
 }
 const access=await record('login_'+mode+'_'+owner,'access')
 const student=await record(access?.studentId,'student')
 if(!identity.admin&&(!student||student.paused))return reject(403)
 if(!await libraryAccess(env,identity,student))return reject(402)
 const url=new URL(req.url),path=url.pathname.slice('/baimu/api/library'.length)
 let source=env.LIBRARY
 if(!source)return reject(503)
 // Do not expose a partial edition. The old fingerprints only authorize reads.
 if(source.ready&&!await source.ready()){
  source=source.previous
  if(!source||!await source.ready())return reject(503)
 }
 const match=/^\/books\/(v[1-7]-(?:book|workbook|practice|writing))\.pdf$/.exec(path)
 const book=match&&source.books.find(x=>x.id===match[1])
 if(path&&path!=='/lessons'&&!book)return reject(404)
 if(url.searchParams.has('version')&&url.searchParams.get('version')!==source.version)return reject(409)
 if(!book&&head)return new Response(null,{headers:{...headers,'Content-Type':'application/json; charset=utf-8'}})
 if(!path){
  const readOnly=!student||!!student.paused
  return json({account:readOnly?null:student.id,readOnly,done:readOnly?[]:student.courseDone||[],books:source.books,version:source.version})
 }
 if(path==='/lessons')return new Response(await source.read('lessons'),{headers:{...headers,'Content-Type':'application/json; charset=utf-8'}})
 const pdf={...headers,'Content-Type':'application/pdf','Accept-Ranges':'bytes','Content-Length':String(book.size),
  'Content-Disposition':(url.searchParams.get('download')==='1'?'attachment':'inline')+'; filename="Baimu-'+book.id+'.pdf"'}
 if(head)return new Response(null,{headers:pdf})
 const range=req.headers.get('range')
 if(!range||req.headers.has('if-range'))return new Response(await source.read(book.id),{headers:pdf})
 const slice=byteRange(range,book.size)
 if(!slice)return new Response(null,{status:416,headers:{...headers,'Content-Range':'bytes */'+book.size}})
 const {start,end}=slice
 const bytes=new Uint8Array(await new Response(await source.read(book.id)).arrayBuffer())
 return new Response(bytes.subarray(start,end+1),{status:206,headers:{...pdf,
  'Content-Range':'bytes '+start+'-'+end+'/'+book.size,'Content-Length':String(end-start+1)}})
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
