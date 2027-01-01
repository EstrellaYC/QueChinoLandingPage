import {icon} from './icons.js'
import {lessonCalendar} from './lesson-calendar.js'
import {installGuide} from './guia.js'
import {canReview,feedbackLesson,feedbackTarget,showFeedback} from './feedback.js'
import {accountRequest,accountViews,cleanOtp,emailChallenge,emailCountdown} from './acceso.js'

const $=s=>document.querySelector(s)
const app=$('#app'), dialog=$('#modal').parentElement
const query=new URLSearchParams(location.search)
// A return from Stripe changes the UI only. Balances always come from the server.
let checkoutReturn=query.get('paid')==='1'
const returnLanguage=()=>{
 try{return checkoutReturn?sessionStorage.getItem('baimuLanguage'):null}catch{return null}
}
const language=query.get('lang')||returnLanguage()
const lang=['es','en','zh'].includes(language)?language:checkoutReturn&&query.get('market')==='intl'?'en':'es'
try{sessionStorage.setItem('baimuLanguage',lang)}catch{}
const T=(es,en,zh)=>({es,en,zh})[lang]
const locale=T('es-MX','en-US','zh-CN')
const zone=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c])
let selectedSubject=['es','zh'].includes(query.get('subject'))?query.get('subject'):lang==='zh'?'es':'zh'
let selectedMarket=['mx','intl'].includes(query.get('market'))?query.get('market'):lang==='es'?'mx':'intl'
const preferred=()=>data?.student?.subject||selectedSubject
const market=()=>preferred()==='es'?'intl':data?.student?.market||(data?.student&&data.market)||selectedMarket
const countChoice=[1,4,8,12].includes(Number(query.get('count')))?Number(query.get('count')):null
const panelEntry=query.get('admin')==='1'
const libraryEntry=query.get('library')==='1'&&!panelEntry
const requestedFeedback=()=>!panelEntry&&!libraryEntry&&feedbackTarget(location)
let showChosenPack=!!countChoice&&!panelEntry&&!libraryEntry&&!query.has('paid')&&location.hash!=='#guia'&&!requestedFeedback()
const params=(language=lang)=>new URLSearchParams({lang:language,subject:preferred(),market:market(),...(panelEntry?{admin:1}:{}),...(libraryEntry?{library:1}:{}),...(countChoice?{count:countChoice}:{})}).toString()
const libraryPath='/biblioteca.html?lang='+lang
const portalPath=language=>'/alumno.html?'+params(language)+(requestedFeedback()?'#opinion'+(requestedFeedback()==='latest'?'':'-'+requestedFeedback()):'')
const studyLink=()=>'/estudio.html?'+params()
const marketLabels={mx:T('México · MXN','Mexico · MXN','墨西哥 · MXN'),intl:T('Internacional · USD','International · USD','国际 · USD')}
const marketName=()=>marketLabels[market()]
const logoutLink=()=>data.signedIn?action('signout',T('Cerrar sesión','Sign out','退出登录'),'end-session','','data-online'):''
const portal=T('Mis clases','My lessons','我的课程')
const room=T('Salón de estudio','Study room','自习室')
const subjects={zh:T('Mandarín','Mandarin','中文'),es:T('Español','Spanish','西班牙语')}
const subject=k=>subjects[k]||''
const countOptions=[1,4,8,12]
const guideEntry=()=>`<button class="guide-entry" type="button" aria-haspopup="dialog" data-guide>${icon('play',15)}${T('Ver tutorial','Take a tour','使用教程')}</button>`
const totalMinutes=n=>n*data.lessonMinutes
const minuteLabel=n=>n+T(' min',' min',' 分钟')
const minutes=n=>minuteLabel(totalMinutes(n))
const appointmentLength=o=>minuteLabel((Date.parse(o.end)-Date.parse(o.start))/60000)
function duration(n){
 const total=totalMinutes(n),hr=Math.floor(total/60),min=total%60
 if(!hr)return minutes(n)
 const hours=hr+T(' h',' h',' 小时')+(min?' '+min+T(' min',' min',' 分钟'):'')
 return hours+' · '+minutes(n)
}
const lessons=n=>T(n+(n===1?' clase':' clases'),n+(n===1?' lesson':' lessons'),n+' 节课')
const cost=(x,currency=data.currency)=>new Intl.NumberFormat(locale,{style:'currency',currency,currencyDisplay:'code',minimumFractionDigits:x%100?2:0,maximumFractionDigits:2}).format(x/100)
const unitLabel=n=>(data.plans[n]%n?'≈ ':'')+cost(data.plans[n]/n)+T(' por clase',' per lesson',' / 课时')
const availablePlans=()=>Number.isSafeInteger(data.lessonMinutes)&&data.lessonMinutes>0&&countOptions.every(n=>Number.isSafeInteger(data.plans?.[n])&&data.plans[n]>0)
const pricesChanged=(a,b)=>a.currency!==b.currency||a.market!==b.market||a.lessonMinutes!==b.lessonMinutes||a.unitPrice!==b.unitPrice||countOptions.some(n=>a.plans?.[n]!==b.plans?.[n])
const format=(iso,options)=>new Intl.DateTimeFormat(locale,{timeZone:zone,...options}).format(new Date(iso))
const day=x=>format(x,{weekday:'short',month:'short',day:'numeric',year:'numeric'})
const time=x=>format(x,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
const when=x=>day(x)+' · '+time(x)
const test=()=>data.ready&&(data.demo||data.beta)
const pending=()=>data.pendingUrl||data.purchases?.some(p=>p.status==='pending')
const retryLabel=T('Actualizar','Refresh','刷新')
const msg={
 busy:T('Ese horario se ocupó. Elige otro.','That time is no longer available. Choose another one.','该时段已被预订，请重新选择。'),
 login:T('Inicia sesión de nuevo para continuar.','Sign in again to continue.','请重新登录后继续。'),
 closed:T('Aún no se aceptan pagos.','Payments are not open yet.','暂未开放付款。'),
 balance:T('Agrega clases para poder reservar.','Add lessons before booking.','请先购买课时。'),
 invalid:T('Revisa los datos e inténtalo de nuevo.','Check your details and try again.','请核对信息后重试。'),
 limit:T('Espera un momento antes de volver a intentarlo.','Please wait a moment before trying again.','操作过于频繁，请稍后重试。'),
 expired:T('El enlace venció. Vuelve a intentarlo.','This link expired. Please try again.','链接已过期，请重试。'),
 conflict:T('La reserva cambió. Revisa tu agenda antes de continuar.','The booking changed. Check your schedule before continuing.','预约已变更，请先查看日程。'),
 calendar:T('No se pudo consultar la agenda. Inténtalo de nuevo.','Could not check availability. Try again.','暂时无法查看可预约时段，请重试。'),
 payment:T('Revisa el estado de tu pago antes de volver a comprar.','Check the payment status before purchasing again.','请先确认支付状态，再次购买。'),
 network:T('No se pudo actualizar. Comprueba tu conexión y vuelve a consultar tu cuenta.','Refresh failed. Check your connection and reload your account.','更新失败，请检查网络并刷新账户。')
}
msg.rate=msg.limit
let data, plan=1, moving, selected='', activeDay='', mode='', busy=false, online=true
let accessMode='signin', savingCode=false, socialError=query.get('authError')==='1'
if(socialError){
 const url=new URL(location.href)
 url.searchParams.delete('authError')
 history.replaceState(null,'',url.pathname+url.search+url.hash)
}
const account=accountViews({T,esc,legal,action})
let challenge=null,codeTimer
const codesEnabled=()=>data?.emailCodes===true
const mayVerify=()=>codesEnabled()&&data.signedIn&&data.emailVerificationPending===true
const authView=email=>account.view(accessMode,data.providers,email,codesEnabled(),challenge,{teacher:panelEntry})
const verifyEmailLabel=T('Verificar mi correo','Verify my email','验证我的邮箱')
const verificationLink=()=>mayVerify()?action('verifyEmail',verifyEmailLabel,'plain verify-email','','data-online'):''
function clearChallenge(){
 clearTimeout(codeTimer)
 challenge=null
}
function updateCodeClock(){
 clearTimeout(codeTimer)
 const delay=account.clock($('#account'),challenge)
 setLocks()
 if(delay)codeTimer=setTimeout(updateCodeClock,delay)
}
function verifyEmail(previousEmail=''){
 if(!mayVerify())return
 mode='verify'
 const form=account.view('verify',[],previousEmail,true,challenge)
 if(dialog.open)$('#body').innerHTML=form
 else modal(verifyEmailLabel,form)
 updateCodeClock()
}
let timer, reading, version=0
function secureLink(url,stripe=false){
 try{
  const u=new URL(url)
  if(u.protocol!=='https:'||u.username||u.password)return ''
  if(stripe&&u.hostname!=='checkout.stripe.com'&&!u.hostname.endsWith('.stripe.com'))return ''
  return esc(u.href)
 }catch{return ''}
}
function alertBox(text){
 const node=$('#toast')
 window.clearTimeout(timer)
 node.textContent=text
 node.hidden=!text
 if(text)timer=setTimeout(()=>node.hidden=true,6000)
}
function feedback(text=''){
 const node=dialog.open?$('#modalError'):$('#formError')
 if(!node)return alertBox(text)
 node.textContent=text
 node.hidden=!text
}
function action(id,label,kind='plain',symbol='',extra=''){
 return `<button type="button" class="${kind}" data-do="${id}" ${extra}>${symbol?icon(symbol,19):''}${label}</button>`
}
function swap(selector,html){
 const node=$(selector)
 if(node&&node._html!==html){node.innerHTML=html;node._html=html}
}
function setLocks(){
 document.querySelectorAll('[data-do], button[type=submit], form fieldset').forEach(n=>{
  n.disabled=busy||n.hasAttribute('data-blocked')||(!online&&n.hasAttribute('data-online'))
 })
 document.querySelectorAll('#account input,[data-provider]').forEach(n=>{n.inert=busy})
 document.body.setAttribute('aria-busy',String(busy))
}
const pendingLabel=T('Pago pendiente','Payment pending','待支付')
const reviewLabel=T('Pago en revisión','Payment under review','付款核对中')
const needsReview=p=>p.status==='pending'&&p.review===true
const currentOffer=p=>p.total===data.plans?.[p.count]&&p.lessonMinutes===data.lessonMinutes&&p.currency===data.currency
function resumable(){
 if(checkoutReturn)return false
 const orders=data?.purchases?.filter(p=>p.status==='pending')??[]
 return orders.length===1&&currentOffer(orders[0])&&!orders[0].review&&data.ready&&data.canBuy!==false&&secureLink(data.pendingUrl,true)
}
async function resumePayment(){
 const before=data
 if(!online||!resumable())return
 busy=true
 setLocks()
 try{
  await reload(true)
  if(!online||data===before)return
  if(!resumable()||data.pendingUrl!==before.pendingUrl||pricesChanged(data,before)||data.policyVersion!==before.policyVersion||data.taxMode!==before.taxMode){
   return alertBox(T('Revisa el estado del pedido antes de continuar.','Review your order status before continuing.','请先确认最新的订单状态。'))
  }
  location.assign(data.pendingUrl)
 }finally{busy=false;setLocks()}
}
const taxNote=()=>data.taxMode==='exclusive'?T('El precio no incluye impuestos. Stripe mostrará el total antes del pago.','Prices exclude tax. Stripe shows your final total before payment.','以上价格未含税，Stripe 会在付款前显示最终金额。'):data.taxMode==='inclusive'?T('Los precios incluyen el IVA cuando corresponde.','Prices include VAT where applicable.','价格已包含适用的增值税。'):''
const pendingView=()=>{
 if(data.purchases?.some(needsReview))return `<div class="pending" role="status"><strong>${reviewLabel}</strong><p>${T('Recibimos tu pago y estamos revisándolo. No vuelvas a pagar.','We received your payment and are reviewing it. Please do not pay again.','我们已收到你的付款，正在核对中。请不要重复付款。')}</p>${action('retry',retryLabel)}</div>`
 const outdated=data.purchases?.some(p=>p.status==='pending'&&!currentOffer(p))
 if(outdated)return `<div class="pending" role="status"><strong>${pendingLabel}</strong><p>${T('La tarifa o la duración cambió. Este enlace anterior ya no está disponible. Si ya pagaste, espera la confirmación antes de volver a comprar.','The price or lesson length changed. The old checkout link is unavailable. If you already paid, wait for confirmation before making another purchase.','价格或课时长度已更改，旧的付款链接已停用。如果已付款，请等待确认，避免重复购买。')}</p>${action('retry',retryLabel)}</div>`
 if(checkoutReturn)return `<div class="pending" role="status"><strong>${T('Esperando confirmación de Stripe','Waiting for Stripe confirmation','等待 Stripe 确认')}</strong><p>${T('Tu saldo se actualizará automáticamente. Si ya pagaste, no repitas el pago.','Your balance will update automatically. If you already paid, do not pay again.','确认后课时余额会自动更新。如果已经付款，请勿重复支付。')}</p>${action('retry',retryLabel)}</div>`
 return `<div class="pending"><strong>${pendingLabel}</strong><p>${T('Cuando se confirme el pago, verás aquí tu nuevo saldo.','Your balance will update when payment is confirmed.','支付成功后，课时余额将自动更新。')}</p>
 ${resumable()?action('resume',T('Continuar pago','Resume checkout','继续支付'),'btn yellow','','data-online'):action('retry',retryLabel)}</div>`
}
function legal(){
 const contact=String(data.contact||'')
 return `<details class="legal"><summary>${T('Aviso de privacidad y condiciones','Privacy notice and terms','隐私声明与条款')}</summary>
 <p>${T('Usamos tu nombre, correo y zona horaria para identificarte y organizar tus clases.','We use your name, email and time zone to identify you and schedule your lessons.','我们使用你的姓名、邮箱和时区来验证身份和安排课程。')}</p>
 <p>${T('Tu sesión usa cookies. Puedes solicitar la eliminación de tu cuenta y tus datos al correo de contacto. Indica el método con el que entraste. Nunca envíes tu contraseña ni el código de recuperación.','Session cookies keep you signed in. To request deletion of your account and data, email us with your sign-in method. Never send your password or recovery code.','我们使用 Cookie 保持你的登录状态。如需删除账号和数据，请发送邮件并注明登录方式。切勿发送密码或恢复码。')}</p>
 <p><a href="/privacidad.html#${lang}" target="_blank" rel="noopener">${T('Privacidad y eliminación de cuenta','Privacy and account deletion','隐私与账号删除')}</a></p>
 ${data.policy?`<p>${esc(data.policy)}</p>`:''}
 ${contact?`<a href="mailto:${esc(encodeURIComponent(contact))}">${esc(contact)}</a>`:''}</details>`
}
function header(){
 const text=T('Idioma','Language','语言')
 swap('#tools',`${data.isOwner?'<a href="/admin">Panel</a>':''}<a href="${studyLink()}" aria-label="${room}">${icon('book',19)}${room}</a>
 <label class="languages">${icon('globe',18)}
 <select id="lang" aria-label="${text}">${['es','en','zh'].map(k=>`<option value="${k}" ${k===lang?'selected':''}>${k==='zh'?'中文':k.toUpperCase()}</option>`).join('')}</select>${icon('down',15)}</label>
 ${data.student&&!panelEntry?action('logout',T('Cambiar perfil','Switch profile','切换档案')):''}`)
 const notice=$('#notice')
 notice.hidden=!test()
 notice.textContent=test()?T('Prueba privada · Usa datos ficticios. Los pagos son simulados.','Private preview · Use fictional details. Payments are simulated.','内部测试 · 请使用虚拟信息。所有付款均为模拟。'):''
}
function profileForm(){
 const name=$('input[name=name]')?.value
 const studentPrompt=T('¿Qué quieres aprender?','What are you learning?','你想学什么？')
 const pricing=T('Tarifa','Pricing','价格方案')
 const marketPicker=preferred()==='es'?`<p class="fixed-market">${pricing} · ${marketName()}</p>`:
  `<fieldset class="choice markets"><legend>${pricing}</legend>${['mx','intl'].map(k=>`<label><input type="radio" name="market" value="${k}" ${market()===k?'checked':''} required><span>${marketLabels[k]}</span></label>`).join('')}</fieldset>`
 return `<p>${T('Elige el idioma de tus clases y tu tarifa para abrir el perfil correspondiente.','Select your lesson language and pricing to open your profile.','选择学习语言和价格方案，进入相应的个人主页。')}</p>
 <form id="register" method="post">
  <label>${T('Nombre','Name','姓名')}<input name="name" autocomplete="name" required maxlength="90" value="${esc(name)}"></label>
  <fieldset class="choice"><legend>${studentPrompt}</legend>${['zh','es'].map(k=>`<label><input type="radio" name="subject" value="${k}" ${preferred()===k?'checked':''} required><span>${subject(k)}</span></label>`).join('')}</fieldset>
  ${marketPicker}${legal()}
  <p id="formError" role="alert" hidden></p>
  <button class="btn yellow" type="submit" data-online>${T('Abrir mi perfil','Open my profile','进入个人主页')}</button>
  ${verificationLink()}
  ${logoutLink()}
 </form>`
}
function panelAccess(email){
 const title=T('Panel docente','Teacher dashboard','教师后台')
 const ownerNote=T('Entra con la cuenta de Báimù que tiene acceso docente. Si ya tienes el panel abierto en otro dispositivo, consulta tu correo en Ajustes → Cuenta docente.','Sign in with your Báimù teacher account. If you have the dashboard open on another device, check your email under Ajustes → Cuenta docente.','请使用有教师权限的 Báimù 账号登录。如果你已在其他设备上登录后台，可在「Ajustes → Cuenta docente」查看登录邮箱。')
 const refNote=T('Esta cuenta no tiene acceso al panel. Para entrar como profe, cierra esta sesión e inicia con tu cuenta docente.','This account has no dashboard access. Sign out and use your teacher account to continue.','此账号没有后台权限。请退出当前账号，再用教师账号登录。')
 const detail=data.signedIn?`<div class="recovery-save">
 <p id="panel-session" hidden></p>
 <p>${refNote}</p>
 <p id="formError" role="alert" hidden></p>
 ${action('signout',T('Cambiar de cuenta','Switch accounts','切换账号'),'btn yellow','','data-online')}
 ${data.accountRef?`<details class="panel-ref"><summary>${T('Ver referencia de esta cuenta','Show account reference','查看当前账号编号')}</summary>
 <code class="account-ref" dir="ltr">${esc(data.accountRef)}</code>
 ${action('copyRef',T('Copiar referencia','Copy reference','复制账号编号'),'btn ghost')}
 <p id="ref-status" role="status"></p>
 <p>${T('La referencia no da acceso por sí sola. Nunca compartas tu contraseña ni tu código de recuperación.','The reference alone cannot grant access. Keep your password and recovery code private.','仅凭此编号无法获得权限。请勿分享密码或恢复码。')}</p>
 </details>`:''}
 ${verificationLink()}</div>`:`<p>${ownerNote}</p>${authView(email)}`
 app.innerHTML=`<section id="welcome"><div class="wrap entrance"><div class="paper signin">
 <div class="kicker">Báimù · 白暮</div><h1>${title}</h1>
 ${detail}
 <a class="plain" href="/alumno.html?lang=${lang}">${T('Ir a mis clases','Go to my lessons','前往我的课程')}</a>
 </div></div></section>`
 if(data.signedIn&&!data.isOwner&&typeof data.loginEmail==='string'&&data.loginEmail.trim()){
  const session=$('#panel-session')
  session.textContent=T('Sesión iniciada con','Signed in as','当前登录账号')+' · '+data.loginEmail.trim()
  session.hidden=false
 }
}
function access(){
 const email=$('#account [name=email]')?.value
 if(panelEntry){panelAccess(email);updateCodeClock();return}
 const content=data.signedIn?profileForm():authView(email)
 app.innerHTML=`<section id="welcome"><div class="wrap entrance"><div class="paper signin">
 <div class="guide-row"><div class="kicker">${T('Portal del alumno','Student portal','学员中心')}</div>${guideEntry()}</div>
 <h1>${portal}</h1>
 ${requestedFeedback()?`<p class="opinion-invite">${T('¡Gracias por la clase! Entra con la cuenta que usaste para reservar y cuéntame cómo te fue.','Thanks for joining me! Sign in with the account you booked with to tell me how it went.','谢谢你来上课！请用预约时的账号登录，告诉我你的感受。')}</p>`:''}
 ${content}
 ${data.ready?'':`<p class="sales-notice">${msg.closed}</p>`}
 </div><div class="scene">${icon('pin',18)}${T('Yuyuan, Shanghái','Yuyuan, Shanghai','上海 · 豫园')}</div></div></section>
 <div class="wrap intro"><h2>${T('Clases uno a uno','Private lessons','一对一课程')}</h2>
 <p>${subject(preferred())} · ${marketName()} · ${T('Cada sesión dura '+minutes(1)+'.','Each lesson lasts '+minutes(1)+'.','每节课 '+minutes(1)+'。')}</p>
 ${taxNote()?'<p>'+taxNote()+'</p>':''}
 <div class="pricing" aria-live="polite">${availablePlans()?countOptions.map(n=>`<div class="paper" ${n===countChoice?'aria-current="true"':''}><div class="row"><b>${lessons(n)}</b><strong>${cost(data.plans[n])}</strong></div><small>${duration(n)}</small><span>${unitLabel(n)}</span></div>`).join(''):`<p>${msg.closed}</p>`}</div></div>`
 // Social redirects drop the fragment. Forward only a validated lesson timestamp.
 if(requestedFeedback())for(const link of app.querySelectorAll('a[data-provider]')){
  const url=new URL(link.href)
  const dest=new URL(location.href)
  dest.searchParams.set('opinion',requestedFeedback())
  url.searchParams.set('return_to',dest.pathname+dest.search)
  link.href=url.href
 }
 if(socialError){socialError=false;feedback(account.issues.social)}
 updateCodeClock()
}
async function authenticate(args){
 if(busy||savingCode)return
 busy=true
 version++
 reading=null
 feedback('')
 setLocks()
 let focusCode=false
 try{
  const result=await accountRequest(args)
  if(args.action==='requestCode'){
   if(args.purpose==='verify'&&(!dialog.open||mode!=='verify'))return
   const resending=challenge&&$('#account [name=otp]')
   challenge=emailChallenge(args,result)
   if(resending){
    resending.value=''
    updateCodeClock()
   }else if(args.purpose==='verify')verifyEmail()
   else access()
   focusCode=true
   return
  }
  clearChallenge()
  if(args.action==='verifyEmail'){
   dialog.close()
   alertBox(T('Correo verificado. Ya puedes recuperar tu contraseña por correo.','Email verified. You can now reset your password by email.','邮箱已验证。现在可以通过邮箱重置密码。'))
   await reload(true)
   return
  }
  accessMode='signin'
  const signout=args.action==='signout'
  if(signout){
   // Hide personal data immediately, including if the follow-up read fails.
   dialog.close()
   data=null
   app.innerHTML=''
   $('#tools').replaceChildren()
   delete $('#tools')._html
   history.replaceState(null,'',portalPath())
  }else if(result.recoveryCode){
   // Never cache a recovery code. Pause background refresh until the user has saved it.
   savingCode=true
   const card=$('.signin')
   card.innerHTML=account.saveCode(result.recoveryCode)
   $('#lang').disabled=true
   card.querySelector('h2').focus()
   return
  }else{
   $('#account')?.reset()
  }
  await reload(true)
  if(!signout&&online&&!data?.signedIn)feedback(account.issues.unavailable)
 }catch(error){
  const code=error.message==='credentials'&&args.purpose==='verify'?'address':
   args.action==='recover'&&args.recoveryCode&&error.message==='credentials'?'recovery':error.message
  const issue=Object.hasOwn(account.issues,code)?account.issues[code]:Object.hasOwn(msg,code)?msg[code]:msg.network
  feedback(issue)
  if(code==='otp'){
   const field=$('#account [name=otp]')
   if(field){field.value='';focusCode=true}
  }
 }finally{
  busy=false
  setLocks()
  if(focusCode)$('#account [name=otp]')?.focus()
 }
}
const bookLabel=T('Reservar clase','Book a lesson','预约课程')
const buyLabel=T('Agregar clases','Add lessons','购买课时')
const moveLabel=T('Reprogramar','Reschedule','改期')
const saveCalendarLabel=T('Añadir al calendario','Add to calendar','添加到日历')
let calendarLesson
function addCalendar(id){
 const o=data.lessons?.find(x=>x.id===id)
 const href=new URL('/alumno.html',location.origin)
 href.searchParams.set('lang',lang)
 const event=o&&lessonCalendar(o,'Báimù · '+subject(o.subject),href.href,zone)
 if(!event)return alertBox(msg.conflict)
 mode='calendar'
 calendarLesson=o
 modal(saveCalendarLabel,`<p><strong>${esc(when(o.start))}</strong> · ${appointmentLength(o)}</p>
  <p>${T('El evento incluye un enlace a tu portal. Si reprogramas la clase, actualiza también tu calendario.','The event links to your student portal. If you reschedule, update your calendar too.','日历事件包含个人主页链接。课程改期后，请同步修改日历中的时间。')}</p>
  <div class="stack">
  <a class="btn yellow" href="${esc(event.google)}" rel="noopener noreferrer" target="_blank">${icon('date',19)} Google Calendar</a>
  <a class="btn ghost" href="data:text/calendar;charset=utf-8,${encodeURIComponent(event.ics)}" download="Baimu-${o.start.slice(0,10)}.ics">${T('Descargar archivo .ics','Download .ics file','下载 .ics 文件')}</a>
  </div>`)
}
function afterFeedback(){
 const next=data.lessons.filter(o=>o.status==='confirmed'&&Date.parse(o.start)>Date.now()).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start))[0]
 if(next)return `<strong>${T('Nos vemos en tu próxima clase','See you at our next lesson','下次上课见')} · ${esc(when(next.start))}</strong>`
 if(!online||!data.ready||data.calendarIssue||!data.slots?.some(start=>Date.parse(start)>Date.now()))return ''
 if(data.student.balance>0)return action('book',bookLabel,'btn yellow','date','data-online')
 return !pending()&&availablePlans()&&data.canBuy!==false?action('buy',T('Ver paquetes','See lesson packs','查看课时套餐'),'btn yellow','plus','data-online'):''
}
let feedbackId
function openOpinion(lesson){
 if(!canReview(data,lesson))return alertBox(T('No encuentro esa clase en este perfil. Entra con la cuenta que usaste para reservar.','This lesson isn’t in this profile. Sign in with the account used to book it.','此档案中找不到这节课。请使用预约时的账号登录。'))
 mode='opinion'
 feedbackId=lesson.id
 showFeedback({lesson,T,esc,when,dialog,modal,paused:!!data.student.paused,afterSave:afterFeedback,lock:value=>{busy=value;setLocks()}})
}
function openFeedbackLink(){
 const target=requestedFeedback()
 if(!target||!data?.student||dialog.open||$('#guide')?.open||!online)return
 const url=new URL(location.href)
 url.searchParams.delete('opinion')
 history.replaceState(null,'',url.pathname+url.search)
 showChosenPack=false
 openOpinion(feedbackLesson(data,target))
}
function appointments(list){
 return list.map(o=>{
  const review=o.status==='issue', meet=secureLink(o.meet)
  const endDay=day(o.end)!==day(o.start)?T(' del día siguiente',' next day','（次日）'):''
  const future=Date.parse(o.start)>Date.now()
  return `<article class="appointment"><div class="date"><b>${format(o.start,{day:'numeric'})}</b>${format(o.start,{month:'short'})}</div>
  <div class="info"><b>${day(o.start)}</b><span>${time(o.start)} – ${time(o.end)}${endDay} · ${appointmentLength(o)} · <span class="subject">${subject(o.subject)}</span></span>
  ${o.meetingState&&Date.parse(o.end)>Date.now()?`<span class="attention">${o.meetingState==='pending'?T('Clase reservada. Preparando la reunión…','Lesson booked. Preparing your meeting…','已预约，正在准备会议…'):T('Clase reservada. Báimù revisará la reunión.','Lesson booked. Báimù will check the meeting.','已预约，白暮将核对会议信息。')}</span>`:''}
  ${review?`<span class="attention">${T('Pendiente de revisión','Needs review','待确认')}</span>`:''}
  </div><div class="actions">
  ${meet&&!review&&Date.parse(o.end)>Date.now()?`<a class="btn yellow" href="${meet}" target="_blank" rel="noopener noreferrer">${T('Entrar a clase','Join lesson','进入课堂')}</a>`:''}
  ${future&&!review?action('calendar',saveCalendarLabel,'plain cal-add','date',`data-id="${esc(o.id)}"`):''}
  ${future&&!review&&!o.meetingState?action('move',moveLabel,'btn ghost','',`data-id="${esc(o.id)}" data-online ${!data.ready?'data-blocked':''}`):''}
  ${canReview(data,o)?action('opinion',data.student.paused?T('Permiso de publicación','Review permission','评价授权'):T('Mi opinión','My feedback','我的评价'),'btn ghost','',`data-id="${esc(o.id)}" aria-haspopup="dialog" data-online`):''}
  </div></article>`
 }).join('')
}
function dashboard(){
 const s=data.student
 if(!$('#balance')){
  app.innerHTML=`<div class="wrap dashboard">
  <div class="identity"><div class="guide-row"><div class="kicker">${portal}</div>${guideEntry()}</div><h1 id="greeting"></h1><p id="identity"></p></div>
  <div class="workspace">
   <aside><section id="balance" class="paper"></section><div id="awaiting"></div><div id="verify-email"></div><div id="past"></div></aside>
   <div class="timeline">
    <section class="paper calendar"><div class="row"><h2>${T('Mi agenda','My schedule','我的日程')}</h2>${action('retry',retryLabel,'plain')}</div>
     <p class="timezone">${icon('clock',17)}${esc(zone.replaceAll('_',' '))}</p>
     <div id="sessions"></div>
     <div id="archive"></div>
    </section>
    <div id="library-access"></div>
    <a href="${studyLink()}" class="study"><div>${icon('book',23)}<h2>${room}</h2>
    <span>${T('Practica entre clases','Practice between lessons','课后练习')}</span></div></a>${logoutLink()}
   </div>
  </div></div>`
 }
 swap('#library-access',data.libraryAccess?`<a href="${libraryPath}" class="library-entry">${icon('book',26)}<div><h2>${T('Mi biblioteca','My library','我的书架')}</h2>
    <span>${T('Libros y ejercicios de mandarín','Mandarin books and exercises','汉语教材与练习')}</span></div>${icon('arrow',23)}</a>`:
    `<p class="empty">${T('La biblioteca se abre cuando se confirma tu primer pago de clases.','Your library opens when your first lesson payment is confirmed.','首次课程付款确认后即可使用书架。')}</p>`)
 const first=s.name.trim().split(/\s+/)[0]
 $('#greeting').textContent=T('Hola, '+first,'Hi, '+first,s.name+'，你好')
 $('#identity').textContent=[subject(s.subject),marketName(),s.email].filter(Boolean).join(' · ')
 swap('#balance',`<div class="title">${T('Saldo disponible','Available balance','剩余课时')}</div>
 <div class="amount"><b>${s.balance}</b>${lessons(s.balance).replace(/^(\d+)\s*/,'')}</div>
 <div class="minutes">${icon('clock',18)}${duration(s.balance)}</div>
 <div class="stack">${s.balance>0?action('book',bookLabel,'btn yellow','date',`data-online ${!data.ready?'data-blocked':''}`):''}
 ${!pending()&&availablePlans()&&data.ready&&data.canBuy!==false?action('buy',buyLabel,s.balance?'btn dark':'btn yellow','plus',`data-online ${!data.ready?'data-blocked':''}`):''}
 ${data.ready||data.student.paused?'':`<p>${msg.closed}</p>`}</div>`)
 swap('#awaiting',pending()?pendingView():'')
 swap('#verify-email',verificationLink())
 const list=[...data.lessons].sort((a,b)=>Date.parse(a.start)-Date.parse(b.start))
 const upcoming=list.filter(o=>Date.parse(o.end)>Date.now())
 const past=list.slice(0,list.length-upcoming.length).reverse()
 swap('#sessions',upcoming.length?appointments(upcoming):`<p class="empty">${pending()&&!s.balance?T('Aún no tienes clases agendadas.','No lessons scheduled yet.','暂时没有预约。'):s.balance?T('Aún no tienes clases agendadas. Elige tu primer horario.','No lessons scheduled yet. Pick your first time.','暂无已预约的课程。请选择上课时间。'):T('Aún no tienes clases agendadas. Agrega clases para reservar.','No lessons scheduled yet. Add lessons to get started.','暂无预约，请先购买课时。')}</p>`)
 swap('#archive',past.length?`<details><summary>${T('Clases anteriores','Past lessons','往期课程')}</summary>${appointments(past)}</details>`:'')
 swap('#past',data.purchases.length?`<details class="paper history"><summary>${T('Historial de compras','Purchase history','购买记录')}</summary>
 ${data.purchases.map(p=>`<div class="receipt"><div class="row"><strong>${lessons(p.count)}</strong><b>${cost(p.total,p.currency||data.currency)}</b></div>
 <div class="row"><span>${day(p.created)}</span><span class="${p.status==='paid'?'paid':'attention'}">${p.status==='paid'?(test()?T('Simulado','Simulated','模拟支付'):T('Pagado','Paid','已支付')):needsReview(p)?reviewLabel:pendingLabel}</span></div></div>`).join('')}</details>`:'')
}
function modal(title,body){
 $('#modal').innerHTML=`<div class="row"><h2 id="modalTitle">${title}</h2>${action('close',icon('close',24),'close','',`aria-label="${T('Cerrar','Close','关闭')}"`)}</div>
 ${test()?`<p class="warning">${$('#notice').textContent}</p>`:''}
 <div id="body">${body}</div>`
 dialog.showModal()
 setLocks()
}
function plans(){
 if(data.canBuy===false||pending()||!data.ready||!availablePlans())return
 mode='buy'
 plan=countChoice||1
 modal(buyLabel,`<form id="buy">
 <fieldset class="plans"><legend>${subject(data.student.subject)} · ${marketName()} · ${minutes(1)}</legend>
 ${countOptions.map(n=>`<label><input name="count" type="radio" required value="${n}" ${n===plan?'checked':''}>
 <span>${lessons(n)}<small>${duration(n)}</small></span><b>${cost(data.plans[n])}<small>${unitLabel(n)}</small></b></label>`).join('')}
 </fieldset>${taxNote()?'<p>'+taxNote()+'</p>':''}${legal()}
 <p>${T('Tienes 35 minutos para que Stripe confirme el pago o lo marque en proceso. Los pagos tardíos pasan a revisión. No compartas ni reutilices el enlace.','Stripe must confirm your payment or mark it as processing within 35 minutes. Late payments go to review. Do not share or reuse the link.','请确保 Stripe 在 35 分钟内确认付款或将其标记为处理中。逾期付款将转入人工核对。请勿分享或重复使用付款链接。')}</p>
 <label class="check"><input type="checkbox" required name="accept">${T('Acepto el importe y las condiciones de compra.','I accept the amount and purchase terms.','我已确认金额并同意购买条款。')}</label>
 <p id="modalError" role="alert" hidden></p><button class="btn yellow" type="submit" data-online></button></form>`)
 updateTotal()
}
function updateTotal(){
 const f=$('#buy')
 plan=Number(f.elements.count.value)
 f.elements.accept.checked=false
 f.querySelector('[type=submit]').textContent=(data.taxMode==='exclusive'?T('Ver total en Stripe','View total on Stripe','在 Stripe 查看总额'):test()?T('Simular pago','Simulate payment','模拟付款'):T('Pagar','Pay','支付'))+' · '+cost(data.plans[plan])
}
function reserve(id){
 moving=id?data.lessons.find(x=>x.id===id):null
 if(id&&!moving)return feedback(msg.conflict)
 mode=moving?'move':'book'
 selected=''
 activeDay=''
 const movingLabel=T('Solo cambia esta clase. Tu saldo se mantiene.','Only this lesson changes. Your balance stays the same.','只更改这一节课，剩余课时不变。')
 const reminder=T('Se descontará una clase de tu saldo.','One lesson will be deducted from your balance.','将扣除一个课时。')
 modal(moving?moveLabel:bookLabel,`<form id="schedule">
 <div><strong>${subject(moving?.subject||data.student.subject)} · ${moving?appointmentLength(moving):minutes(1)}</strong>
 ${moving?`<p>${T('Horario actual','Current time','当前时间')} · ${when(moving.start)}</p>`:''}
 <p>${moving?movingLabel:reminder}</p></div>
 <div id="times"></div>
 ${moving?'':`<label>${T('¿Qué quieres practicar?','What would you like to practice?','想练习什么？')}<textarea name="goal" rows="2" required maxlength="500"></textarea></label>`}
 <p class="summary" aria-live="polite"></p>
 <p id="modalError" role="alert" hidden></p>
 <button type="submit" class="btn yellow" data-online data-blocked>${moving?T('Confirmar cambio','Confirm change','确认改期'):T('Reservar con mi saldo','Use my balance','使用课时预约')}</button>
 </form>`)
 updateTimes()
}
function updateTimes(){
 const slots=data.calendarIssue?[]:data.slots.filter(x=>x!==moving?.start&&Date.parse(x)>Date.now())
 const dates=[...new Set(slots.map(day))]
 if(selected&&!slots.includes(selected)){selected='';feedback(msg.busy)}
 if(!dates.includes(activeDay))activeDay=dates[0]||''
 const hours=slots.filter(x=>day(x)===activeDay)
 swap('#times',dates.length?`<label>${moving?T('Nueva fecha','New date','新日期'):T('Fecha','Date','日期')}<select id="day">${dates.map(d=>`<option ${d===activeDay?'selected':''}>${esc(d)}</option>`).join('')}</select></label>
 <fieldset class="hours"><legend>${T('Hora','Time','时间')} · ${esc(zone.replaceAll('_',' '))}</legend>
 ${hours.map(x=>`<label><input type="radio" name="start" value="${esc(x)}" required ${x===selected?'checked':''}><span>${time(x)}</span></label>`).join('')}</fieldset>`:
 `<p>${data.calendarIssue?msg.calendar:T('Aún no hay horarios disponibles.','No times are currently available.','暂无可预约时间。')}</p>${action('retry',retryLabel)}`)
 updateSelection()
}
function updateSelection(){
 $('#schedule .summary').textContent=selected?when(selected):''
 $('#schedule [type=submit]').toggleAttribute('data-blocked',!selected||data.calendarIssue||!data.ready||(!moving&&data.student.balance<1))
 setLocks()
}

