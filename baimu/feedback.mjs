import {randomUUID} from 'node:crypto'

const owner='private:feedback'
const key=id=>'classFeedback:'+id
const headers={'Cache-Control':'private, no-store','Vary':'Cookie','X-Robots-Tag':'noindex, nofollow',
 'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin'}
const reply=(data,status=200)=>Response.json(data,{status,headers})
class Fault extends Error {
 constructor(status,code){super(code);this.status=status}
}
function check(valid,status=400,code='invalid'){
 if(!valid)throw new Fault(status,code)
}
const exists=ok=>check(ok,404,'missing')
const current=ok=>check(ok,409,'conflict')
const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(id)
const complete=o=>o?.kind==='order'&&o.mode==='live'&&o.packageLesson===true&&o.type==='one'&&
 o.status==='paid'&&o.synced===true&&!o.moving&&!o.issue&&o.owner&&o.studentId&&
 Date.parse(o.start)<Date.parse(o.end)&&Date.parse(o.end)<=Date.now()

// Keep survey data out of the booking, progress notes, and student profile.
// A public response is always projected afresh from the current revision.
const publishable=r=>r.consent===true&&!!r.consentedAt&&typeof r.review==='string'&&
 r.review.trim().length>0&&r.review.length<=500&&!/(?:@|https?:|www\.|(?:\d[\s().+-]*){8})/iu.test(r.review)
const visible=r=>publishable(r)&&r.publishedRevision===r.revision&&!!r.publishedAt
const view=r=>r?{rating:r.rating,privateComment:r.privateComment,review:r.review,consent:r.consent,
 revision:r.revision,published:visible(r)}:null
