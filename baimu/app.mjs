import core from './dist/server/index.js'
import {resolveIdentity,accountRoute} from './account.mjs'
import {socialProviders} from './social.mjs'
import {serviceRequests} from './requests.mjs'
import {emailCodesReady} from './mail-codes.mjs'
import {setupSender} from './mail-vault.mjs'
import {libraryRoute,libraryAccess} from './library.mjs'
import {teacherDesk} from './teacher-desk.mjs'
import {feedbackRoute} from './feedback.mjs'

const error=status=>Response.json({error:status===503?'unavailable':'closed'},{status,headers:{'Cache-Control':'no-store'}})
export async function app(req,env,execution={}){
 const url=new URL(req.url)
 if(!/^\/baimu(?:\/|$)/.test(url.pathname))return error(404)
 if(env.BAIMU_ORIGIN!==url.origin || (url.protocol!=='https:'&&url.hostname!=='127.0.0.1'))return error(403)
 try{
  if(url.pathname==='/baimu/api/reviews')return await feedbackRoute(req,env,null)
  if(url.pathname==='/baimu/api/feedback')return await feedbackRoute(req,env,await resolveIdentity(req,env))
  if(url.pathname==='/baimu/api/mail/setup'){
   const identity=await resolveIdentity(req,env)
   if(!identity?.admin)return error(403)
   if(!env.MAIL_SETUP_STORE)return error(409)
   return await setupSender(req,identity,env.MAIL_SETUP_STORE)
  }
  if(/^\/baimu\/api\/teaching(?:\/|$)/.test(url.pathname))return await teacherDesk(req,env,await resolveIdentity(req,env))
  if(url.pathname==='/baimu/api/requests')return await serviceRequests(req,env.DB,await resolveIdentity(req,env),execution.ip||'unknown')
  if(/^\/baimu\/api\/account(?:\/|$)/.test(url.pathname)){
   let deliver
   const result=await accountRoute(req,{...env,sendAfterCommit:task=>{deliver=task}},execution.ip||'unknown')
   if(result.ok&&deliver){
    if(execution.sendAfterCommit)execution.sendAfterCommit(deliver)
    else await deliver()
   }
   return result
  }
  if(/^\/baimu\/api\/library(?:\/|$)/.test(url.pathname))return await libraryRoute(req,env,await resolveIdentity(req,env))
  url.pathname=url.pathname.slice(6)||'/'
  if(url.pathname.startsWith('//'))return error(404)
  const protectedRoute=/^\/(?:admin(?:\/|\.html)?$|api\/(?:portal|admin|slots|google|study)(?:\/|$))/.test(url.pathname)
  const identity=protectedRoute?await resolveIdentity(req,env):null
  const inner=new Request(url,{method:req.method,headers:req.headers,body:req.body,duplex:'half',signal:req.signal})
  const {RESEND_API_KEY,MAIL_CODE_SECRET,...web}=env
  return await core.fetch(inner,{...web,EMAIL_CODES:emailCodesReady(env),EMAIL_VERIFICATION_PENDING:!!identity?.emailVerificationPending,BASE_PATH:'/baimu',PROVIDERS:socialProviders(env),
   LIBRARY_ACCESS:student=>libraryAccess(env,identity,student)},execution,identity)
 }catch{
  return error(503)
 }
}
