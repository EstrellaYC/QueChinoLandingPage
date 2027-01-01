import initSqlJs from 'sql.js/dist/sql-asm.js'
import schema from './dist/server/schema.js'
import {app} from './app.mjs'

const key='school.sqlite'
let engine
const unavailable=()=>Response.json({error:'unavailable'},{status:503,headers:{'Cache-Control':'no-store','Retry-After':'3'}})

// A SQL statement exists only during execution. No statements or database
// contents are shared between requests running on the same warm instance.
function adapter(db){
 function prepared(sql,args=[]){
  function execute(){
   const stmt=db.prepare(sql)
   try{
    stmt.bind(args)
    const results=[]
    while(stmt.step())results.push(stmt.getAsObject())
    return {results,meta:{changes:db.getRowsModified()}}
   }finally{stmt.free()}
  }
  return {
   bind(...values){return prepared(sql,values)},
   async first(){return execute().results[0]??null},
   async all(){return execute()},
   async run(){return execute()},
   execute
  }
 }
 return {
  prepare:prepared,
  async batch(statements){
   db.run('BEGIN')
   try{
    const results=statements.map(stmt=>stmt.execute())
    db.run('COMMIT')
    return results
   }catch(error){db.run('ROLLBACK');throw error}
  }
 }
}
const changes=db=>db.exec('SELECT total_changes()')[0].values[0][0]

// Never reserialize Stripe's signed payload. Read at most the same 1 MiB as
// verifyPayment and give each compare-and-swap attempt a fresh request body.
async function webhookBytes(req){
 const limit=1048576
 if(Number(req.headers.get('content-length'))>limit)return null
 const chunks=[]
 let size=0
 for await(const chunk of req.body){
  size+=chunk.byteLength
  if(size>limit)return null
  chunks.push(chunk)
 }
 return Buffer.concat(chunks,size)
}

// Retry only database operations. Google consumes an authorization code once,
// and Calendar writes must see the reservation in a committed snapshot first.
function calendarDatabase(SQL,store){
 async function execute(statements){
  for(let attempt=0;attempt<4;attempt++){
   const prior=await store.getWithMetadata(key,{type:'arrayBuffer'})
   if(!prior?.etag||!prior.data?.byteLength)throw Error('No school database')
   const db=new SQL.Database(new Uint8Array(prior.data))
   try{
    const session=adapter(db),before=changes(db)
    const output=await session.batch(statements.map(s=>session.prepare(s.sql).bind(...s.args)))
    if(changes(db)===before)return output
    const bytes=db.export()
    const result=await store.set(key,bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),{onlyIfMatch:prior.etag})
    if(result.modified)return output
   }finally{db.close()}
  }
  throw Error('Calendar database busy')
 }
 function prepare(sql,args=[]){
  return {sql,args,bind(...values){return prepare(sql,values)},
   async first(){return (await execute([this]))[0].results[0]??null},
   async run(){return (await execute([this]))[0]}}
 }
 return {prepare,batch:execute}
}

