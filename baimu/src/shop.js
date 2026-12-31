const uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(24)),v=>v.toString(16).padStart(2,"0")).join("")

function check(ok,status=400,code='invalid'){ if(!ok)throw Object.assign(new Error(code),{status,code}) }

function str(x,max=160,min=1){check(typeof x==='string'&&x.trim().length>=min&&x.trim().length<=max);return x.trim()}
function zone(x){check(/^[a-z][a-z0-9_+/-]{0,79}$/i.test(x));try{new Intl.DateTimeFormat('en',{timeZone:str(x,80)});return x}catch{check(false)}}
function email(x){x=str(x,254).toLowerCase();check(/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(x));return x}
function price(x){check(Number.isInteger(x)&&x>=100&&x<=99999999);return x}

const policyDraft={
  "es": "Báimù · Jorge Benítez Pulido\nLas clases individuales son en línea por Meet o Zoom. Cada sesión dura "+tariffs.mx.lessonMinutes+" minutos. El paquete se paga una vez, no se renueva y las clases no vencen automáticamente. Los precios de clases y cursos incluyen el IVA aplicable. La interpretación corporativa se cotiza por separado, con los honorarios, el IVA aplicable y los gastos acordados desglosados.\n\nStripe procesa el pago de las clases individuales a través de Quechino. Confirma la cantidad y la moneda antes de pagar. Cuando Stripe confirma el pago, las clases aparecen en tu cuenta. Si el pago está pendiente o en revisión, no vuelvas a pagar. Contáctame con la referencia de tu recibo.\n\nElige tus sesiones en la agenda de los próximos 28 días con un mínimo de 8 horas de anticipación. Los horarios disponibles aparecen en tu zona local. Puedes mover cada sesión antes de que empiece a otra hora libre, sin perder saldo. Consulta el enlace de la sesión en tu portal. Cuando la sincronización esté activa, usaré Google Calendar para apartar el horario en mi agenda y Google Meet para generar el enlace. Si necesitas otra plataforma, escríbeme antes de reservar. Para cancelar, solicitar un reembolso o resolver una incidencia, escríbeme al correo de contacto. Revisaré tu solicitud, las clases utilizadas y el pago original. Se respetan tus derechos como consumidor.\n\nUso tu identificador de acceso, nombre, correo, zona horaria, objetivos, horarios, avance y referencias de pago para administrar tus clases y atenderte. Puedes entrar con correo y contraseña o con un proveedor habilitado. Cada método crea una cuenta independiente. Usamos cookies para mantener tu sesión. Stripe procesa los datos de tu tarjeta. Solo conservo los datos necesarios para prestar el servicio, resolver incidencias y cumplir las obligaciones aplicables. Para consultar, corregir o solicitar la eliminación de tus datos u oponerte a su uso, escríbeme al correo de contacto.",
  "en": "Báimù · Jorge Benítez Pulido\nPrivate lessons take place online via Meet or Zoom. Each lesson lasts "+tariffs.mx.lessonMinutes+" minutes. Packages are one-time purchases with no auto-renewal or automatic expiration. Lesson and course prices include applicable VAT. Corporate interpreting is quoted separately with an itemized fee, applicable VAT and agreed expenses.\n\nStripe processes private lesson payments through Quechino. Check the amount and currency before paying. Once Stripe confirms payment, your lessons appear in your account. If payment is pending or under review, do not pay again. Contact me with your receipt reference.\n\nBook available times over the next 28 days at least 8 hours in advance. Times appear in your local time zone. Before a lesson starts, you can move it to another available time without losing credit. Check your portal for the meeting link. With sync enabled, I use Google Calendar to hold the time on my calendar and Google Meet to generate a meeting link. If you need another platform, contact me before booking. To cancel, request a refund or report an issue, email me at the contact address. I will review your request, any lessons used and your original payment. Your statutory consumer rights are unaffected.\n\nI use your account identifier, name, email, time zone, goals, schedule, progress and payment references to manage your lessons and provide support. Sign in using email and password or an available provider. Each method creates a separate account. Cookies keep you signed in. Stripe handles your card details. I retain data only as needed to provide the service, handle issues and meet applicable obligations. Contact me by email to access, correct or request deletion of your data or object to its use.",
  "zh": "白暮 · Jorge Benítez Pulido\n一对一课程通过 Meet 或 Zoom 在线进行，每节课 "+tariffs.mx.lessonMinutes+" 分钟。课包一次性付款，不自动续费，课时不会自动过期。课程及课包价格已包含适用的增值税。企业口译服务另行报价，服务费、适用的增值税和约定费用分别列明。\n\n一对一课程通过 Quechino 的 Stripe 账户收款。付款前请确认金额和币种。Stripe 确认付款后，课时将计入你的账户。如付款正在处理或核对中，请勿重复付款。请提供收据编号与我联系。\n\n你可以提前至少 8 小时预约未来 28 天内的可用时段。时间以你的当地时区显示。每节课开始前，你都可以免费改约其他可用时段，无需额外扣除课时。上课链接可在个人主页查看。开启同步后，我会使用 Google 日历在我的日程中预留上课时间，并通过 Google Meet 生成会议链接。如需使用其他平台，请在预约前联系我。如需取消、申请退款或反馈问题，请通过页面上的联系邮箱与我联系。我会核查申请、已使用的课时和原付款记录。你的法定消费者权益不受影响。\n\n我使用你的账户标识、姓名、邮箱、时区、学习目标、预约时间、学习进度和付款编号来安排课程和提供支持。可使用邮箱密码或已启用的第三方服务登录。不同的登录方式对应不同的账户。我们使用 Cookie 保持登录状态。银行卡信息由 Stripe 处理。个人数据仅在提供服务、处理问题和履行相关义务所需的期限内保留。如需查阅、更正或申请删除个人信息，或反对使用相关信息，请通过电子邮件联系我。"
}
const languages=['es','en','zh']

