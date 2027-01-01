import {icon as i} from './icons.js'
import {requestForm,requestPayload,sendRequest} from './service-request.js'
import {createClipPlayer} from './clip-player.js'
import {showAvailability} from './disponibilidad.js'
import {groupTitle,groupProgress} from './group-progress.js'
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)]
const dialog=$('#modal'),app=$('#app'),langs=['es','en','zh'],query=new URLSearchParams(location.search)
const cache={
 getItem(key){try{return localStorage.getItem('baimu:'+key)}catch{return null}},
 setItem(key,value){try{localStorage.setItem('baimu:'+key,value)}catch{}}
}
function savedCart(){
 try{const items=JSON.parse(cache.getItem('cart'));return Array.isArray(items)?items.filter(k=>['fair','trip'].includes(k)):[]}catch{return []}
}
let lang=[query.get('lang'),cache.getItem('lang')].find(x=>langs.includes(x))||'es'
const T=(...a)=>a[langs.indexOf(lang)]||a[0]
const e=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const locale=()=>T('es-MX','en-US','zh-CN'),currency=c=>(S.currency==='mxn'?'MX$':'US$')+(c/100).toFixed(2).replace(/\.00$/,'')
const zone=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC'
const date=(v,type='full',z=zone)=>new Intl.DateTimeFormat(locale(),{timeZone:z,...(type==='time'?{hour:'2-digit',minute:'2-digit',hourCycle:'h23'}:type==='day'?{weekday:'short',day:'numeric',month:'short'}:{dateStyle:'medium',timeStyle:'short'})}).format(new Date(v))
function refreshStudio(){
 // A successful request must still complete if storage or cross-tab messaging is blocked.
 try{
  const channel=new BroadcastChannel('baimu-studio')
  try{channel.postMessage('refresh')}finally{channel.close()}
 }catch{}
}
const api=async(path,data,signal)=>{
 const r=await fetch('/api/'+path,data?{method:'POST',signal,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{})
 const out=await r.json()
 if(!r.ok)throw Error(out.error)
 if(data&&(path==='submit'||path==='preferences'||path==='renew'||path==='rejoin'||(path==='pay'&&config.demo&&out.status==='paid')))refreshStudio()
 return out
}
const errText=x=>({
 beta_email:T('Usa un correo autorizado para esta prueba.','Use an approved test email address.','请使用已获授权的测试邮箱。'),
 busy:T('El horario ya no está libre. Prueba otra fecha.','This slot is taken. Try another date.','该时间已被占用，请另选日期。'),
 duplicate:T('Ya hay una solicitud para este idioma con ese correo.','This email already has an application for this language.','此邮箱已申请过这门语言的小组课。'),
 conflict:T('El pedido o el grupo cambió. Actualiza la página para revisar el estado.','The order or group has changed. Refresh to check the status.','订单或班级信息已更改，请刷新页面查看最新状态。'),
 calendar:T('No pude verificar la agenda. Inténtalo más tarde.','Calendar unavailable. Please try later.','暂时无法查看日程，请稍后再试。'),
 invalid:T('Revisa los datos y las fechas.','Check your information and dates.','请检查信息和日期。'),
 closed:T('Las reservas aún no están abiertas.','Bookings are not open yet.','预约暂未开放。'),
 expired:T('Este enlace de pago venció.','This payment link has expired.','付款链接已过期。'),
 missing:T('No encontré ese pedido.','Order not found.','找不到订单。'),
 limit:T('Espera un minuto e inténtalo de nuevo.','Try again in a minute.','请稍后重试。')
})[x.message]||T('No se pudo completar. Inténtalo de nuevo.','Something went wrong. Please try again.','操作未完成，请重试。')
let timer
function toast(msg){const m=$('#toast');m.textContent=msg;m.hidden=false;clearTimeout(timer);timer=setTimeout(()=>m.hidden=true,3600)}
const ext=(url,content,cls='')=>`<a href="${e(url)}" target="_blank" rel="noopener noreferrer" class="${cls}">${content}</a>`
const btn=(act,text,cls='btn',icon='arrow')=>`<button type="button" data-act="${act}" class="${cls}">${text}${icon?i(icon,19):''}</button>`
const logo=()=>'<a class="logo" href="#inicio" aria-label="Baimu"><img width="27" height="41" src="/sello.png" alt="">BÁIMÙ</a>'
const products=()=>({
 one:T('Clase individual','Private lesson','一对一课程'),advice:T('Asesoría personalizada','Personal coaching','专项辅导'),group:T('Clase grupal','Group lesson','小组课'),online:T('Interpretación en línea','Online interpreting','线上口译'),site:T('Proyecto presencial','On-site project','现场口译项目'),shop:T('Mis cursos','My courses','我的课程'),fair:T('Feria de Cantón','Canton Fair','广交会中文'),trip:T('Mi primer viaje a China','My first trip to China','第一次来中国')
})
const nav=()=>({clases:T('Clases','Lessons','语言课'),interpretacion:T('Interpretación','Interpreting','口译'),cursos:T('Cursos','Courses','专题课程'),videos:T('Videos','Videos','视频'),baimu:T('Sobre mí','About me','关于我')})
const duration=()=>T('60 min','60 min','60 分钟')
const subjectName=code=>code==='es'?T('Español','Spanish','西班牙语'):T('Mandarín','Mandarin','中文')
const levelName=o=>o.subject==='es'?(o.level==='A0'?T('Desde cero','Beginner','零基础'):o.level):'HSK '+(String(o.level)==='7'?'7–9':o.level)
const bookingName=o=>products()[o.type]+(o.level?' · '+subjectName(o.subject)+' · '+levelName(o):'')
let subject=lang==='zh'&&query.get('subject')==='es'?'es':'zh'
// Language and market are independent. Spanish lessons use the international brochure.
let selectedMarket=['mx','intl'].includes(query.get('market'))?query.get('market'):lang==='es'?'mx':'intl'
const market=()=>subject==='es'?'intl':selectedMarket
const tariff=()=>config.tariffs?.[market()]
const canBuy=()=>config.commercial&&config.ready&&config.enabledMarkets?.[market()]&&!config.demo&&!config.beta
const simulated=()=>!config.commercial&&(config.demo||config.beta)
const portalUrl=(count)=>'/alumno.html?'+new URLSearchParams({lang,subject,market:market(),...(count?{count}:{})})
const amount=cents=>'$'+(cents/100).toLocaleString('en-US',{minimumFractionDigits:cents%100?2:0,maximumFractionDigits:2})+' '+tariff().currency.toUpperCase()
const min=n=>n+T(' min',' min',' 分钟')
const lessons=n=>T(n===1?'1 clase':n+' clases',n===1?'1 lesson':n+' lessons',n+' 节课')


const classTax=()=>config.taxMode==='inclusive'?T('Los precios de las clases y los cursos incluyen el IVA cuando corresponde.','Lesson and course prices include VAT where applicable.','课程费用已包含适用的增值税。'):''
const corporateTax=()=>T('En las cotizaciones de interpretación corporativa, el IVA aplicable se suma a los honorarios y se desglosa por separado.','For corporate interpreting, applicable VAT is added to the fee and shown separately on the quote.','企业口译报价不含增值税，适用的增值税将另行列明并加收。')
function quote(type){
 if(type==='one'){location.assign(portalUrl(1));return}
 const interpreting=['online','site'].includes(type)
 const lessons=type==='group'||type==='advice'
 const topic=products()[type]+(lessons?' · '+subjectName(subject):'')
 const fees=tariff()
 const details=fees&&type==='advice'?min(60)+' · '+amount(fees.mentoring)+' · ':''
 const instructions=interpreting?T(
  'Reviso tu fecha y te envío una cotización por correo. Esta solicitud no reserva un horario ni genera un cobro.',
  'I’ll check availability and email you a quote. This request does not hold a time or charge you.',
  '我会确认档期并通过邮件发送报价。提交申请不会锁定时间或扣费。'
 ):type==='group'?T('Dime en qué horarios puedes tomar clase. Cuando se junten de 6 a 8 personas de tu nivel que puedan a la misma hora, te aviso por correo. Anotarte aquí no te cuesta nada.','I’ll email you when 6–8 students match your level and availability. There’s no charge to apply.','凑齐 6 至 8 位水平和时间相近的同学后，我会发邮件通知你。提交申请不收费。'):
 type==='advice'?T('Cuéntame qué quieres repasar. Antes de que pagues, nos ponemos de acuerdo por correo para elegir fecha y tema.','I’ll confirm the date and topic by email before you pay.','付款前我会通过邮件跟你确认时间和辅导内容。'):
 T('Te envío el programa y el precio por correo. Aquí solo solicitas información.','I’ll email you the syllabus and fee. This is an inquiry only.','我会通过邮件发送课程大纲和费用。提交咨询不会扣费。')
 const options={type,lang,subject}
 modal(topic,`<p>${details}${instructions}</p>${interpreting?'<small>'+corporateTax()+'</small>':''}${requestForm({...options,T,e,zone,suggestion,contact:S.contact})}`,'inquiry')
 const form=dialog.querySelector('#service-request')
 form.onsubmit=async event=>{
  event.preventDefault()
  event.stopPropagation()
  const submit=form.querySelector('[type=submit]'),feedback=form.querySelector('[role=alert]'),help=form.querySelector('a.link')
  if(submit.disabled)return
  const payload=requestPayload(options,new FormData(form))
  const label=submit.textContent
  submit.disabled=true
  feedback.hidden=true
  if(help)help.hidden=true
  submit.textContent=T('Enviando…','Sending…','正在提交…')
  const result=payload?await sendRequest(payload):{error:'invalid'}
  if(!form.isConnected)return
  if(result.id){
   modal(T('Solicitud recibida','Request received','已收到申请'),`<b>${topic}</b><p>${T('Ya me llegó tu solicitud. Te contesto por correo. Por ahora no se apartó ningún horario ni se hizo ningún cobro.','I’ll review your request and email you. You haven’t been booked or charged.','我会查看申请并通过邮件回复你。目前尚未预约，也未扣费。')}</p><small>${T('Referencia','Reference','申请编号')} · ${e(result.id)}</small>${btn('close',T('Listo','Done','完成'),'btn','check')}`)
   return
  }
  feedback.textContent=result.error==='rate'?T('Has enviado varias solicitudes. Espera un poco antes de volver a intentarlo.','You’ve sent several requests. Wait a while before trying again.','提交过于频繁，请稍后重试。'):
   result.error==='invalid'?T('Revisa el nombre, correo y demás campos. Incluye al menos cuatro caracteres en tu mensaje.','Check your name, email and other fields. Include at least four characters in your message.','请检查姓名、邮箱和其他信息。留言至少需要四个字符。'):
   T('No se pudo confirmar el envío. Conservamos tus datos en el formulario.','We couldn’t confirm delivery. Your answers are still in the form.','暂时无法确认是否提交成功，表单内容已保留。')
  feedback.hidden=false
  if(help)help.hidden=result.error==='invalid'
  submit.disabled=false
  submit.textContent=label
  ;(help&&!help.hidden?help:feedback).scrollIntoView({block:'nearest'})
 }
}

function drawRates(){
 const section=$('#tarifas')
 if(!section)return
 const fees=tariff(), markets={mx:T('México','Mexico','墨西哥')+' · MXN',intl:T('Internacional','International','国际')+' · USD'}
 if(!fees){section.hidden=true;return}
 section.hidden=false
 const labels={
  one:min(fees.lessonMinutes)+' · '+amount(fees.plans[1]),
  group:min(60)+' · '+T('6 a 8 personas','6–8 students','6 至 8 人'),
  advice:min(60)+' · '+amount(fees.mentoring)
 }
 for(const [k,v] of Object.entries(labels))$('#fee-'+k).textContent=v
 const selector=subject==='es'?`<b>${markets.intl}</b>`:`<div class="markets" role="group" aria-label="${T('Tarifa por región','Pricing region','价格地区')}">${Object.entries(markets).map(([k,label])=>`<button data-act="market:${k}" aria-pressed="${market()===k}">${label}</button>`).join('')}</div>`
 const open=canBuy()
 const oneLink=$('[data-study="alumno"][data-count="1"]')
 if(oneLink)oneLink.innerHTML=(open?T('Comprar una clase','Buy one lesson','购买单节课'):T('Ver una clase','View one lesson','查看单节课'))+i('arrow',19)
 const row=(count,total)=>`<a class="plan-row" href="${e(portalUrl(count))}">
   <span>${lessons(+count)}<small>${total%count?'≈ ':''}${amount(total/count)} ${T('por clase','per lesson','/ 节')}</small></span>
   <strong>${amount(total)}</strong>${i('up',19)}</a>`
 const groups=(count,total)=>`<div class="plan-row"><span>${lessons(+count)}<small>${+count===8?T('1 mes','1 month','1 个月'):T('2 meses','2 months','2 个月')}</small></span><strong>${amount(total)}</strong></div>`
 const course=lang==='zh'?`<div class="subjects" role="group" aria-label="选择课程语言">${['zh','es'].map(code=>`<button type="button" class="subject" data-act="course:${code}" aria-pressed="${subject===code}">${subjectName(code)}</button>`).join('')}</div>`:''
 section.innerHTML=`<div class="tariff-title"><span>${T('Precios de lanzamiento','Launch pricing','首期学费')} · ${subjectName(subject)}</span>${course}${selector}</div>
 <div class="price-sheet"><div class="individual">
  <img width="27" height="41" alt="" src="/sello.png">
  ${eyebrow(T('Uno a uno','One-on-one','一对一')+' · '+min(fees.lessonMinutes))}
  <h3>${T('Elige tu paquete','Choose your pack','选择课包')}</h3>
  <p>${subject==='es'?'换个场合，说法也会变。跟朋友说 “¿Me lo repites, porfa?”，跟客户说 “¿Me lo podría repetir, por favor?”。课堂上我们把两种说法都练熟。':T('Cuando vemos uno de mis videos, le pongo pausa justo antes de contestar. ¿Tú qué le dirías? Lo ensayamos, te corrijo los tonos y te dejo el pinyin para repasar.','We start with a real conversation. First we listen, then we try it together. I give you feedback on tones and pinyin to review later.','我们先听真实对话，再一起练习。我会帮你纠正声调，课后可以用拼音复习。')}</p>
  ${config.commercial?`<button type="button" class="avail-open" data-act="availability" aria-haspopup="dialog">${i('date',20)}<span>${T('Ver horarios disponibles','Check available times','查看可预约时段')}</span>${i('arrow',18)}</button>`:''}
  ${open?`<p class="plan-note">${T('Elige tu paquete y paga en línea. En «Mis clases» puedes ir reservando una por una, según cómo se te acomode la semana.','Choose a lesson pack, sign in and pay online. Then book each session in My lessons.','选择课时数，登录后在线付款。然后在「我的课程」里逐节预约。')}</p>`:''}
  ${Object.entries(fees.plans).map(([n,t])=>row(n,t)).join('')}
  <a class="try-booking" href="${e(portalUrl())}#guia">${i('play',17)}${T('Cómo reservar tu clase','Try booking a lesson','模拟预约一节课')}</a>
 </div>
 <div class="group-sheet ink">
  ${eyebrow(T('Grupos de 6 a 8','Groups of 6–8','6 至 8 人小班')+' · '+min(60))}
  <h3>${T('Desde cero','From scratch','零基础小班')}</h3>
  <p>${T('Son ocho clases en vivo al mes. Dime qué días puedes y te escribo en cuanto se junten seis del mismo nivel y horario. El precio es por persona.','Eight live lessons per month. I match you with students who share your level and availability. Prices are per student.','每月 8 节直播课，按水平和时间分班。以下为每人费用。')}</p>
  ${Object.entries(fees.groups).map(([n,t])=>groups(n,t)).join('')}
  ${btn('group',T('Solicitar lugar','Apply for a place','申请名额'))}
 </div></div>
 ${config.taxMode==='exclusive'?'<p class="plan-note">'+T('Los precios de los paquetes individuales no incluyen impuestos. Stripe mostrará el importe final antes del pago.','Individual package prices exclude tax. Stripe shows the final total before payment.','一对一课包价格未含税，Stripe 会在付款前显示最终金额。')+'</p>':classTax()?'<p class="plan-note">'+classTax()+'</p>':''}
 <p class="plan-note">${T('Las clases son en línea y se pagan por adelantado. Antes de pagar, revisa dónde nos conectamos, la vigencia de tu paquete y cómo cambiar o cancelar una clase. Los grupos dependen del cupo y los horarios.','Online lessons are prepaid. Check the platform, package validity and terms for rescheduling or canceling before payment. Group places depend on availability.','线上课程需预付。付款前请确认上课平台、课包有效期及改期和取消规则。小班名额以实际情况为准。')}</p>`
}

function interpretingRates(){
 const rows=[
  [T('Consecutiva en línea · por hora','Remote consecutive · per hour','线上交传 · 每小时'),'1,500','510'],
  [T('En sitio · por día','On site · per day','现场口译 · 每天'),T('Desde 6,000','From 6,000','6,000 起'),T('Desde 2,050','From 2,050','2,050 起')],
  [T('Conferencias y alta dirección · por día','Conferences and executives · per day','会议及高管口译 · 每天'),'13,600–17,000','4,600–5,750']
 ]
 return `<details class="rate-guide"><summary>${T('Tarifas de referencia','Indicative rates','参考报价')} · MXN / RMB ${i('plus',18)}</summary>
 <table><thead><tr><th scope="col">${T('Modalidad','Service','口译类型')}</th><th scope="col">MXN</th><th scope="col">RMB</th></tr></thead>
 <tbody>${rows.map(([service,mxn,rmb])=>`<tr><th scope="row">${service}</th><td>${mxn}</td><td>${rmb}</td></tr>`).join('')}</tbody></table>
 <p>${T('Honorarios por intérprete. El IVA aplicable se suma y se desglosa por separado. Mínimo de 2 horas para consecutiva en línea ($3,000 MXN o 1,020 RMB). La simultánea remota se cotiza con la tarifa de conferencias según duración, especialidad y número de intérpretes. Vuelos, hospedaje, viáticos y equipo se cotizan aparte.',
 'Fees are per interpreter. Applicable VAT is added and itemized separately. Remote consecutive interpreting has a two-hour minimum ($3,000 MXN or 1,020 RMB). Remote simultaneous interpreting uses conference rates, adjusted for duration, subject and team size. Flights, accommodation, travel expenses and equipment are separate.',
 '以上为每位口译员的费用，适用的增值税另行列明并加收。线上交传 2 小时起订（3,000 墨西哥比索或 1,020 元）。远程同传按会议口译标准计费，总价根据时长、专业领域及译员人数确定。机票、住宿、差旅和设备费用另计。')}</p></details>`
}
function creator(){
 return `<section id="colaboraciones" class="wrap creator">
 <div>${eyebrow('BAIMU 白暮 · '+T('Colaboraciones','Collaborations','品牌合作'))}
  <h2>${T('¿Grabamos algo juntos?','China through a Mexican lens.','从墨西哥看中国。')}</h2>
  <p>${T('Me gusta agarrar la cámara y ponerme a platicar con la gente en mandarín. También hago documentales de viaje. He trabajado con DiDi en Xiaohongshu y con CRRC en Instagram. Con Jetour Ecuador estuve frente a cámara y participé en la dirección creativa.',
  'I film interviews in Mandarin and travel documentaries. I’ve created content for DiDi on Xiaohongshu and CRRC on Instagram. For Jetour Ecuador, I worked on camera and contributed to creative direction.',
  '我用中文做采访，也拍旅行纪录片。曾为滴滴在小红书、为中国中车在 Instagram 创作内容，也参与了捷途厄瓜多尔项目的出镜与创意指导。')}</p>
  <a class="link" href="mailto:baimuxd@gmail.com">baimuxd@gmail.com ${i('up',17)}</a>
 </div>
 <div class="views">
  <div><strong>${T("2M+","2M+","200 万+")}</strong><b>${T("vistas promedio al mes en short form","average monthly views on short-form videos","短视频月均播放量")}</b></div>
  <a class="btn" href="/baimu/media-kit.html?lang=${lang}">${T("Ver media kit","View media kit","查看媒体资料")} ${i("up",19)}</a>
 </div></section>`
}

const spanishClasses=[
 '按你的目标安排课程，从日常聊天到和墨西哥客户谈生意，边说边学。',
 '六人起班，按水平和时间分组。一起练习点餐、问路和日常聊天。',
 '职场西语辅导。带上你的录音、邮件或演讲稿，我们一起把西班牙语说得更自然。'
]
function chooseSubject(value){
 subject=value
 for(const a of $$('a[data-study]'))a.href=a.dataset.study==='alumno'?portalUrl(a.dataset.count):'/estudio.html?lang='+lang+'&subject='+subject
 drawRates()
 const choices=$('.level .subjects')
 if(!choices)return
 const es=value==='es'
 for(const el of choices.querySelectorAll('button'))el.setAttribute('aria-pressed',el.dataset.act==='subject:'+value)
 $('#clases [data-act="quiz"]').hidden=es
 $('#spanish-level').hidden=!es
 $$('.cards:not(.pair) article p').forEach((el,j)=>{
  el.dataset.zh??=el.textContent
  el.textContent=es?spanishClasses[j]:el.dataset.zh
 })
 $('.syllabus').hidden=es
 if(es){
  $('#program').hidden=true
  const toggle=$('[data-act="hsk"]')
  toggle.setAttribute('aria-expanded','false')
  toggle.innerHTML='查看大纲'+i('plus',19)
 }
}
let config,S,photos,idx=0,cart=savedCart(),suggestion=null
const cartLabel=()=>T('Carrito','Cart','购物车'),quizLabel=()=>T('Descubre tu nivel','Find your level','中文水平测试')
const linked=(s,body,cls='')=>S.socials[s]?ext(S.socials[s],body,cls):''
const soc=()=>['YouTube','Instagram','TikTok','Facebook'].map(k=>linked(k,i(k,23)+'<span class="sr">'+k+'</span>')).join('')
const eyebrow=(s)=>'<div class="kicker">'+s+'</div>'
const add=k=>btn('add:'+k,cart.includes(k)?T('En el carrito','In cart','已加入'):T('Agregar al carrito','Add to cart','加入购物车'),'btn '+(cart.includes(k)?'green':'dark'),cart.includes(k)?'check':'plus')
function changeSlide(n){
 idx=(n+3)%3
 const key=photos[idx]
 $$('.frame').forEach(x=>x.classList.toggle('active',x.dataset.photo===key))
 $('#place').innerHTML=i('pin',16)+(key==='yuyuan'?T('Yuyuan, Shanghái','Yuyuan, Shanghai','上海 · 豫园'):T('Shenzhen, China','Shenzhen, China','中国 · 深圳'))
 $('#counter').textContent='0'+(idx+1)
 $('#counter').parentElement.dataset.slide=idx+1
}
// Only load the assistant when the visitor requests it.
const faqPreview=query.get('faq')==='1'
let faq,faqLoading
async function loadFaq(){
 if(faq)return faq
 faqLoading??=import('./faq-ui.js').then(({installFaq})=>{
  faq=installFaq({T,context:()=>({config,lang,subject,market:market()}),openAction:openFaqAction})
  return faq
 }).finally(()=>{faqLoading=null})
 return faqLoading
}
function openFaqAction({action,subject:course,market:region,count}){
 if(action==='materials'){location.assign('/estudio.html?lang='+lang+'&subject='+course);return}
 if(['quote:fair','quote:trip'].includes(action)){quote(action.slice(6));return}
 if(action==='support'){
  if(S.contact)location.href='mailto:'+S.contact
  return
 }
 if(['guide','portal','plan','checkout'].includes(action)){
  const url=new URL(portalUrl(count),location.href)
  url.searchParams.set('market',region)
  url.searchParams.set('subject',course)
  if(action==='guide')url.hash='guia'
  location.assign(url)
  return
 }
 if(['rates','group','advice'].includes(action)){
  if(course==='es'&&lang!=='zh'){
   // The Spanish course selector exists only on the Chinese page.
   if(action==='rates'){location.assign('/alumno.html?lang='+lang+'&subject=es&market=intl');return}
   const previous=subject
   try{subject=course;quote(action.split(':').at(-1))}finally{subject=previous}
   return
  }
  const url=new URL(location.href)
  selectedMarket=region
  url.searchParams.set('market',region)
  url.searchParams.set('subject',course)
  history.replaceState({},'',url)
  chooseSubject(course)
  if(action==='rates'){$('#tarifas').scrollIntoView();return}
 }
 if(['availability','group','advice','courses','quiz','online','site'].includes(action))void act(action)
}
function family(){
 return `<section id="familia" class="wrap family">
 <div class="family-copy">
  <a class="family-brand" href="../" aria-label="¡QuéChino!"><img src="../logo.png" alt="¡QuéChino!" loading="lazy" width="108" height="108"></a>
  <h2>${T('En casa somos cuatro','The four of us','我们一家四口')}</h2>
  <p>${T('Mi esposa se llama Yuchen y es de Shanghái. Ella aprendió español, yo aprendí chino y entre los dos armamos ¡QuéChino! Los otros dos son Layla, nuestra perrita, y Chester, nuestro gatito.','My wife Yuchen is from Shanghai. She learned Spanish, I learned Mandarin, and together we started ¡QuéChino! At home, Layla, our dog, and Chester, our cat, have the final say.','我太太 Yuchen 来自上海。她学西班牙语，我学中文，我们一起创办了 ¡QuéChino! 家里还有小狗 Layla 和小猫 Chester，家里的事儿它俩说了算。')}</p>
  <p>${T('Y bueno, cinco si contamos a Baimumu, la del pizarrón. La dibujó mi esposa. También hizo el logo de ¡QuéChino! Si andas con dudas sobre las clases, pregúntale a Baimumu.','Meet Baimumu, the one with the chalkboard. Yuchen designed both her and the ¡QuéChino! logo. Now Baimumu can help you choose where to start.','黑板旁边这位叫 Baimumu。她和 ¡QuéChino! 的标志都是 Yuchen 设计的。现在，她还会帮你选课。')}</p>
  ${btn('advisor',T('Preguntarle a Baimumu','Choose with Baimumu','让 Baimumu 帮我选课'),'link','arrow')}
 </div>
 <div class="family-art">
  <img src="../mascot.png" alt="${T('Baimumu te invita a aprender chino con ella','Baimumu invites you to learn Mandarin with her','Baimumu 邀你一起学中文')}" width="3730" height="2688" loading="lazy">
  <details><summary>${T('El expediente secreto de Baimumu','Baimumu’s secret file','Baimumu 的秘密档案')} ${i('plus',18)}</summary>
  <p>${T('Mide tres cocos, uno encima del otro, y le encantan los esquites con chile. Si tu maleta pesa de más, ábrela. Capaz que ahí va Baimumu.','She’s three coconuts tall and loves Mexican street corn with chili. If your suitcase feels heavy on the way to the airport, check inside. She loves to stow away.','她有三个椰子叠起来那么高，最爱吃加辣的墨西哥玉米粒。去机场前要是发现箱子变重了，记得看看她是不是又躲进去蹭旅行了。')}</p></details>
 </div></section>`
}
let entranceObserver
function watchEntrances(){
 // Changing language replaces the landing. Never hide content while waiting for a callback.
 entranceObserver?.disconnect()
 if(!window.IntersectionObserver||!window.matchMedia('(prefers-reduced-motion: no-preference)').matches)return
 entranceObserver=new IntersectionObserver((entries,observer)=>{
  for(const {target,isIntersecting} of entries){
   if(!isIntersecting||!target.isConnected)continue
   observer.unobserve(target)
   if(!target.matches(':focus-within'))target.classList.add('arrive')
  }
 },{rootMargin:'0px 0px -12px'})
 for(const item of app.querySelectorAll('.cards > article, .kicker, #baimumu, .signature')){
  if(!item.closest('#tarifas'))entranceObserver.observe(item)
 }
}
function landing(){
 const intro=!app.querySelector('.hero')&&(!location.hash||location.hash==='#inicio')
 document.documentElement.lang=lang==='zh'?'zh-Hans':lang
 document.title='Báimù 白暮 · '+T('Clases de chino e interpretación','Mandarin lessons and interpreting','中文课、西班牙语课与口译服务')
 $('meta[name="description"]').content=T('Soy Baimu. Doy clases de chino en línea, individuales y en grupo. También soy intérprete de mandarín, español e inglés.','Learn Mandarin with Baimu in private or group lessons. Explore courses for travel and business, and book interpreting services.','跟白暮学外语。中文和西班牙语一对一课程、小组课、专项辅导，以及中西英口译服务。')
 photos=[S.hero,...['shenzhen','yuyuan','taxi'].filter(x=>x!==S.hero)]
 const p=products(),n=nav(),l=config.curriculum[lang]
 const portalName=T('Mis clases','My lessons','我的课程'),studyName=T('Material de estudio','Study materials','学习资料')
 const studyLink=(page,body,css='')=>`<a href="/${page}.html?lang=${lang}&amp;subject=${subject}" data-study="${page}" class="${css}">${body}</a>`
 const menu=Object.entries(n).map(([k,label])=>`<a href="#${k}">${label}</a>`).join('')+
   studyLink('estudio',T('Estudiar','Study','学习中心'))+studyLink('alumno',portalName,'portal-link')
 const blocks=[
 ['one','lesson',T('Clases uno a uno','One-on-one lessons','一对一课程'),T('¿Vas empezando o ya entiendes bastante y te da pena hablar? Cuéntame qué se te complica y de ahí partimos.','We start where you are. Practice everyday situations and build a plan for what comes next.','从你的实际水平出发，练习日常对话，一起制定学习计划。')],
 ['group','group',T('Clases grupales','Group lessons','小组课'),T('Armo grupos de 6 a 8 alumnos del mismo nivel. Así también te toca platicar en chino con alguien que no sea yo.','Six or more people at the same level and time. Speak, hear different accents and learn together.','同一水平、同一时段，六人开班。和同学开口练习，听懂不同的口音。')],
 ['advice','food',p.advice,T('¿Tienes una junta en chino? Trae tu presentación y la ensayamos. Yo hago de cliente y tú me vendes la idea.','In our professional coaching session we’ll work on your next meeting, presentation or a tricky voice message.','职场专项辅导。带上你的问题、录音或明天的演讲稿，用一小时集中突破难点。')]]
 app.innerHTML=`
 <section id="inicio" class="hero">
 <div class="frames">${photos.map((k,j)=>`<img class="frame ${j===0?'active':''}" data-photo="${k}" src="/${k}.webp?v=5" alt="" fetchpriority="${j?'low':'high'}">`).join('')}</div>
 <header class="wrap">${logo()}<nav id="nav">${menu}</nav>
 <div class="tools">
 <div class="language"><button data-act="lang" aria-expanded="false" aria-label="${T('Idioma','Language','语言')}" class="lang">${i('globe',18)} ${lang==='zh'?'中文':lang.toUpperCase()} ${i('down',13)}</button>
 <div id="langs" hidden>${['Español','English','简体中文'].map((x,j)=>btn('lang:'+langs[j],x,'opt',lang===langs[j]?'check':null)).join('')}</div></div>
 <button class="bag" ${simulated()?'':'hidden'} aria-label="${cartLabel()}" data-act="cart">${i('cart',23)}<b ${cart.length?'':'hidden'}>${cart.length}</b></button>
 ${btn('book',T('Reservar','Book now','立即预约'),'btn mini','up')}
 <button class="hamb" data-act="menu" aria-label="${T('Menú','Menu','菜单')}" aria-expanded="false">${i('menu',24)}</button>
 </div></header>
 <div class="heroCopy wrap${intro?' arrive':''}">
 <div class="caption"><span lang="zh">你好</span><b></b>${T('México y China','Mexico & China','墨西哥和中国')}</div>
 <h1>${T('Chino para la','Mandarin for','学外语')}<br><em>${T('vida real.','real life.','用在生活里。')}</em></h1>
 <p>${e(S.intro[lang])}</p>
 <div class="row"><a class="btn" href="#tarifas">${T('Ver paquetes','View packs','查看课包')}${i('arrow',19)}</a><button data-act="clip" class="watch"><span>${i('play',16)}</span>${T('Ver cómo regateo en chino','Watch a lesson clip','观看课堂片段')}</button></div>
 </div>
 <div class="base wrap"><div class="social">${soc()}</div><div class="slideTools">
 <span id="place"></span><span class="number"><b id="counter"></b><u></u>03</span>
 <button class="circle" data-act="prev" aria-label="${T('Foto anterior','Previous photo','上一张')}">${i('prev')}</button><button class="circle" data-act="next" aria-label="${T('Foto siguiente','Next photo','下一张')}">${i('arrow')}</button></div></div>
 </section>
 <section id="clases" class="wrap pad">
 <div class="between"><div>${eyebrow(T('Clases de mandarín','Mandarin lessons','在线语言课'))}<h2>${T('Aprende conmigo','Learn with me','跟我学外语')}</h2></div>
 <div class="level">${lang==='zh'?'<div class="subjects" role="group" aria-label="你想学哪种语言？">'+['zh','es'].map(code=>btn('subject:'+code,subjectName(code),'subject',null)).join('')+'</div><span id="spanish-level" hidden>零基础也能学</span>':T('¿Ya sabes algo de chino?','Know some Chinese already?')}${btn('quiz',quizLabel(),'link','up')}</div></div>
 <div class="cards">${blocks.map(([k,image,title,desc],j)=>`<article><div class="pic"><img class="cover" alt="" src="/${image}.webp?v=${image==='lesson'?6:5}" loading="lazy"><span class="corner">0${j+1}</span></div>
 <h3>${title}</h3><p>${desc}</p><small id="fee-${k}">${duration()}</small>
 ${k==='one'?`<a href="${e(portalUrl(1))}" data-study="alumno" data-count="1" class="link">${T('Elegir una clase','Choose one lesson','选择单节课')}${i('arrow',19)}</a>`:
 btn(k,k==='group'?T('Solicitar lugar','Apply for a place','申请名额'):T('Pedir asesoría','Request coaching','预约辅导'),'link')}</article>`).join('')}</div>
 <button id="baimumu" class="meet-mumu" data-act="advisor" aria-haspopup="dialog"><span class="bm-face" aria-hidden="true"></span><span><b>${T('¿Qué paquete me conviene?','Which pack fits me?','我适合哪个课包？')}</b><small>${T('Cuéntale a Baimumu para qué quieres aprender y cuánto tiempo tienes para practicar.','Let Baimumu help you choose based on your goals, time and budget.','告诉 Baimumu 你的目标、时间和预算，一起选课。')}</small></span>${i('arrow',23)}</button>
 <div id="tarifas"></div>
 <div class="study-links">
 ${studyLink('alumno',i('date')+'<span><strong>'+portalName+'</strong><small>'+T('Elige 1, 4, 8 o 12 clases y reserva con tu saldo.','Choose 1, 4, 8 or 12 lessons and book with your balance.','可选 1、4、8 或 12 课时，用剩余课时预约上课。')+'</small></span>')}
 ${studyLink('estudio',i('book')+'<span><strong>'+studyName+'</strong><small>'+T('Sigue el programa, practica y presenta el examen.','Follow the syllabus, practice and take the exam.','按进度学习，完成练习并参加考试。')+'</small></span>')}
 </div>
 <div class="syllabus"><div><strong>HSK 3.0</strong> <span>${T('Plan de estudios por nivel','Curriculum by level','分级学习计划')}</span></div>${btn('hsk',T('Ver programa','View syllabus','查看大纲'),'btn outline','plus')}</div>
 <div id="program" hidden><p>${e(l.intro)}</p>${l.levels.map(x=>`<details><summary><b>${e(x.name)}</b>${e(x.focus)}${i('plus')}</summary><p>${e(x.goal)}</p><p><b>${T('Proyecto','Project','实践任务')} · </b>${e(x.project)}</p></details>`).join('')}
 <div class="sources">${config.curriculum.sources.map(s=>ext(s.url,e(s.title)+i('up',14))).join('')}</div></div>
 </section>
 <section id="interpretacion" class="ink"><div class="wrap pad split">
 <div class="portrait"><img alt="" class="cover" src="/interpreter.webp?v=3" loading="lazy"><span lang="zh">口译</span></div>
 <div>${eyebrow(n.interpretacion)}<h2>${T('Tu intérprete','Your interpreter','你的口译员')}<br><em>${T('de mandarín','for Mandarin','中西英口译')}</em></h2>
 <p>${T('¿Tienes una junta de una hora con tu proveedor en China? ¿O necesitas que esté tres semanas en tu planta? Cuéntame qué traes en mente. Vivo en Ciudad de México e interpreto en mandarín, español e inglés.','I’m based in Mexico City and interpret in Mandarin, Spanish and English, from online supplier negotiations to three weeks on the factory floor with your team.','我常驻墨西哥城，提供中文、西班牙语和英语口译。从与供应商的线上谈判，到陪同团队驻厂三周，我都可以协助。')}</p>
 ${btn('online',T('Junta en línea','Online meeting','线上会议')+' <small>'+T('Cotización','Get a quote','询价')+'</small>','service','up')}
 ${btn('site',T('Proyecto en sitio','On-site project','现场项目')+' <small>'+T('Cotización','Get a quote','询价')+'</small>','service','up')}
 ${interpretingRates()}</div></div></section>
 <section id="cursos" class="wrap pad">${eyebrow(T('Cursos a tu ritmo','Self-paced courses','自学课程'))}<h2>${T('Chino para tu viaje','Chinese for your trip','出行中文')}</h2>
 ${config.taxMode==='inclusive'?'<p class="plan-note">'+T('El precio de cada curso incluye el IVA cuando corresponde.','Course prices include VAT where applicable.','专题课程价格已包含适用的增值税。')+'</p>':''}
 <div class="cards pair">${['fair','trip'].map((k,j)=>`<article><div class="pic"><img src="/${k}.webp?v=3" loading="lazy" class="cover" alt=""><span class="tag">${T('5 lecciones','5 lessons','5 课')}</span></div><h3>${p[k]}</h3>
 <p>${j?T('¿Cómo pides que no le pongan chile a tu comida? ¿Y si tienes que cambiar tu boleto de tren? Practícalo antes de irte, con diálogos y pinyin.','From ordering mild food to changing a train. Practice with pinyin for your first week in China.','从点不辣的菜到改签火车票，用带拼音的对话为中国之行做准备。'):T('«¿En cuánto me dejas la pieza si te pido mil?» Practica cómo negociar el precio, pedir una muestra y acordar la fecha de entrega.','Compare suppliers, ask for samples and agree on delivery before leaving the booth.','在展位上比较供应商、索要样品并确认交货时间。')}</p>
 <div class="buy">${simulated()?`<b>${T('Demo','Demo','演示')}</b><span id="add-${k}">${add(k)}</span>`:btn('quote:'+k,T('Preguntar por el curso','Ask about the course','咨询课程'),'link','up')}</div></article>`).join('')}</div></section>
 <section id="videos" class="ink"><div class="wrap pad split clip">
 <div>${eyebrow(T('Huaqiangbei, Shenzhen','From screen to class','跟着视频学'))}<h2>${T('¿Me lo dejas','Can you go','可以再')}<br><em>${T('más barato?','any lower?','便宜一点吗？')}</em></h2><p>${T('Me pidió 320 yuanes por el reloj. Le ofrecí 250, luego 300 y al final quedamos en… 320. El chino sí te lo enseño. Lo de regatear te lo debo.','I found a watch in Huaqiangbei. Here’s what I said to negotiate the price.','在华强北看中了一块手表，来听听我是怎么砍价的。')}</p>
 ${btn('clip',T('Ver el video y practicar','Practice with the video','跟读练习'),'btn','play')}</div>
 <button class="videoPoster" data-act="clip" aria-label="${T('Reproducir','Play','播放')}"><img src="/clip.webp?v=3" alt="" class="cover" loading="lazy"><span class="play">${i('play',27)}</span><small>01:03</small></button>
 </div></section>
 <section id="baimu" class="wrap pad split about"><div><img alt="Baimu" class="cover" src="/story.webp?v=3" loading="lazy"></div>
 <div>${eyebrow('Jorge Benítez · '+T('Mi vida LaChina','My life in China','我的中国生活'))}<h2>${T('Soy Baimu','I’m Baimu','我是白暮')} <span lang="zh">白暮</span></h2>
 <p>${T('«¿Y hablas así en un mes?», me preguntaron en el video del reloj. ¡Ya quisiera! Llevaba un mes en China. El chino lo aprendí acá en México.','I’m from Xalapa, Veracruz. I started learning Mandarin in Mexico in 2018, at 19. By the time I first set foot in China in 2024, I’d already spent four years working in Mandarin.','我来自墨西哥韦拉克鲁斯州的哈拉帕。2018 年，19 岁的我在墨西哥开始学中文。2024 年第一次踏上中国的土地时，我已经用中文工作了四年。')}</p>
 <p>${T('Soy de Xalapa, Veracruz. Empecé a estudiar mandarín en 2018, a los 19 años. Para cuando pisé China por primera vez, en 2024, ya llevaba cuatro años trabajando en chino.','At OPPO Mexico, I assisted and interpreted for the regional sales director (2020–22). Then I worked on Huawei’s Latin American supply chain (2022–23).','2020 至 2022 年，我在 OPPO 墨西哥担任区域销售总监助理兼口译员。随后在华为从事拉美地区的供应链工作（2022 至 2023 年）。')}</p>
 <p>${T('En 2020 entré a OPPO México como asistente e intérprete del director regional de ventas. En 2022 me fui a Huawei, donde trabajé en la cadena de suministro para Latinoamérica hasta 2023.','Now I bring conversations I film in China into class. If you catch me bargaining on YouTube, you know where to practice.','现在我把在中国拍下的真实对话带进课堂。如果你在视频里看到我砍价，就来这里一起练习吧。')}</p>
 ${ext('https://www.youtube.com/watch?v=DgBJFWaOFSM',T('Cómo aprendí chino','How I learned Mandarin','我是怎么学中文的')+i('up'),'link')}</div></section>
 ${family()}
 ${creator()}
 <footer class="ink"><div class="wrap"><div class="foot"><div class="signature"><img src="/sello.png" alt="">LACHINO.</div><div class="links">${Object.entries(S.socials).map(([k,v])=>v?ext(v,e(k)+i('up',13)):'').join('')}</div></div>
 <div class="legal">© BÁIMÙ 白暮 ${new Date().getFullYear()} ${btn('faq',T('Preguntas frecuentes','FAQs','常见问题'),'plain',null)} ${btn('policy',T('Privacidad y condiciones','Privacy and terms','隐私与条款'),'plain',null)} ${S.contact?'<a href="mailto:'+e(S.contact)+'">'+e(S.contact)+'</a>':''}<a href="/admin">${T('Administración','Admin','管理')}</a></div></div></footer>`
 chooseSubject(subject)
 changeSlide(idx)
 watchEntrances()
 const classes=$('#clases')
 import('./lesson-reviews.js').then(({showReviews})=>showReviews(classes,T)).catch(()=>{})
 if(faq)faq.render()
 else if(faqPreview&&!location.hash)loadFaq().then(view=>view.open(query.get('plan')==='1')).catch(()=>toast(T('No se pudo abrir la ayuda.','Help could not load.','帮助暂时无法打开。')))
}

async function init(){try{config=await api('config',null,AbortSignal.timeout(5000)).catch(async()=>{const res=await fetch('/baimu/catalogo.json');return res.json()}); S=config.settings;landing();if(location.hash)setTimeout(()=>route(),10)}catch(error){app.innerHTML='<div class="loading">Báimù · '+e(errText(error))+'</div>';console.error(error)}}

let draft={},answers=[],question=0,beforeQuiz='',current=null,poll=null
let stopWatchingGroup,stopAvailability,clipPlayer
function stopClip(){
 clipPlayer?.dispose()
 clipPlayer=null
}
function stopAvailabilityView(){
 stopAvailability?.()
 stopAvailability=null
}
const bt=(action,value)=>btn(action,value,'link',null)
function modal(title,body,kind=''){
 stopAvailabilityView()
 stopWatchingGroup?.()
 clearTimeout(poll)
 stopClip()
 dialog.className=kind
 dialog.innerHTML=`<div class="modalTop"><h2 id="dialogTitle">${title}</h2><button class="close" aria-label="${T('Cerrar','Close','关闭')}" data-act="close">${i('close')}</button></div><div class="in">${body}</div><p class="error" role="alert" hidden></p>`
 if(!dialog.open)dialog.showModal()
 document.body.classList.add('locked')
 dialog.scrollTop=0;dialog.querySelector('.close').focus({preventScroll:true})
}
function close(){stopClip();stopAvailabilityView();stopWatchingGroup?.();dialog.close();clearTimeout(poll);document.body.classList.remove('locked');dialog.innerHTML='';if(/^#(pedido\/|clip$|prueba$|quiz$|group$|one$|online$|site$|advice$)/.test(location.hash))history.replaceState({},'',location.pathname+location.search)}
dialog.addEventListener('cancel',ev=>{ev.preventDefault();close()})
const demoText=()=>config.beta?`<div class="notice">${T('Beta privada. Usa un correo autorizado y solo tarjetas de prueba. Los avisos e invitaciones sí llegan a los buzones de prueba.','Private beta. Use an approved email and test cards only. Test inboxes will receive messages and invitations.','内部测试。请使用已获授权的邮箱和测试银行卡。测试邮箱将收到通知和邀请。')}</div>`:config.demo?`<div class="notice">${T('Simulación con horarios e importes de prueba. Usa datos ficticios. No se realizan cobros ni se envían correos o invitaciones.','Preview with simulated schedules and prices. Use sample data. No charges, emails or invitations will be sent.','演示中的时间和价格仅供测试。请使用虚构信息。不会扣款、发送邮件或邀请。')}</div>`:''
function showBook(){
 const label={one:min(tariff()?.lessonMinutes??60),group:T('6 a 8','6–8','6–8 人'),advice:min(60)}
 const packs=simulated()?'':btn('packs',T('Paquetes individuales','Private lesson packs','一对一课包')+'<small>4 · 8 · 12</small>','service')
 modal(T('¿Qué quieres reservar?','What would you like to book?','你想预约什么？'),['one','group','advice','online','site'].map(k=>btn(k,products()[k]+'<small>'+(label[k]||T('Cotizar','Quote','报价'))+'</small>','service')+(k==='one'?packs:'')).join('')+(subject==='zh'?bt('quiz',quizLabel()):''))
}
function showClip(playOnOpen){
 const phrase='可不可以再便宜一点？'
 const title=T('El reloj de los 320 yuanes','The price of a watch','手表多少钱？')
 const short='https://www.youtube.com/shorts/SzqSyZA9tu4'
 modal(title,`<div class="clipFrame">
 <video aria-label="${title}" controls playsinline preload="metadata" src="/reloj.mp4" poster="/clip.webp?v=3"><track kind="captions" src="/reloj-es.vtt" srclang="es" label="Español"><track kind="captions" src="/reloj-zh.vtt" srclang="zh" label="中文"><track kind="captions" src="/reloj-en.vtt" srclang="en" label="English" ${lang==="en"?"default":""}></video>
 <button type="button" class="play" data-act="play-clip" aria-label="${T('Reproducir el video','Play video','播放视频')}">${i('play',27)}</button></div>
 <div class="clipNotice" hidden><p role="status"></p>${btn('retry-clip',T('Reintentar','Try again','重试'),'',null)}
 ${ext(short,T('Ver en YouTube','Watch on YouTube','在 YouTube 观看')+i('up',14))}</div>
 <div class="lesson"><strong lang="zh">${phrase}</strong><p>Kě bu kěyǐ zài piányi yìdiǎn?</p><p>${T('¿Me lo dejas más barato?','Could you go a little lower?','也可以说「能便宜点吗？」')}</p>
 ${btn('listen',T('Escucha cómo lo dije · 0:11','Replay at 0:11','回放 0:11'),'btn dark','play')}
 <p>${T('A ver, ya pediste descuento y te contestaron tan rápido que ni el precio entendiste. ¿Cómo les pides que hablen más despacio? Te doy una pista. Cambia 便宜 (barato) por 说慢 (hablar despacio).','Your turn. Ask the seller to speak a little slower. Swap 便宜 (cheap) for 慢 (slow).','现在换你说。用「慢」替换「便宜」，请店员说得慢一点。')}</p>
 <details><summary>${T('Así lo diría yo','Show an answer','查看答案')}${i('plus')}</summary><p>可不可以再说慢一点？<br>Kě bu kěyǐ zài shuō màn yìdiǎn?</p></details>
 <div class="sources">${ext(short,'YouTube Shorts '+i('up',14))}${ext('https://www.youtube.com/watch?v=OCX8f9O8upc',T('Ver episodio','Full episode','观看完整版')+i('up',14))}</div>
 ${btn('one',T('Practicar conmigo','Practice with me','跟我练习'))}</div>`,'movie')
 const start=dialog.querySelector('.clipFrame .play'),notice=dialog.querySelector('.clipNotice')
 clipPlayer=createClipPlayer(dialog.querySelector('video'),state=>{
  start.hidden=state!=='start'
  notice.hidden=state!=='error'&&state!=='slow'
  if(!notice.hidden)notice.querySelector('p').textContent=state==='slow'
   ?T('El video está tardando en cargar.','The video is taking a while to load.','视频加载较慢。')
   :T('No se pudo reproducir el video.','The video couldn’t play.','视频暂时无法播放。')
 })
 if(playOnOpen)clipPlayer.play()
}
const questions=()=>[
 [T('¿Qué significa 你好？','What does 你好 mean?','你好是什么意思？'),T('Gracias','Thanks','感谢'),T('Hola','Hello','问好'),T('Adiós','Goodbye','道别')],
 [T('Quieres saber el precio.','You want to ask the price.','你想问价格。'),'这个多少钱？','你去哪儿？','你忙吗？'],
 ['我们明天上午九点见。',T('Ayer a las nueve','Yesterday at nine','昨天九点'),T('Hoy a las nueve','Today at nine','今天九点'),T('Mañana a las nueve de la mañana','Tomorrow at nine in the morning','明天早上九点')],
 ['我还没吃饭。',T('Ya comí.','I already ate.','已经吃过了。'),T('Todavía no he comido.','I haven’t eaten yet.','到现在都没吃。'),T('No me gusta comer.','I dislike eating.','不爱吃饭。')],
 ['虽然下雨，___ 我们还是去了。','因为','所以','但是'],
 ['这件衣服比那件贵，哪件更便宜？','那件','这件','一样贵'],
 ['客户把会议从周三推迟到周五。什么时候开会？','星期三','星期五','下周一'],
 ['“他的解释并非毫无道理。” 这句话的意思是？','他说的完全正确。','他的解释没有道理。','他说的有一定道理。']
]
function quiz(){
 if(question===8){
  const n=answers.filter((x,j)=>x===[1,0,2,1,2,0,1,2][j]).length
  suggestion={n,level:[1,1,1,2,2,3,4,5,6][n],answers:answers.slice()}
  draft.level=String(suggestion.level)
  modal(T('Tu punto de partida','Your starting point','建议起点'),`<div class="result">HSK ${suggestion.level}${n===8?'+':''}</div><b>${n}/8 · ${e(config.curriculum[lang].levels[suggestion.level-1].focus)}</b>
   <p>${T('Es una orientación de lectura y vocabulario. Confirmaremos tu nivel hablando. Si ya estudiaste chino, puedes ajustar la sugerencia al solicitar tu lugar.','This is an estimate based on reading and vocabulary. We’ll confirm your level in conversation. You can adjust it when applying.','这只是根据阅读和词汇给出的建议。口语水平需面谈确认，申请时可自行调整等级。')}</p>
   ${btn(beforeQuiz?'return':'group',beforeQuiz?T('Continuar','Continue','继续'):T('Solicitar un grupo','Apply for a group','申请小组课'))}${!beforeQuiz?bt('one',products().one):''}${bt('quiz',T('Repetir prueba','Try again','重新测试'))}`)
  return
 }
 const [q,...a]=questions()[question]
 modal(quizLabel(),`<div class="progress">${questions().map((_,j)=>'<span class="'+(j<=question?'done':'')+'"></span>').join('')}</div>
 <small>${question+1} / 8 · ${T('Prueba orientativa','Placement check','水平参考')}</small><h3 class="question">${q}</h3>
 ${[...a,T('Aún no lo sé','I don’t know yet','还不知道')].map((x,j)=>btn('answer:'+j,'<span>'+String.fromCharCode(j+65)+'</span>'+x,'answer',null)).join('')}${question?bt('backq',T('Anterior','Back','上一题')):''}`)
}
function setCart(){
 cache.setItem('cart',JSON.stringify(cart));$('.bag b').hidden=!cart.length;$('.bag b').textContent=cart.length
 for(const k of ['fair','trip'])$('#add-'+k).innerHTML=add(k)
}
function summary(items){
 return items.map(k=>`<div class="cartRow"><img src="/${k}.webp?v=3" alt=""><div><b>${products()[k]}</b><small>${T('5 lecciones de autoestudio','5 self-study lessons','5 节自学课')}</small></div><strong>${currency(S.prices[k])}</strong><button aria-label="${T('Quitar','Remove','移除')} ${products()[k]}" data-act="remove:${k}">${i('close',17)}</button></div>`).join('')
}
function showCart(){
 const sum=cart.reduce((n,k)=>n+S.prices[k],0)
 modal(cartLabel(),cart.length?summary(cart)+`<div class="amount">Total · ${S.currency.toUpperCase()} <b>${currency(sum)}</b></div>${btn('shop',T('Continuar al pago','Continue to payment','去结算'))}${bt('courses',T('Ver más cursos','View courses','查看更多课程'))}`:'<p>'+T('Todavía no has agregado cursos.','You haven’t added any courses yet.','购物车还是空的。')+'</p>'+btn('courses',nav().cursos))
}
const label=(text,input)=>'<label class="field"><span>'+text+'</span>'+input+'</label>'
const field=(name,text,type='text',extra='required',value=draft[name])=>label(text,`<input name="${name}" type="${type}" value="${e(value)}" ${extra}>`)
const area=(name,text,max=1200)=>label(text,`<textarea name="${name}" rows="3" required maxlength="${max}">${e(draft[name])}</textarea>`)
const select=(name,text,entries,value=draft[name])=>label(text,`<select name="${name}" required>${entries.map(([k,v])=>'<option value="'+e(k)+'" '+(String(k)===String(value)?'selected':'')+'>'+e(v)+'</option>').join('')}</select>`)
const zoneList=()=>[...new Set([zone,'Asia/Shanghai','America/Mexico_City','UTC',...Intl.supportedValuesOf('timeZone')])].map(k=>[k,k.replaceAll('_',' ')])
const subjectSelect=()=>select('subject',T('¿Qué idioma quieres aprender?','Which language do you want to learn?','你想学哪种语言？'),['zh','es'].map(k=>[k,subjectName(k)]))
function studyOptions(){
 const es=draft.subject==='es'
 const levels=es?[
  ['A0',T('Desde cero','Complete beginner','零基础')],
  ['A1',T('A1 · Inicial','A1 · Beginner','A1 · 入门')],
  ['A2',T('A2 · Básico','A2 · Elementary','A2 · 基础')],
  ['B1',T('B1 · Intermedio','B1 · Intermediate','B1 · 中级')],
  ['B2',T('B2 · Intermedio alto','B2 · Upper intermediate','B2 · 中高级')],
  ['C1',T('C1 · Avanzado','C1 · Advanced','C1 · 高级')],
  ['C2',T('C2 · Dominio','C2 · Proficient','C2 · 精通')]
 ]:config.curriculum[lang].levels.map((x,j)=>[j+1,x.name+(j===0?T(' · Desde cero',' · Beginner',' · 零起点'):'')])
 const level=select('level',T('Nivel aproximado','Estimated level','目前的水平（自评）'),levels,draft.level)
 return level+(es?'':bt('test',suggestion?T('Repetir prueba','Repeat quiz','重测'):T('No sé mi nivel · Hacer prueba','Unsure? Take the quiz','不确定？做测试')))
}
const privacy=()=>config.commercial?T('Usamos tu cuenta de Báimù, nombre, correo, zona horaria y avance para gestionar tus clases. Las reservas y los enlaces de reunión aparecen en tu portal. Los pagos se tramitan en Stripe. Evita enviar información confidencial por correo o WhatsApp.','We use your Báimù account, name, email, time zone and progress to manage lessons. Bookings and meeting links appear in your portal. Payments are handled by Stripe. Please keep sensitive information out of emails and WhatsApp messages.','我们使用你的白暮账户、姓名、邮箱、时区和学习进度来安排课程。预约和上课链接会显示在个人主页。付款由 Stripe 处理。请勿通过电子邮件或 WhatsApp 发送敏感信息。'):T('Usamos tu nombre, correo, zona horaria y respuestas para organizar la solicitud, gestionar el pago y darte acceso a la sesión o al curso. Stripe procesa tu pago. Para las citas usamos Google Calendar y Meet, y para los avisos, Resend. Evita incluir información confidencial.','We use your name, email, time zone and answers to process your request and payment and give you access to your session or course. Stripe handles payments, Google Calendar and Meet handle appointments, and Resend handles email. Leave out confidential information.','我们使用姓名、邮箱、时区和答复来处理申请、付款及课程访问。Stripe 负责支付，Google 日历和 Meet 用于预约，Resend 用于邮件。请勿提交机密信息。')
const terms=()=>`<p>${privacy()}</p><p class="pre">${e(S.policy[lang])}</p>${S.contact?'<a href="mailto:'+e(S.contact)+'">'+e(S.contact)+'</a>':''}`
const consent=()=>`<details><summary>${T('Privacidad y condiciones','Privacy and terms','隐私与条款')}${i('plus',18)}</summary>${terms()}</details><label class="check"><input type="checkbox" name="consent" required ${draft.consent?'checked':''}>${T('Acepto las condiciones y el uso de mis datos para esta solicitud.','I agree to the terms and use of my data for this request.','我同意服务条款并授权为此次申请使用我的信息。')}</label>`
const submitButton=(text)=>`<button type="submit" class="btn">${text}${i('arrow',19)}</button>`
const isClass=()=>['one','group','advice'].includes(draft.type)
function screen(type,keep=false){
 if(!simulated()){
  if(type==='one')location.assign(portalUrl(1))
  else quote(type)
  return
 }
 if(!config.ready){modal(products()[type],'<p>'+T('Reservas próximamente. Escríbeme para revisar tu caso.','Bookings open soon. Contact me about your plans.','预约即将开放，欢迎联系我。')+'</p>'+(S.contact?'<a class="link" href="mailto:'+e(S.contact)+'">'+e(S.contact)+'</a>':linked('Instagram','Instagram','link')));return}
 if(!keep){
  draft={type,zone,lang}
  if(isClass())Object.assign(draft,{subject,level:subject==='es'?'A0':suggestion?.level||1})
 }
 const site=type==='site',group=type==='group',shop=type==='shop'
 const next=site?T('Revisar fechas','Check dates','查看档期'):shop?T('Revisar compra','Review order','查看订单'):T('Ver horarios','See availability','选择时间')
 const hints={group:T('Elige uno o más horarios para la primera clase. Solicitar un lugar es gratis. Si hay una vacante o se forma un grupo de seis, te invitaré a pagar.','Choose one or more times for your first lesson. Apply for free. I’ll invite you to pay if a seat opens up or a group of six forms.','为第一节课选择一个或多个时间。申请免费。现有小组有合适的空位或新组满六人后，我会邀请你付款。'),site:T('Reviso las fechas completas y preparo una cotización contigo antes de cobrar. Incluye los días de traslado.','I’ll check full dates and agree on a quote with you before payment. Include travel days.','先确认整段档期，再商定报价并付款。记得算上旅途时间。'),shop:T('Incluye diálogos, pinyin y ejercicios escritos. Acceso por enlace privado después del pago.','Includes dialogues, pinyin and written exercises. Private access link after payment.','含对话、拼音与书面练习。付款后通过专属链接学习。')}
 const intro=site||shop?'':'<b>'+T('Demo','Demo','演示')+' · '+duration()+' · '+currency(S.prices[type])+' · Google Meet</b>'
 const today=new Date().toISOString().slice(0,10)
 modal(products()[type],`${intro}${hints[type]?'<p>'+hints[type]+'</p>':''}${demoText()}
 <form id="screen">
 ${isClass()?subjectSelect()+'<div id="studyOptions" aria-live="polite">'+studyOptions()+'</div>':''}
 ${site||type==='online'?select('pair',T('Idiomas','Languages','语言'),[['es-zh','Español ↔ 中文'],['en-zh','English ↔ 中文']])+field('company',T('Empresa (opcional)','Company (optional)','公司（选填）'),'text','maxlength="130"'):''}
 ${site?field('city',T('Ciudad y país','City and country','城市及国家'),'text','required maxlength="150"')+'<div class="duo">'+field('from',T('Inicio','Start','开始日期'),'date','required min="'+today+'"')+field('to',T('Fin','End','结束日期'),'date','required min="'+today+'"')+'</div>'+select('siteZone',T('Zona horaria del evento','Event time zone','活动时区'),zoneList(),draft.siteZone||'Asia/Shanghai')+area('travel',T('Vuelos, hospedaje y viáticos · ¿qué cubre tu equipo?','Flights, lodging and expenses · what will your team cover?','机票、住宿及差旅费用分别由谁承担？'),500):''}
 ${!shop?area('goal',type==='advice'?T('¿Qué tema concreto quieres reforzar?','Which topic do you want to work on?','想重点提升什么？'):isClass()?T('¿En qué situaciones quieres usar el idioma? ¿Qué te cuesta más?','Where do you want to use the language? What’s hardest for you?','你想在哪些场合用这门语言？最难的是什么？'):T('Tema, duración, número de asistentes y necesidades','Topic, duration, number of attendees and requirements','主题、时长、人数和具体要求')):''}
 <div class="duo">${field('name',T('Nombre','Name','姓名'),'text','required maxlength="90" autocomplete="name"')}${field('email',T('Correo electrónico','Email','邮箱'),'email','required maxlength="254" autocomplete="email"')}</div>
 ${shop?'':select('zone',T('Tu zona horaria','Your time zone','你的时区'),zoneList())}
 ${consent()}${submitButton(next)}</form>`)
}
function readScreen(){
 const values=Object.fromEntries(new FormData($('#screen')))
 draft={...draft,...values,consent:!!values.consent}
 if(isClass()&&draft.subject==='zh'&&suggestion)draft.answers=suggestion.answers
 else delete draft.answers
 if(draft.type==='shop')draft.items=cart
}
let options=[],chosen=[],day='',vacancies=new Set(),standby=new Set()
const vacancyTag=()=>T('Vacante','Open seat','可补位')
const standbyTag=()=>T('Lista de espera','Waitlist','候补名单')
const vacancyHint=()=>T('Hay vacantes en grupos existentes. Solicitarlas es gratis. Espera mi invitación para pagar.','Some existing groups have open seats. Apply for free and wait for my invitation to pay.','现有小组有空位。可免费申请补位，收到邀请后再付款。')
const standbyHint=()=>T('El último lugar está apartado a la espera de pago. Anotarte es gratis. Solo podré invitarte si se libera.','The last seat is on hold pending payment. Joining the waitlist is free. I can only invite you if the seat opens up.','最后一个名额已临时保留，正在等待付款。加入候补名单免费，只有名额空出后才有机会收到邀请。')
async function schedule(){
 const request=draft
 const group=draft.type==='group'
 const result=await api('slots')
 if(!dialog.open||draft!==request)return
 const openings=result.vacancies||[],holds=result.standby||[]
 const occupied=new Set([...openings,...holds].map(v=>Date.parse(v.start)))
 const forLevel=rows=>group?rows.filter(v=>(v.subject||'zh')===draft.subject&&String(v.level)===String(draft.level)).map(v=>v.start):[]
 standby=new Set(forLevel(holds))
 const heldTimes=new Set([...standby].map(x=>Date.parse(x)))
 vacancies=new Set(forLevel(openings).filter(x=>!heldTimes.has(Date.parse(x))))
 options=[...new Set([...result.slots.filter(x=>!occupied.has(Date.parse(x))),...vacancies,...standby])].sort((a,b)=>Date.parse(a)-Date.parse(b))
 chosen=draft.update?options.filter(x=>current.options.includes(x)):[]
 const first=options.find(x=>vacancies.has(x))||options.find(x=>standby.has(x))||chosen[0]||options[0]
 day=first?date(first,'day',draft.zone):''
 const levelLabel=e(levelName(draft))
 modal(products()[draft.type],`${isClass()?'<b>'+subjectName(draft.subject)+' · '+levelLabel+'</b>':''}<p>${group?T('Selecciona todos los horarios que te sirvan para empezar. Máximo 15.','Select all suitable first sessions, up to 15.','请选择可参加的首次上课时间，最多 15 个。'):T('Elige fecha y hora.','Pick a date and time.','选择日期与时间。')}<br><b>${e(draft.zone)} · ${duration()}</b></p>
 ${vacancies.size?'<div class="vacancyInfo"><strong>'+levelLabel+'</strong> · '+vacancyHint()+'</div>':''}
 ${standby.size?'<div class="standbyInfo"><strong>'+standbyTag()+' · '+levelLabel+'</strong><br>'+standbyHint()+'</div>':''}
 ${options.length?'<div id="picker"></div>':'<p>'+T('Sin horarios disponibles en los próximos 28 días.','No available times in the next 28 days.','未来 28 天暂无空档。')+'</p>'}
 ${draft.update?bt('order',T('Volver','Back','返回')):bt('edit',T('Cambiar datos','Edit details','修改信息'))}`)
 if(options.length)drawSlots()
}
function drawSlots(){
 const days=[...new Set(options.map(x=>date(x,'day',draft.zone)))]
 const formatted=options.filter(x=>date(x,'day',draft.zone)===day)
 const openDays=new Set([...vacancies].map(x=>date(x,'day',draft.zone)))
 const standbyDays=new Set([...standby].map(x=>date(x,'day',draft.zone)))
 const label=x=>standby.has(x)?' · '+standbyTag():vacancies.has(x)?' · '+vacancyTag():''
 const dates=days.map(d=>[d,d+(openDays.has(d)?' · '+vacancyTag():'')+(standbyDays.has(d)?' · '+standbyTag():'')])
 $('#picker').innerHTML=select('day',T('Fecha','Date','日期'),dates,day)+`<div class="pills">${formatted.map(x=>btn('slot:'+options.indexOf(x),date(x,'time',draft.zone)+label(x),'pill'+(standby.has(x)?' standby':vacancies.has(x)?' vacancy':'')+(chosen.includes(x)?' on':''),null)).join('')}</div>
 ${chosen.map(x=>btn('slot:'+options.indexOf(x),date(x,'full',draft.zone)+label(x),'chosen','close')).join('')}
 ${chosen.length?btn('send',draft.update?T('Guardar horarios','Save times','保存时间'):draft.type==='group'?T('Enviar solicitud sin costo','Apply for free','免费申请'):T('Revisar reserva','Review booking','确认预约')):''}`
 $$('#picker .pill').forEach(pill=>pill.setAttribute('aria-pressed',pill.classList.contains('on')))
}
async function checkDates(){
 const r=await api('check',draft)
 if(!dialog.open)return
 modal(products().site,`<p><b>${e(draft.city)}</b><br>${draft.from} → ${draft.to}<br>${e(draft.siteZone)}</p>
 <p>${r.available?T('La agenda está libre por ahora. Revisaré los traslados y te enviaré un presupuesto con el alcance y los gastos acordados.','The calendar is currently clear. I’ll review travel and send a quote with scope and agreed expenses.','当前档期空闲。我会确认行程并发送包含服务范围和差旅安排的报价。'):T('Hay un cruce de fechas. Puedes cambiar los días o pedir que revise alternativas sin hacer un pago.','There’s a conflict. Change dates or ask about alternatives without paying.','日期有冲突。可以更改日期或免费咨询其他安排。')}</p>
 ${btn('send',T('Solicitar cotización','Request a quote','申请报价'))}${bt('edit',T('Cambiar fechas','Change dates','更改日期'))}`)
}

async function submitDraft(){
 const o=await api('submit',{...draft,start:chosen[0],options:chosen})
 openNewOrder(o,standby)
}
function openNewOrder(o,submittedStandby){
 if(!dialog.open)return
 history.replaceState({},'','?lang='+lang+'#pedido/'+o.id)
 renderOrder(o,submittedStandby)
}
const savedLink=()=>bt('copy',T('Copiar mi enlace privado','Copy my private link','复制专属链接'))
const canRenew=o=>config.demo&&o?.type==='group'&&o.status==='expired'&&o.canRenew===true
function showSimulatedRefund(o){
 const localZone=o.zone||zone
 const done=o.status==='refunded'
 const state=done?T('Reembolso simulado completado','Simulated refund completed','模拟退款已完成'):T('Reembolso simulado pendiente','Simulated refund pending','模拟退款待处理')
 const info=done?T('Fecha del reembolso','Refund date','退款时间')+'<br>'+date(o.refund.at,'full',localZone)+' · '+e(localZone):
   T('Tu lugar se liberó. El reembolso está pendiente de revisión.','Your seat has been released. Your refund is awaiting review.','你的名额已释放，退款申请正在审核中。')
 const reapply=o.canRejoin?'<p>'+T('Puedes solicitar volver al mismo grupo. Si Baimu acepta, pagarás un nuevo pedido de ',
   'You can request to rejoin the same group. If Baimu approves, your new order will cost ',
   '可以申请重新加入原班。白暮同意后，需重新支付 ')+currency(o.rejoinPrice)+T('.','.','。')+'</p>'+
   btn('rejoin',T('Solicitar volver al grupo','Request to rejoin','申请重新加入原班')):''
 modal(T('Inscripción cancelada','Enrollment canceled','报名已取消'),`<b>${e(bookingName(o))}</b>
 <p>${T('Horario original','Original time','原定时间')}<br>${date(o.start,'full',localZone)} · ${e(localZone)}</p>
 <div class="amount">${T('Pago original','Original payment','原支付金额')} <b>${currency(o.total)}</b></div>
 <div id="groupStatus" class="classProgress" data-phase="${done?'confirmed':'review'}" role="status" aria-atomic="true">
  <div class="meterLabel"><b>${done?i('check',20):''}${state}</b><strong>${currency(done?o.refund.amount:o.total)}</strong></div>
  <p>${info}</p>
 </div>
 ${done?'':'<div class="groupSync" role="status"></div>'}
 ${reapply}
 <div class="notice">${T('Esta es una demostración. No se ha movido dinero real.','This is a demo. No real money has changed hands.','此为演示，未发生实际资金交易。')}</div>`,'groupOrder')
 if(!done)watchGroup(o.id)
}
function renderOrder(o,submittedStandby=new Set()){
 current=o
 const p=products(),paid=o.status==='paid',group=o.type==='group',shop=o.type==='shop',site=o.type==='site'
 if(config.demo&&group&&['refund_pending','refunded'].includes(o.status))return showSimulatedRefund(o)
 if(config.demo&&group&&o.rejoining&&o.status==='declined'){
  const localZone=o.zone||zone
  return modal(T('Reingreso no aprobado','Request to rejoin declined','重新入班申请未通过'),
   `<b>${e(bookingName(o))}</b><p>${date(o.start,'full',localZone)} · ${e(localZone)}</p>
   <div id="groupStatus" class="classProgress" data-phase="review" role="status">
    <div class="meterLabel"><b>${T('Sin cobro','No charge','未扣款')}</b></div>
    <p>${T('Tu solicitud para volver a este grupo no fue aprobada. Tu reembolso anterior sigue vigente.','Your request to rejoin this group was declined. Your previous refund is unaffected.','很抱歉，你的重新入班申请未获批准。之前的退款不受影响。')}</p>
   </div>${demoText()}${savedLink()}`,'groupOrder')
 }
 const tracking=group&&!!o.progress
 const rejoining=config.demo&&o.rejoining&&['rejoin_requested','quoted'].includes(o.status)
 const confirmed=tracking&&o.progress.phase==='confirmed'&&paid
 const status=rejoining?(o.status==='quoted'?T('Invitación de reingreso','Invitation to rejoin','重新入班邀请'):T('Reingreso solicitado','Request sent','已提交返班申请')):groupTitle(o,T)||{
  hold:T('Revisa tu pedido','Review order','查看订单'),checkout:T('Completar pago','Complete payment','完成付款'),quoted:T('Tu propuesta','Your offer','预约方案'),
  waiting:T('Solicitud recibida','Application received','申请已收到'),review:T('Solicitud recibida','Request received','申请已收到'),
  processing:T('Pago en verificación','Payment pending','付款确认中'),
  paid:config.demo||config.beta?T('Pago simulado','Simulated payment','模拟付款'):T('Pago recibido','Payment received','已收到付款'),
  closed:T('Solicitud cerrada','Request closed','申请已关闭'),expired:T('Enlace vencido','Link expired','链接已过期')
 }[o.status]
 let details='<b>'+e(shop?o.items.map(k=>p[k]).join(' + '):bookingName(o))+'</b>'
 if(o.start)details+='<p>'+(site?e(o.city)+' · '+o.from+' → '+o.to+' · '+e(o.siteZone):date(o.start,'full',o.zone)+' · '+e(o.zone)+' · '+duration())+'</p>'
 if(o.quote)details+='<p class="pre">'+e(o.quote)+'</p>'
 if(tracking)details+='<div id="groupStatus" role="status" aria-atomic="true">'+groupProgress(o,T,date,e)+'</div><div class="groupSync" role="status"></div>'
 if(rejoining){
  const invited=o.status==='quoted'
  const label=invited?T('Solicitud aprobada','Request approved','申请已通过'):T('Pendiente de revisión','Awaiting review','等待白暮审核')
  const message=invited?T('Tu pago anterior se reembolsó. Paga este nuevo pedido para volver al grupo.','Your previous payment was refunded. Pay this new order to rejoin the group.','之前的款项已退还。完成这笔新订单的付款后，即可重新加入原班。'):
    T('Tu grupo sigue confirmado. Si Baimu acepta tu solicitud, aquí podrás pagar tu nuevo lugar.','The group is confirmed. If Baimu approves your request, you can pay here to rejoin.','原班已确认开课。白暮同意后，你可以在这里重新付款入班。')
  details+='<div id="groupStatus" class="classProgress" data-phase="waiting" role="status" aria-atomic="true"><div class="meterLabel"><b>'+label+'</b></div><p>'+message+'</p></div><div class="groupSync" role="status"></div>'
 }
 let action=''
 if(['hold','checkout','quoted'].includes(o.status)){
  details+=`<div class="amount">${T("Total","Total","合计")} · ${S.currency.toUpperCase()} <b>${currency(o.total)}</b></div>`
  const note=group?T('Confirmaremos la primera sesión cuando cerremos el grupo con al menos seis pagos.','The first meeting is confirmed once the group closes with at least six payments.','至少六人付款并确定名单后确认第一次课。'):site?T('Revisa los gastos que cubrirás aparte antes de aceptar.','Check any separate expenses before accepting.','请确认须另付的差旅费用。'):T('El cobro se procesa con Stripe. Los métodos varían según el país.','Stripe processes payment. Methods vary by country.','通过 Stripe 付款，可选方式因地区而异。')
  action=`${tracking||rejoining?'':'<p>'+note+'</p>'}<small>${T('Válido hasta','Valid until','有效期至')} ${date(o.until,'full',o.zone)} · ${e(o.zone)}</small>${demoText()}
  <form id="pay">${o.status==='quoted'?'<details><summary>'+T('Condiciones','Terms','条款')+i('plus')+'</summary>'+terms()+'</details>':''}
  <label class="check"><input type="checkbox" required>${T('Acepto el importe y las condiciones de este pedido.','I agree to the amount and terms of this order.','我接受订单金额和条款。')}</label>
  ${submitButton(config.demo?T('Simular pago','Simulate payment','模拟付款'):config.beta?T('Probar el pago en Stripe','Test Stripe checkout','测试 Stripe 付款'):T('Pagar con Stripe','Pay with Stripe','使用 Stripe 付款'))}</form>`
 }else if(rejoining){
  action='<div class="amount">'+T('Importe si te incorporas','Price if you rejoin','重新入班费用')+' <b>'+currency(o.total)+'</b></div>'+demoText()
 }else if(paid){
  if(shop){
   cart=cart.filter(k=>!o.items.includes(k));setCart()
   action='<p>'+T('Guarda el enlace para volver a tus lecciones.','Save this link to return to your lessons.','请保存链接以便下次学习。')+'</p>'+o.items.map(k=>btn('learn:'+k,p[k],'service','book')).join('')
  }else if(tracking&&!o.synced)action=demoText()
  else if(o.issue)action='<p>'+T('Tu cita requiere revisión manual. Conserva este enlace.','Your booking requires manual review. Save this link.','预约需人工核实，请保留链接。')+'</p>'
  else if(!o.synced)action='<p>'+(group?T('Faltan pagos del grupo o se está creando la invitación.','Waiting for the group’s payments or the invitation.','等待其他学员付款或生成邀请。'):T('Estamos preparando la invitación.','Preparing your invitation.','正在生成邀请。'))+'</p>'
  else if(config.demo)action=demoText()
  else action=(o.meet?ext(o.meet,'Google Meet '+i('up'),'btn'):'')+(o.calendar?ext(o.calendar,'Google Calendar '+i('up'),'link'):'')
 }else if(o.status==='waiting'&&tracking){
   action='<p class="groupHint">'+T('La solicitud es gratuita. Espera mi invitación antes de pagar.','Applying is free. Wait for my invitation before paying.','报名免费，收到白暮的邀请后再付款。')+'</p>'+demoText()
 }else if(o.status==='waiting'){
   const pending=o.options.some(x=>submittedStandby.has(x))
   const message=pending?T('Tu solicitud sigue en espera. Los horarios marcados como «Lista de espera» solo podrán ofrecerse si se libera un lugar. No tienes que pagar ahora.','Your application is still pending. I can only invite you to a time marked “Waitlist” if a seat opens up. No payment is due now.','你的申请仍在候补中。标注「候补名单」的时段只有在名额空出后才有机会收到邀请。当前无需付款。'):T('Tu solicitud está en espera. Te invitaré a pagar si hay un lugar para ti o reunimos a seis personas con el mismo nivel y horario.','Your application is pending. I’ll invite you to pay if a seat becomes available or six learners match your level and time.','你的申请正在等待安排。如果有合适的空位，或同一水平、同一时段满六人，我会邀请你付款。')
   action='<p>'+message+'</p>'+demoText()
 }
 else if(o.status==='review')action='<p>'+T('Revisaré la logística y la disponibilidad antes de enviarte un enlace privado de pago. Aún no se han apartado las fechas.','I’ll review logistics and availability before sending a private payment link. Dates are not yet reserved.','我会确认行程和档期后发出私人支付链接。日期尚未锁定。')+'</p>'+demoText()
 else if(canRenew(o)){
   const message=T('Puedes enviar una nueva solicitud para el mismo horario y nivel. Quedarás en espera. Este enlace seguirá vencido y necesitarás otra invitación para pagar.','Submit a new request for the same time and level to join the waitlist. This link will stay expired. You’ll need a new invitation to pay.','你可以为同一时段和级别重新提交候补申请。此链接仍然失效，收到新的邀请后才能付款。')
   return modal(status,details+'<p>'+message+'</p>'+demoText()+btn('renew',T('Sigo interesado','I’m still interested','我仍想参加')))
 }
 else if(o.status==='expired'||o.status==='closed')action=btn('book',T('Ver opciones','More options','查看其他选项'))
 if(o.status==='waiting'){
   if(!tracking)action+='<div class="pref">'+e(o.zone)+'<br>'+o.options.map(x=>date(x,'full',o.zone)+(submittedStandby.has(x)?' · '+standbyTag():'')).join('<br>')+'</div>'
   action+=bt('prefs',T('Actualizar mis horarios','Change availability','修改时间'))
 }
 if(paid&&o.start&&o.synced){
  const text=T('Descargar para mi calendario','Download calendar file','下载日历文件')
  action+=confirmed?btn('ics',text,'btn','date'):bt('ics',text)
 }
 if(!config.demo&&S.contact)action+='<p><a class="link" href="mailto:'+e(S.contact)+'">'+T('Ayuda con mi pedido','Order support','订单帮助')+'</a></p>'
 modal(status,details+action+(o.status==='hold'?bt('release',T('Cancelar pedido','Cancel order','取消订单')):'')+savedLink(),tracking||rejoining?'groupOrder':'')
 if(tracking||rejoining)watchGroup(o.id)
 else if(!config.demo&&(['checkout','processing'].includes(o.status)||(paid&&!shop&&!o.synced&&!group)))waitOrder(o)
}
// Poll only while the student is viewing this private order. A counter update
// must not reset payment consent, expanded terms or the student's scroll position.
function watchGroup(id){
 const root=$('#groupStatus'),sync=$('.groupSync')
 let handle,request,failures=0,stopped=false
 const valid=()=>!stopped&&dialog.open&&root.isConnected&&current?.id===id
 function syncLabel(){
  sync.classList.toggle('delayed',failures>0)
  sync.textContent=failures?T('Sin actualizar. Reintentando…','Update delayed. Retrying…','更新中断，正在重试…'):
   T('Actualización automática','Updates automatically','自动更新')
 }
 function pause(){
  clearTimeout(handle)
  request?.abort()
  request=null
 }
 function resume(){
  pause()
  if(!document.hidden&&valid())void refresh()
 }
 async function refresh(){
  if(!valid()||document.hidden)return
  const controller=new AbortController()
  request=controller
  const timeout=setTimeout(()=>controller.abort(),12000)
  try{
   const fresh=await api('order',{id},controller.signal)
   if(!valid()||request!==controller)return
   if(failures){failures=0;syncLabel()}
   if(!!fresh.progress!==!!current.progress||['status','level','start','total','until','synced','issue','meet','calendar'].some(key=>fresh[key]!==current[key])||
      groupTitle(fresh,T)!==groupTitle(current,T)){
    renderOrder(fresh)
    return
   }
   if(JSON.stringify(current.progress)!==JSON.stringify(fresh.progress)){
    current=fresh
    root.innerHTML=groupProgress(fresh,T,date,e)
   }
  }catch{
   if(valid()&&controller===request){failures++;syncLabel()}
  }finally{
   clearTimeout(timeout)
   if(valid()&&request===controller){
    request=null
    handle=setTimeout(refresh,failures?Math.min(60000,2500*2**Math.min(failures,5)):delay())
   }
  }
 }
 function delay(){
  if(current.progress?.phase==='confirmed')return 30000
  return config.demo?1800:8000
 }
 stopWatchingGroup=()=>{
  stopped=true;pause()
  document.removeEventListener('visibilitychange',resume)
  window.removeEventListener('online',resume)
  window.removeEventListener('pageshow',resume)
  stopWatchingGroup=null
 }
 document.addEventListener('visibilitychange',resume)
 window.addEventListener('online',resume)
 window.addEventListener('pageshow',resume)
 syncLabel()
 if(!document.hidden)handle=setTimeout(refresh,delay())
}
function waitOrder(o,n=0){
 if(n>=15)return
 poll=setTimeout(async()=>{
  if(!dialog.open||current!==o)return
  try{const fresh=await api('order',{id:o.id})
   if(!dialog.open||current!==o)return
   if(fresh.status!==o.status||fresh.synced!==o.synced)renderOrder(fresh)
   else waitOrder(o,n+1)
  }catch{}
 },3500)
}
function downloadAppointment(o){
 const stamp=x=>new Date(x).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z')
 const content=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Baimu//Calendar//EN','BEGIN:VEVENT',
  'UID:'+o.id+'@baimu','DTSTAMP:'+stamp(Date.now()),'DTSTART:'+stamp(o.start),'DTEND:'+stamp(o.end),
  'SUMMARY:'+(config.demo?'DEMO · ':'')+'Baimu · '+bookingName(o),...(o.meet?['URL:'+o.meet]:[]),'END:VEVENT','END:VCALENDAR',''].join('\r\n')
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([content],{type:'text/calendar;charset=utf-8'}))
 a.download='Baimu.ics';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
function learn(k){
 modal(products()[k],current.lessons[k][lang].map((u,j)=>`<details ${j?'':'open'}><summary>0${j+1} · ${e(u.title)}${i('plus')}</summary><p>${e(u.context)}</p>${u.lines.map(x=>`<div class="line"><b lang="zh">${e(x.cn)}</b><i>${e(x.py)}</i>${e(x.meaning)}</div>`).join('')}<p><strong>${e(u.task)}</strong></p><details><summary>${T('Solución','Solution','参考答案')}${i('plus')}</summary><p>${e(u.answer)}</p></details></details>`).join('')+bt('order',products().shop)+savedLink())
}
async function route(){
 if(location.hash==='#prueba')history.replaceState(history.state,'','#tarifas')
 const hash=location.hash.slice(1)
 if(hash.startsWith('pedido/')){try{renderOrder(await api('order',{id:hash.slice(7)}))}catch(error){toast(errText(error))}}
 else if(['quiz','clip','group','one','online','site','advice','fair','trip','hsk'].includes(hash)){
  if(hash==='hsk'){chooseSubject('zh');if($('#program').hidden)await act('hsk');else $('.syllabus').scrollIntoView()}
  else if(['fair','trip'].includes(hash)){$('#cursos').scrollIntoView()}
  else if(hash==='clip')showClip(false)
  else await act(hash)
 }else if(Object.hasOwn(nav(),hash)||['inicio','tarifas','familia','baimumu','colaboraciones'].includes(hash))document.getElementById(hash).scrollIntoView()
}
async function act(value){
 const [a,k]=value.split(':')
 if(['group','advice','one','site','online','shop'].includes(a)){screen(a);return}
 switch(a){
 case 'advisor':(await loadFaq()).open(true);break
 case 'faq':(await loadFaq()).open(false);break
 case 'menu':$('#nav').classList.toggle('open');$('.hamb').setAttribute('aria-expanded',$('#nav').classList.contains('open'));break
 case 'lang':
  if(!k){$('#langs').hidden=!$('#langs').hidden;$('.lang').setAttribute('aria-expanded',!$('#langs').hidden)}
  else{lang=k;subject='zh';cache.setItem('lang',k);history.replaceState({},'',location.pathname+'?lang='+k+'&market='+selectedMarket+(faqPreview?'&faq=1':'')+location.hash);landing()}
  break
 case 'market':{
  selectedMarket=k
  const url=new URL(location.href)
  url.searchParams.set('market',k)
  history.replaceState({},'',url)
  chooseSubject(subject)
  $('button[data-act="market:'+k+'"]').focus({preventScroll:true})
  break
 }
 case 'availability':stopAvailability=showAvailability({modal,dialog,T,locale:locale(),zone,portal:portalUrl()});break
 case 'packs':close();$('#tarifas').scrollIntoView();break
 case 'quote':quote(k);break
 case 'course':
 case 'subject':{
  chooseSubject(k)
  const url=new URL(location.href)
  if(k==='es')url.searchParams.set('subject',k)
  else url.searchParams.delete('subject')
  url.hash=a==='course'?'tarifas':'clases'
  history.replaceState({},'',url)
  if(a==='course')$('button[data-act="course:'+k+'"]').focus({preventScroll:true})
  break
 }
 case 'prev':changeSlide(idx-1);break
 case 'next':changeSlide(idx+1);break
 case 'book':showBook();break
 case 'close':close();break
 case 'cart':showCart();break
 case 'clip':showClip(true);break
 case 'play-clip':clipPlayer?.play();break
 case 'retry-clip':clipPlayer?.retry();break
 case 'listen':clipPlayer?.play(11.05);break
 case 'courses':close();$('#cursos').scrollIntoView();break
 case 'classes':$('#clases').scrollIntoView();break
 case 'add':if(!cart.includes(k))cart.push(k);setCart();showCart();break
 case 'remove':cart=cart.filter(x=>x!==k);setCart();showCart();break
 case 'edit':case 'return':screen(draft.type,true);break
 case 'hsk':{
   const expanded=$('#program').hidden
   $('#program').hidden=!expanded;const el=$('[data-act="hsk"]');el.setAttribute('aria-expanded',expanded);el.innerHTML=(expanded?T('Cerrar programa','Hide syllabus','收起大纲'):T('Ver programa','View syllabus','查看大纲'))+i(expanded?'close':'plus',19)
   if(expanded)$('.syllabus').scrollIntoView()
   break
 }
 case 'policy':modal(T('Privacidad y condiciones','Privacy and terms','隐私与条款'),terms()+demoText());break
 case 'test':case 'quiz':
  if(a==='test'){readScreen();beforeQuiz=draft.type}else {chooseSubject('zh');beforeQuiz=''}
  answers=[];question=0;quiz();break
 case 'answer':answers[question++]=Number(k);quiz();break
 case 'backq':question--;quiz();break
 case 'prefs':draft={type:'group',zone:current.zone,subject:current.subject||'zh',level:current.level,update:current.id};await schedule();break
 case 'rejoin':{
  if(!config.demo||!current?.canRejoin||current.status!=='refunded')break
  const previous=current
  const order=await api('rejoin',{id:previous.id})
  if(current===previous)openNewOrder(order)
  break
 }
 case 'renew':{
  if(!canRenew(current))break
  const previous=current
  const order=await api('renew',{id:previous.id})
  if(current===previous)openNewOrder(order)
  break
 }
 case 'ics':downloadAppointment(current);break
 case 'send':if(draft.update)renderOrder(await api('preferences',{id:draft.update,options:chosen}),standby);else await submitDraft();break
 case 'slot':{
  const x=options[k]
  if(draft.type==='group'){
    if(chosen.includes(x))chosen=chosen.filter(t=>t!==x)
    else if(chosen.length<15)chosen.push(x)
    else{
      const m=$('.error')
      m.textContent=T('Ya elegiste 15 horarios. Quita uno para añadir otro.','You’ve selected 15 times. Remove one to add another.','已选 15 个时间。请先取消一个再添加。')
      m.hidden=false;m.scrollIntoView({block:'nearest'});break
    }
  }else chosen=[x]
  drawSlots();break
 }
 case 'release':await api('release',{id:current.id});close();break
 case 'order':renderOrder(current);break
 case 'learn':learn(k);break
 case 'copy':{
  const link=location.origin+'/?lang='+lang+'#pedido/'+current.id
  try{await navigator.clipboard.writeText(link);$('[data-act="copy"]').textContent=T('Enlace copiado','Link copied','已复制')}
  catch{$('[data-act="copy"]').outerHTML='<input readonly value="'+e(link)+'">'}break
 }
 }
}
async function run(button,task){
 if(button.disabled)return
 button.disabled=true
 if($('.error'))$('.error').hidden=true
 try{await task()}
 catch(error){if(dialog.open&&$('.error')){const m=$('.error');m.hidden=false;m.textContent=errText(error);m.scrollIntoView({block:'nearest'})}else toast(errText(error))}
 finally{button.disabled=false}
}
document.addEventListener('click',ev=>{
 const b=ev.target.closest('[data-act]')
 if(!ev.target.closest('.language')&&$('#langs')){$('#langs').hidden=true;$('.lang').setAttribute('aria-expanded','false')}
 if(!ev.target.closest('.hamb')&&$('#nav')){$('#nav').classList.remove('open');$('.hamb').setAttribute('aria-expanded','false')}
 if(b)void run(b,()=>act(b.dataset.act))
 if(ev.target===dialog){const r=dialog.getBoundingClientRect();if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)close()}
})
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!dialog.open){$('#nav')?.classList.remove('open');if($('#langs'))$('#langs').hidden=true}})
document.addEventListener('change',ev=>{
 if(ev.target.name==='day'){day=ev.target.value;drawSlots()}
 if(ev.target.name==='subject'&&isClass()){
  draft.subject=ev.target.value
  draft.level=draft.subject==='es'?'A0':suggestion?.level||1
  delete draft.answers
  $('#studyOptions').innerHTML=studyOptions()
 }
})
document.addEventListener('submit',ev=>{
 ev.preventDefault()
 const f=ev.target
 void run(f.querySelector('button[type=submit]'),async()=>{
  if(f.id==='screen'){
   readScreen()
   if(draft.type==='shop')await submitDraft()
   else if(draft.type==='site')await checkDates()
   else await schedule()
  }else if(f.id==='pay'){
   const o=await api('pay',{id:current.id,accept:true})
   if(o.url)location.assign(o.url)
   else renderOrder(o)
  }
 })
})
window.addEventListener('hashchange',route)
init()
