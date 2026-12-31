const common={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex,nofollow'}
const json=(obj,status=200)=>Response.json(obj,{status,headers:common})
const html=body=>new Response(body,{headers:{...common,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"}})
const closed=(status=403)=>json({error:'closed'},status)
async function hashId(id){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(id))
 return [...new Uint8Array(bytes)].map(n=>n.toString(16).padStart(2,'0')).join('')
}
function methods(env){
 const test=env.PAYMENT_MODE==='test'
 const mode=test?'test':env.PAYMENT_MODE==='live'?'live':null
 const key=mode&&env.STRIPE_RESTRICTED_KEY?.startsWith('rk_'+mode+'_')?env.STRIPE_RESTRICTED_KEY:null
 const taxMode=['none','inclusive','exclusive'].includes(env.CLASS_TAX_MODE)?env.CLASS_TAX_MODE:null
 const enabled=!!(mode&&taxMode&&env.OPEN_PACKAGES===mode&&/^whsec_\S+$/.test(env.STRIPE_WEBHOOK_SECRET||''))
 const links={}
 try{
  const data=JSON.parse(env.STRIPE_LINKS_JSON||'{}')
  for(const m of ['mx','intl'])for(const n of [1,4,8,12]){
   const code=m+'_'+n, entry=data[code]
   if(!/^plink_[a-zA-Z0-9]+$/.test(entry?.id)||!/^https:\/\/buy\.stripe\.com\/[a-zA-Z0-9_-]+$/.test(entry.url))continue
   if(entry.taxMode!==taxMode||test!==entry.url.includes('/test_')||entry.total!==tariffs[m].plans[n]||entry.currency!==tariffs[m].currency)continue
   links[code]=entry
  }
 }catch{}
 return {mode,key,links,enabled,test,taxMode}
}
async function newCheckout(pay,p,s,origin){
 const link=!pay.key&&pay.links[p.market+'_'+p.count]
 if(link){
  const checkout=new URL(link.url)
  checkout.searchParams.set('client_reference_id',p.id)
  return {url:checkout.toString(),linkId:link.id}
 }
 check(pay.key,503,'closed')
 const dest=origin+'/alumno.html?lang='+s.lang+'&subject='+s.subject+'&market='+p.market
 const item=p.count+' × '+p.lessonMinutes+' min · '+(s.subject==='zh'?'Mandarín · 中文':'Español · 西班牙语')
 const form=new URLSearchParams({mode:'payment',client_reference_id:p.id,'metadata[orderId]':p.id,
  'payment_intent_data[metadata][orderId]':p.id,locale:s.lang,success_url:dest,cancel_url:dest,
  'line_items[0][price_data][currency]':p.currency,'line_items[0][price_data][unit_amount]':String(p.total),
  'line_items[0][price_data][product_data][name]':'Baimu · '+item,'line_items[0][quantity]':'1',
  expires_at:String(Math.floor(p.until/1000)),integration_identifier:'baimu-paquetes-jkzvtqxe'})
 if(pay.taxMode!=='none'){
  form.set('automatic_tax[enabled]','true')
  form.set('line_items[0][price_data][tax_behavior]',pay.taxMode)
  form.set('line_items[0][price_data][product_data][tax_code]','txcd_20060045')
 }
 if(s.email)form.set('customer_email',s.email)
 const res=await fetch('https://api.stripe.com/v1/checkout/sessions',{method:'POST',redirect:'error',
  headers:{'Authorization':'Bearer '+pay.key,'Idempotency-Key':'baimu-'+p.id,'Stripe-Version':'2026-12-16.endive',
   'Content-Type':'application/x-www-form-urlencoded'},body:form,signal:AbortSignal.timeout(10000)})
 check(res.ok,503,'payment')
 const x=await res.json()
 check(x.livemode===!pay.test&&x.id?.startsWith(pay.test?'cs_test_':'cs_live_')&&(pay.taxMode==='exclusive'?x.amount_subtotal===p.total:x.amount_total===p.total)&&x.currency===p.currency&&
  x.client_reference_id===p.id&&new URL(x.url).origin==='https://checkout.stripe.com',503,'payment')
 return {url:x.url,session:x.id}
}
// D1 batches are atomic. The version update issues a one-use write ticket only
// if the snapshot still matches. A losing writer reruns the availability checks.
async function writeChanges(db,revision,changes){
 if(!changes.size)return true
 const ticket=uid()
 const batch=[db.prepare('UPDATE version_lock SET revision=revision+1, ticket=? WHERE id=1 AND revision=?').bind(ticket,revision)]
 for(const record of changes.values()){
  batch.push(db.prepare('INSERT INTO docs (id,kind,owner,body) SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM version_lock WHERE id=1 AND ticket=?) ON CONFLICT(id) DO UPDATE SET body=excluded.body WHERE docs.kind=excluded.kind AND docs.owner=excluded.owner')
    .bind(record.id,record.kind,record.owner||'',JSON.stringify(record),ticket))
 }
 const [updated]=await db.batch(batch)
 return updated.meta.changes===1
}
async function transact(ctx){
 const db=ctx.env.DB
 ctx.orderId=uid()
 ctx.started=Date.now()
 ctx.attempt={}
 await db.prepare('INSERT INTO version_lock(id,revision,ticket) VALUES(1,0,?) ON CONFLICT(id) DO NOTHING').bind('-').run()
 for(let r=0;r<5;r++){
  const {actor,admin,payment}=ctx
  const q=admin?db.prepare('SELECT body FROM docs ORDER BY rowid'):
   payment?db.prepare("SELECT body FROM docs WHERE (kind='pack' AND (id=? OR json_extract(body,'$.session')=? OR json_extract(body,'$.paymentIntent')=?)) OR (kind='paymentReview' AND json_extract(body,'$.paymentIntent')=?)")
     .bind(payment.reference||'',payment.sessionId||'',payment.paymentIntent||'',payment.paymentIntent||''):
   db.prepare("SELECT body FROM docs WHERE owner=? OR kind='config' OR (kind='order' AND json_extract(body,'$.end')>?) ORDER BY rowid")
     .bind(actor,new Date().toISOString())
  const [lock,rows]=await db.batch([db.prepare('SELECT revision FROM version_lock WHERE id=1'),q])
  const records=rows.results.map(x=>JSON.parse(x.body)),changes=new Map()
  const answer=await handle({...ctx,records,changes})
  if(await writeChanges(db,lock.results[0].revision,changes)){
   const event=[...changes.values()].find(x=>x.kind==='order'&&x.googlePending)
   if(event&&ctx.google?.config?.refresh){
    if(ctx.execution?.afterCommit){
     ctx.execution.afterCommit(async DB=>{
      const live=await gRead({...ctx.google.env,DB})
      if(live.config?.key===ctx.google.config.key)await gDeliver(live,event)
     })
     return answer
    }
    if(!ctx.admin&&ctx.execution?.waitUntil){
     ctx.execution.waitUntil(gDeliver(ctx.google,event).catch(()=>{}))
     return answer
    }
    let sent=false
    try{sent=await gProcess(ctx.google,event)}catch{} // A durable pending record is retried on portal refresh.
    if(ctx.admin&&ctx.b.action==='syncGoogle')check(sent,503,'calendar')
   }
   return answer
  }
 }
 check(false,409,'conflict')
}
export default {
 async fetch(req,env,execution,identity){
  const url=new URL(req.url),path=url.pathname,post=req.method==='POST'
  try{
   const isStudio=['/admin','/admin/','/admin.html'].includes(path)
   const actor=identity?.id||'',base=url.origin+(env.BASE_PATH||'')
   const pay=methods(env)
   if(path==='/api/stripe'){
    if(!post)return closed(405)
    const payment=await verifyPayment(req,{STRIPE_WEBHOOK_SECRET:env.STRIPE_WEBHOOK_SECRET,PAYMENT_MODE:env.PAYMENT_MODE,ownedLinks:new Set(Object.values(pay.links).map(l=>l.id))})
    if(payment)await transact({env,path,pay,payment})
    return json({ok:true})
   }
   const googlePath=path.startsWith('/api/google/')
   if(isStudio||path==='/api/admin'||googlePath){
    // A browser may already be signed in as a learner. Keep that session
    // until they choose to switch accounts. API calls never follow a login page.
    if(!actor||!identity?.admin){
     if(isStudio&&(req.method==='GET'||req.method==='HEAD')){
      return new Response(null,{status:302,headers:{...common,Location:base+'/alumno.html?admin=1'}})
     }
     return closed()
    }
   }
   if(!['POST','GET','HEAD'].includes(req.method))return closed(405)
   if(!path.startsWith('/api/')){
    if(post)return closed(405)
    const page=path==='/'||path==='/index.html'?pages.home:isStudio?pages.studio:Object.hasOwn(pages,path)?pages[path]:null
    if(page){
     const response=html(page)
     if(page===pages.home)response.headers.delete('X-Robots-Tag')
     return response
    }
    if(env.ASSETS&&(path==='/privacidad.html'||/^\/[\w-]+\.(?:js|css|mp4|vtt|svg|ttf|png|webp|txt)$/.test(path)))return env.ASSETS.fetch(req)
    return closed(404)
   }
   if(path==='/api/availability'){
    if(post)return closed(405)
    // Public preview: read only settings and confirmed intervals, never student details.
    const [config,booked]=await env.DB.batch([
     env.DB.prepare("SELECT body FROM docs WHERE id='settings' AND kind='config'"),
     env.DB.prepare("SELECT json_extract(body,'$.start') AS start, json_extract(body,'$.end') AS end FROM docs WHERE kind='order' AND json_extract(body,'$.mode')=? AND json_extract(body,'$.status')='paid' AND json_extract(body,'$.end')>? AND json_extract(body,'$.start')<?")
      .bind(pay.test?'test':'live',new Date().toISOString(),new Date(Date.now()+28*86400000).toISOString())
    ])
    const records=config.results.map(r=>JSON.parse(r.body))
    const google=await gRead(env)
    const publicBlocks=booked.results.concat(await gFree(google))
    return json(await handle({path,env,pay,records,changes:new Map(),publicBlocks,google}))
   }
   if(!googlePath&&!['/api/config','/api/admin','/api/slots','/api/portal','/api/study'].includes(path))return closed(404)
   if(post&&!actor)return closed(401)
   if(path==='/api/slots'&&!identity?.admin)return closed()
   let b={}
   if(post){
    check(req.headers.get('origin')===url.origin,403,'origin')
    check(req.headers.get('content-type')?.startsWith('application/json'),415)
    check(Number(req.headers.get('content-length'))<=86000,413)
    const data=await req.text();check(data.length<=86000,413)
    try{b=JSON.parse(data)}catch{check(false)}
    check(b&&typeof b==='object'&&!Array.isArray(b))
   }
   if(googlePath){
    if(!['POST','GET'].includes(req.method))return closed(405)
    return googleRoute({env,path,actor,origin:base,b,post,url})
   }
   const emailAddress=identity?.email||''
   const params=Object.fromEntries(url.searchParams)
   const ctx={path,post,b,env,actor,pay,emailAddress,isOwner:!!identity?.admin,accountRef:params.admin==='1'?identity?.reference:undefined,params,origin:base,admin:path==='/api/admin',execution}
   if(ctx.admin&&ctx.isOwner)ctx.teacherEmail=identity.teacherEmail
   ctx.google=await gRead(env)
   if(!post&&(path==='/api/config'||!actor)){
    const row=await env.DB.prepare("SELECT body FROM docs WHERE id='settings'").first()
    return json(await handle({...ctx,records:row?[JSON.parse(row.body)]:[],changes:new Map()}))
   }
   if(!post&&(ctx.admin||path==='/api/portal')){
    const repair=gReconcile(ctx.google,actor,ctx.admin,execution?.afterCommit).catch(()=>{})
    if(execution?.waitUntil)execution.waitUntil(repair)
    else await repair
   }
   const result=await transact(ctx)
   if(req.method==='GET'&&path==='/api/portal'&&params.admin==='1'&&identity?.loginEmail)
    result.loginEmail=identity.loginEmail
   return json(result)
  }catch(e){
   if(!e.status)console.error('Unable to complete request',e.name)
   return json({error:e.status?e.code:'internal'},e.status||500)
  }
 }
}
