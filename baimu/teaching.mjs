import {randomUUID} from 'node:crypto'
import {lessonCatalog,lessonOptions,planNextLesson} from './lesson-planner.mjs'

const headers={'Cache-Control':'private, no-store','Vary':'Cookie','X-Robots-Tag':'noindex, nofollow',
 'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin'}
const reply=(body,status=200)=>Response.json(body,{status,headers})
const owner='private:teaching'
const noteId=id=>'lessonNote:'+id
const focuses=['general','negocios','viajes','conversacion','pronunciacion','lectura','examen']
const kits=['','negocios','conversacion']
const blank={kit:'',revision:0,savedAt:null,level:0,focus:'general',goal:'',strengths:'',review:'',
 nextGoal:'',notes:'',unit:'',autonomy:null,targetUnit:''}

class TeachingError extends Error {
 constructor(status,code){super(code);this.status=status}
}
function check(ok,status=400,code='invalid'){
 if(!ok)throw new TeachingError(status,code)
}
const current=ok=>check(ok,409,'conflict')
const present=ok=>check(ok,404,'missing')

// This is a separate document, never a property of a booking or student.
// Read only this profile's lessons. Time and ownership always come from the
// current ledger, including after a student changes a reservation.
async function readLessons(db,id){
 const ref=await db.prepare("SELECT json_extract(body,'$.studentId') AS student FROM docs WHERE id=? AND kind='order'").bind(id).first()
 present(ref?.student)
 const [lock,rows]=await db.batch([
  db.prepare('SELECT revision FROM version_lock WHERE id=1'),
  db.prepare("SELECT id,kind,owner,body FROM docs WHERE (kind='student' AND id=?) OR (json_extract(body,'$.studentId')=? AND (kind='order' OR (kind='lessonNote' AND owner=?)))")
   .bind(ref.student,ref.student,owner)
 ])
 const lessons=[],notes=new Map()
 let student
 for(const row of rows.results){
  const item=JSON.parse(row.body)
  if(item.mode!=='live'||item.kind!==row.kind||(item.owner??'')!==row.owner||item.id!==row.id)continue
  if(item.kind==='student')student=item
  else if(item.kind==='lessonNote'&&item.id===noteId(item.orderId))notes.set(item.orderId,{item,raw:row.body})
  else if(item.kind==='order'&&item.packageLesson===true&&item.type==='one'&&item.status==='paid'&&
    item.subject==='zh'&&Number.isFinite(Date.parse(item.start)))lessons.push(item)
 }
 present(student?.subject==='zh'&&student.owner)
 const sessions=lessons.filter(o=>!o.owner||o.owner===student.owner)
 sessions.sort((a,b)=>Date.parse(a.start)-Date.parse(b.start)||a.id.localeCompare(b.id))
 const index=sessions.findIndex(o=>o.id===id)
 present(index>=0)
 const order=sessions[index]
 const records=sessions.slice(0,index+1).map(lesson=>{
  const note=notes.get(lesson.id)?.item
  if(!note)return null
  const view={id:lesson.id,studentId:lesson.studentId,start:lesson.start}
  for(const key of Object.keys(blank))view[key]=note[key]??blank[key]
  return view
 })
 return {order,records,raw:notes.get(id)?.raw??null,revision:lock.results[0]?.revision}
}

function edit(order,record,b){
 const previous=record||blank
 current(order.studentId===b.studentId&&order.start===b.expectedStart&&!order.moving&&previous.revision===b.revision)
 const result={...previous,id:order.id,studentId:order.studentId,start:order.start,revision:b.revision+1}
 if(b.action==='attach'){
  check(kits.includes(b.kit))
  result.kit=b.kit
  return result
 }
 check(b.action==='save')
 for(const key of ['level','focus','autonomy','goal','strengths','review','nextGoal','notes','unit','targetUnit']){
  if(Object.hasOwn(b,key))result[key]=b[key]
 }
 check(Number.isInteger(result.level)&&result.level>=0&&result.level<=7&&focuses.includes(result.focus))
 check([null,0,1,2].includes(result.autonomy))
 for(const key of ['goal','strengths','review','nextGoal','notes']){
  check(typeof result[key]==='string'&&result[key].length<=(key==='notes'?2400:1000))
  result[key]=result[key].trim()
 }
 for(const key of ['unit','targetUnit']){
  check(typeof result[key]==='string'&&result[key].length<=64&&
   (!result[key]||(result.level>0&&/^[a-zA-Z0-9_-]+$/.test(result[key]))))
 }
 result.savedAt=Date.now()
 return result
}

