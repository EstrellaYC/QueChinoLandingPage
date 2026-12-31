import test from 'node:test'
import assert from 'node:assert/strict'
import {accountViews,accountRequest,cleanOtp,emailChallenge,emailCountdown} from './public/acceso.js'

const account=i=>accountViews({
 T:(...labels)=>labels[i],legal:()=>'<details>Privacy</details>',
 esc:s=>s.replaceAll('"','&quot;'),
 action:(key,text,style,icon,props='')=>`<button data-do="${key}" ${props}>${text}</button>`
})
const email='sample@example.test'
const code=(purpose='signup')=>emailChallenge({email,purpose},{expiresIn:600,retryAfter:60},0)

for(const [i,language] of ['es','en','zh'].entries()){
 test('Panel docente · '+language+' · conserva el acceso y la recuperación sin ofrecer otro registro',()=>{
  const {view}=account(i)
  const form=view('signin',[],email,true,null,{teacher:true})
  assert.match(form,/autocomplete="current-password"/)
  assert.match(form,/data-do="recover"/)
  assert.doesNotMatch(form,/data-do="signup"/)
  assert.match(view('recover',[],email,true,null,{teacher:true}),/data-do="signin"/)
  assert.match(view('signin',[],email,true),/data-do="signup"/)
 })
 test('Código de correo · '+language+' · contraseña habitual y alta verificada en dos pasos',()=>{
  const {view}=account(i)
  const signin=view('signin',[],email,true)
  assert.match(signin,/autocomplete="current-password"/)
  assert.doesNotMatch(signin,/name="otp"|name="recoveryCode"/)
  const first=view('signup',[],email,true)
  assert.match(first,/name="privacy" required/)
  assert.doesNotMatch(first,/name="otp"|name="password"/)
  assert.ok(first.includes(['Enviar código','Send code','发送验证码'][i]))
  const second=view('signup',[],'',true,code())
  assert.ok(second.includes('value="'+email+'" readonly'))
  assert.match(second,/autocomplete="one-time-code".*inputmode="numeric".*maxlength="6"/)
  assert.match(second,/autocomplete="new-password"/)
  assert.match(second,/data-do="resend"[^>]*disabled/)
  assert.match(second,/data-do="editEmail"/)
  assert.doesNotMatch(second,/name="recoveryCode"|undefined|null/)
 })

 test('Código de correo · '+language+' · recuperación anterior, sin proveedor y verificación opcional',()=>{
  const {view}=account(i)
  for(const enabled of [false,undefined,'true']){
   assert.match(view('recover',[],email,enabled),/name="recoveryCode"/)
   assert.match(view('signup',[],email,enabled),/name="password"/)
  }
  const reset=view('recover',[],email,true,code('recover'))
  assert.match(reset,/data-do="legacy"/)
  assert.match(reset,/name="otp"/)
  assert.match(reset,/name="password"/)
  assert.doesNotMatch(reset,/name="recoveryCode"/)
  const legacy=view('legacy',[],email,true)
  assert.match(legacy,/name="recoveryCode"/)
  assert.doesNotMatch(legacy,/name="otp"/)
  const verify=view('verify',[],'',true)
  assert.match(verify,/name="email".*value=""/)
  assert.doesNotMatch(verify,/name="password"|name="recoveryCode"|sample@/)
  const confirm=view('verify',[],'',true,code('verify'))
  assert.match(confirm,/name="otp"/)
  assert.doesNotMatch(confirm,/name="password"|name="recoveryCode"/)
 })
}

test('Código de correo · reenvío al minuto, vigencia de diez minutos y ceros iniciales',()=>{
 const challenge=code()
 assert.deepEqual(emailCountdown(challenge,0),{retry:60,expired:false})
 assert.deepEqual(emailCountdown(challenge,59999),{retry:1,expired:false})
 assert.deepEqual(emailCountdown(challenge,60000),{retry:0,expired:false})
 assert.equal(emailCountdown(challenge,599999).expired,false)
 assert.equal(emailCountdown(challenge,600000).expired,true)
 assert.equal(cleanOtp('０１２ ３４５'),'012345')
 assert.equal(cleanOtp('012-345'),'012345')
})

test('Código de correo · solicitar un código no envía la contraseña y se muestran los errores',async t=>{
 let success=true
 const post=t.mock.method(globalThis,'fetch',async()=>success?
   Response.json({ok:true,expiresIn:600,retryAfter:60}):Response.json({error:'otp'},{status:400}))
 const payload={action:'requestCode',purpose:'signup',email,lang:'es'}
 const result=await accountRequest(payload)
 const [url,init]=post.mock.calls[0].arguments
 assert.equal(url,'/api/account')
 assert.equal(init.method,'POST')
 assert.deepEqual(JSON.parse(init.body),payload)
 assert.equal(result.expiresIn,600)
 success=false
 await assert.rejects(accountRequest({action:'verifyEmail',email,otp:'012345'}),/otp/)
})