const currency="mxn"
const defaults={currency,kind:'config',id:'settings',zone:'America/Mexico_City',days:[1,2,3,4,5],hours:[9,10,11,17,18,19],closed:[],
 prices:{one:tariffs.mx.plans[1],advice:tariffs.mx.mentoring,online:300000,group:tariffs.mx.groups[8],fair:0,trip:0},
 intro:{es:'Soy Baimu, intérprete y profe de mandarín. Si llegaste por mis videos, acá te enseño qué dije, qué me contestaron y cómo lo dirías tú.',en:'I’m Baimu, a Mandarin teacher and interpreter. Learn the Chinese I use on the street, in business and in my videos.',zh:'我是白暮，来自墨西哥，是一名语言老师和口译员。想学西班牙语，还是中文？跟我一起，从真实对话开始。'},
 socials:{YouTube:'https://www.youtube.com/@baimuuuuu',Instagram:'https://www.instagram.com/baimuuuuu/',TikTok:'https://www.tiktok.com/@baimuuuuu',Facebook:'https://www.facebook.com/433079303229744',LinkedIn:'https://www.linkedin.com/in/jorgebenitezp/',Threads:'https://www.threads.com/@baimuuuuu',Xiaohongshu:'https://www.xiaohongshu.com/user/profile/64fbbcfb00000000050016c5',Douyin:'https://v.douyin.com/iL8X1GdJ/','¡QuéChino!':'https://www.quechino.com/',Linktree:'https://linktr.ee/baimu'},
 contact:'baimuxd@gmail.com',salesOpen:false,policy:{es:'',en:'',zh:''},hero:'shenzhen'}