function read(row,kind){
 if(!row||row.kind!==kind)return null
 const item=JSON.parse(row.body)
 return item.mode==='live'&&item.kind===kind&&item.id===row.id&&item.owner===row.owner?item:null
}
function matches(r,o){
 return r?.owner===owner&&r.id===key(o.id)&&r.orderId===o.id&&r.studentId===o.studentId&&
  r.actor===o.owner&&r.start===o.start&&r.end===o.end&&Number.isSafeInteger(r.revision)&&r.revision>0
}
const fields='SELECT id,kind,owner,body FROM docs'
const where="kind='classFeedback' AND owner=?"
async function list(db,publicOnly){
 const [items,lessons]=await db.batch([
  db.prepare(fields+' WHERE '+where).bind(owner),
  db.prepare(fields+" WHERE kind='order' AND id IN (SELECT json_extract(body,'$.orderId') FROM docs WHERE "+where+')').bind(owner)
 ])
 const orders=new Map(lessons.results.map(row=>[row.id,read(row,'order')]))
 const records=[]
 for(const row of items.results){
  const r=read(row,'classFeedback'),o=orders.get(r?.orderId)
  if(complete(o)&&matches(r,o))records.push(r)
 }
 if(publicOnly)return reply({reviews:records.filter(visible).sort((a,b)=>b.publishedAt-a.publishedAt)
  .slice(0,6).map(r=>({text:r.review}))})
 return reply({items:records.sort((a,b)=>b.updatedAt-a.updatedAt).map(r=>({
  id:r.orderId,start:r.start,updatedAt:r.updatedAt,...view(r),review:r.consent?r.review:''
 }))})
}
async function snapshot(db,id,identity){
 const [lock,order,student,feedback]=await db.batch([
  db.prepare('SELECT revision FROM version_lock WHERE id=1'),
  db.prepare(fields+" WHERE kind='order' AND id=?").bind(id),
  db.prepare(fields+" WHERE kind='student' AND id=(SELECT json_extract(body,'$.studentId') FROM docs WHERE kind='order' AND id=?)").bind(id),
  db.prepare(fields+' WHERE '+where+' AND id=?').bind(owner,key(id))
 ])
 const o=read(order.results[0],'order'),s=read(student.results[0],'student')
 exists(complete(o)&&s&&s.id===o.studentId&&s.owner===o.owner&&s.subject===o.subject&&
  (identity.admin===true||identity.id===o.owner))
 const row=feedback.results[0],r=read(row,'classFeedback')
 if(row)exists(matches(r,o))
 return {o,s,r,raw:row?.body??null,revision:lock.results[0].revision}
}
function update(b,{o,s,r},identity){
 current(b.revision===(r?.revision??0))
 const revision=b.revision+1,now=Date.now()
 if(identity.admin===true){
  exists(r)
  check(Object.keys(b).length===2&&['publish','unpublish'].includes(b.action))
  const publish=b.action==='publish'
  if(publish)check(publishable(r)&&!s.paused,400,'not_publishable')
  return {...r,revision,publishedRevision:publish?revision:null,publishedAt:publish?now:null}
 }
 check(Object.keys(b).length===5&&Number.isInteger(b.rating)&&b.rating>=1&&b.rating<=5&&typeof b.consent==='boolean')
 for(const [name,max] of [['privateComment',600],['review',500]]){
  check(typeof b[name]==='string'&&b[name].length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/u.test(b[name]))
 }
 const review=b.review.trim()
 check(!b.consent||review.length>0)
 if(s.paused)check(r?.consent&&!b.consent&&r.rating===b.rating&&r.privateComment===b.privateComment.trim()&&r.review===review,403,'closed')
 // Even a text edit after approval removes the old quote. Publishing again
 // requires a new teacher decision against this exact student revision.
 return {id:key(o.id),kind:'classFeedback',owner,mode:'live',orderId:o.id,studentId:o.studentId,
  actor:o.owner,start:o.start,end:o.end,revision,updatedAt:now,
  rating:b.rating,privateComment:b.privateComment.trim(),review,consent:b.consent,
  consentedAt:b.consent?now:null,publishedRevision:null,publishedAt:null}
}
async function save(db,snap,r){
 const ticket=randomUUID()
 const [lock,write]=await db.batch([
  db.prepare('UPDATE version_lock SET revision=revision+1,ticket=? WHERE id=1 AND revision=?').bind(ticket,snap.revision),
  db.prepare("INSERT INTO docs(id,kind,owner,body) SELECT ?,'classFeedback',?,? WHERE EXISTS (SELECT 1 FROM version_lock WHERE id=1 AND ticket=?) ON CONFLICT(id) DO UPDATE SET body=excluded.body WHERE docs.kind='classFeedback' AND docs.owner=? AND docs.body=?")
   .bind(r.id,owner,JSON.stringify(r),ticket,owner,snap.raw)
 ])
 current(lock.meta.changes===1&&write.meta.changes===1)
}
export async function feedbackRoute(req,env,identity){
 try{
  const url=new URL(req.url),db=env.DB
  check(url.origin===env.BAIMU_ORIGIN,403,'closed')
  const publicOnly=url.pathname==='/baimu/api/reviews'
  exists(publicOnly||url.pathname==='/baimu/api/feedback')
  check(req.method==='GET'||!publicOnly&&req.method==='POST',405,'closed')
  if(publicOnly)return env.PAYMENT_MODE==='test'?reply({reviews:[]}):await list(db,true)
  check(!!identity?.id,401,'login')
  exists(env.PAYMENT_MODE!=='test')
  const ids=url.searchParams.getAll('id')
  if(!ids.length&&req.method==='GET'){
   check(identity.admin===true,403,'closed')
   return await list(db,false)
  }
  check(ids.length===1&&validId(ids[0]))
  let b
  if(req.method==='POST'){
   check(req.headers.get('origin')===url.origin,403,'closed')
   check(req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()==='application/json',415)
   check(Number(req.headers.get('content-length'))<=8192,413)
   const text=await req.text()
   check(text.length<=8192,413)
   try{b=JSON.parse(text)}catch{check(false)}
   check(b&&typeof b==='object'&&!Array.isArray(b)&&Number.isSafeInteger(b.revision)&&b.revision>=0)
  }
  const snap=await snapshot(db,ids[0],identity)
  if(!b){
   const feedback=view(snap.r)
   if(identity.admin&&feedback&&!feedback.consent)feedback.review=''
   return reply({feedback})
  }
  const r=update(b,snap,identity)
  await save(db,snap,r)
  return reply({feedback:view(r)})
 }catch(e){
  if(e instanceof Fault)return reply({error:e.message},e.status)
  return reply({error:'unavailable'},503)
 }
}
