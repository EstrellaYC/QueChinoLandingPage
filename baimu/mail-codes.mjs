import {createHmac,randomBytes,randomInt,timingSafeEqual} from 'node:crypto'

const lifetime=600, cooldown=60, maxTries=5
const text={
 es:{
  signup:'Confirma tu correo para crear tu cuenta de Báimù',
  verify:'Confirma el correo de tu cuenta de Báimù',
  recover:'Restablece tu contraseña de Báimù',
  intro:'Tu código de un solo uso es',
  note:'Caduca en 10 minutos. Escríbelo solo en www.quechino.com. No lo compartas ni por WhatsApp. Si no lo pediste, puedes ignorar este correo.'
 },
 en:{
  signup:'Confirm your email to create your Báimù account',
  verify:'Verify the email for your Báimù account',
  recover:'Reset your Báimù password',
  intro:'Your one-time code is',
  note:'It expires in 10 minutes. Enter it only on www.quechino.com. Never share it, even on WhatsApp. If you did not request this code, ignore this email.'
 },
 zh:{
  signup:'请验证邮箱以创建 Báimù 账号',
  verify:'请验证你的 Báimù 账号邮箱',
  recover:'重置你的 Báimù 账号密码',
  intro:'你的一次性验证码为',
  note:'验证码将在 10 分钟后失效。请仅在 www.quechino.com 输入，切勿通过 WhatsApp 或其他方式告诉他人。如非本人操作，请忽略此邮件。'
 }
}

export function emailCodesReady(env){
 return typeof env.RESEND_API_KEY==='string'&&!!env.RESEND_API_KEY.trim()&&
  typeof env.MAIL_CODE_SECRET==='string'&&env.MAIL_CODE_SECRET.length>=32
}
const mac=(env,...fields)=>createHmac('sha256',env.MAIL_CODE_SECRET)
 .update(JSON.stringify(['baimu-mail-v1',...fields])).digest('hex')
const stateId=(env,purpose,email)=>'mail:'+mac(env,'key',purpose,email)

async function deliver(key,email,purpose,lang,code,nonce){
 const t=Object.hasOwn(text,lang)?text[lang]:text.es
 const result=await fetch('https://api.resend.com/emails',{
  method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
  headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':'baimu-mail-'+nonce},
  body:JSON.stringify({from:'Báimù <baimu@quechino.com>',to:[email],subject:t[purpose],
   text:[t[purpose],t.intro,code,t.note,'Báimù · 白暮'].join('\n\n')})
 })
 if(!result.ok)throw new Error('Email delivery unavailable')
}

// One active challenge per purpose/address. A null binding deliberately creates
// the same public response and cooldown without mailing an ineligible account.
export async function issueMailCode(env,{purpose,email,lang},binding){
 const now=Date.now(),expires=now+lifetime*1000
 const id=stateId(env,purpose,email)
 const nonce=randomBytes(18).toString('hex')
 const code=String(randomInt(1000000)).padStart(6,'0')
 const proof=mac(env,'proof',id,binding,nonce,code)
 const body=JSON.stringify({proof,nonce,tries:0})
 const row=await env.DB.prepare(
  'INSERT INTO auth_states(id,body,expires) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body,expires=excluded.expires WHERE auth_states.expires<=? RETURNING id'
 ).bind(id,body,expires,expires-cooldown*1000).first()
 if(!row)return false
 if(binding!==null){
  const key=env.RESEND_API_KEY
  env.sendAfterCommit(()=>deliver(key,email,purpose,lang,code,nonce))
 }
 return {ok:true,expiresIn:lifetime,retryAfter:cooldown}
}

// Compare the stored version when spending a try or consuming a code. A
// simultaneous reset, resend or successful confirmation cannot be overwritten.
export async function consumeMailCode(env,purpose,email,binding,code){
 if(typeof code!=='string'||!/^\d{6}$/.test(code)||binding===null)return false
 const id=stateId(env,purpose,email)
 for(let attempt=0;attempt<maxTries;attempt++){
  const row=await env.DB.prepare('SELECT body FROM auth_states WHERE id=? AND expires>?').bind(id,Date.now()).first()
  if(!row)return false
  const state=JSON.parse(row.body)
  if(state.tries>=maxTries)return false
  const proof=mac(env,'proof',id,binding,state.nonce,code)
  const ok=timingSafeEqual(Buffer.from(proof,'hex'),Buffer.from(state.proof,'hex'))
  const claim=ok?
   env.DB.prepare('DELETE FROM auth_states WHERE id=? AND body=? AND expires>? RETURNING id')
    .bind(id,row.body,Date.now()):
   env.DB.prepare('UPDATE auth_states SET body=? WHERE id=? AND body=? AND expires>? RETURNING id')
    .bind(JSON.stringify({...state,tries:state.tries+1}),id,row.body,Date.now())
  if(await claim.first())return ok
 }
 return false
}
