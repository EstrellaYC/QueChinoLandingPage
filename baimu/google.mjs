// The site's owner alone can pair a Google account. Keep the refresh token
// and web client private even in database exports. No Google token on the client.
const gScopes=['https://www.googleapis.com/auth/calendar.freebusy','https://www.googleapis.com/auth/calendar.events.owned']
const gApi='https://www.googleapis.com/calendar/v3'
const gToken='https://oauth2.googleapis.com/token'
const gEncoder=new TextEncoder()
const g64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes)))
const gBytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0))
const gMode=env=>env.PAYMENT_MODE==='test'?'test':'live'
const gId=env=>'gcal_'+gMode(env)
const gReady=env=>/^[a-f0-9]{64}$/.test(env.GOOGLE_VAULT_KEY||'')
const gRedirect=origin=>origin+'/api/google/callback'
function gRequire(ok){check(ok,503,'calendar')}
async function gSeal(env,id,value,read=false){
 gRequire(gReady(env))
 const raw=Uint8Array.from(env.GOOGLE_VAULT_KEY.match(/../g),b=>parseInt(b,16))
 const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt'])
 const iv=read?gBytes(value.iv):crypto.getRandomValues(new Uint8Array(12))
 const alg={name:'AES-GCM',iv,additionalData:gEncoder.encode('baimu/calendar/1/'+id)}
 if(read)return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt(alg,key,gBytes(value.box))))
 return JSON.stringify({iv:g64(iv),box:g64(await crypto.subtle.encrypt(alg,key,gEncoder.encode(JSON.stringify(value))))})
}
async function gRaw(env,id=gId(env)){
 return (await env.DB.prepare("SELECT body FROM docs WHERE id=? AND kind='google'").bind(id).first())?.body
}
async function gWrite(env,id,value,prev){
 const next=await gSeal(env,id,value)
 const res=prev===undefined?
  await env.DB.prepare("INSERT INTO docs(id,kind,owner,body) VALUES(?,'google','',?) ON CONFLICT(id) DO NOTHING").bind(id,next).run():
  await env.DB.prepare("UPDATE docs SET body=? WHERE id=? AND kind='google' AND body=?").bind(next,id,prev).run()
 check(res.meta.changes===1,409,'conflict')
 return next
}
// These checks apply only to the calendar integration, never to sign-in or roles.
async function gAllowedProject(env,clientId){
 if(!env.GOOGLE_TEACHER_CLIENT_DIGEST)return true
 return typeof clientId==='string'&&await hashId('baimu/teacher/client/v1/'+clientId)===env.GOOGLE_TEACHER_CLIENT_DIGEST
}
async function gAllowedTeacher(env,account){
 if(!env.GOOGLE_TEACHER_DIGEST)return true
 return typeof account==='string'&&await hashId('baimu/teacher/email/v1/'+account.trim().toLowerCase())===env.GOOGLE_TEACHER_DIGEST
}
async function gRead(env){
 const id=gId(env),raw=await gRaw(env,id)
 if(env.GOOGLE_TEACHER_EMAIL&&!await gAllowedTeacher(env,env.GOOGLE_TEACHER_EMAIL))env={...env,GOOGLE_TEACHER_EMAIL:''}
 if(!raw)return {env,id}
 try{
  const config=await gSeal(env,id,JSON.parse(raw),true)
  if(!await gAllowedProject(env,config.clientId)||!await gAllowedTeacher(env,config.account)){
   // Keep the previous record only for concurrency and existing lesson checks.
   // No token or identity from it can be used for reads, sync or reconnection.
   return {env,id,raw,replaced:true}
  }
  return {env,id,raw,config}
 }
 catch{return {env,id,raw,broken:true}}
}
// One primary calendar for lessons. This hint is only shown to the owner.
function gPreferred(g){
 const account=g.config?.account||g.env.GOOGLE_TEACHER_EMAIL
 return typeof account==='string'&&account.length<=254&&/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(account)?account:''
}
function gStatus(g,origin){
 const c=g.config
 return {available:gReady(g.env),preferredAccount:gPreferred(g),configured:!!g.raw,requiresClient:!!g.replaced,connected:!!c?.refresh,account:c?.account||'',issue:!!(g.broken||g.replaced||c?.issue||c&&!c.refresh),checkedAt:c?.checkedAt||0,redirectUri:gRedirect(origin)}
}
async function gFetch(url,init={}){
 const response=await fetch(url,{...init,redirect:'error',signal:AbortSignal.timeout(8500)})
 if(!response.ok)throw Object.assign(new Error('calendar'),{status:response.status,code:'calendar'})
 return response.status===204?{}:response.json()
}
const gForm=(c,data)=>gFetch(gToken,{method:'POST',body:new URLSearchParams({client_id:c.clientId,client_secret:c.clientSecret,...data})})
// Short-lived caches are scoped to a single connection. Revoke/replace changes its id.
let gAccessCache,gBusyCache
async function gAccess(c,fresh=false){
 if(!fresh&&c.key&&gAccessCache?.key===c.key&&gAccessCache.until>Date.now())return gAccessCache.token
 const token=await gForm(c,{grant_type:'refresh_token',refresh_token:c.refresh})
 gRequire(token.access_token)
 if(c.key)gAccessCache={key:c.key,until:Date.now()+Math.min(3000,Math.max(0,Number(token.expires_in)-90))*1000,token:token.access_token}
 return token.access_token
}
function gCaller(c){
 return async (path,{method='GET',headers={},body}={})=>{
  gRequire(/^\/(freeBusy$|calendars\/primary\/events(?:$|[/?]))/.test(path))
  const send=async fresh=>gFetch(gApi+path,{method,headers:{...headers,'Content-Type':'application/json',Authorization:'Bearer '+await gAccess(c,fresh)},body:body?JSON.stringify(body):undefined})
  try{return await send(false)}catch(err){if(err.status!==401)throw err;return send(true)}
 }
}
async function gHealth(g,issue,force=false){
 const c=g.config
 if(!c?.refresh||!force&&!!c.issue===issue&&Date.now()-(c.checkedAt||0)<300000)return
 const next={...c,issue,checkedAt:Date.now()}
 try{g.raw=await gWrite(g.env,g.id,next,g.raw);g.config=next}catch{} // Another request may have refreshed or revoked this link.
}
async function gFree(g,force=false){
 if(!g?.raw)return []
 const c=g.config
 gRequire(c?.refresh)
 if(!force&&!c.issue&&gBusyCache?.key===c.key&&gBusyCache.until>Date.now())return gBusyCache.times
 try{
  const now=Date.now()
  const times=await googleBusy(gCaller(c),iso(now),iso(now+29*DAY))
  gBusyCache={key:c.key,times,until:Date.now()+12000}
  await gHealth(g,false)
  return times
 }catch{gBusyCache=null;await gHealth(g,true);check(false,503,'calendar')}
}
async function gStart(g,actor,origin,b){
 check(gReady(g.env)&&!g.broken,503,'calendar')
 const clientId=b.clientId??g.config?.clientId,clientSecret=b.clientSecret??g.config?.clientSecret
 check(typeof clientId==='string'&&/^[0-9]{3,24}-[A-Za-z0-9_-]{5,180}\.apps\.googleusercontent\.com$/.test(clientId))
 check(typeof clientSecret==='string'&&/^[a-zA-Z0-9_-]{12,256}$/.test(clientSecret))
 gRequire(await gAllowedProject(g.env,clientId))
 const id=g.id+'_state',state=uid(),verifier=uid()
 const challenge=g64(await crypto.subtle.digest('SHA-256',gEncoder.encode(verifier))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
 const redirect=gRedirect(origin)
 await gWrite(g.env,id,{actor,state,redirect,verifier,clientId,clientSecret,until:Date.now()+600000,prior:g.config?.key||''},await gRaw(g.env,id))
 const url=new URL('https://accounts.google.com/o/oauth2/v2/auth')
 url.search=new URLSearchParams({response_type:'code',access_type:'offline',prompt:'consent select_account',scope:[...gScopes,'openid','email'].join(' '),
  redirect_uri:redirect,client_id:clientId,state,code_challenge:challenge,code_challenge_method:'S256'})
 const preferred=gPreferred(g)
 if(preferred)url.searchParams.set('login_hint',preferred)
 return {url:url.href}
}
async function gFinish(g,actor,url){
 const id=g.id+'_state',raw=await gRaw(g.env,id)
 gRequire(raw&&!g.broken)
 const s=await gSeal(g.env,id,JSON.parse(raw),true)
 gRequire(s.actor===actor&&s.state===url.searchParams.get('state')&&s.until>Date.now()&&s.redirect===gRedirect(url.origin+(g.env.BASE_PATH||''))&&s.prior===(g.config?.key||''))
 const claimed=await g.env.DB.prepare("DELETE FROM docs WHERE kind='google' AND id=? AND body=?").bind(id,raw).run()
 const code=url.searchParams.get('code')
 gRequire(claimed.meta.changes===1&&code&&code.length<4096&&!url.searchParams.has('error'))
 gRequire(await gAllowedProject(g.env,s.clientId))
 const result=await gForm(s,{code,code_verifier:s.verifier,redirect_uri:s.redirect,grant_type:'authorization_code'})
 gRequire(result.refresh_token&&result.access_token&&gScopes.every(v=>result.scope?.split(' ').includes(v)))
 const user=await gFetch('https://openidconnect.googleapis.com/v1/userinfo',{headers:{Authorization:'Bearer '+result.access_token}})
 gRequire(user.email_verified===true&&user.email&&user.sub)
 if(!await gAllowedTeacher(g.env,user.email)){
  // Discard the unintended grant before any Calendar API calls.
  try{await fetch('https://oauth2.googleapis.com/revoke',{method:'POST',body:new URLSearchParams({token:result.refresh_token}),redirect:'error',signal:AbortSignal.timeout(6000)})}catch{}
  gRequire(false)
 }
 const c={clientId:s.clientId,clientSecret:s.clientSecret,refresh:result.refresh_token,account:email(user.email),sub:user.sub,key:uid(),checkedAt:Date.now()}
 if(g.replaced||g.config?.sub&&c.sub!==g.config.sub){
  const bookings=await g.env.DB.prepare("SELECT id FROM docs WHERE kind='order' AND json_extract(body,'$.mode')=? AND json_extract(body,'$.status')='paid' AND json_extract(body,'$.end')>? LIMIT 1").bind(gMode(g.env),iso(Date.now())).first()
  gRequire(!bookings)
 }
 await gAccess(c,true)
 await googleBusy(gCaller(c),iso(Date.now()),iso(Date.now()+DAY))
 await gWrite(g.env,g.id,c,g.raw)
 gBusyCache=null
}
async function googleRoute({env,path,actor,origin,b,post,url}){
 const redirect=state=>new Response(null,{status:303,headers:{...common,Location:origin+'/admin?google='+state+'#ajustes'}})
 try{
  const g=await gRead(env)
  if(path==='/api/google/callback'){
   if(post)return closed(405)
   await gFinish(g,actor,url)
   return redirect('connected')
  }
  if(!post)return closed(405)
  if(path==='/api/google/start')return json(await gStart(g,actor,origin,b))
  if(path==='/api/google/check'){
   gRequire(g.config?.refresh)
   gAccessCache=null
   await gFree(g,true)
   await gHealth(g,false,true)
   return json({ok:true})
  }
  if(path==='/api/google/disconnect'){
   const c=g.config
   gRequire(c?.refresh)
   await gWrite(env,g.id,{...c,key:uid(),refresh:'',issue:true},g.raw)
   gAccessCache=null;gBusyCache=null
   try{await fetch('https://oauth2.googleapis.com/revoke',{method:'POST',body:new URLSearchParams({token:c.refresh}),redirect:'error',signal:AbortSignal.timeout(6000)})}catch{}
   return json({ok:true})
  }
  return closed(404)
 }catch{
  if(path==='/api/google/callback')return redirect('failed')
  return json({error:'calendar'},503)
 }
}

// Queue the Google operation in the same D1 transaction as the reservation.
// Google only sees a committed lesson. No network writes inside optimistic retries.
function gPrepare(g,o){
 if(!g?.raw)return
 if(!o.googleStart&&o.meet)o.manualMeet=true
 o.googlePending=true
 o.googleIssue=false
 o.googleVersion=uid()
 o.googleTries=0
 o.googleNext=Date.now()+20000
}
async function gProcess(g,order){
 if(!g.config?.refresh||!order||order.mode!==gMode(g.env)||!order.packageLesson||order.status!=='paid'||Date.parse(order.end)<=Date.now())return false
 const db=g.env.DB
 let result,failed=false
 try{
  const latest=await gRead(g.env)
  gRequire(latest.config?.refresh&&latest.config.key===g.config.key)
  const call=gCaller(latest.config)
  const guarded=async(path,options={})=>{
   if(options.body?.start?.dateTime){
    // Recheck the exact booked interval. A personal event starting when
    // the lesson ends must not prevent creation of its Meet link.
    const busy=await googleBusy(call,order.start,order.end)
    gRequire(!busy.some(block=>overlaps(block,order)))
    const row=await db.prepare("SELECT body FROM docs WHERE id=? AND kind='order'").bind(order.id).first()
    const current=row&&JSON.parse(row.body)
    gRequire(current?.googleVersion===order.googleVersion&&current?.start===order.start&&current?.status==='paid')
   }
   return call(path,options)
  }
  result=await googleSyncEvent(guarded,order)
  gBusyCache=null
 }catch{failed=true}
 for(let r=0;r<4;r++){
  const [lock,rows]=await db.batch([db.prepare('SELECT revision FROM version_lock WHERE id=1'),
   db.prepare("SELECT body FROM docs WHERE id=? AND kind='order'").bind(order.id)])
  if(!rows.results.length)return false
  const current=JSON.parse(rows.results[0].body)
  if(current.status!=='paid'||current.googleVersion!==order.googleVersion||current.start!==order.start||current.googleChecked!==order.googleChecked)return false
  const now=Date.now()
  if(!failed){
   current.googleStart=order.start
   if(result.calendar)current.calendar=result.calendar
   if(result.meet&&!current.manualMeet)current.meet=result.meet
  }
  current.googleChecked=now
  current.googleIssue=failed
  current.googlePending=!!result?.pending
  const retry=failed||current.googlePending
  current.googleTries=retry?(current.googleTries||0)+1:0
  current.googleNext=now+(retry?Math.min(300000,5000*2**Math.min(current.googleTries,6)):300000)
  if(await writeChanges(db,lock.results[0].revision,new Map([[current.id,current]])))return !failed
 }
 return false
}
async function gDeliver(g,order){
 // The committed row remains the source of truth if the worker is interrupted.
 for(const delay of [0,1500,4000]){
  if(delay)await new Promise(r=>setTimeout(r,delay))
  const row=await g.env.DB.prepare("SELECT body FROM docs WHERE id=? AND kind='order'").bind(order.id).first()
  if(!row)return
  const current=JSON.parse(row.body)
  if(current.googleVersion!==order.googleVersion||!current.googlePending&&!current.googleIssue)return
  await gProcess(g,current)
  const latest=await g.env.DB.prepare("SELECT body FROM docs WHERE id=? AND kind='order'").bind(order.id).first()
  if(!latest||!JSON.parse(latest.body).googlePending)return
 }
}
async function gReconcile(g,actor,admin,afterCommit){
 if(!g.config?.refresh||!actor)return
 // Repair at most one due event per authenticated refresh, never from the public feed.
 const row=await g.env.DB.prepare("SELECT body FROM docs WHERE kind='order' AND (?=1 OR owner=?) AND json_extract(body,'$.mode')=? AND json_extract(body,'$.packageLesson')=1 AND json_extract(body,'$.status')='paid' AND json_extract(body,'$.end')>? AND COALESCE(json_extract(body,'$.googleNext'),0)<=? ORDER BY COALESCE(json_extract(body,'$.googleNext'),0) LIMIT 1")
  .bind(admin?1:0,actor,gMode(g.env),iso(Date.now()),Date.now()).first()
 if(!row)return
 const order=JSON.parse(row.body)
 if(afterCommit){
  afterCommit(async DB=>{
   const live=await gRead({...g.env,DB})
   if(live.config?.key===g.config.key)await gProcess(live,order)
  })
 }else await gProcess(g,order)
}
