export async function accountRequest(fields){
 const response=await fetch('/api/account',{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(fields),
  credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(25000)
 })
 const result=await response.json()
 if(!response.ok||!result.ok)throw Error(result.error||'network')
 return result
}

// Keep timing in memory. Never retain the password or code between requests.
export function emailChallenge({purpose,email},result,now=Date.now()){
 return {purpose,email,expiresAt:now+(result.expiresIn||600)*1000,retryAt:now+(result.retryAfter||60)*1000}
}
export function emailCountdown(challenge,now=Date.now()){
 const seconds=until=>Math.max(0,Math.ceil((until-now)/1000))
 return {retry:seconds(challenge.retryAt),expired:seconds(challenge.expiresAt)===0}
}
export function cleanOtp(input){
 return String(input||'').normalize('NFKC').replace(/[\s-]/g,'')
}
export function accountViews({T,esc,legal,action}){
 const labels={
  signin:T('Iniciar sesión','Sign in','登录'),
  signup:T('Crear cuenta','Create account','注册'),
  recover:T('Cambiar contraseña','Reset password','重置密码'),
  verify:T('Verificar correo','Verify email','验证邮箱')
 }
 const email=T('Correo electrónico','Email address','电子邮箱')
 const password=T('Contraseña','Password','密码')
 const recovery=T('Código de recuperación','Recovery code','恢复码')
 const show=T('Mostrar contraseña','Show password','显示密码')
 const hide=T('Ocultar contraseña','Hide password','隐藏密码')
 const copied=T('Código copiado','Code copied','已复制恢复码')
 const manualCopy=T('Selecciona el código para copiarlo.','Select the code to copy it.','请选中恢复码并复制。')
 const codeMessage=T('Guarda tu código de recuperación','Save your recovery code','请保存恢复码')
 const privacy=T('He leído el aviso de privacidad.','I have read the privacy notice.','我已阅读隐私声明。')
 const issues={
  account:T('No pudimos crear la cuenta. Si ya tienes una, inicia sesión o recupera tu contraseña.','We couldn’t create the account. If you already have one, sign in or reset your password.','未能创建账号。如果已有账号，请登录或重置密码。'),
  credentials:T('Revisa tu correo y contraseña e inténtalo de nuevo.','Check your email address and password and try again.','请核对邮箱和密码后重试。'),
  address:T('Escribe el correo que usaste para crear la cuenta que tienes abierta.','Enter the email you used to create the account you’re signed in to.','请输入当前账号注册时使用的邮箱。'),
  recovery:T('Revisa tu correo y tu código de recuperación.','Check your email address and recovery code.','请核对邮箱和恢复码。'),
  otp:T('Código incorrecto o vencido. Usa el más reciente o pide otro.','Invalid or expired code. Use the latest code or request another.','验证码有误或已失效。请使用最新的验证码或重新获取。'),
  six:T('Escribe los seis dígitos que recibiste por correo.','Enter the six digits from your email.','请输入邮件中的六位验证码。'),
  rate:T('Has hecho varios intentos. Espera antes de volver a intentarlo.','Too many attempts. Please wait before trying again.','操作过于频繁，请稍后重试。'),
  unavailable:T('El acceso no está disponible por el momento. Inténtalo más tarde.','Sign-in is temporarily unavailable. Please try again later.','暂时无法登录，请稍后重试。'),
  social:T('No se completó el acceso. Vuelve a intentarlo con el método que usaste al registrarte.','Sign-in was not completed. Please try the method you used when you signed up.','未能完成登录。请用注册时选择的方式重试。'),
  password:T('Usa una contraseña de 12 a 128 caracteres.','Use a password with 12 to 128 characters.','请输入 12 到 128 个字符的密码。')
 }
 const resend=T('Reenviar código','Resend code','重新发送验证码')
 const useSaved=T('Usar mi código de recuperación anterior','Use my saved recovery code','使用原来的恢复码')
 const send=T('Enviar código','Send code','发送验证码')
 const recoverInfo=T('Si ya verificaste tu correo, te llegará un código para cambiar la contraseña. Si aún no lo verificaste, usa el código de recuperación que guardaste.','If your email is verified, you’ll get a code to reset your password. Otherwise, use the recovery code you saved.','已验证邮箱的用户可以接收密码重置验证码。尚未验证邮箱的用户请使用原来的恢复码。')
 const otpNote=T('El código de baimu@quechino.com dura 10 minutos. Revisa también tu carpeta de spam.','The code from baimu@quechino.com is valid for 10 minutes. Check your spam folder too.','baimu@quechino.com 发来的验证码 10 分钟内有效。也请查看垃圾邮件。')
 function view(mode,providers,previousEmail='',emailCodes=false,challenge=null,{teacher=false}={}){
  const creating=mode==='signup',reset=mode==='recover'||mode==='legacy',verify=mode==='verify'
  const byEmail=emailCodes===true&&(creating||mode==='recover'||verify)
  const sent=byEmail&&challenge?.purpose===mode
  const tabs=verify||(teacher&&!reset)?'':reset?`<h2 class="reset-heading">${T('Recupera tu cuenta','Recover your account','找回账号')}</h2><p>${byEmail?recoverInfo:T('Escribe tu correo y el código que guardaste al crear tu cuenta o al cambiar tu contraseña.','Enter your email and the code you saved when you signed up or last reset your password.','请输入邮箱和注册时或上次重置密码后保存的恢复码。')}</p>`:
   `<div class="account-switch" role="group" aria-label="${T('Acceso a tu cuenta','Account access','账号登录与注册')}">${['signin','signup'].map(k=>action(k,labels[k],'account-tab','',`aria-pressed="${mode===k}"`)).join('')}</div>`
  const socialNames={google:'Google',facebook:'Facebook',wechat:T('WeChat','WeChat','微信')}
  const enabled=reset||verify||sent||!Array.isArray(providers)?[]:Object.keys(socialNames).filter(key=>providers.includes(key))
  const socials=enabled.length?`<div class="account-social" aria-label="${T('Otras formas de acceso','Alternative sign-in options','其他登录方式')}">
   ${enabled.map(id=>{
    const label=T('Continuar con ','Continue with ','用')+socialNames[id]+T('','','继续')
    const url='/api/account/'+id+'?return_to='+encodeURIComponent(location.pathname+location.search)
    return `<a href="${esc(url)}" class="btn ghost" data-provider="${id}">${label}</a>`
   }).join('')}
  </div><div class="account-divider">${T('o con tu correo','or use email','或使用邮箱')}</div>`:''
  const emailField=`<label>${email}<input type="email" name="email" autocomplete="username" autocapitalize="none" spellcheck="false" inputmode="email" maxlength="254" required value="${esc(sent?challenge.email:previousEmail)}" ${sent?'readonly':''}></label>`
  const alternatives=`${byEmail&&reset?action('legacy',useSaved):mode==='legacy'&&emailCodes?action('recover',T('Recibir un código por correo','Get a code by email','通过邮箱收取验证码')):''}
   ${mode==='signin'?action('recover',T('Olvidé mi contraseña','Forgot password?','忘记密码？')):reset?action('signin',T('Volver al inicio de sesión','Back to sign in','返回登录')):''}`
  const extraInfo=verify?T('Escribe el correo con el que creaste esta cuenta. Después de verificarlo podrás recuperar tu contraseña por correo, sin guardar el código largo.','Enter the email you used to create this account. After verification, you can reset your password by email without keeping the long recovery code.','请输入注册时使用的邮箱。验证后即可通过邮箱重置密码，无需保留原来的长恢复码。'):
   creating?T('Te enviaremos un código de seis dígitos para confirmar tu correo. Después elige tu contraseña.','We’ll email you a six-digit code. Then you can set your password.','我们会发送六位验证码到你的邮箱，之后即可设置密码。'):''
  const enterCode=`<div class="otp-box">
    <label>${T('Código de seis dígitos','Six-digit code','六位验证码')}
     <input type="text" name="otp" autocomplete="one-time-code" spellcheck="false" inputmode="numeric" dir="ltr" pattern="[0-9]{6}" minlength="6" maxlength="6" required aria-describedby="otp-note">
    </label>
    <small id="otp-note" role="status">${otpNote}</small>
    <div class="otp-links">${action('resend',resend,'plain','','data-online data-blocked disabled')}${action('editEmail',T('Cambiar correo','Edit email','更换邮箱'))}</div>
   </div>`
  const setPassword=!verify&&(!byEmail||sent)
  return `${tabs}
  ${socials?'<p>'+T('Vuelve siempre con el mismo método para ver tus clases y saldo. Cada método crea una cuenta distinta.','Use the same sign-in method to see your lessons and balance. Each method creates a separate account.','请始终使用同一种登录方式查看课程和余额。不同的登录方式对应不同的账户。')+'</p>'+legal():''}
  ${socials}
  <form id="account" method="post" data-mode="${mode}">
   ${byEmail&&!sent&&extraInfo?'<p>'+extraInfo+'</p>':''}
   ${emailField}
   ${sent?enterCode:''}
   ${reset&&!byEmail?`<label>${recovery}<input type="text" name="recoveryCode" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="256" required></label>`:''}
   ${setPassword?`<div class="password-field">
    <label for="account-password">${reset?T('Nueva contraseña','New password','新密码'):password}</label>
    <div><input id="account-password" name="password" type="password" autocomplete="${creating||reset?'new-password':'current-password'}" ${creating||reset?'aria-describedby="password-length" minlength="12"':''} maxlength="128" required>
    ${action('password',T('Ver','Show','显示'),'password-toggle','',`aria-label="${show}" aria-controls="account-password"`)}</div>
    ${creating||reset?`<small id="password-length">${T('De 12 a 128 caracteres.','12 to 128 characters.','12 到 128 个字符。')}</small>`:''}
   </div>`:''}
   ${creating&&!sent?(socials?'':legal())+`<label class="check account-consent"><input type="checkbox" name="privacy" required>${privacy}</label>`:''}
   <p id="${verify?'modalError':'formError'}" role="alert" hidden></p>
   <button class="btn yellow" type="submit" data-online>${byEmail&&!sent?send:reset?labels.recover:labels[mode]}</button>
   ${alternatives}
  </form>
  ${!creating&&!reset&&!verify&&!socials?legal():''}`
 }
 function clock(form,challenge){
  if(!form?.elements.otp||!challenge)return
  const {retry,expired}=emailCountdown(challenge)
  const again=form.querySelector('[data-do="resend"]')
  again.textContent=retry?T('Reenviar en '+retry+' s','Resend in '+retry+' s',retry+' 秒后可重发'):resend
  again.toggleAttribute('data-blocked',retry>0)
  form.querySelector('[type=submit]').toggleAttribute('data-blocked',expired)
  const note=form.querySelector('#otp-note')
  const text=expired?T('El código venció. Pulsa «Reenviar código».','This code expired. Select “Resend code”.','验证码已过期，请重新发送。'):otpNote
  if(note.textContent!==text)note.textContent=text
  return !expired&&retry>0?1000:!expired?Math.max(100,challenge.expiresAt-Date.now()):0
 }
 function reveal(){
  const field=document.getElementById('account-password')
  const button=document.querySelector('[data-do="password"]')
  const visible=field.type==='text'
  field.type=visible?'password':'text'
  button.textContent=visible?T('Ver','Show','显示'):T('Ocultar','Hide','隐藏')
  button.setAttribute('aria-label',visible?show:hide)
 }
 function saveCode(code){
  return `<div class="recovery-save">
    <h2 tabindex="-1">${codeMessage}</h2>
    <p>${T('Te servirá para volver a entrar si olvidas tu contraseña. Solo lo verás aquí, una vez. Guárdalo en un lugar seguro. No lo compartas ni esperes recibirlo por correo.','You’ll need this code if you forget your password. It’s shown once and won’t be emailed to you. Keep it somewhere safe and don’t share it.','忘记密码时需要用此恢复码。恢复码仅显示一次，不会通过邮件发送。请妥善保管，切勿分享。')}</p>
    <code id="recovery-value" dir="ltr">${esc(code)}</code>
    ${action('copyCode',T('Copiar código','Copy code','复制恢复码'),'btn ghost')}
    <p role="status" id="code-status"></p>
    ${action('continue',T('Ya lo guardé, continuar','I’ve saved it, continue','已保存，继续'),'btn yellow')}
   </div>`
 }
 async function copyCode(){
  const code=document.getElementById('recovery-value')
  const status=document.getElementById('code-status')
  if(!code||!status)return
  try{
   await navigator.clipboard.writeText(code.textContent)
   status.textContent=copied
  }catch{
   const selection=window.getSelection()
   selection?.selectAllChildren(code)
   status.textContent=manualCopy
  }
 }
 return {view,reveal,saveCode,copyCode,issues,clock}
}