// Claim the same lock as rescheduling, then compare the original note body.
// A stale editor must never silently replace the work of another teacher.
async function writeNote(db,{order,raw,revision},view){
 const ticket=randomUUID()
 const note={kind:'lessonNote',id:noteId(order.id),owner,mode:'live',orderId:order.id,studentId:order.studentId}
 for(const key of Object.keys(blank))note[key]=view[key]
 const [lock,write]=await db.batch([
  db.prepare('UPDATE version_lock SET revision=revision+1,ticket=? WHERE id=1 AND revision=?').bind(ticket,revision),
  db.prepare("INSERT INTO docs(id,kind,owner,body) SELECT ?,'lessonNote',?,? WHERE EXISTS (SELECT 1 FROM version_lock WHERE id=1 AND ticket=?) ON CONFLICT(id) DO UPDATE SET body=excluded.body WHERE docs.kind='lessonNote' AND docs.owner=? AND docs.body=?")
   .bind(note.id,owner,JSON.stringify(note),ticket,owner,raw)
 ])
 current(lock.meta.changes===1&&write.meta.changes===1)
}

const summary=({start,level,unit,review,nextGoal,strengths,autonomy})=>({start,level,unit,review,nextGoal,strengths,autonomy})
async function describe(records,source,saving){
 let catalog
 const options={}
 try{
  catalog=await lessonCatalog(source)
  for(let level=1;level<=7;level++)options[level]=lessonOptions(level,catalog)
 }catch{
  // A missing private edition must not prevent note taking or kit access.
  catalog=null
  for(let level=1;level<=7;level++)options[level]=[]
 }
 const record=records.at(-1)
 const prior=records.slice(0,-1).filter(r=>r?.savedAt)
 const previous=prior.at(-1)??null
 const history=prior.map(summary)
 const generate=(entry,priorEntries,strict)=>{
  if(!entry?.savedAt||!catalog)return null
  try{return planNextLesson({...entry,history:priorEntries.slice().reverse(),catalog})??null}
  catch(error){
   // Reject an invalid selection on save. Incomplete editions (e.g. no
   // verified page numbers) must not block access to existing records.
   if(strict&&error instanceof RangeError)check(false)
   return null
  }
 }
 // Do not assign a plan to every later reservation while its intended lesson
 // is still pending. A kit alone is not evidence that a lesson was taught.
 const plan=generate(records.at(-2),history.slice(0,-1),false)
 const next=generate(record,history,saving)
 if(record?.savedAt)history.push(summary(record))
 return {record,previous,plan,next,options,history}
}

// The calling endpoint checks administrator identity before serving any file.
export async function teachingKit(env,id){
 if(env.PAYMENT_MODE==='test'||typeof id!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(id))return null
 try{
  const {records}=await readLessons(env.DB,id)
  const kit=records.at(-1)?.kit
  return kit&&kits.includes(kit)?kit:null
 }catch(error){
  if(error instanceof TeachingError)return null
  throw error
 }
}

export async function teachingRoute(req,env,identity){
 try{
  const url=new URL(req.url)
  check(identity?.id&&identity.admin===true&&(!env.BAIMU_ORIGIN||env.BAIMU_ORIGIN===url.origin),403,'closed')
  check(url.pathname==='/baimu/api/teaching',404,'missing')
  check(req.method==='GET'||req.method==='POST',405,'closed')
  present(env.PAYMENT_MODE!=='test')
  const query=url.searchParams.getAll('id')
  check(query.length<=1)
  let body
  if(req.method==='POST'){
   check(req.headers.get('origin')===url.origin,403,'closed')
   check(req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()==='application/json',415)
   check(Number(req.headers.get('content-length'))<=86000,413)
   const text=await req.text()
   check(text.length<=86000,413)
   try{body=JSON.parse(text)}catch{check(false)}
   check(body&&typeof body==='object'&&!Array.isArray(body)&&Number.isSafeInteger(body.revision)&&body.revision>=0)
   check(!query.length||body.id===query[0])
  }
  const id=body?body.id:query[0]
  check(typeof id==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(id))
  const snapshot=await readLessons(env.DB,id)
  const {order,records}=snapshot
  if(body)records[records.length-1]=edit(order,records.at(-1),body)
  const attaching=body?.action==='attach'&&body.kit
  let suggestion=''
  if(env.suggestedKit&&(attaching||!records.at(-1)?.kit)){
   try{
    const match=await env.suggestedKit(order)
    if(kits.includes(match))suggestion=match
   }catch{
    // A suggestion is optional for ordinary progress updates. Attachments
    // still require a confirmed match when matching is configured.
   }
   if(attaching)check(body.kit===suggestion,403,'closed')
  }
  const response=await describe(records,env.LIBRARY,body?.action==='save')
  response.suggestedKit=response.record?.kit||suggestion
  if(body)await writeNote(env.DB,snapshot,response.record)
  return reply(response)
 }catch(error){
  if(error instanceof TeachingError)return reply({error:error.message},error.status)
  return reply({error:'unavailable'},503)
 }
}