async function request(args){
 const response=await fetch('/api/portal'+(args?'':'?'+params()),{
  ...(args?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(args)}:{}),
  credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(18000)
 })
 const result=await response.json()
 if(!response.ok||result.error)throw Error(result.error||'network')
 return result
}
function updateConnection(){
 const problem=!online?msg.network:data?.student?.paused?T('Cuenta en pausa. Contacta a Baimu para reactivarla.','Account paused. Contact Baimu to reactivate it.','账户已暂停，请联系白暮重新启用。'):data?.calendarIssue?msg.calendar:''
 const box=$('#connection')
 box.hidden=!problem
 swap('#connection',problem?esc(problem)+' '+action('retry',retryLabel):'')
 setLocks()
}
async function reload(force=false){
 if(savingCode)return
 if(!force&&(busy||reading))return reading
 const own=++version
 reading=(async()=>{
  try{
   const snapshot=await request()
   if(snapshot.isOwner&&panelEntry){
    location.replace(location.hash==='#ajustes'?'/admin#ajustes':'/admin')
    return
   }
   if(version!==own)return
   if(libraryEntry&&snapshot.signedIn&&snapshot.libraryAccess){location.replace(libraryPath);return}
   if(!online&&$('#modalError')?.textContent===msg.network)feedback('')
   const reset=!data||!!data.student!==!!snapshot.student||data.student?.email!==snapshot.student?.email||data.student?.subject!==snapshot.student?.subject||data.signedIn!==snapshot.signedIn||data.authMode!==snapshot.authMode||!!snapshot.student&&data.market!==snapshot.market
   const previous=data
   data=snapshot
   const codeOptionsChanged=previous?.emailCodes!==data.emailCodes||previous?.emailVerificationPending!==data.emailVerificationPending
   if(reset||!codesEnabled()||challenge?.purpose==='verify'&&!mayVerify()){
    clearChallenge()
    if(!codesEnabled()&&accessMode==='legacy')accessMode='recover'
    if(mode==='verify'&&dialog.open)dialog.close()
   }
   if(checkoutReturn&&data.student&&!pending()){
    checkoutReturn=false
    const url=new URL(location.href)
    url.searchParams.delete('paid')
    url.searchParams.set('lang',lang)
    history.replaceState(null,'',url.pathname+url.search+url.hash)
   }
   if(data.student){selectedSubject=preferred();selectedMarket=market()}
   if(!data.lessonMinutes)data.lessonMinutes=60
   if(data.student?.paused)data.ready=false
   online=true
   if(reset){dialog.close();app.innerHTML='';window.scrollTo(0,0)}
   header()
   if(panelEntry){
    if(reset||force||codeOptionsChanged||previous.accountRef!==snapshot.accountRef||previous.loginEmail!==snapshot.loginEmail)access()
   }else if(data.student){
    dashboard()
    openFeedbackLink()
    if(showChosenPack&&online&&!dialog.open&&!$('#guide')?.open){
     showChosenPack=false
     if(!pending()&&!data.purchases?.some(needsReview)&&!data.student.paused&&data.ready&&data.canBuy!==false&&availablePlans())plans()
    }
    if(dialog.open&&mode!=='verify'){
     const newTerms=previous?.student&&mode==='buy'&&(pricesChanged(data,previous)||data.taxMode!==previous.taxMode||data.policy!==previous.policy)
     if(newTerms)alertBox(T('Las condiciones cambiaron. Revisa la compra de nuevo.','Terms changed. Please review the purchase again.','购买条件已更新，请重新确认。'))
     if(mode==='opinion'){
      if(!data.lessons.some(o=>o.id===feedbackId&&canReview(data,o)))dialog.close()
     }else if(data.student.paused||!data.ready||mode==='buy'&&(data.canBuy===false||pending()||newTerms)){
      dialog.close()
     }else if(mode==='calendar'){
      if(!data.lessons.some(o=>o.id===calendarLesson?.id&&o.start===calendarLesson.start&&o.end===calendarLesson.end&&o.status==='confirmed'&&Date.parse(o.start)>Date.now())){
       dialog.close();alertBox(msg.conflict)
      }
     }else if(mode==='book'||mode==='move'){
      const valid=moving?data.lessons.some(o=>o.id===moving.id&&o.start===moving.start&&o.end===moving.end&&o.status==='confirmed'):data.lessonMinutes===previous.lessonMinutes
      if(!valid){
       dialog.close();alertBox(msg.conflict)
      }else updateTimes()
     }
    }
   }else if(reset||force||codeOptionsChanged||previous.ready!==data.ready||previous.taxMode!==data.taxMode||previous.policy!==data.policy||String(previous.providers)!==String(data.providers)||pricesChanged(data,previous))access()
  }catch{
   if(version===own){
    online=false
    if(!data)app.innerHTML=''
    if(dialog.open)feedback(msg.network)
   }
  }finally{
   if(version===own){reading=null;updateConnection()}
  }
 })()
 return reading
}
async function submit(args){
 if(busy)return
 busy=true
 version++
 reading=null
 feedback('')
 setLocks()
 let notice=''
 try{
  const result=await request(args)
  if(args.action==='buy'&&result.url){
   const url=secureLink(result.url,true)
   if(!url)throw Error('payment')
   location.assign(result.url)
   return
  }
  if(['buy','book','move'].includes(args.action)){
   dialog.close()
   notice=args.action==='buy'?(data.demo?T('Pago simulado. Saldo actualizado.','Simulated payment. Balance updated.','模拟支付成功，课时已更新。'):pendingLabel):
    args.action==='move'?T('Horario actualizado.','Schedule updated.','改期成功。'):T('Reserva registrada.','Booking saved.','预约已提交。')
  }
  await reload(true)
  if(online&&notice)alertBox(notice)
  if(online&&['book','move'].includes(args.action))$('.calendar')?.scrollIntoView({block:'nearest'})
 }catch(e){
  const error=Object.hasOwn(msg,e.message)?msg[e.message]:msg.network
  await reload(true)
  feedback(error)
 }finally{busy=false;setLocks()}
}
document.addEventListener('click',async ev=>{
 const b=ev.target.closest('[data-do]')
 if(!b||busy)return
 switch(b.dataset.do){
  case 'verifyEmail':
   if(mayVerify()){clearChallenge();verifyEmail();$('#account [name=email]')?.focus()}
   break
  case 'editEmail':{
   if(!challenge)break
   const {purpose,email}=challenge
   clearChallenge()
   if(purpose==='verify')verifyEmail(email)
   else access()
   $('#account [name=email]')?.focus()
   break
  }
  case 'resend':
   if(challenge&&online&&codesEnabled()&&!emailCountdown(challenge).retry){
    await authenticate({action:'requestCode',email:challenge.email,purpose:challenge.purpose,lang})
   }
   break
  case 'signin':case 'signup':case 'recover':case 'legacy':
   if(accessMode===b.dataset.do&&challenge)break
   clearChallenge()
   accessMode=b.dataset.do
   access()
   setLocks()
   if(panelEntry||accessMode==='recover'||accessMode==='legacy')$('#account [name=email]')?.focus()
   else $('.account-tab[aria-pressed=true]').focus({preventScroll:true})
   break
  case 'password':account.reveal();break
  case 'copyRef':{
   const status=$('#ref-status')
   try{
    await navigator.clipboard.writeText(data.accountRef)
    status.textContent=T('Referencia copiada.','Reference copied.','已复制编号。')
   }catch{
    status.textContent=T('Mantén pulsada la referencia para copiarla.','Press and hold the reference to copy it.','请长按编号复制。')
   }
   break
  }
  case 'copyCode':await account.copyCode();break
  case 'continue':
   if(!savingCode)return
   savingCode=false
   $('.recovery-save')?.remove()
   $('#lang').disabled=false
   data=null
   await reload(true)
   if(online&&!data?.signedIn)feedback(account.issues.unavailable)
   break
  case 'signout':await authenticate({action:'signout'});break
  case 'logout':await submit({action:'logout'});break
  case 'retry':await reload(true);break
  case 'resume':await resumePayment();break
  case 'close':dialog.close();break
  case 'buy':plans();break
  case 'calendar':addCalendar(b.dataset.id);break
  case 'opinion':openOpinion(data.lessons.find(o=>o.id===b.dataset.id));break
  case 'move':case 'book':reserve(b.dataset.id);await reload(true);break
 }
})
document.addEventListener('submit',ev=>{
 ev.preventDefault()
 if(busy||!online)return
 const f=ev.target, v=Object.fromEntries(new FormData(f))
 if(f.id==='account'){
  const purpose=f.dataset.mode,email=v.email.trim()
  if(purpose==='signup'&&!challenge&&!v.privacy)return
  if(purpose==='verify'&&!mayVerify())return
  if(codesEnabled()&&['signup','recover','verify'].includes(purpose)){
   if(!challenge)return authenticate({action:'requestCode',purpose,email,lang})
   const otp=cleanOtp(v.otp)
   if(challenge.purpose!==purpose||email!==challenge.email||emailCountdown(challenge).expired)return feedback(account.issues.otp)
   if(!/^[0-9]{6}$/.test(otp))return feedback(account.issues.six)
   if(purpose==='verify')return authenticate({action:'verifyEmail',email,otp})
   if(v.password.length<12||v.password.length>128)return feedback(account.issues.password)
   return authenticate({action:purpose,email,password:v.password,otp})
  }
  if(purpose!=='signin'&&(v.password.length<12||v.password.length>128))return feedback(account.issues.password)
  const recovery=purpose==='recover'||purpose==='legacy'
  return authenticate({action:recovery?'recover':purpose,email,password:v.password,
   ...(recovery?{recoveryCode:v.recoveryCode.trim()}:{})})
 }
 if(f.id==='register')return submit({action:'register',name:v.name.trim(),subject:preferred(),market:market(),lang,zone})
 if(f.id==='buy'&&v.accept&&data.ready&&data.canBuy!==false&&!pending()&&availablePlans())return submit({action:'buy',lang,taxMode:data.taxMode,policyVersion:data.policyVersion,count:plan,unitPrice:data.unitPrice,amount:data.plans[plan],lessonMinutes:data.lessonMinutes,subject:preferred(),market:market(),accept:true})
 if(f.id==='schedule'&&selected&&selected===v.start){
  return submit(moving?{action:'move',id:moving.id,subject:preferred(),market:market(),start:selected,previousStart:moving.start}:{action:'book',subject:preferred(),market:market(),start:selected,goal:v.goal.trim()})
 }
})
document.addEventListener('change',ev=>{
 const field=ev.target
 if(field.id==='lang')location.assign(portalPath(field.value))
 if(field.name==='subject'||field.name==='market'){
  if(field.name==='subject')selectedSubject=field.value
  else selectedMarket=field.value
  history.replaceState(null,'',portalPath())
  const emphasis=field.name
  for(const n of document.querySelectorAll('.signin form fieldset,.signin form button[type=submit]'))n.disabled=true
  $('.pricing').textContent='…'
  reload(true).then(()=>$('.signin [name='+emphasis+']:checked')?.focus({preventScroll:true}))
 }
 if(field.name==='count')updateTotal()
 if(field.id==='day'){activeDay=field.value;selected='';updateTimes();$('#day').focus()}
 if(field.name==='start'){selected=field.value;feedback('');updateSelection()}
})
document.addEventListener('input',event=>{
 if(event.target.name==='otp')event.target.value=cleanOtp(event.target.value).replace(/[^0-9]/g,'').slice(0,6)
})
document.addEventListener('paste',event=>{
 if(event.target.name!=='otp'||!event.clipboardData)return
 const value=cleanOtp(event.clipboardData.getData('text'))
 if(/^[0-9]{6}$/.test(value)){event.preventDefault();event.target.value=value}
})
dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()})
dialog.addEventListener('close',()=>{
 if(mode==='opinion'&&!dialog.open){feedbackId=null;$('#modal').replaceChildren();mode=''}
 if(mode==='verify'&&!dialog.open){clearChallenge();$('#modal').replaceChildren();mode=''}
})
document.documentElement.lang=lang==='zh'?'zh-CN':lang
document.title=portal+' · Báimù 白暮'
$('#home').href='/?lang='+lang
installGuide({dialog:$('#guide'),T,preferred,subjects,lessons,countOptions,
 studyLink:subject=>'/estudio.html?'+new URLSearchParams({lang,subject}),
 lessonMinutes:()=>data?.lessonMinutes||60,hasProfile:()=>!!data?.student,pack:countChoice||4,codesEnabled})
reload()
window.addEventListener('beforeunload',event=>{
 if(savingCode){event.preventDefault();event.returnValue=true}
})
window.addEventListener('pagehide',()=>{
 if(mode==='opinion'&&dialog.open){dialog.close();$('#modal').replaceChildren()}
 if(challenge){
  const form=$('#account')
  if(form?.elements.otp)form.elements.otp.value=''
  if(form?.elements.password)form.elements.password.value=''
 }
 // A restored tab must never redisplay a one-time code from the back/forward cache.
 if(!savingCode)return
 $('.recovery-save')?.remove()
 $('#lang').disabled=false
 savingCode=false
 data=null
})
document.addEventListener('visibilitychange',()=>{if(!document.hidden){if(challenge)updateCodeClock();reload()}})
window.addEventListener('hashchange',openFeedbackLink)
window.addEventListener('pageshow',ev=>{if(ev.persisted)reload()})
window.addEventListener('focus',()=>reload())
window.addEventListener('online',()=>reload())
setInterval(()=>{if(!document.hidden)reload()},15000)

