import {getStore} from '@netlify/blobs'
import {aiAdvisor} from '../../baimu/ai-advisor.mjs'
import {blobApp} from '../../baimu/blob-store.mjs'
import {app} from '../../baimu/app.mjs'
import {postgresDB} from '../../baimu/postgres.mjs'
import {createPool} from '../../baimu/migrate.mjs'
import {privateShelf} from '../../baimu/library.mjs'
import {edition} from '../../baimu/edition.mjs'
import {teachingEdition} from '../../baimu/teaching-edition.mjs'
import {previousFiles} from '../../baimu/previous-edition.mjs'
import {livePackages} from '../../baimu/live-packages.mjs'
import {calendarKey} from '../../baimu/calendar-vault.mjs'

let database
const failure=status=>Response.json({error:status===503?'unavailable':'closed'},{status,headers:{'cache-control':'no-store'}})

export default async function baimu(req,context){
 try{
  const url=new URL(req.url)
  const origin=process.env.BAIMU_ORIGIN||'https://www.quechino.com'
  if(url.origin!==origin){
   if(url.origin==='https://quechino.com'&&origin==='https://www.quechino.com'&&req.method==='GET'&&url.pathname.startsWith('/baimu/'))return Response.redirect(origin+url.pathname+url.search,302)
   return failure(403)
  }
  // Rewrites may preserve the original path or expose the function suffix.
  const path=url.pathname.replace(/^\/\.netlify\/functions\/baimu\//,'/baimu/')
  if(!/^\/baimu\/(api\/|admin(?:\.html|\/)?$)/.test(path))return failure(404)
  if(path!==url.pathname){
   url.pathname=path
   req=new Request(url,{method:req.method,headers:req.headers,body:req.body,duplex:'half',signal:req.signal})
  }
  if(path==='/baimu/api/advisor'){
   return await aiAdvisor(req,{origin,ip:context.ip,
    settings:{active:process.env.BAIMU_AI_ENABLED,key:process.env.BAIMU_OPENAI_KEY,
     secret:process.env.BAIMU_AI_QUOTA_SECRET,limit:process.env.BAIMU_AI_MONTHLY_CALLS},
    store:()=>getStore({name:'baimu-ai-v1',consistency:'strong'})})
  }
  const env={BAIMU_ORIGIN:origin,BAIMU_ADMIN_ID:process.env.BAIMU_ADMIN_ID,
   BAIMU_ADDITIONAL_OWNER_DIGEST:url.origin==='https://www.quechino.com'?'4624fe4ef2b9dc329c6cecf30a51db449db220a5777cf4eae4becb76265588af':'',
   BAIMU_OWNER_DIGEST:process.env.BAIMU_OWNER_DIGEST||
    (url.origin==='https://www.quechino.com'?'bb1bf7b1623b8dd3470bb229eed946a4d0d861d03cd73a6c539e1da05c44c2b6':'')}
  // Bind lessons to the instructor's calendar, independent of dashboard access.
  if(url.origin==='https://www.quechino.com'){
   env.GOOGLE_TEACHER_DIGEST='0054d0aa332b4e0eafe55c457644f0a184d0cc65d9af45f9906a746d739f3890'
   env.GOOGLE_TEACHER_CLIENT_DIGEST='66ac158fed9f17c8627e9e7cc7f615c96df42090267f4c9e6e03b3a5736aa43f'
  }
  const execution={ip:context.ip}
  if(url.origin==='https://www.quechino.com'&&/^\/baimu\/api\/(account|portal|admin|mail\/setup)$/.test(path)){
   const manual=process.env.BAIMU_EMAIL_CODES==='on'
   const vault=getStore({name:'baimu-private-mail-v1',consistency:'strong'})
   // Only the dedicated setup route receives write access to this store.
   // An explicit operator setting always overrides dashboard configuration.
   if(path==='/baimu/api/mail/setup'){
    if(!process.env.BAIMU_EMAIL_CODES&&!process.env.BAIMU_RESEND_API_KEY)env.MAIL_SETUP_STORE=vault
   }else{
    // Never switch back to unverified registration on a transient read failure.
    env.REQUIRE_EMAIL_CODES=true
    try{
     const key=manual?process.env.BAIMU_RESEND_API_KEY:
      process.env.BAIMU_EMAIL_CODES==='off'?null:await vault.get('sender/v1',{type:'text',consistency:'strong'})
     if(!manual&&key===null)env.REQUIRE_EMAIL_CODES=false
     if(key){
      env.MAIL_CODE_SECRET=process.env.BAIMU_MAIL_CODE_SECRET||await calendarKey(vault,'codes/v1')
      env.RESEND_API_KEY=key
     }
    }catch{env.MAIL_CODE_SECRET=''}
   }
  }
  const teaching=path==='/baimu/api/teaching'||path.startsWith('/baimu/api/teaching/')
  if(teaching){
   env.TEACHING_FILES=privateShelf(getStore({name:'baimu-teaching-v1',consistency:'strong'}),teachingEdition)
   if(path==='/baimu/api/teaching/install')return await env.TEACHING_FILES.install(req)
   if(origin==='https://www.quechino.com'&&process.env.BAIMU_STORAGE!=='postgres')env.PAYMENT_MODE='live'
  }
  if(teaching||path==='/baimu/api/library'||path.startsWith('/baimu/api/library/')){
   env.LIBRARY=privateShelf(getStore({name:'baimu-library-v1',consistency:'strong'}),edition,previousFiles)
   if(path==='/baimu/api/library/install')return await env.LIBRARY.install(req)
  }
  if(process.env.BAIMU_STORAGE!=='postgres'){
   if(url.origin==='https://www.quechino.com'&&/^\/baimu\/api\/(?:google\/(?:start|callback|check|disconnect)|portal|config|availability|admin|slots|study)$/.test(path)){
    env.PAYMENT_MODE='live'
    env.GOOGLE_TEACHER_EMAIL='baimu@quechino.com'
    try{
     env.GOOGLE_VAULT_KEY=process.env.BAIMU_GOOGLE_VAULT_KEY||
      await calendarKey(getStore({name:'baimu-private-calendar-v1',consistency:'strong'}))
    }catch{
     // Without a key, new connections stay disabled. An existing pairing
     // cannot be read and blocks booking rather than ignoring busy times.
     env.GOOGLE_VAULT_KEY=''
    }
    if(context.waitUntil)execution.waitUntil=context.waitUntil.bind(context)
   }
   if(url.origin==='https://www.quechino.com'&&/^\/baimu\/api\/(?:stripe|portal|config|availability|admin|slots|study)$/.test(path)){
    const vault=getStore({name:'baimu-private-checkout-v1',consistency:'strong'})
    const live=await livePackages(vault)
    Object.assign(env,live)
    if(process.env.BAIMU_OPEN_PACKAGES==='off')env.OPEN_PACKAGES=''
   }
   const store=getStore({name:'baimu-v1',consistency:'strong'})
   return await blobApp(req,env,execution,store)
  }
  // Switch only after migrating accounts. Never use Quechino's checkout credentials.
  if(!process.env.BAIMU_DATABASE_URL)return failure(503)
  database??=postgresDB(createPool({BAIMU_DATABASE_URL:process.env.BAIMU_DATABASE_URL}))
  for(const name of ['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','FACEBOOK_APP_ID','FACEBOOK_APP_SECRET',
   'WECHAT_APP_ID','WECHAT_APP_SECRET','GOOGLE_VAULT_KEY','GOOGLE_TEACHER_EMAIL','STRIPE_RESTRICTED_KEY',
   'STRIPE_LINKS_JSON','STRIPE_WEBHOOK_SECRET','STRIPE_ACCOUNT_LABEL','PAYMENT_MODE','OPEN_PACKAGES']){
    env[name]=process.env['BAIMU_'+name]
  }
  if(url.origin==='https://www.quechino.com')env.GOOGLE_TEACHER_EMAIL='baimu@quechino.com'
  if(context.waitUntil)execution.waitUntil=context.waitUntil.bind(context)
  return await app(req,{...env,CLASS_TAX_MODE:'inclusive',DB:database},execution)
 }catch{return failure(503)}
}
