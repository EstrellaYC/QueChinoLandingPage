import {randomBytes,createHash,timingSafeEqual,scrypt} from 'node:crypto'
import {promisify} from 'node:util'
import {authorizeURL,exchangeIdentity,socialProviders} from './social.mjs'
import {emailCodesReady,issueMailCode,consumeMailCode} from './mail-codes.mjs'

const derive=promisify(scrypt)
const random=(n=32)=>randomBytes(n).toString('hex')
const hash=x=>createHash('sha256').update(x).digest('hex')
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}
const reply=(body,status=200)=>Response.json(body,{status,headers})
const fail=(error,status=400)=>reply({error},status)
const back=location=>new Response(null,{status:303,headers:{...headers,location}})
const lifetime=14*86400
const tokenName='baimu_session'
const stateName='baimu_oauth'
const secure=req=>req.url.startsWith('https:')
function getCookie(req,key){
 const list=(req.headers.get('cookie')||'').split(';').map(x=>x.trim()).filter(x=>x.startsWith(key+'='))
 const value=list[0]?.slice(key.length+1)
 return list.length===1&&/^[a-f0-9]{64}$/.test(value)?value:''
}
function cookie(req,res,key,value,age){
 res.headers.append('Set-Cookie',key+'='+value+'; Path=/baimu; HttpOnly; SameSite=Lax; Max-Age='+age+(secure(req)?'; Secure':''))
 return res
}
async function passwordDigest(password,salt=random(16)){
 const key=await derive(password,salt,64,{N:131072,r:8,p:1,maxmem:192*1024*1024})
 return salt+':'+key.toString('hex')
}
const equal=(a,b)=>a.length===b.length&&timingSafeEqual(Buffer.from(a,'hex'),Buffer.from(b,'hex'))
const lookup=(db,sql,...values)=>db.prepare(sql).bind(...values).first()
async function limit(db,bucket,count,seconds){
 const ms=seconds*1000,period=Math.floor(Date.now()/ms)
 const result=await lookup(db,'INSERT INTO auth_limits(id,hits,expires) VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET hits=auth_limits.hits+1 RETURNING hits',hash(bucket+':'+period),(period+1)*ms)
 return result.hits<=count
}
async function clean(db){
 const now=Date.now()
 await db.batch(['auth_limits','auth_sessions','auth_states'].map(table=>db.prepare('DELETE FROM '+table+' WHERE expires<=?').bind(now)))
}
// Non-secret reference for the owner to identify their account from a phone.
// The server determines the reference. A client cannot submit one for access.
export const accountReference=id=>'QC-'+hash('quechino/baimu/account/v1/'+id).slice(0,32).toUpperCase()
export async function resolveIdentity(req,env){
 const token=getCookie(req,tokenName)
 if(!token)return null
 const user=await lookup(env.DB,'SELECT u.id, u.email, u.login FROM auth_sessions s JOIN auth_users u ON s.actor=u.id AND s.revision=u.revision WHERE s.id=? AND s.expires>?',hash(token),Date.now())
 if(!user)return null
 const reference=accountReference(user.id)
 const digest=hash(reference)
 const admin=(env.BAIMU_ADMIN_ID?env.BAIMU_ADMIN_ID===user.id:env.BAIMU_OWNER_DIGEST===digest)||
  env.BAIMU_ADDITIONAL_OWNER_DIGEST===digest
 // A password login is not a verified contact. Only show it to its owner
 // in the private dashboard, never as a student or receipt address.
 const passwordLogin=user.login.startsWith('email:')
 const result={id:user.id,email:user.email,reference,admin}
 if(passwordLogin&&!user.email)result.emailVerificationPending=true
 const url=new URL(req.url),loginEmail=passwordLogin?user.login.slice(6):user.email
 if(admin&&url.pathname==='/baimu/api/admin')result.teacherEmail=loginEmail
 if(req.method==='GET'&&url.pathname==='/baimu/api/portal'&&url.searchParams.get('admin')==='1')
  result.loginEmail=loginEmail
 return result
}
async function session(req,db,user,res){
 const token=random(),prev=getCookie(req,tokenName)
 const jobs=[db.prepare('INSERT INTO auth_sessions(id,actor,revision,expires) VALUES(?,?,?,?)').bind(hash(token),user.id,user.revision,Date.now()+lifetime*1000)]
 if(prev)jobs.push(db.prepare('DELETE FROM auth_sessions WHERE id=?').bind(hash(prev)))
 await db.batch(jobs)
 return cookie(req,res,tokenName,token,lifetime)
}
// Never authorize password resets using a legacy, unverified login address.
// Existing accounts may opt into recovery by email from their own session.
async function mailBinding(req,env,purpose,email){
 const user=await lookup(env.DB,'SELECT id,email,revision FROM auth_users WHERE login=?','email:'+email)
 if(purpose==='signup')return user?null:'new'
 if(purpose==='verify'){
  const identity=await resolveIdentity(req,env)
  if(!user||!identity?.emailVerificationPending||identity.id!==user.id)return null
 }else if(!user||user.email!==email)return null
 return {id:user.id,revision:user.revision}
}
async function passwordRoute(req,env,ip){
 const db=env.DB
 if(req.method!=='POST')return fail('invalid',405)
 if(req.headers.get('origin')!==new URL(req.url).origin)return fail('invalid',403)
 if(!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))return fail('invalid',415)
 if(Number(req.headers.get('content-length'))>4096)return fail('invalid',413)
 let body
 try{
  const data=await req.text()
  if(data.length>4096)return fail('invalid',413)
  body=JSON.parse(data)
 }catch{return fail('invalid')}
 const {action,password,recoveryCode}=body||{}
 if(action==='signout'){
  const token=getCookie(req,tokenName)
  if(token)await db.prepare('DELETE FROM auth_sessions WHERE id=?').bind(hash(token)).run()
  return cookie(req,reply({ok:true}),tokenName,'',0)
 }
 const email=typeof body?.email==='string'?body.email.trim().toLowerCase():''
 if(!['signup','signin','recover','requestCode','verifyEmail'].includes(action)||email.length>254||
   !/^[^\s@<>,;\x00-\x1f]+@[^\s@<>,;\x00-\x1f]+\.[^\s@<>,;\x00-\x1f]+$/.test(email))return fail('invalid')
 const login='email:'+email
 if(action==='requestCode'){
  const {purpose,lang}=body
  if(!['signup','recover','verify'].includes(purpose)||lang!=null&&!['es','en','zh'].includes(lang))return fail('invalid')
  if(!emailCodesReady(env)||typeof env.sendAfterCommit!=='function')return fail('unavailable',503)
  if(!await limit(db,'mail-ip:'+ip,20,600)||!await limit(db,'mail-recipient:'+email,5,3600))return fail('rate',429)
  await clean(db)
  const binding=await mailBinding(req,env,purpose,email)
  if(purpose==='verify'&&!binding)return fail('credentials',401)
  const sent=await issueMailCode(env,{purpose,email,lang},binding)
  return sent?reply(sent):fail('rate',429)
 }
 if(action!=='verifyEmail'&&(typeof password!=='string'||password.length<12||password.length>128))return fail('invalid')
 const useCode=action==='verifyEmail'||action==='signup'&&(env.REQUIRE_EMAIL_CODES||emailCodesReady(env)||body.otp!==undefined)||
  action==='recover'&&body.otp!==undefined
 if(useCode){
  if(!emailCodesReady(env))return fail('unavailable',503)
  if(!await limit(db,'code-ip:'+ip,40,600)||!await limit(db,'code-recipient:'+email,20,600))return fail('rate',429)
  const purpose=action==='verifyEmail'?'verify':action
  const binding=await mailBinding(req,env,purpose,email)
  if(!await consumeMailCode(env,purpose,email,binding,body.otp))return fail('otp',401)
  if(purpose==='verify'){
   const verified=await lookup(db,"UPDATE auth_users SET email=?,recovery='' WHERE id=? AND revision=? AND login=? AND email='' RETURNING id",
    email,binding.id,binding.revision,login)
   return verified?reply({ok:true}):fail('otp',401)
  }
  const value=await passwordDigest(password)
  const account=purpose==='signup'?
   await lookup(db,"INSERT INTO auth_users(id,login,email,password,recovery,revision,created) VALUES(?,?,?,?,'',1,?) ON CONFLICT(login) DO NOTHING RETURNING id,revision",random(),login,email,value,Date.now()):
   await lookup(db,"UPDATE auth_users SET password=?,recovery='',revision=revision+1 WHERE id=? AND revision=? AND login=? AND email=? RETURNING id,revision",value,binding.id,binding.revision,login,email)
  if(!account)return fail('account',409)
  return session(req,db,account,reply({ok:true}))
 }
 if(!await limit(db,'ip:'+ip,36,600)||!await limit(db,'login:'+email,10,600))return fail('rate',429)
 await clean(db)
 // A password address is a login identifier only. It cannot identify the owner,
 // populate a verified contact, or claim another provider's profile.
 if(action==='signup'){
  const value=await passwordDigest(password),code=randomBytes(24).toString('base64url')
  const user=await lookup(db,'INSERT INTO auth_users(id,login,email,password,recovery,revision,created) VALUES(?,?,?,?,?,1,?) ON CONFLICT(login) DO NOTHING RETURNING id,revision',random(),login,'',value,hash(code),Date.now())
  if(!user)return fail('account',409)
  return session(req,db,user,reply({ok:true,recoveryCode:code}))
 }
 const found=await lookup(db,'SELECT id,password,recovery,revision FROM auth_users WHERE login=?',login)
 const [salt,stored]=found?.password.split(':')||[random(16),'0'.repeat(128)]
 const value=await passwordDigest(password,action==='signin'?salt:undefined)
 if(action==='signin'){
  if(!equal(value.split(':')[1],stored)||!found)return fail('credentials',401)
  return session(req,db,found,reply({ok:true}))
 }
 if(typeof recoveryCode!=='string'||!equal(hash(recoveryCode),found?.recovery||'0'.repeat(64))||!found)return fail('credentials',401)
 const code=randomBytes(24).toString('base64url')
 const user=await lookup(db,'UPDATE auth_users SET password=?,recovery=?,revision=revision+1 WHERE id=? AND revision=? AND recovery=? RETURNING id,revision',value,hash(code),found.id,found.revision,found.recovery)
 if(!user)return fail('credentials',401)
 return session(req,db,user,reply({ok:true,recoveryCode:code}))
}
function portalReturn(url){
 const fallback='/baimu/alumno.html'
 try{
  const dest=new URL(url.searchParams.get('return_to')||fallback,url.origin)
  if(dest.origin!==url.origin||dest.pathname!==fallback)return fallback
  const params=new URLSearchParams()
  for(const key of ['lang','market','subject','admin','count','library']){
   const value=dest.searchParams.get(key)
   if(value&&/^[a-z0-9]{1,10}$/.test(value))params.set(key,value)
  }
  const focus=dest.searchParams.get('opinion')
  if(/^(latest|[1-9]\d{12})$/.test(focus||''))params.set('opinion',focus)
  return fallback+(params.size?'?'+params:'')
 }catch{return fallback}
}
export async function accountRoute(req,env,ip){
 const url=new URL(req.url),db=env.DB
 if(url.pathname==='/baimu/api/account')return passwordRoute(req,env,ip)
 const match=/^\/baimu\/api\/account\/(facebook|google|wechat)(\/callback)?$/.exec(url.pathname)
 if(!match||!socialProviders(env).includes(match[1]))return fail('unavailable',404)
 if(req.method!=='GET')return fail('invalid',405)
 if(!await limit(db,'social:'+ip,60,600))return fail('rate',429)
 const [,provider,callback]=match,redirect=url.origin+'/baimu/api/account/'+provider+'/callback'
 const binding=(state,browser)=>hash(provider+':'+state+':'+browser)
 if(!callback){
  const state=random(),browser=random()
  await clean(db)
  await db.prepare('INSERT INTO auth_states(id,body,expires) VALUES(?,?,?)').bind(binding(state,browser),portalReturn(url),Date.now()+600000).run()
  return cookie(req,back(authorizeURL(env,provider,redirect,state)),stateName,browser,600)
 }
 const state=url.searchParams.get('state'),browser=getCookie(req,stateName)
 const denied=(path='/baimu/alumno.html')=>back(path+(path.includes('?')?'&':'?')+'authError=1')
 if(!browser||!/^[a-f0-9]{64}$/.test(state))return denied()
 const row=await lookup(db,'DELETE FROM auth_states WHERE id=? AND expires>? RETURNING body',binding(state,browser),Date.now())
 if(!row)return denied()
 if(url.searchParams.has('error'))return denied(row.body)
 let identity
 try{identity=await exchangeIdentity(env,provider,redirect,url.searchParams.get('code'))}catch{return denied(row.body)}
 const user=await lookup(db,"INSERT INTO auth_users(id,login,email,password,recovery,revision,created) VALUES(?,?,?,'','',1,?) ON CONFLICT(login) DO UPDATE SET email=excluded.email RETURNING id,revision",random(),identity.id,identity.email||'',Date.now())
 return session(req,db,user,cookie(req,back(row.body),stateName,'',0))
}