// The initial teaching schedule belongs to this deployment. A schedule
// saved from the owner panel always takes precedence, including closures.
async function initialSettings(env,pay){
 const s=structuredClone(defaults)
 if(!env.TEACHING_SCHEDULE)return s
 const {zone:tz,days,hours}=JSON.parse(env.TEACHING_SCHEDULE)
 const initial={...configureStore({...s,zone:tz,days,hours}),salesOpen:false,approved:false}
 // The owner can publish the first schedule and terms with a deployment.
 // Bind that choice to the exact public offer. Saved admin settings always win.
 if(!env.INITIAL_CLASS_OFFER)return initial
 const offer=JSON.stringify([initial.contact,initial.zone,initial.days,initial.hours,policyDraft,tariffs,pay.taxMode])
 if(env.INITIAL_CLASS_OFFER!==await hashId(offer)||pay.mode!=='live'||pay.taxMode!=='inclusive')return initial
 // Keep the approved terms visible if the payment provider is not ready.
 // Opening the checkout still requires every live payment check.
 const open=pay.enabled&&!!(pay.key||Object.keys(pay.links).length===8)
 return {...initial,policy:structuredClone(policyDraft),approved:true,salesOpen:open,changedAt:Date.UTC(2026,11,28)}
}
const heroKey=key=>key
function configureStore(b){
 let settings;const save=x=>x;
 const iso=n=>new Date(n).toISOString()
function configure(b){
 const s=structuredClone(defaults)
 s.prices={...defaults.prices}
 for(const key of ['days','hours','closed']){check(Array.isArray(b[key])); s[key]=[...new Set(b[key])]}
 check(s.hours.length&&s.days.length&&s.days.every(d=>Number.isInteger(d)&&d>=0&&d<7)&&s.hours.every(d=>Number.isInteger(d)&&d>=0&&d<24))
 check(s.closed.length<=366&&s.closed.every(d=>/^\d{4}-\d\d-\d\d$/.test(d)&&!d.startsWith('0000')&&Number.isFinite(Date.parse(d))&&iso(Date.parse(d)).slice(0,10)===d))
 s.zone=zone(b.zone)
 for(const k of languages){s.intro[k]=str(b.intro[k],230);s.policy[k]=str(b.policy[k],5000,0)}
 for(const k of Object.keys(s.socials)){const v=str(b.socials[k],500,0);check(!v||/^https:\/\/[a-z0-9.-]+\//i.test(v));s.socials[k]=v}
 s.contact=b.contact?email(b.contact):''
 s.hero=heroKey(b.hero)
 check(['yuyuan','shenzhen','taxi'].includes(s.hero))
 settings=save(s)
}


 configure(b);return settings
}

async function handle({path,post,b,env,actor,pay,params={},origin,admin,emailAddress,teacherEmail,isOwner,accountRef,records,changes,payment,orderId,started,attempt,publicBlocks,google}){
 // A single owner manages both environments. Never use test credit or test
 // reservations in the commercial calendar, even when sales are paused.
 const ledgerMode=pay.test?'test':'live'
 records=records.filter(row=>row.kind==='config'||row.mode===ledgerMode)
 const all=kind=>records.filter(x=>x.kind===kind).reverse().map(x=>structuredClone(x))
 const findRecord=(id,kind)=>structuredClone(records.find(x=>x.id===id&&x.kind===kind))
 function get(id,kind){const value=findRecord(id,kind);check(value,404,'missing');return value}
 function save(record){
  if(record.kind!=="config")record.mode=ledgerMode
  const i=records.findIndex(x=>x.id===record.id)
  if(i>=0)check(records[i].kind===record.kind&&(records[i].owner||'')===(record.owner||''),409,'conflict')
  const next=structuredClone(record)
  changes.set(record.id,next);records[i<0?records.length:i]=next
  return record
 }
 if(payment){
  let e=payment
  const p=e.adjustment?all('pack').find(r=>r.paymentIntent===e.paymentIntent):findRecord(e.reference,'pack')
  const ownLink=e.linkId&&Object.values(pay.links).some(l=>l.id===e.linkId)
  function review(reason){
   if(!e.paid&&!e.adjustment)return
   const id='review_'+ledgerMode+'_'+reason+'_'+e.paymentIntent+(e.adjustment?'_'+e.amount:'')
   if(findRecord(id,'paymentReview'))return
   const late=reason==='late_uncredited'
   // A second attempt must not replace another session already awaiting settlement.
   const hold=!!(p&&e.paid&&!p.holdId&&p.status!=='paid'&&p.status!=='refunded'&&
    (late?!(p.status==='processing'&&p.processingAt):['amount','mismatch'].includes(reason)))
   if(hold){
    p.status='processing';p.holdId=id;delete p.url;save(p)
   }
   save({id,kind:'paymentReview',packId:p?.id,hold,created:Date.now(),reason,studentId:p?.studentId,amount:e.amount,currency:e.currency,paymentIntent:e.paymentIntent,
    ...(late&&hold?{confirmation:{sessionId:e.sessionId,eventId:e.eventId,tax:e.tax||0}}:{})})
  }
  if(e.adjustment){
   if(p||all('paymentReview').some(r=>r.paymentIntent===e.paymentIntent))review(e.adjustment)
   return
  }
  if(!p||p.mode!==pay.mode){if(ownLink)review('reference');return}
  if(p.linkId?e.linkId!==p.linkId:e.linkId||p.session!==e.sessionId){
   if(ownLink)review('mismatch')
   return
  }
  if(p.status==='paid'&&p.session===e.sessionId&&p.paymentIntent===e.paymentIntent)return
  if(p.refundedPayment===e.paymentIntent)return
  const basePrice=p.subtotal??p.total
  const amountOK=p.taxMode==='exclusive'?
    e.subtotal===basePrice&&Number.isSafeInteger(e.tax)&&e.tax>=0&&e.amount===basePrice+e.tax:
    e.amount===basePrice&&(e.subtotal==null||e.subtotal===basePrice)&&(!e.tax||Number.isSafeInteger(e.tax)&&e.tax>=0&&e.tax<=basePrice)
  const taxOK=!['inclusive','exclusive'].includes(p.taxMode)||e.autoTax==='complete'
  if(!amountOK||!taxOK||p.currency!==e.currency||e.discount||e.shipping)return review('amount')
  if(all('pack').some(r=>r.id!==p.id&&(r.session===e.sessionId||e.paymentIntent&&r.paymentIntent===e.paymentIntent)))return review('mismatch')
  if(p.status==='paid'){
   if(e.paid&&e.sessionId!==p.session&&e.paymentIntent!==p.paymentIntent)review('duplicate')
   return
  }
  if(p.linkId){
   // Stripe timestamps are expressed in whole seconds. A delayed delivery alone
   // is harmless, but the reusable URL can also produce a brand new session.
   const at=e.eventAt??Date.now()
   const inWindow=time=>Number.isSafeInteger(time)&&time>=Math.floor(p.created/1000)*1000&&time<=p.until
   const settling=p.status==='processing'&&!p.holdId&&inWindow(p.processingAt)&&
    p.session===e.sessionId&&(!p.processingIntent||p.processingIntent===e.paymentIntent)
   if(e.paid&&!inWindow(at)&&!settling)return review('late_uncredited')
   if(e.status==='processing'){
    if(!inWindow(at)||['failed','expired','refunded'].includes(p.status))return
    if(p.holdId){
     // Delivery can be reversed. Only an exact, verified match can reconcile
     // a previously received success, never another attempt on the same link.
     const held=findRecord(p.holdId,'paymentReview')
     if(held?.reason!=='late_uncredited'||!held.hold||held.resolvedAt||
       held.confirmation?.sessionId!==e.sessionId||held.paymentIntent!==e.paymentIntent||
       held.confirmation.tax!==(e.tax||0)||all('paymentReview').some(r=>r.paymentIntent===e.paymentIntent&&
        ['refunded','dispute'].includes(r.reason)))return
     e={...e,status:'paid',paid:true,eventId:held.confirmation.eventId}
    }else{
     if(p.processingAt)return
     p.processingAt=at
     p.processingIntent=e.paymentIntent
    }
   }
  }
  if(p.holdId&&!e.paid)return
  if(p.status==='refunded')return review('duplicate')
  if(!e.paid&&p.session&&p.session!==e.sessionId)return
  if(!e.paid&&['failed','expired'].includes(p.status))return
  p.status=e.status;p.session=e.sessionId;p.lastEvent=e.eventId
  if(e.paid){p.paidAt=Date.now();p.paymentIntent=e.paymentIntent;p.subtotal=basePrice;p.tax=e.tax||0;p.total=e.amount
   if(p.holdId){
    const alert=findRecord(p.holdId,'paymentReview')
    if(alert){alert.hold=false;if(alert.paymentIntent===e.paymentIntent)alert.resolvedAt=Date.now();save(alert)}
    delete p.holdId
   }
  }
  delete p.url;save(p)
  return
 }
 const settings=findRecord('settings','config')||await initialSettings(env,pay)
 // Only replace the previous stock introduction. Keep the teacher's custom copy.
 if(settings.intro?.es==='Soy Baimu, intérprete y profe de mandarín. Te enseño el chino que uso en la calle, en los negocios y en mis videos.')settings.intro={...settings.intro,es:defaults.intro.es}
 // Upgrade only the old generated wording. Never rewrite accepted purchase snapshots.
 for(const lang of languages){
  const draft=policyDraft[lang]
  if(settings.policy[lang]===draft.replace(' '+tariffs.mx.lessonMinutes+' ',' 50 '))settings.policy[lang]=draft
 }
 // Only the dedicated admin action can change a single turn. A stale settings
 // form must not inadvertently clear a closure or change the accepted policy.
 settings.blockedStarts=(settings.blockedStarts||[]).filter(t=>Date.parse(t)>Date.now())
 const gInfo=gStatus(google,origin)
 const valid=!!(!gInfo.issue&&settings.salesOpen&&settings.contact&&settings.approved&&languages.every(k=>settings.policy[k]?.trim()))
 const enabledMarkets=Object.fromEntries(['mx','intl'].map(m=>[m,!!(valid&&pay.enabled&&(pay.key||[1,4,8,12].every(n=>pay.links[m+'_'+n])))]))
 const active=Object.values(enabledMarkets).some(Boolean)
 const publicSettings=settings.approved?settings:{...settings,policy:{es:'',en:'',zh:''}}
 const base={taxMode:pay.taxMode,demo:false,beta:pay.test,commercial:true,settings:{...(admin?settings:publicSettings),prices:{...defaults.prices}},tariffs,enabledMarkets,ready:active}
 if(!post&&path==='/api/availability')return {
  slots:slots(settings,publicBlocks),zone:settings.zone,lessonMinutes:tariffs.mx.lessonMinutes,ready:active
 }
 if(!post&&path==='/api/config'){
  const {closed,hours,days,blockedStarts,...display}=base.settings
  const salesStatus=active?'open':!settings.approved?'pending_terms':!pay.enabled?'pending_payments':
   !pay.key&&Object.keys(pay.links).length!==8?'pending_catalog':gInfo.issue?'pending_calendar':'paused'
  return {...base,settings:display,salesStatus,curriculum}
 }
 const identityId='login_'+ledgerMode+'_'+actor
 const current=()=>actor&&findRecord(identityId,'access')?.studentId
 const identity={current,logout:()=>save({kind:'access',id:identityId,owner:actor})}
 const s=current()&&findRecord(current(),'student')
 if(s)check(s.owner===actor,403,'login')
 const market=s?.market||marketFor(params.subject,params.market,params.lang)
 const orders=()=>all('order').filter(x=>x.status==='paid')
 const blocks=()=>orders().map(({start,end})=>({start,end}))
 const available=async()=>{
  if(post){
   const latest=await gRead(env)
   check(!latest.broken&&latest.config?.key===google.config?.key,409,'conflict')
  }
  return slots(settings,blocks().concat(await gFree(google,post)))
 }
 const saveOwn=record=>{
  if(record.kind==='order')record.owner=actor
  check(admin||record.owner===actor,403,'closed')
  if(record.kind==='order'&&record.synced&&!record.moving)gPrepare(google,record)
  return save(record)
 }
 const portal=school({units,exam,settings:publicSettings,tariffs,marketFor,all,findRecord,get,save:saveOwn,uid,check,transaction:fn=>fn(),
  ready:()=>!!enabledMarkets[market]||!!s&&all('pack').some(x=>x.studentId===s.id&&x.status==='paid'),demo:false,beta:null,
  str,email,zone,blocks,slots,available,identity,origin,queue:()=>{},moveEvent:async()=>{},
  async syncMeeting(id){const order=get(id,'order');order.synced=true;order.issue=false;saveOwn(order)}
 })
 const canReadLibrary=async()=>!!(isOwner||await env.LIBRARY_ACCESS?.(s))
 if(!post&&path==='/api/study')return {...portal.loadStudy(),libraryAccess:await canReadLibrary()}
 if(!post&&path==='/api/slots')return {slots:await available(),vacancies:[],standby:[]}
 if(admin){
  if(!post)return {...base,google:gInfo,policyDraft,stripeAccount:env.STRIPE_ACCOUNT_LABEL||'',stripeStatus:{webhook:!!env.STRIPE_WEBHOOK_SECRET,checkout:!!pay.key||Object.keys(pay.links).length===8,tax:pay.taxMode},paymentReviews:all('paymentReview').filter(r=>!r.resolvedAt),students:portal.students(),orders:orders(),cohorts:[],suggestions:[],pendingMail:0,
   teacherEmail:isOwner?teacherEmail:undefined,
   services:{stripe:!!(pay.enabled&&(pay.key||Object.keys(pay.links).length)),calendar:gInfo.connected&&!gInfo.issue,email:!!env.EMAIL_CODES}}
  if(b.action==='setSlotBlock'){
   const start=str(b.start,40)
   check(typeof b.blocked==='boolean'&&Number.isFinite(Date.parse(start))&&iso(Date.parse(start))===start)
   const singles=new Set(settings.blockedStarts)
   if(b.blocked&&!singles.has(start)){
    check((await available()).includes(start),409,'busy')
    singles.add(start)
   }else if(!b.blocked)singles.delete(start)
   if(singles.size!==settings.blockedStarts.length){
    settings.blockedStarts=[...singles].sort()
    save(settings)
   }
  }else if(b.action==='resolvePayment'){
   const record=get(b.id,'paymentReview')
   if(record.hold){
    const p=get(record.packId,'pack')
    check(b.refunded===true&&p.status==='processing'&&p.holdId===record.id,409,'conflict')
    p.status='refunded';p.refundedPayment=record.paymentIntent;delete p.holdId
    record.hold=false;record.confirmedRefund=true;save(p)
   }
   record.resolvedAt=Date.now();save(record)
  }else if(b.action==='settings'){
   const next=configureStore(b.settings)
   next.blockedStarts=settings.blockedStarts
   const open=b.settings.salesOpen===true
   const complete=!!(next.contact&&languages.every(k=>next.policy[k]?.trim()))
   if(open&&gInfo.configured)await gFree(google,true)
   if(open)check(complete&&pay.enabled&&!!(pay.key||Object.keys(pay.links).length===8),409,'closed')
   next.salesOpen=open
   next.approved=complete&&(open||!!settings.approved)
   next.changedAt=Date.now();save(next)
  }else if(b.action==='pauseStudent')portal.pause(b)
  else if(b.action==='syncGoogle'){
   const order=get(b.id,'order')
   check(google.config?.refresh&&order.packageLesson&&order.status==='paid'&&Date.parse(order.end)>Date.now(),409,'calendar')
   gPrepare(google,order);save(order)
  }
  else if(b.action==='assignMeeting'){
   const o=get(b.id,'order');check(o.packageLesson&&o.status==='paid'&&Date.parse(o.end)>Date.now())
   let url;try{url=new URL(str(b.meet,2000))}catch{check(false)}
   check(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&url.pathname!=='/'&&
    (url.hostname==='meet.google.com'||url.hostname==='zoom.us'||url.hostname.endsWith('.zoom.us')||url.hostname==='zoom.com'||url.hostname.endsWith('.zoom.com')))
   o.meet=url.href;o.manualMeet=true;gPrepare(google,o);save(o)
  }else check(false,403,'closed')
  return {ok:true}
 }
 check(path==='/api/portal',404,'missing')
 if(post&&b.action==='courseProgress'){
  check(s&&!s.paused&&s.id===b.account&&s.owner===actor,403,'closed')
  check(await canReadLibrary(),402,'payment_required')
  // Keep the original unit keys. Electives and the introductory phonetics course have independent progress.
  check(typeof b.lesson==='string'&&/^(?:[1-7]-(?:[bc]?(?:[1-57-9]|1[01])|o(?:[1-9]|10))|1-f(?:[1-9]|1[01]))$/.test(b.lesson))
  const done=s.courseDone||[]
  if(!done.includes(b.lesson)){
   s.courseDone=[...done,b.lesson]
   saveOwn(s)
  }
  return {done:s.courseDone}
 }
 if(!post){
  const view=await portal.portal(false,{},params.lang,params)
  const pending=view.pendingUrl&&all('pack').find(p=>p.studentId===s?.id&&p.url===view.pendingUrl)
  if(!enabledMarkets[market]||pending&&(pending.taxMode!==pay.taxMode||pending.policyVersion!==settings.changedAt))delete view.pendingUrl
  return {...view,libraryAccess:await canReadLibrary(),taxMode:pay.taxMode,policyVersion:settings.changedAt||0,beta:pay.test,authMode:'account',isOwner:!!isOwner,accountRef,
   emailCodes:!!env.EMAIL_CODES,emailVerificationPending:!!env.EMAIL_CODES&&!!env.EMAIL_VERIFICATION_PENDING,
   providers:env.PROVIDERS||[],signedIn:!!actor,canBuy:!!enabledMarkets[market]&&!s?.paused}
 }
 if(b.action==='register'){
  check(['es','zh'].includes(b.subject)&&languages.includes(b.lang))
  check(['mx','intl'].includes(b.market)&&!(b.subject==='es'&&b.market==='mx'))
  const name=str(b.name,90)
  check(!/[<>\n\r]/.test(name))
  let student=all('student').find(x=>x.owner===actor&&x.subject===b.subject&&x.market===b.market)
  if(!student)student={kind:'student',id:uid(),owner:actor,subject:b.subject,market:b.market,created:Date.now(),paused:false}
  Object.assign(student,{name,email:emailAddress,lang:b.lang,zone:zone(b.zone)})
  save(student);save({kind:'access',id:identityId,owner:actor,studentId:student.id})
  return {ok:true}
 }
 if(b.action==='buy'){
  check(s&&s.owner===actor,401,'login')
  check(!s.paused&&enabledMarkets[market],403,'closed')
  if(gInfo.connected)await gFree(google,true)
  check(b.market===market&&s.subject===b.subject&&b.accept===true&&[1,4,8,12].includes(b.count))
  const {plans,currency,lessonMinutes}=tariffs[market]
  check(b.policyVersion===settings.changedAt&&b.taxMode===pay.taxMode,409,'conflict')
  check(b.amount===plans[b.count]&&b.unitPrice===plans[1]&&b.lessonMinutes===lessonMinutes,409,'conflict')
  const open=all('pack').find(x=>x.studentId===s.id&&(x.status==='processing'||x.status==='pending'&&x.until>Date.now()))
  if(open){
   check(open.status==='pending'&&open.count===b.count&&open.url&&open.taxMode===pay.taxMode&&
    open.policyVersion===settings.changedAt&&open.total===plans[b.count]&&open.currency===currency&&open.lessonMinutes===lessonMinutes,409,'conflict')
   return {url:open.url}
  }
  const pack={id:orderId,kind:'pack',studentId:s.id,owner:actor,status:'pending',mode:pay.mode,subject:s.subject,taxMode:pay.taxMode,
   count:b.count,total:plans[b.count],currency,market,lessonMinutes,created:started,until:started+35*60000,
   acceptedAt:started,policyVersion:settings.changedAt,policyText:settings.policy[b.lang]||settings.policy[s.lang],lang:languages.includes(b.lang)?b.lang:s.lang}
  if(attempt.profile)check(attempt.profile===s.id,409,'conflict')
  attempt.profile=s.id
  const checkout=await (attempt.checkout??=newCheckout(pay,pack,s,origin))
  Object.assign(pack,checkout);save(pack)
  return {url:pack.url}
 }
 check(['book','move','saveStudy','logout'].includes(b.action),403,'closed')
 return portal.portal(true,b,params.lang,params)
}