// A failed or superseded attempt drops all its scheduled work. The pending
// flag on the committed lesson allows a later portal refresh to repair it.
export async function blobApp(req,env,execution,store){
 try{
  const url=new URL(req.url)
  if(url.origin!==env.BAIMU_ORIGIN||!/^\/baimu(?:\/|$)/.test(url.pathname))return new Response(null,{status:403})
  const webhook=url.pathname==='/baimu/api/stripe'
  const google=/^\/baimu\/api\/google\/(start|callback|check|disconnect)$/.test(url.pathname)
  const calendar={GOOGLE_VAULT_KEY:env.GOOGLE_VAULT_KEY,GOOGLE_TEACHER_EMAIL:env.GOOGLE_TEACHER_EMAIL,
   GOOGLE_TEACHER_DIGEST:env.GOOGLE_TEACHER_DIGEST,GOOGLE_TEACHER_CLIENT_DIGEST:env.GOOGLE_TEACHER_CLIENT_DIGEST}
  let payloadBytes
  if(webhook){
   if(!['live','test'].includes(env.PAYMENT_MODE)||!/^whsec_\S+$/.test(env.STRIPE_WEBHOOK_SECRET||''))return unavailable()
   if(req.method!=='POST')return new Response(null,{status:405,headers:{Allow:'POST'}})
   if(!req.body||!req.headers.get('stripe-signature'))return new Response(null,{status:400})
   payloadBytes=await webhookBytes(req)
   if(!payloadBytes)return new Response(null,{status:413})
  }else{
   if(/^\/baimu\/api\/(?:stripe|google)(?:\/|$)/.test(url.pathname)&&(!google||!/^[a-f0-9]{64}$/.test(calendar.GOOGLE_VAULT_KEY||'')))return unavailable()
   if(Number(req.headers.get('content-length'))>86000)return new Response(null,{status:413})
  }
  const SQL=await (engine??=initSqlJs())
  if(google){
   return await app(req,{...calendar,DB:calendarDatabase(SQL,store),BAIMU_ORIGIN:env.BAIMU_ORIGIN,
    BAIMU_ADMIN_ID:env.BAIMU_ADMIN_ID,BAIMU_OWNER_DIGEST:env.BAIMU_OWNER_DIGEST,
    BAIMU_ADDITIONAL_OWNER_DIGEST:env.BAIMU_ADDITIONAL_OWNER_DIGEST,PAYMENT_MODE:env.PAYMENT_MODE},
    {ip:execution?.ip})
  }
  for(let attempt=0;attempt<3;attempt++){
   const prior=await store.getWithMetadata(key,{type:'arrayBuffer'})
   if(prior&&(!prior.etag||!prior.data?.byteLength))return unavailable()
   const db=new SQL.Database(prior?new Uint8Array(prior.data):undefined)
   try{
    if(!prior){
     db.exec(schema)
     db.run("INSERT INTO version_lock(id,revision,ticket) VALUES(1,0,'-') ON CONFLICT(id) DO NOTHING")
    }
    const baseline=changes(db)
    let deferred,deliver
    const input=webhook?new Request(req.url,{method:'POST',headers:req.headers,body:payloadBytes,signal:req.signal}):req.clone()
    const result=await app(input,{
     ...calendar,
     MAIL_SETUP_STORE:env.MAIL_SETUP_STORE,
     RESEND_API_KEY:env.RESEND_API_KEY,MAIL_CODE_SECRET:env.MAIL_CODE_SECRET,REQUIRE_EMAIL_CODES:env.REQUIRE_EMAIL_CODES,
     DB:adapter(db),BAIMU_ORIGIN:env.BAIMU_ORIGIN,BAIMU_ADMIN_ID:env.BAIMU_ADMIN_ID,
     ASSETS:env.ASSETS,LIBRARY:env.LIBRARY,TEACHING_FILES:env.TEACHING_FILES,BAIMU_OWNER_DIGEST:env.BAIMU_OWNER_DIGEST,CLASS_TAX_MODE:'inclusive',
     BAIMU_ADDITIONAL_OWNER_DIGEST:env.BAIMU_ADDITIONAL_OWNER_DIGEST,
     PAYMENT_MODE:env.PAYMENT_MODE,OPEN_PACKAGES:env.OPEN_PACKAGES,
     STRIPE_WEBHOOK_SECRET:env.STRIPE_WEBHOOK_SECRET,STRIPE_ACCOUNT_LABEL:env.STRIPE_ACCOUNT_LABEL,
     STRIPE_LINKS_JSON:env.STRIPE_LINKS_JSON,TEACHING_SCHEDULE:env.TEACHING_SCHEDULE,INITIAL_CLASS_OFFER:env.INITIAL_CLASS_OFFER
    },{ip:execution?.ip,afterCommit(task){deferred=task},sendAfterCommit(task){deliver=task}})
    // Failed login attempts must persist their rate limits. Never commit
    // partial account state after an internal error or expose unsaved cookies.
    if(result.status>=500)return result
    if(changes(db)!==baseline){
     const condition=prior?{onlyIfMatch:prior.etag}:{onlyIfNew:true}
     const bytes=db.export()
     const payload=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength)
     const {modified}=await store.set(key,payload,condition)
     if(!modified)continue
    }
    if(deliver&&result.ok)await deliver()
    if(deferred&&result.ok){
     const work=deferred(calendarDatabase(SQL,store)).catch(()=>{})
     if(execution?.waitUntil)execution.waitUntil(work)
     else await work
    }
    return result
   }finally{db.close()}
  }
 }catch{
  // Network failures can be ambiguous. Never blindly retry a failed write.
 }
 return unavailable()
}
