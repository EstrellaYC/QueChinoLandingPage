import {createTeacherPanel} from './teacher-panel.js?v=clases3'
import {feedbackPanel,feedbackInvite} from './feedback-admin.js?v=2'
const app = document.querySelector('#app'), sheet = document.querySelector('#sheet'), notice = document.querySelector('#notice')
const nav = {inicio:'Inicio',pedidos:'Pedidos',alumnos:'Alumnos',grupos:'Grupos',agenda:'Agenda',ajustes:'Ajustes'}
const names = {one:'Clase individual',advice:'Asesoría',group:'Clase grupal',online:'Interpretación en línea',site:'Interpretación presencial',shop:'Cursos',fair:'Feria de Cantón',trip:'Mi primer viaje a China'}
const statuses = {waiting:'En espera',review:'Por cotizar',quoted:'Cotizado',hold:'Apartado',checkout:'En caja',processing:'En proceso',paid:'Pagado',expired:'Vencido',closed:'Cerrado',cancelled:'Cancelado',invited:'Con invitación',confirmed:'Confirmado',failed:'Fallido'}
const langs = {es:'Español',en:'Inglés',zh:'Mandarín'}
statuses.refund_pending='Reembolso pendiente'
statuses.refunded='Reembolsado'
statuses.rejoin_requested='Reingreso solicitado'
statuses.declined='Rechazado'
const labels = {inicio:'M3 11L12 3L21 11V21H15V14H9V21H3Z',pedidos:'M4 6h16l1 15H3L4 6ZM8 9V6a4 4 0 0 1 8 0v3',grupos:'M15 21v-2a6 6 0 0 0-12 0v2M9 3a4 4 0 1 0 0 8a4 4 0 0 0 0-8ZM16 4a3 3 0 0 1 0 6M17 14q4 1 4 7',agenda:'M3 5h18v16H3zM3 10h18M7 3v4M17 3v4M7 14h2M13 14h2M7 17h2',ajustes:'M3 7h3m4 0h11M3 17h11m4 0h3M8 5a2 2 0 1 0 0 4a2 2 0 1 0 0-4M16 15a2 2 0 1 0 0 4a2 2 0 1 0 0-4',exit:'M10 4H4v16h6M9 12h12M16 7l5 5-5 5',open:'M5 19L19 5M6 5h13v13',next:'M9 5l7 7-7 7',refresh:'M20 11a8 8 0 1 0-2 7M15 11h6V5',close:'M5 5l14 14M19 5L5 19',copy:'M9 9h12v12H9zM5 16H3V3h13v2'}
labels.warning='M12 3 2 21h20L12 3ZM12 9v5M12 17v.5'
labels.alumnos='M2 8 12 3l10 5-10 5L2 8Zm4 2v6q6 5 12 0v-6m4-2v8'
const errors = {busy:'El horario ya no está libre. Actualiza la agenda.',invalid:'Revisa los datos e inténtalo de nuevo.',missing:'Este registro ya no está disponible.',calendar:'Google Calendar no responde. No se pudo comprobar la disponibilidad.',closed:'Los cobros todavía no están abiertos.',duplicate:'Ya existe una solicitud de esta persona.',network:'Sin conexión. Vuelve a intentar en unos segundos.',rate:'Demasiados intentos. Espera unos minutos.',auth:'Revisa la contraseña e intenta de nuevo.',conflict:'El pedido cambió. Actualiza el panel.'}
const hour = 3600000
let db, demo = false, times = [], slotError = '', page = 'inicio', filters = {}, groupFilters = {}, agendaFilters = {}, toastTimer, saving = false
// Only text nodes carry user data. Links that can come from a provider are restricted to HTTPS.
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag)
  for (const [k,v] of Object.entries(attrs)) {
    if (v == null || v === false) continue
    if (k.startsWith('on')) node.addEventListener(k.slice(2), v)
    else node.setAttribute(k, v === true ? '' : String(v))
  }
  node.append(...children.flat(Infinity).filter(x => x != null && x !== false))
  return node
}
function icon(key) {
  const ns = 'http://www.w3.org/2000/svg', svg = document.createElementNS(ns,'svg'), path = document.createElementNS(ns,'path')
  svg.setAttribute('viewBox','0 0 24 24')
  svg.setAttribute('aria-hidden','true')
  path.setAttribute('d',labels[key]); svg.append(path)
  return svg
}
const box = (css,...c) => el('div',{class:css},...c)
const txt = (text,css='note') => el('p',{class:css},text)
const chip = (text,css='') => el('span',{class:'chip '+css},text)
const btn = (text,fn,css='button',sym) => el('button',{type:'button',class:css,onclick:fn},sym&&icon(sym),text)
const blank = text => box('empty',text)
const field = (title,node,css='') => el('label',{class:'field '+css},el('span',{},title),node)
const input = (name,value='',attrs={}) => el('input',{name,value,...attrs})
const heading = (title,action) => box('between',el('h2',{},title),action)
const link = (url,label) => el('a',{href:url,target:'_blank',rel:'noopener noreferrer',class:'button light'},label,icon('open'))
function pick(name,values,current,attr={}) {
  return el('select',{name,...attr},Object.entries(values).map(([key,v]) => el('option',{value:key,selected:String(current??'')===key},v)))
}
const currency=()=>db.settings.currency.toUpperCase()
const privateMinutes=()=>db.tariffs?.mx?.lessonMinutes??60
const money = (amount,code=currency()) => new Intl.NumberFormat('es-MX',{style:'currency',currency:code,currencyDisplay:'narrowSymbol',minimumFractionDigits:amount%100?2:0}).format(amount/100)
const currencies=['MXN','USD']
const moneyCode=x=>(x?.currency||({mx:'MXN',intl:'USD'})[x?.market]||currency()).toUpperCase()
const labelMoney=(amount,code)=>money(amount,code)+' '+code
const splitMoney=(rows,amount,includeZero=false)=>currencies.map(code=>{
  const selected=rows.filter(x=>moneyCode(x)===code)
  return includeZero||selected.length?labelMoney(selected.reduce((sum,item)=>sum+amount(item),0),code):''
}).filter(Boolean).join(' · ')
const credits=n=>n+(n===1?' clase':' clases')
const packRecords=students=>students.flatMap(s=>s.purchases.filter(p=>p.status==='paid'))
const date = (val,opts,zone=db.settings.zone) => new Date(val).toLocaleString('es-MX',{timeZone:zone,...opts})
const when = (val,zone) => date(val,{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'},zone)
const day = val => date(val,{weekday:'long',day:'numeric',month:'long'})
const hh = val => date(val,{hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
const subjects = {zh:langs.zh, es:langs.es}
const levels = {
  zh:Object.fromEntries(Array.from({length:7},(_,i)=>[String(i+1),i===6?'HSK 7–9':'HSK '+(i+1)])),
  es:{A0:'A0 · Desde cero', A1:'A1', A2:'A2', B1:'B1', B2:'B2', C1:'C1', C2:'C2'}
}
// Legacy orders and groups have no subject. Their contact language is independent.
const subject = o => o.subject ?? 'zh'
const isClass = o => o.kind==='cohort'||['one','advice','group'].includes(o.type)
const levelName = (o,n=o.level) => levels[subject(o)]?.[n] ?? String(n ?? '')
const className = o => [subjects[subject(o)],levelName(o)].filter(Boolean).join(' · ')
const sameClass = (a,b) => subject(a)===subject(b)&&String(a.level)===String(b.level)
function acceptsClass(o,criteria) {
  if(!criteria.subject&&!criteria.level)return true
  return isClass(o)&&(!criteria.subject||criteria.subject===subject(o))&&(!criteria.level||criteria.level===String(o.level))
}
function classFilters(selected,onChange) {
  const course=pick('subject',{'':'Todos',...subjects},selected.subject)
  const lev=pick('level',{},'')
  function refresh(value) {
    lev.replaceChildren(el('option',{value:''},'Todos'))
    for(const [id,label] of Object.entries(subjects)) {
      if(course.value&&course.value!==id)continue
      const choices=Object.entries(levels[id]).map(([key,text])=>el('option',{value:key},text))
      lev.append(el('optgroup',{label},choices))
    }
    lev.value=value||''
    if(lev.selectedIndex<0)lev.value=''
  }
  refresh(selected.level)
  const values=()=>({subject:course.value,level:lev.value})
  course.onchange=()=>{refresh('');onChange(values())}
  lev.onchange=()=>onChange(values())
  return {values,fields:[field('Idioma de clase',course),field('Nivel',lev)]}
}
const state = o => ['hold','quoted','checkout'].includes(o.status)&&o.until<=Date.now() ? 'expired' : o.status
const badge = o => o.packageLesson?chip('Con saldo','paid'):chip((o.vacancy||o.rejoin)&&state(o)==='quoted'?'Pago pendiente':statuses[state(o)]||state(o),state(o))
const title = o => o.rejoin?'Reingreso al grupo':o.type==='shop' ? o.items.map(k=>names[k]).join(' + ') : names[o.type]
const details = o => o.type==='site' ? o.city+' · '+o.from+' → '+o.to :
  isClass(o) ? [className(o),o.start&&when(o.start)+(o.end?' – '+hh(o.end):'')].filter(Boolean).join(' · ') : o.start ? when(o.start) : 'Acceso digital'
const brand = () => box('brand',el('img',{src:'/sello.png',alt:''}),el('strong',{},'Baimu'),el('small',{},'Estudio'))
const waiting = () => db.orders.filter(o=>state(o)==='waiting')
const members = c => db.orders.filter(o=>o.group===c.id)
const groupTime = t => date(t,{weekday:'long',day:'numeric',month:'short'})+' · '+hh(t)
const groupTotal = c => members(c).reduce((n,p)=>n+(p.status==='paid'?p.total:0),0)
const netAmount=o=>(o.paidAt?o.total:0)-(o.refund?.amount||0)
const shortage = n => n===5?'Falta 1 alumno para llegar a 6.':'Faltan '+(6-n)+' alumnos para llegar a 6.'
const privateUrl=o=>location.origin+'/?lang='+o.lang+'#pedido/'+o.id
const vacancyStatus=c=>{
  const pending=members(c).filter(p=>p.vacancy&&state(p)==='quoted')
  if(!pending.length)return shortage(progress(c))+' Horario reservado.'
  return (pending.length===1?'1 lugar apartado':'Hay '+pending.length+' lugares apartados')+' · Horario reservado.'
}
errors.minimum='Revisa el mínimo de seis alumnos antes de confirmar el cambio.'
function toast(text) {
  clearTimeout(toastTimer)
  ;(sheet.open ? sheet : document.body).append(notice)
  notice.textContent = text
  notice.hidden = false
  toastTimer = setTimeout(()=>{notice.hidden=true},4800)
}
async function api(path,body) {
  let res, result
  try {
    res=await fetch('/api/'+path,{cache:'no-store',credentials:'same-origin',redirect:'error',...(body ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {})})
    result=await res.json()
  } catch { throw Error(errors.network) }
  if(!res.ok || result.error) {
    if(res.status===401 && path!=='login'||res.status===403&&!body&&['admin','slots'].includes(path)) login()
    throw Error(res.status===429 ? errors.rate : path==='login' ? errors.auth : res.status===401 ? 'Inicia sesión para continuar.' : errors[result.error]||'No se pudo completar la operación.')
  }
  return result
}
const pendingNotes=()=>sheet.open&&sheet.querySelector('.teach[data-dirty="true"]')
function closeSheet(){
  if(!pendingNotes()||confirm('Hay apuntes sin guardar. ¿Cerrar la clase y descartarlos?'))dismiss()
}
window.addEventListener('beforeunload',ev=>{
  if(pendingNotes()){ev.preventDefault();ev.returnValue=''}
})
function dismiss() {
  if(sheet.open) sheet.close()
  delete sheet.dataset.order
  delete sheet.dataset.cohort
  delete sheet.dataset.student
  document.body.append(notice)
  sheet.replaceChildren()
}
sheet.addEventListener('cancel',e=>{e.preventDefault();closeSheet()})
function modal(label, ...nodes) {
  dismiss()
  sheet.append(box('sheet-head',el('h2',{id:'detail-title'},label),el('button',{class:'round',type:'button','aria-label':'Cerrar',onclick:closeSheet},icon('close'))),box('sheet-body',...nodes))
  sheet.showModal()
  sheet.scrollTop=0
}
function login(){
  db=null;times=[]
  clearTimeout(expiryTimer)
  dismiss()
  app.replaceChildren(box('loading access',txt('Entra con tu cuenta docente para ver el panel.'),el('a',{class:'button yellow',href:'/alumno.html?admin=1',target:'_top'},'Iniciar sesión')))
}
let expiryTimer
function watchInvitations(){
  clearTimeout(expiryTimer)
  if(!db||!demo||page==='ajustes')return
  const next=db.orders.filter(o=>(o.vacancy||o.rejoin)&&o.status==='quoted').sort((a,b)=>a.until-b.until)[0]
  if(!next)return
  expiryTimer=setTimeout(async()=>{
    if(!db||!demo||page==='ajustes')return
    if(saving){expiryTimer=setTimeout(watchInvitations,500);return}
    try{
      await load()
      const expired=db.orders.find(o=>o.id===next.id&&o.status==='expired')
      if(!expired)return
      if(sheet.open&&sheet.dataset.order===expired.id)detail(expired)
      else if(sheet.open&&sheet.dataset.cohort===(next.group||next.rejoin?.group))cohort(db.cohorts.find(c=>c.id===sheet.dataset.cohort))
      if(expired.rejoin)return toast('Venció la invitación de reingreso de '+expired.name+'. El grupo sigue igual.')
      const match=db.suggestions.find(s=>s.group===next.group)
      toast('Se liberó el lugar de '+expired.name+'.'+(match?' Hay un candidato en espera.':''))
    }catch{
      if(db)expiryTimer=setTimeout(watchInvitations,10000)
    }
  },Math.max(150,next.until-Date.now()+100))
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)watchInvitations()})
async function load() {
  const current = await api('admin')
  db = current; demo=db.demo; times=[]; slotError=''
  try { times=(await api('slots')).slots } catch(err) {slotError=err.message}
  if(db===current){
    render()
    if(sheet.open&&sheet.dataset.student){
      const fresh=(db.students||[]).find(s=>s.id===sheet.dataset.student)
      if(fresh)studentDetail(fresh)
      else dismiss()
    }
  }
}
async function refresh() {
  if(page==='ajustes' && !confirm('¿Recargar los ajustes? Se perderán los cambios sin guardar.'))return
  try{await load();toast('Datos actualizados.')}catch(err){toast(err.message)}
}
// A demo application or payment in another tab updates the open overview.
const studio='BroadcastChannel' in window?new BroadcastChannel('baimu-studio'):null
studio?.addEventListener('message',async e=>{
  if(!demo||!db||saving||e.data!=='refresh'||page==='ajustes')return
  const oldSuggestions=db.suggestions||[]
  const pending=db.orders.filter(o=>(o.vacancy||o.rejoin)&&state(o)==='quoted')
  try{
    await load()
    const paid=db.orders.find(o=>o.status==='paid'&&pending.some(p=>p.id===o.id))
    const currentOrder=sheet.open&&db.orders.find(o=>o.id===sheet.dataset.order)
    const currentGroup=sheet.open&&db.cohorts.find(c=>c.id===sheet.dataset.cohort)
    if(currentGroup)cohort(currentGroup)
    else if(currentOrder&&(currentOrder.cancellation||currentOrder.rejoin||currentOrder.id===paid?.id))detail(currentOrder)
    if(paid){
      toast(paid.name+' pagó. Se actualizó el grupo de '+groupTime(paid.start)+'.')
    }else if(db.suggestions.some(s=>!oldSuggestions.some(x=>x.id===s.id&&x.group===s.group))){
      toast('Hay una nueva coincidencia para una vacante.')
    }
  }catch{toast('Actualiza el panel para consultar los cambios.')}
})
async function act(data,message,onSaved) {
  if(saving)return
  if(db.commercial&&!['pauseStudent','settings','assignMeeting','resolvePayment','syncGoogle','setSlotBlock'].includes(data.action))return toast('Esta opción solo está disponible en la simulación.')
  saving=true
  const submit=document.activeElement
  if(submit instanceof HTMLButtonElement)submit.disabled=true
  try{
    await api('admin',data)
    if(demo)studio?.postMessage('refresh')
    dismiss()
    try{await load();onSaved?.();toast(message)}
    catch{toast('Se guardó el cambio. Actualiza para ver los datos.')}
  }catch(err){toast(err.message)}
  finally{saving=false;if(submit instanceof HTMLButtonElement)submit.disabled=false}
}
const linkedPage=()=>['#agenda','#grupos','#alumnos','#ajustes','#pedidos'].includes(location.hash)?location.hash.slice(1):'inicio'
window.addEventListener('hashchange',()=>{if(db)go(linkedPage())})
function go(key,search={}) {
  if(page==='ajustes'&&document.querySelector('#settings')?.dataset.edited&&!confirm('¿Salir sin guardar los cambios?'))return
  page=key; filters=search
  history.replaceState(null,'',location.pathname+location.search+(['agenda','grupos','alumnos','ajustes','pedidos'].includes(key)?'#'+key:''))
  render(); window.scrollTo(0,0)
}
function render() {
  watchInvitations()
  if(db.commercial&&page==='grupos')page='alumnos'
  document.body.classList.toggle('commercial',!!db.commercial)
  const logout=btn('Salir',async()=>{try{await api('account',{action:'signout'});location.replace('/?lang=es')}catch{alert('No se pudo cerrar la sesión. Vuelve a intentarlo.')}},'rail-btn','exit')
  const bar=el('header',{class:'rail'},brand(),el('nav',{'aria-label':'Secciones'},Object.entries(nav).filter(([key])=>!db.commercial||key!=='grupos').map(([key,label])=>{
    const node=btn(label,()=>go(key),'rail-btn',''+key)
    if(key===page)node.setAttribute('aria-current','page')
    return node
  })),box('links',el('a',{href:'/',class:'rail-btn',target:'_blank',rel:'noopener'},icon('open'),'Ver sitio'),logout))
  const titles={...nav,inicio:'Hola, Baimu'}
  const panel=el('main',{},box('between top',box('top-title',chip(demo?'Beta privada':db.beta?'Beta privada':db.ready?'Ventas abiertas':'Ventas cerradas',demo||db.beta?'quoted':db.ready?'paid':''),el('span',{},db.settings.zone)),btn('Actualizar',refresh,'plain','refresh')),
    el('h1',{},titles[page]),({inicio:home,pedidos:orders,alumnos:students,grupos:groups,agenda:agenda,ajustes:settings})[page]())
  document.title=nav[page]+' · Baimu'
  app.replaceChildren(box('layout',bar,panel))
}
function row(o) {
  return el('button',{type:'button',class:'order',onclick:()=>detail(o)},
    box('person',el('strong',{},o.name),el('small',{},title(o)+' · '+details(o))),
    box('cost',o.issue?chip('Revisar','review'):badge(o),o.status==='declined'?el('small',{},'Sin cobro'):o.total?el('strong',{},labelMoney(o.total,moneyCode(o))):null),icon('next'))
}
function alertLine(text,action) {
  return box('alert',el('span',{},text),action)
}
function paymentAlerts(){
  const alerts=db.paymentReviews
  if(!Array.isArray(alerts)||!alerts.length)return null
  const reasons={
    reference:['Pago sin identificar','Busca el pedido en Stripe antes de asignar las clases. El pago quedó sin acreditar.'],
    amount:['Importe o moneda diferente','Compara el pago con la tarifa del paquete. No se añadieron clases.'],
    duplicate:['Posible cobro duplicado','Comprueba si hubo dos cargos y si corresponde devolver uno. El saldo se acreditó una sola vez.'],
    late:['Pago tardío acreditado','Las clases ya están en el saldo. Comprueba que el alumno no haya comprado otro paquete por error.'],
    late_uncredited:['Pago fuera de plazo','El pedido venció antes de confirmar el pago. No se añadieron clases. Comprueba el cargo y el reembolso en Stripe.'],
    refunded:['Reembolso en Stripe','Revisa el saldo y las reservas. Si hace falta, pausa la cuenta mientras ajustas las clases.'],
    dispute:['Pago en disputa','Consulta el plazo de respuesta en Stripe. Revisa el saldo y pausa la cuenta si corresponde.'],
    mismatch:['El pago y el pedido no coinciden','Verifica la sesión y el pedido en Stripe. No se añadieron clases.']
  }
  const studentsById=new Map((db.students||[]).map(s=>[s.id,s]))
  return el('section',{class:'panel','aria-label':'Pagos por revisar'},
    heading('Pagos por revisar',chip(alerts.length===1?'1 aviso':alerts.length+' avisos','review')),
    alerts.map(a=>{
      const [title,help]=Object.hasOwn(reasons,a.reason)?reasons[a.reason]:['Revisar pago','Comprueba el movimiento en Stripe.']
      const student=studentsById.get(a.studentId)
      const code=String(a.currency||'').toUpperCase()
      const amount=Number.isSafeInteger(a.amount)&&currencies.includes(code)?labelMoney(a.amount,code):'Ver importe en Stripe'
      const validPayment=['test','live'].includes(a.mode)&&typeof a.paymentIntent==='string'&&/^pi_[a-zA-Z0-9_]+$/.test(a.paymentIntent)
      const hold=a.hold===true
      const resolve=()=>{
        if(hold){
          if(confirm('¿Confirmas que ya hiciste el reembolso en Stripe por '+amount+'? Se cerrará el pedido sin añadir clases al saldo. Este botón no devuelve el dinero.')){
            act({action:'resolvePayment',id:a.id,refunded:true},'Pedido cerrado sin acreditar clases.')
          }
          return
        }
        if(confirm('¿Marcar como revisado? Solo se archivará este aviso. No se modificará el saldo ni se hará un reembolso.')){
          act({action:'resolvePayment',id:a.id},'Aviso archivado.')
        }
      }
      return el('article',{class:'lesson-record'},
        box('between',el('h3',{},title),el('strong',{},amount)),
        box('pills',a.mode==='test'&&chip('Prueba','quoted'),el('small',{},[student?.name||'Alumno sin identificar',when(a.created)].join(' · '))),
        txt(help),
        hold&&txt('El pedido está bloqueado. Devuelve el pago manualmente en Stripe antes de cerrar este aviso.'),
        box('pills',
          validPayment&&link('https://dashboard.stripe.com/'+(a.mode==='test'?'test/':'')+'payments/'+a.paymentIntent,'Ver pago en Stripe'),
          student&&btn('Ver alumno',()=>studentDetail(student),'button light','alumnos'),
          btn(hold?'Cerrar tras devolver en Stripe':'Marcar como revisado',resolve)))
    }))
}
let inboxView='new',inboxPage=0,inboxTask=0
function inquiries(){
  const label={group:'Grupo',course:'Curso',interpretation:'Interpretación',mentoring:'Mentoría'}
  const area=box('panel stack'),list=box('list'),main=heading('Solicitudes de la web')
  const show=async(state=inboxView,index=inboxPage)=>{
    const version=++inboxTask
    inboxView=state;inboxPage=index
    main.replaceChildren(el('h2',{},'Solicitudes de la web'),box('pills',
      ...[['new','Pendientes'],['done','Atendidas']].map(([value,text])=>btn(text,()=>show(value,0),'button tiny '+(state===value?'yellow':'light')))))
    list.replaceChildren(txt('Consultando solicitudes…'))
    try{
      const result=await api('requests?state='+state+'&page='+index)
      if(version!==inboxTask)return
      if(index&&!result.requests.length)return show(state,index-1)
      const items=result.requests.map(item=>el('button',{class:'order',type:'button',onclick:()=>openRequest(item)},
         box('person',el('strong',{},item.name),el('small',{},label[item.service]+' · '+when(item.created))),
         box('cost',chip(langs[item.lang]),icon('open'))))
      list.replaceChildren(...items,!items.length?blank(state==='new'?'No hay solicitudes pendientes.':'Todavía no has marcado solicitudes como atendidas.'):box('between',
        index>0&&btn('Anterior',()=>show(state,index-1),'plain'),result.more&&btn('Siguiente',()=>show(state,index+1),'plain')))
    }catch(error){
      if(version===inboxTask)list.replaceChildren(alertLine('No se pudieron cargar las solicitudes.',btn('Reintentar',()=>show(),'plain')))
    }
  }
  function openRequest(item){
    const done=item.state==='done'
    const update=btn(done?'Volver a pendientes':'Marcar como atendida',async()=>{
      update.disabled=true
      try{
        await api('requests',{action:'setState',id:item.id,state:done?'new':'done'})
        dismiss();await show()
      }catch(error){toast(error.message);update.disabled=false}
    },'button yellow')
    const subject=encodeURIComponent('Báimù · '+label[item.service]+' · '+item.reference)
    modal(label[item.service]+' · '+item.name,txt(when(item.created)+' · '+langs[item.lang]+' · '+item.reference),
      el('strong',{style:'overflow-wrap:anywhere'},item.email),el('p',{style:'white-space:pre-wrap;overflow-wrap:anywhere'},item.details),
      txt('Solicitud sin cobro ni reserva. Confirma el alcance y la disponibilidad antes de ofrecer una fecha.'),
      box('pills',el('a',{class:'button light',href:'mailto:'+encodeURIComponent(item.email).replace('%40','@')+'?subject='+subject},'Responder por correo'),update))
  }
  area.append(main,list)
  show()
  return area
}
function home(){
  const now=Date.now(), paid=db.orders.filter(o=>o.paidAt)
  const month=val=>date(val,{year:'numeric',month:'long'}), thisMonth=paid.filter(o=>month(o.paidAt||o.created)===month(now))
  const packs=packRecords(db.students||[]).filter(p=>month(p.paidAt||p.created)===month(now))
  const sales=[...thisMonth.filter(o=>!o.packageLesson),...packs.map(p=>({...p,paidAt:p.paidAt||p.created}))]
  const fromPacks=splitMoney(packs,p=>p.total)
  const review=db.orders.filter(o=>state(o)==='review')
  const tasks=db.orders.filter(o=>o.issue||['review','waiting','rejoin_requested'].includes(state(o))||
    db.commercial&&o.packageLesson&&o.status==='paid'&&(!o.meet||o.googlePending||o.googleIssue)&&Date.parse(o.end)>now)
  const upcoming=sessions().filter(x=>x.status==='paid'||x.kind==='cohort')
  const stat=(name,value,action,style='')=>el('button',{type:'button',class:'stat '+style,onclick:action},el('span',{},name,icon('open')),el('b',{},value))
  return box('stack',
    demo&&txt('Modo de prueba. Los importes son simulados y no se envían invitaciones.'),
    db.beta&&!db.commercial&&txt(db.ready?'Pagos de prueba. Solo los correos autorizados reciben avisos e invitaciones.':'Pruebas en pausa. Revisa las integraciones, los destinatarios, el contacto y las condiciones antes de habilitar reservas.'),
    db.commercial&&txt(db.beta?'Beta privada · Pagos de prueba.':'Clases individuales · '+privateMinutes()+' minutos por sesión. Revisa los enlaces y la disponibilidad en Agenda.'),
    !demo&&!db.beta&&!db.ready&&alertLine(db.commercial?(db.google?.configured&&!db.google.connected?'Vuelve a conectar Google para reactivar la agenda y las compras.':db.services.stripe?'Las ventas están en pausa. Revisa los horarios y las condiciones antes de abrirlas.':'Las ventas están cerradas hasta completar la conexión con Stripe.'):'Completa los datos públicos y las integraciones para abrir ventas.',btn('Revisar ajustes',()=>go('ajustes'),'plain')),
    db.pendingMail>0&&alertLine('Correos pendientes de envío · '+db.pendingMail),
    slotError&&alertLine(slotError),
    db.cohorts.filter(c=>c.issue).map(c=>alertLine(className(c)+' · Revisa la invitación de grupo.',btn('Abrir',()=>cohort(c),'plain'))),
    paymentAlerts(),
    box('stats',stat((db.commercial?'Cobros acreditados':'Ventas netas')+' · '+month(now),box('sales-split',currencies.map(code=>el('span',{},labelMoney(sales.filter(o=>moneyCode(o)===code).reduce((sum,o)=>sum+netAmount(o),0),code)))),()=>go(db.commercial?'alumnos':'pedidos'),'gold'),
      db.commercial?stat('Alumnos',db.students.length,()=>go('alumnos')):stat('Por cotizar',review.length,()=>go('pedidos',{status:'review'})),
      db.commercial?stat('Próximas clases',upcoming.length,()=>go('agenda'),'mint'):stat('En espera',waiting().length,()=>go('grupos'),'mint')),
    !!fromPacks&&box('between',txt('Pagos de paquetes incluidos · '+fromPacks),btn('Ver alumnos',()=>go('alumnos'),'plain','alumnos')),
    db.orders.filter(o=>o.status==='refund_pending').map(o=>alertLine(o.name+' · Reembolso pendiente de '+money(o.total)+' '+currency(),btn('Gestionar',()=>detail(o),'plain'))),
    db.commercial&&inquiries(),
    db.commercial&&box('between',txt('Biblioteca docente · Libros, cuadernos y ejercicios'),link('/biblioteca.html?lang=es','Abrir biblioteca')),
    rejoinCards(),vacancyCards(),
    box('columns',box('panel',heading('Por atender',btn('Ver pedidos',()=>go('pedidos'),'plain')),tasks.slice(0,6).map(row),!tasks.length&&blank('Estás al día. Aquí verás proyectos por cotizar y solicitudes de grupo.')),
      box('panel',heading('Próximas citas',btn('Agenda',()=>go('agenda'),'plain')),upcoming.slice(0,5).map(sessionRow),!upcoming.length&&blank('Aún no tienes sesiones confirmadas.'))),
    integrations())
}
function googleStatus(){
  const g=db.google
  if(!g.connected&&g.configured)return chip('Agenda en pausa','review')
  if(g.issue)return chip('Revisar conexión','review')
  if(g.connected)return chip('Conectado','paid')
  if(!g.available)return chip('Configuración pendiente','quoted')
  return chip('Sin conectar')
}
function googleSettings(){
  const g=db.google
  const file=el('input',{type:'file',accept:'.json,application/json',autocomplete:'off','aria-label':'JSON del cliente OAuth web'})
  const message=el('p',{class:'note',role:'status',hidden:true})
  const panel=el('section',{class:'panel stack google-panel','aria-label':'Google Calendar y Meet'})
  function inform(text){
    message.hidden=false
    message.textContent=text
  }
  async function copyUri(){
    try{await navigator.clipboard.writeText(g.redirectUri);toast('URL de redireccionamiento copiada.')}
    catch{prompt('Copia esta URL de redireccionamiento',g.redirectUri)}
  }
  async function manage(action,useFile=false){
    if(saving)return
    if(document.querySelector('#settings')?.dataset.edited&&!confirm('Tienes ajustes sin guardar. ¿Continuar y descartarlos?'))return
    if(action==='disconnect'&&!confirm('¿Desconectar Google Calendar y Meet? La agenda quedará en pausa hasta que vuelvas a conectar Google.'))return
    const controls=panel.querySelectorAll('button,input')
    saving=true
    controls.forEach(c=>c.disabled=true)
    panel.setAttribute('aria-busy','true')
    try{
      const body={}
      if(useFile){
        const selected=file.files[0]
        file.value=''
        if(!selected||selected.size>1024*1024)return inform('Selecciona el archivo JSON del cliente web descargado de Google Cloud.')
        let web
        try{web=JSON.parse(await selected.text()).web}catch{}
        if(typeof web?.client_id!=='string'||!web.client_id.trim()||typeof web.client_secret!=='string'||!web.client_secret.trim()){
          return inform('El JSON no corresponde a un cliente OAuth de tipo Aplicación web. Descárgalo de nuevo en Google Cloud.')
        }
        if(!g.redirectUri||!Array.isArray(web.redirect_uris)||!web.redirect_uris.includes(g.redirectUri)){
          return inform('La URL de redireccionamiento no coincide. Copia la URL de este panel en el cliente web y descarga el JSON actualizado.')
        }
        body.clientId=web.client_id.trim()
        body.clientSecret=web.client_secret.trim()
      }
      inform(action==='start'?'Preparando autorización…':action==='check'?'Comprobando el calendario…':'Desconectando…')
      const result=await api('google/'+action,body)
      if(action==='start'){
        let target
        try{target=new URL(result.url)}catch{}
        if(!target||target.origin!=='https://accounts.google.com'||target.username||target.password){
          return inform('No se pudo validar el enlace de Google. Intenta conectarte de nuevo.')
        }
        location.assign(target.href)
        return
      }
      await load()
      toast(action==='disconnect'?'Google desconectado. La agenda está en pausa.':db.google?.connected&&!db.google.issue?'Conexión con Google verificada.':'Revisa la autorización de Google.')
    }catch{
      if(action==='check'){
        try{await load()}catch{}
        inform('No se pudo comprobar el calendario. Intenta volver a conectar Google.')
        toast('No se pudo verificar el calendario. Revisa la conexión y vuelve a autorizar si hace falta.')
      }else inform(action==='start'?'No se pudo iniciar la conexión. Revisa el cliente OAuth y vuelve a intentarlo.':'No se pudo verificar la desconexión. Actualiza el panel y revisa su estado.')
    }finally{
      saving=false
      controls.forEach(c=>c.disabled=false)
      panel.removeAttribute('aria-busy')
    }
  }
  const setup=g.available&&el('details',{class:'google-setup',open:!g.configured||g.requiresClient},
    el('summary',{},g.configured?'Usar otro cliente OAuth':'Preparar la primera conexión'),
    el('ol',{},
      el('li',{},'En el proyecto de Báimù, activa ',el('a',{href:'https://console.cloud.google.com/apis/library/calendar-json.googleapis.com',target:'_blank',rel:'noopener noreferrer'},'Google Calendar API'),'.'),
      el('li',{},'Abre ',el('a',{href:'https://console.cloud.google.com/auth/overview',target:'_blank',rel:'noopener noreferrer'},'Google Auth Platform'),'. Si ves «Comenzar», configura el nombre de la app y el correo de soporte. Si está en pruebas, agrega la cuenta de tu calendario en ',el('a',{href:'https://console.cloud.google.com/auth/audience',target:'_blank',rel:'noopener noreferrer'},'Público → Usuarios de prueba'),'.'),
      el('li',{},'Crea un ',el('a',{href:'https://console.cloud.google.com/auth/clients',target:'_blank',rel:'noopener noreferrer'},'cliente OAuth'), ' de tipo ',el('strong',{},'Aplicación web'),'. Añade esta URL exacta a los URI de redireccionamiento autorizados.',
        box('google-uri',el('code',{},g.redirectUri),btn('Copiar URL',copyUri,'button light','copy'))),
      el('li',{},'Descarga el archivo JSON del cliente web. Selecciónalo aquí desde Descargas. Es privado, evita compartirlo por chat.',
        box('google-upload',file,btn('Conectar con Google',()=>manage('start',true),'button yellow','open'))),
      el('li',{},'Elige ',el('strong',{},g.preferredAccount||'el Gmail de quien imparte las clases'),'. Acepta los permisos de disponibilidad y eventos. Al volver, busca «Conectado» y toca «Verificar conexión».')),
    txt('En una app externa de Google en modo de prueba, la autorización de Calendar caduca a los siete días.'))
  panel.append(heading('Google Calendar y Meet',googleStatus()),
    txt('La agenda de clases usa el calendario principal del profesor. Entrar al panel con otra cuenta no cambia la agenda ni quién organiza los Meet.'),
    txt(!g.configured&&!g.connected?'Mientras conectas Google, entra en Agenda → Turnos por fecha y toca la hora que quieras bloquear. Para un día completo, usa «Días bloqueados» más abajo y guarda los cambios.':'Reprograma las clases desde el portal. Los compromisos nuevos no cancelan las reservas existentes.'),
    txt('Google solicita permiso para consultar tu disponibilidad y gestionar eventos en los calendarios que te pertenecen. Báimù usa el principal para sincronizar sus propias citas y crear enlaces de Meet. Tus alumnos no ven los detalles de tus eventos personales.'))
  if(!g.connected&&g.preferredAccount)panel.append(txt('Cuenta recomendada · '+g.preferredAccount))
  if(g.account||g.checkedAt)panel.append(box('pills',g.account&&el('strong',{},g.account),
    Number.isFinite(g.checkedAt)&&g.checkedAt>0&&el('small',{},'Última comprobación · '+when(g.checkedAt))))
  if(!g.connected&&g.configured)panel.append(alertLine('Las reservas y compras están en pausa hasta que vuelvas a conectar Google.'))
  else if(g.issue)panel.append(alertLine('La conexión necesita atención. Comprueba tu cuenta y vuelve a autorizar el acceso si hace falta.'))
  if(!g.available)panel.append(alertLine('Falta configurar la clave de protección en el servidor para conectar Google.'))
  else {
    if(g.configured||g.connected)panel.append(box('pills',
      g.connected&&btn('Verificar conexión',()=>manage('check'),'button light','refresh'),
      g.configured&&!g.requiresClient&&btn('Volver a conectar',()=>manage('start'),g.connected?'button light':'button yellow','open'),
      g.connected&&btn('Desconectar',()=>manage('disconnect'),'button danger')))
    panel.append(setup)
  }
  panel.append(message)
  return panel
}
function googleLesson(order){
  if(!db.commercial||!order.packageLesson||order.status!=='paid'||Date.parse(order.start)<=Date.now())return null
  const issue=order.googleIssue, pending=order.googlePending, connected=db.google?.connected
  if(!issue&&!pending&&!connected)return null
  if(connected&&!issue&&!pending&&order.googleStart===order.start){
    return box('google-sync',chip(order.manualMeet?'Calendar sincronizado · Enlace manual':'Calendar y Meet listos','paid'),
      /^https:\/\//.test(order.calendar)&&link(order.calendar,'Ver evento'))
  }
  return box('google-sync',
    issue?chip('Revisar en Google Calendar','review'):pending?chip('Sincronización pendiente','quoted'):null,
    connected&&btn(issue||pending?'Reintentar sincronización':'Sincronizar con Google',
      ()=>act({action:'syncGoogle',id:order.id},'Revisa el estado de la clase en Agenda.'),'button light','refresh'))
}
function integrations(){
  if(db.commercial)return box('panel',heading('Conexiones'),box('pills',
    db.google?.configured||db.google?.connected?chip('Google Calendar · '+(db.services.calendar?'Activo':'Revisar'),db.services.calendar?'paid':'review'):chip('Agenda interna · Activa','paid'),chip('Stripe · '+(db.stripeAccount?db.stripeAccount+' · ':'')+(db.services.stripe?'Configurado':'Pendiente'),db.services.stripe?'paid':'quoted'),
    chip('Códigos por correo · '+(db.services.email?'Configurados':'Pendientes'),db.services.email?'paid':'quoted'),
    chip('Acceso de administrador','paid')),
    !db.settings.approved&&page!=='ajustes'&&txt('Revisa el correo de contacto, la disponibilidad y las condiciones en los tres idiomas.'),
    db.stripeStatus&&box('pills',
      chip(db.stripeStatus.webhook?'Firma configurada':'Firma de pagos pendiente',db.stripeStatus.webhook?'paid':'quoted'),
      chip(db.stripeStatus.checkout?'Pago configurado':'Método de cobro pendiente',db.stripeStatus.checkout?'paid':'quoted'),
      chip(({none:'Sin cálculo automático',inclusive:'IVA incluido',exclusive:'IVA adicional'})[db.stripeStatus.tax]||'IVA por confirmar',db.stripeStatus.tax?'paid':'quoted')),
    !db.services.stripe&&txt('Para habilitar la venta de paquetes faltan los enlaces de pago o la confirmación de Stripe.'),
    !db.ready&&page!=='ajustes'&&btn('Revisar ajustes',()=>go('ajustes'),'button light','ajustes'),
    txt(db.google?.connected?'Las horas ocupadas del calendario principal se descuentan de la agenda. Si agregas un enlace manual de Meet o Zoom, tendrá prioridad en el portal.':db.google?.configured?'La agenda está en pausa hasta que vuelvas a conectar Google.':'La agenda interna determina la disponibilidad. Agrega un enlace de Meet o Zoom a cada reserva para que el alumno lo vea en su portal.'))
  return box('panel',heading('Conexiones'),box('pills',Object.entries({calendar:'Google Calendar',stripe:'Stripe',email:'Resend'}).map(([key,label])=>chip(label+' · '+(db.services[key]?'Configurado':'Pendiente'),db.services[key]?'paid':''))),
    txt(demo?'Las integraciones están desactivadas en la demostración.':'El estado muestra si hay credenciales. Valida el funcionamiento con una compra de prueba.'))
}
function orders(){
  const list=box('list')
  const search=input('q',filters.q||'',{type:'search',placeholder:'Nombre o correo'})
  const status=pick('status',{'':'Todos los estados',...statuses},filters.status)
  const type=pick('type',{'':'Todos los servicios',...Object.fromEntries(Object.entries(names).slice(0,6))},filters.type)
  const contact=pick('lang',{'':'Todos',...langs},filters.lang)
  const classes=classFilters(filters,()=>update())
  const update=()=>{
    filters={q:search.value,status:status.value,type:type.value,lang:contact.value,...classes.values()}
    const term=filters.q.trim().toLowerCase()
    const matches=db.orders.filter(o=>
      [o.name,o.email,title(o),o.company,isClass(o)?className(o):''].join(' ').toLowerCase().includes(term)&&
      (!filters.status||state(o)===filters.status)&&(!filters.type||o.type===filters.type)&&
      (!filters.lang||o.lang===filters.lang)&&acceptsClass(o,filters))
    const billable=matches.filter(o=>!o.packageLesson)
    const net=splitMoney(billable,netAmount)
    const returned=splitMoney(billable.filter(o=>o.refund?.amount),o=>o.refund.amount)
    const pending=splitMoney(billable.filter(o=>o.status==='refund_pending'),o=>o.total)
    list.replaceChildren(box('summary',matches.length===1?'1 resultado':matches.length+' resultados',
      !!returned&&txt('Cobros '+splitMoney(billable.filter(o=>o.paidAt),o=>o.total)+' · Reembolsos '+returned),
      !!pending&&chip(pending+' por reembolsar','quoted'),
      el('strong',{},net?net+' netos':matches.length?'Con saldo':'')), ...matches.map(row))
    if(!matches.length)list.append(blank('No hay pedidos para esta selección.'))
  }
  for(const node of [search,status,type,contact])node.addEventListener('input',update)
  update()
  return box('panel',!!db.students?.length&&box('between student-note',txt('Los pagos de paquetes se consultan en Alumnos. Las reservas con saldo ya están cubiertas.'),btn('Ver alumnos',()=>go('alumnos'),'plain','alumnos')),
    box('filters order-filters',field('Buscar',search),field('Estado',status),field('Servicio',type),
    field('Idioma de contacto',contact),classes.fields),list)
}

const upcomingLessons=student=>student.lessons.filter(l=>Date.parse(l.end)>Date.now()).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start))
const studentStatus=student=>student.paused?chip('En pausa','review'):student.balance?chip('Activo','paid'):chip('Sin saldo')
function students(){
  const entries=(db.students||[]).map(student=>({student,next:upcomingLessons(student)[0]}))
  entries.sort((a,b)=>(a.next?Date.parse(a.next.start):Infinity)-(b.next?Date.parse(b.next.start):Infinity)||
    a.student.name.localeCompare(b.student.name,'es'))
  const search=input('studentSearch',filters.q||'',{type:'search',placeholder:'Nombre o correo'})
  const course=pick('subject',{'':'Todos',...subjects},filters.subject)
  const status=pick('balance',{'':'Todas',active:'Activas',paused:'En pausa',empty:'Sin saldo'},filters.balance)
  const list=box('list')
  function update(){
    filters={q:search.value,subject:course.value,balance:status.value}
    const query=filters.q.trim().toLowerCase()
    const matches=entries.filter(({student:s})=>
      (!query||[s.name,s.email].join(' ').toLowerCase().includes(query))&&
      (!filters.subject||filters.subject===s.subject)&&
      (!filters.balance||filters.balance===(s.paused?'paused':s.balance?'active':'empty')))
    const people=matches.map(r=>r.student),packs=packRecords(people)
    list.replaceChildren(box('market-summaries',currencies.map(code=>{
      const accounts=people.filter(s=>moneyCode(s)===code)
      const balance=accounts.reduce((sum,s)=>sum+s.balance,0)
      const total=packs.filter(p=>moneyCode(p)===code).reduce((sum,p)=>sum+p.total,0)
      return box('market-summary',el('strong',{},labelMoney(total,code)+' en paquetes pagados'),
        txt(accounts.length+(accounts.length===1?' alumno':' alumnos')+' · '+credits(balance)+' de saldo'))
    })),
      ...matches.map(({student:s,next})=>el('button',{type:'button',class:'order student-row',onclick:()=>studentDetail(s)},
        box('person',el('strong',{},s.name),el('small',{},s.email)),
        box('person student-next',el('strong',{},subjects[s.subject]),el('small',{},next?'Próxima clase · '+when(next.start):'Sin clases próximas')),
        box('cost',studentStatus(s),el('strong',{},credits(s.balance)),el('small',{},moneyCode(s))),icon('next'))))
    if(!matches.length)list.append(blank(entries.length?'No hay coincidencias. Prueba con otro filtro.':'Aquí aparecerán quienes abran su portal de clases individuales.'))
  }
  for(const field of [search,course,status])field.addEventListener('input',update)
  update()
  return box('stack',box('between',txt('Clases individuales de '+privateMinutes()+' minutos · Horarios en '+db.settings.zone),link('/estudio.html?profe=1','Guía del profesor')),
    db.commercial&&!db.beta&&feedbackPanel({el,box,txt,btn,chip,when,api,orders:db.orders}),
    box('panel',box('filters order-filters student-filters',field('Buscar',search),field('Idioma',course),field('Reservas',status)),list))
}
function studentDetail(s){
  const next=upcomingLessons(s),past=s.lessons.filter(l=>Date.parse(l.end)<=Date.now()).sort((a,b)=>Date.parse(b.start)-Date.parse(a.start))
  const purchases=[...s.purchases].sort((a,b)=>b.created-a.created)
  const lessonRow=(lesson,upcoming)=>box('lesson-record',
    box('between',el('strong',{},when(lesson.start)+' – '+hh(lesson.end)),
      lesson.status==='issue'?chip('Revisar','review'):upcoming?chip('Confirmada','paid'):chip('Con saldo')),
    txt(subjects[lesson.subject]+(s.zone!==db.settings.zone?' · En su horario, '+when(lesson.start,s.zone):'')),
    lesson.goal&&txt(lesson.goal),upcoming&&meeting(lesson),
    canTeach(lesson,s)&&btn('Abrir clase y avance',()=>detail(db.orders.find(o=>o.id===lesson.id)),'button yellow','next'),
    !upcoming&&db.commercial&&!db.beta&&s.subject==='es'&&lesson.status==='confirmed'&&
      db.orders.some(o=>o.id===lesson.id&&o.packageLesson&&o.studentId===s.id&&o.status==='paid')&&
      btn('Ver seguimiento',()=>detail(db.orders.find(o=>o.id===lesson.id)),'button light','next'),
    upcoming&&db.commercial&&meetingForm(lesson))
  const change=()=>{
    const action=s.paused?'Reactivar':'Pausar'
    const text=s.paused?'Podrá volver a reservar si tiene saldo.':'Se bloquearán las nuevas reservas. Las clases ya agendadas y su saldo se conservan.'
    modal(action+' reservas',el('h3',{},s.name),txt(s.email),txt(text),
      box('between',btn('Volver',()=>studentDetail(s),'button light'),
        btn('Confirmar',()=>act({action:'pauseStudent',id:s.id,paused:!s.paused},
          s.paused?'Reservas reactivadas.':'Reservas en pausa.',()=>{
            const fresh=db.students.find(other=>other.id===s.id)
            if(fresh)studentDetail(fresh)
          }),s.paused?'button yellow':'button danger')))
  }
  modal(s.name,
    box('between',el('h3',{},subjects[s.subject]+' · '+credits(s.balance)+' de saldo · '+moneyCode(s)),studentStatus(s)),
    box('facts student-facts',fact('Correo',el('a',{href:'mailto:'+encodeURIComponent(s.email)},s.email)),
      fact('Zona del alumno',s.zone),fact('Paquetes pagados',splitMoney(packRecords([s]),p=>p.total)||'Sin pagos'),fact('Clases próximas',String(next.length))),
    btn(s.paused?'Reactivar reservas':'Pausar reservas',change,s.paused?'button yellow':'button light'),
    box('student-activity',el('h3',{},'Progreso de estudio'),
      s.study?box('lesson-record',txt(s.study.done.length+' de '+s.study.total+' clases completadas'),
        txt(s.study.score==null?'Examen sin terminar':'Examen muestra · '+s.study.score+' de '+s.study.questions+' aciertos'),
        s.study.review?.length?txt('Por repasar · '+s.study.review.map(i=>i+1).join(', ')):null,
        txt('Compartido el '+when(s.study.updated))):txt('Este alumno todavía no ha compartido su avance.'),
      link('/estudio.html?profe=1&subject='+s.subject+'&unidad='+((s.study?.review?.[0]??Array.from({length:s.study?.total||12},(_,i)=>i).find(i=>!s.study?.done?.includes(i))??0)+1),'Ver ejercicios del examen muestra')),
    box('student-activity',el('h3',{},'Próximas clases'),txt('Tu horario · '+db.settings.zone),
      next.map(l=>lessonRow(l,true)),!next.length&&blank('Sin reservas próximas.')),
    box('student-activity',el('h3',{},'Paquetes y pagos'),
      purchases.map(p=>box('lesson-record',box('between',el('strong',{},credits(p.count)+' · '+labelMoney(p.total,moneyCode(p))),
        p.status==='paid'?chip('Pagado','paid'):chip('Pendiente','quoted')),txt((p.lessonMinutes||60)+' min por clase · '+when(p.paidAt||p.created)))),
      !purchases.length&&blank('Todavía no ha solicitado un paquete.')),
    !!past.length&&box('student-activity',el('h3',{},'Clases anteriores'),past.map(l=>lessonRow(l,false))))
  sheet.dataset.student=s.id
}
function fact(key,value) {
  return value!==undefined&&value!==null&&value!=='' ? box('fact',el('small',{},key),el('div',{},value)) : null
}
function retry(rec) {
  if(db.commercial)return googleLesson(rec)
  return rec.issue&&alertLine('La sincronización falló o hay un choque de horarios. Revisa Calendar antes de reintentar.',btn('Reintentar',()=>act({action:'retry',id:rec.id},'Revisa el estado de la reunión.'),'button'))
}
function meeting(rec) {
  if(db.commercial)return box('pills',/^https:\/\//.test(rec.meet)&&link(rec.meet,'Abrir reunión'))
  return box('pills',/^https:\/\//.test(rec.meet)&&link(rec.meet,'Abrir Meet'),/^https:\/\//.test(rec.calendar)&&link(rec.calendar,'Google Calendar'))
}
function manualMeetShortcut(){
  if(!db.commercial||db.google?.configured!==false||db.google.connected)return null
  return box('manual-meet',link('https://meet.google.com/new','Crear enlace de Meet'),
    txt('Verifica la cuenta en Meet, copia el enlace y pégalo en la reserva.'))
}
function meetingForm(lesson){
  const order=db.orders.find(o=>o.id===lesson.id&&o.packageLesson&&o.status==='paid')
  if(!order||Date.parse(order.end)<=Date.now())return null
  const url=input('meetingLink',order.meet||'',{type:'url',required:true,maxlength:2000,placeholder:'https://meet.google.com/…',autocomplete:'off'})
  return el('form',{class:'subform',onsubmit:event=>{
    event.preventDefault()
    let target
    try{target=new URL(url.value.trim())}catch{}
    if(!target||target.protocol!=='https:'||target.username||target.password||target.port||target.pathname==='/'||
      !/^(meet\.google\.com|([a-z0-9-]+\.)*zoom\.(us|com))$/i.test(target.hostname)){
      url.focus()
      return toast('Pega un enlace HTTPS de Google Meet o Zoom.')
    }
    if(confirm('¿Mostrar este enlace en el portal de '+order.name+' para la clase del '+when(order.start)+'?'))
      act({action:'assignMeeting',id:order.id,meet:target.href},'Enlace de reunión guardado.')
  }},manualMeetShortcut(),field('Enlace manual de Meet o Zoom',url),db.google?.connected&&txt('El enlace que guardes aquí tendrá prioridad sobre el de Meet generado por Google.'),el('button',{class:'button yellow',type:'submit'},order.meet?'Actualizar enlace':'Guardar enlace'))
}
const dollars=(name,amount)=>input(name,amount?(amount/100).toFixed(2):'',{type:'number',inputmode:'decimal',step:'0.01',min:1,max:999999.99,required:true})
const cents=el=>Math.round(Number(el.value)*100)
function quote(o) {
  const total=dollars('total',o.total)
  const text=el('textarea',{name:'quote',minlength:10,maxlength:2600,required:true,rows:6,placeholder:'Días, sedes, jornada y horas extra. Quién reserva y paga vuelos, hotel, transportes y viáticos. Condiciones de cambio o cancelación.'},o.quote||'')
  const agreed=input('agreed','yes',{type:'checkbox',required:true})
  return el('form',{class:'subform',onsubmit:e=>{
    e.preventDefault()
    if(confirm('¿Bloquear las fechas y enviar la cotización de '+money(cents(total))+' '+currency()+'?'))
      act({action:'quote',id:o.id,total:cents(total),quote:text.value.trim()},'Cotización creada.')
  }},el('h3',{},'Cotizar proyecto'),txt('El sistema vuelve a comprobar las fechas. El enlace vence en 48 horas o una hora antes del inicio, lo que ocurra primero.'),
    field('Importe que debe pagar aquí · '+currency(),total),field('Alcance y condiciones para el cliente',text),
    el('label',{class:'check'},agreed,'Acordé honorarios, vuelos y viáticos con el cliente.'),el('button',{class:'button',type:'submit'},'Comprobar y cotizar'))
}
function adjustLevel(o) {
  const lev=pick('level',levels[subject(o)],o.level,{'aria-label':'Nivel de '+subjects[subject(o)]})
  return box('inline',lev,btn('Cambiar nivel',()=>act({action:'level',id:o.id,level:lev.value},'Nivel actualizado.')))
}
function transferOptions(o,source) {
  const current=c=>c.status==='confirmed'&&c.synced&&!c.issue&&Date.parse(c.start)>Date.now()&&progress(c)===c.ids.length
  if(!demo||!source||!sameClass(o,source)||!current(source)||o.status!=='paid'||source.ids.length<2)return null
  const choices=db.cohorts.filter(c=>current(c)&&c.id!==source.id&&sameClass(c,o)&&o.options.includes(c.start)
    &&members(c).every(p=>p.email!==o.email&&p.total===o.total&&p.status==='paid'&&!p.issue))
    .sort((a,b)=>a.start.localeCompare(b.start))
  if(!choices.length)return null
  return btn('Mover de grupo',()=>transferPreview(o,source,choices),'button yellow','grupos')
}
function transferPreview(o,source,choices){
  const select=pick('destination',Object.fromEntries(choices.map(c=>[c.id,groupTime(c.start)])),choices[0].id)
  const n=source.ids.length,ack=input('acknowledge','yes',{type:'checkbox',required:true})
  const preview=el('div',{class:'stack','aria-live':'polite'})
  const count=(label,c,delta)=>box('between shift-row',
    box('person',el('small',{},label),el('strong',{},groupTime(c.start))),
    chip(c.ids.length+' → '+(c.ids.length+delta)+' alumnos',c.ids.length+delta<6?'review':'paid'))
  const selected=()=>choices.find(c=>c.id===select.value)
  const update=()=>{
    const next=selected()
    preview.replaceChildren(box('shift-compare',count('Sale de',source,-1),count('Entra a',next,1)),
      txt('Horario de '+o.name+' en '+o.zone+' · '+when(next.start,o.zone)))
    if(next.ids.length+1<6)preview.append(alertLine('El grupo de destino sigue por debajo del mínimo. '+shortage(next.ids.length+1)))
  }
  select.onchange=update
  update()
  const submit=el('button',{type:'submit',class:'button yellow'},'Confirmar cambio',icon('next'))
  modal('Mover de grupo',box('between',el('h3',{},o.name+' · '+className(o)),chip('Pagado','paid')),
    el('form',{class:'stack',onsubmit:e=>{
      e.preventDefault()
      const to=selected()
      act({action:'transfer',id:o.id,from:source.id,to:to.id,fromCount:n,toCount:to.ids.length,acknowledge:ack.checked},
        'Cambio guardado. '+o.name+' conserva su pago.',()=>go('agenda'))
    }},
    field('Nuevo grupo · '+db.settings.zone,select),
    txt('Solo aparecen grupos confirmados del mismo idioma, nivel y tarifa que coinciden con sus horarios.'),
    preview,
    box('facts',fact('Pago que se conserva',money(o.total)+' '+currency()),fact('Cobro adicional',money(0)+' '+currency())),
    n<=6&&el('label',{class:'alert check'},ack,'Mantener reservado el horario de origen con '+(n-1)+' alumnos. '+shortage(n-1)),
    box('between',btn('Volver',()=>detail(o),'button light'),submit)))
}
function movement(o,move){
  return box('shift-log',el('strong',{},groupTime(move.fromStart)+' → '+groupTime(move.toStart)),
    el('small',{},'Pago conservado · '+money(o.total)+' '+currency()+' · '+money(0)+' adicionales'))
}
function cancelSeat(o,c){
  const reason=input('reason','Cancelación solicitada por el alumno',{required:true,maxlength:240})
  const left=progress(c)-1
  modal('Cancelar inscripción',
    box('between',el('h3',{},o.name+' · '+className(c)),chip('Pagado','paid')),
    txt(groupTime(c.start)+' · '+db.settings.zone),
    box('facts',fact('Pagos activos',progress(c)+' → '+left),fact('Por reembolsar',money(o.total)+' '+currency())),
    left<6&&alertLine(shortage(left)+' Se mantiene reservado el horario.'),
    el('form',{class:'stack',onsubmit:e=>{
      e.preventDefault()
      act({action:'cancelPaid',id:o.id,group:c.id,reason:reason.value.trim()},
        'Inscripción cancelada. Reembolso pendiente.',()=>detail(db.orders.find(p=>p.id===o.id)))
    }},field('Motivo interno',reason),txt('Al cancelar, se libera el lugar y se retira el acceso a clase. Podrás revisar el reembolso antes de confirmarlo.'),
      box('between',btn('Volver',()=>detail(o),'button light'),el('button',{class:'button danger',type:'submit'},'Cancelar y liberar lugar'))))
}
function reviewRefund(o){
  const amount=money(o.total)+' '+currency()
  modal('Revisar reembolso',box('between',el('h3',{},o.name),chip('Beta privada','quoted')),
    txt(className(o)+' · '+groupTime(o.start)),
    box('facts',fact('Pago original',amount),fact('Fecha del pago',when(o.paidAt)),
      fact('Retención',money(0)+' '+currency()),fact('Devolución total',el('strong',{},amount))),
    txt('El pedido conservará el registro del pago y la devolución. Esta simulación no mueve dinero ni envía correos.'),
    box('between',btn('Volver',()=>detail(o),'button light'),btn('Simular reembolso de '+amount,()=>
      act({action:'refund',id:o.id},'Reembolso simulado de '+amount+' registrado.',()=>detail(db.orders.find(p=>p.id===o.id))),'button yellow','next')))
}
function refundRecord(o){
  const r=o.refund
  return box('vacancy',box('between',el('h3',{},'Inscripción cancelada'),chip('Lugar liberado')),
    txt(className(o)+' · '+groupTime(o.start)),txt(o.cancellation.reason+' · '+when(o.cancellation.at)),
    box('facts',fact('Pagado',money(o.total)+' '+currency()),fact(r?'Reembolsado':'Por devolver',money(r?.amount??o.total)+' '+currency()),
      r&&fact('Fecha de devolución',when(r.at)),r&&fact('Neto del pedido',money(netAmount(o))+' '+currency())),
    r?txt('Reembolso simulado completado. El pago original se conserva en el historial.'):
      btn('Gestionar reembolso',()=>reviewRefund(o),'button yellow','next'),
    btn('Ver agenda',()=>{dismiss();go('agenda')},'button light','agenda'))
}
function canTeach(lesson,owner){
  return db.commercial&&!db.beta&&owner?.subject==='zh'&&db.orders.some(o=>o.id===lesson.id&&o.status==='paid'&&o.packageLesson&&o.subject==='zh'&&o.studentId===owner.id)
}
function detail(o) {
  const owner=o.packageLesson&&(db.students||[]).find(s=>s.lessons.some(lesson=>lesson.id===o.id))
  const teach=canTeach(o,owner)
  const url=privateUrl(o)
  const c=db.cohorts.find(c=>c.id===o.group)
  const reopen=state(o)==='expired'&&(o.group||o.type==='site')&&Date.parse(o.start)>Date.now()+2*hour
  const substitutes=c&&reopen&&sameClass(o,c) ? waiting().filter(p=>sameClass(p,c)&&p.options.includes(o.start)&&!members(c).some(x=>x.email===p.email)) : []
  const choice=pick('replacement',Object.fromEntries(substitutes.map(p=>[p.id,p.name+' · '+p.email])),null,{'aria-label':'Candidato de reemplazo'})
  const copy=btn('Copiar enlace',async()=>{
    try{await navigator.clipboard.writeText(url);toast('Enlace privado copiado.')}
    catch{prompt('Copia el enlace privado del pedido',url)}
  },'button light','copy')
  modal(o.name,box('between',el('h3',{},title(o)),badge(o)),
    teach&&meeting(o),
    db.commercial&&!db.beta&&owner&&feedbackInvite({el,box,txt,btn,toast,order:o,student:owner}),
    teach&&createTeacherPanel({el,box,txt,btn,field,pick,link,when,api,levels:levels.zh,chip,order:o,owner}),
    c&&box('between',box('person',el('small',{},'Grupo actual · '+className(c)),el('strong',{},groupTime(c.start))),transferOptions(o,c)),
    demo&&c&&state(o)==='paid'&&c.status==='confirmed'&&Date.parse(c.start)>Date.now()&&
      btn('Cancelar inscripción y revisar reembolso',()=>cancelSeat(o,c),'button danger'),
    o.cancellation&&refundRecord(o),
    rejoinLinks(o),
    state(o)==='waiting'&&vacancyCards({student:o.id}),
    o.vacancy?.expiredAt!=null&&alertLine('Invitación vencida sin pago el '+when(o.vacancy.expiredAt)+'. El lugar se liberó y el enlace de pago quedó inactivo.'),
    o.status==='paid'&&o.vacancy?.paidAt&&btn('Ver cómo se cubrió la vacante',()=>vacancyHistory(o),'button light','agenda'),
    o.transfers?.length&&box('subform',el('h3',{},'Cambios de grupo'),o.transfers.slice().reverse().map(t=>
      box('person',el('small',{},when(t.at)),movement(o,t)))),
    !o.group&&retry(o),box('facts',fact('Correo',el('a',{href:'mailto:'+encodeURIComponent(o.email)},o.email)),fact('Idioma de contacto',langs[o.lang]),fact('Pedido recibido',when(o.created)),fact('Zona del cliente',o.zone),
    isClass(o)&&fact('Idioma de clase',subjects[subject(o)]),o.level&&fact('Nivel',levelName(o)),
    isClass(o)&&o.start&&o.end&&fact('Duración',(Date.parse(o.end)-Date.parse(o.start))/60000+' min'),
    fact('Importe',o.packageLesson?'Con saldo':o.status==='declined'?'Sin cobro':o.total?labelMoney(o.total,moneyCode(o)):null),fact('Pago',o.paidAt&&!o.packageLesson?when(o.paidAt):null),
    fact('Vence',o.until&&['quoted','hold','checkout'].includes(state(o))?when(o.until):null),
    fact('Empresa',o.company),fact('Idiomas',o.pair==='es-zh'?'Español ↔ Mandarín':o.pair==='en-zh'?'Inglés ↔ Mandarín':null),
    subject(o)==='zh'&&o.score!=null&&fact('Prueba de mandarín',o.score+'/8'+(o.suggested?' · Sugerencia '+levelName(o,o.suggested):'')),
    fact('Lugar',o.city),fact('Fechas locales',o.from&&o.from+' → '+o.to+' · '+o.siteZone),
    fact('Al recibir la solicitud',o.type==='site'?(o.isFree?'Fechas libres':'Posible conflicto'):null),
    fact('Tu horario',o.start&&when(o.start)+' · '+db.settings.zone),fact('Horario del cliente',o.start&&when(o.start,o.zone)+' · '+o.zone)),
    o.goal&&fact('Necesidades y objetivos',o.goal),o.travel&&fact('Traslados y viáticos',o.travel),o.quote&&fact('Cotización y condiciones',o.quote),
    o.options&&box('subform',el('h3',{},'Opciones del alumno'),txt('En tu horario · '+db.settings.zone),box('pills',o.options.slice().sort().map(t=>chip(when(t),times.includes(t)?'paid':'')))),
    state(o)==='waiting'&&adjustLevel(o),
    state(o)==='review'&&o.type==='site'&&(Date.parse(o.start)>Date.now()+2*hour?quote(o):alertLine('Faltan menos de dos horas o el proyecto ya pasó. Solicita otras fechas.')),
    c&&btn('Ver grupo · '+className(c),()=>cohort(c),'button light','grupos'),
    !teach&&meeting(o),db.commercial&&o.packageLesson&&meetingForm(o),owner&&btn('Ver ficha del alumno',()=>{if(!pendingNotes()||confirm('¿Salir sin guardar los apuntes?'))studentDetail(owner)},'button light','alumnos'),
    !o.packageLesson&&box('subform',txt('Comparte este enlace solo con la persona titular del pedido.'),box('pills',copy,link(url,'Ver pedido'))),
    reopen&&btn('Reabrir pedido',()=>confirm('¿Reabrir la solicitud vencida?')&&act({action:'reopen',id:o.id},'Solicitud reabierta.')),
    substitutes.length>0&&box('subform',field('Candidato compatible',choice),btn('Reemplazar integrante',()=>confirm('¿Cambiar este lugar por el candidato seleccionado?')&&act({action:'replace',id:o.id,replacement:choice.value},'Integrante actualizado.'))),
    !o.group&&['review','waiting','quoted'].includes(state(o))&&btn('Cerrar solicitud',()=>confirm('¿Cerrar la solicitud de '+o.name+'? Se cancelará su enlace de cobro si existe.')&&act({action:'close',id:o.id},'Solicitud cerrada.'),'button danger'))
  sheet.dataset.order=o.id
}
function progress(c) {
  return members(c).filter(p=>state(p)==='paid').length
}
// Below the minimum, a fully paid roster can still be too small to confirm.
function paymentLabel(c,paid=progress(c)) {
  if(paid<6)return paid+(paid===1?' pagado':' pagados')+' de 6 necesarios'
  return paid+'/'+c.ids.length+' pagos'
}
function cohort(c) {
  const people=members(c)
  const allow=c.status!=='cancelled'&&people.every(o=>!['paid','checkout','processing'].includes(o.status))
  modal(className(c)+' · Grupo',el('h3',{},groupTime(c.start)+'–'+hh(c.end)),txt(db.settings.zone+' · '+paymentLabel(c)+' · '+money(groupTotal(c))+' '+currency()),retry(c),meeting(c),
    rejoinCards({},c.id),
    c.needsReview&&alertLine(vacancyStatus(c)),
    c.needsReview&&vacancyCards({group:c.id}),
    demo&&c.status==='confirmed'&&txt('Abre la ficha de un alumno para ver su pago o moverlo a otro grupo compatible.'),
    box('list',people.map(row)),progress(c)>=6&&progress(c)<people.length&&people.every(o=>!['checkout','processing'].includes(o.status))&&btn('Confirmar con quienes pagaron',()=>confirm('¿Enviar la invitación a quienes pagaron y devolver el resto a la lista de espera?')&&act({action:'finalize',id:c.id},'Grupo cerrado. Revisa las invitaciones.')),allow&&btn('Disolver grupo',()=>confirm('¿Devolver a los integrantes a la lista de espera?')&&act({action:'dissolve',id:c.id},'Grupo disuelto.'),'button danger'))
  sheet.dataset.cohort=c.id
}
function formGroup(slot) {
  const {people,start}=slot
  const checks=people.map((o,i)=>input('person',o.id,{type:'checkbox',checked:i<6}))
  const count=el('strong',{})
  const submit=btn('Invitar al grupo',()=>{
    const ids=checks.filter(x=>x.checked).map(x=>x.value)
    if(confirm('¿Crear el grupo de '+className(slot)+' e invitar a '+ids.length+' personas a pagar '+money(db.settings.prices.group)+' '+currency()+' cada una?'))
      act({action:'group',ids,start},'Grupo creado. Consulta aquí el avance de los pagos.')
  })
  const update=()=>{
    const n=checks.filter(x=>x.checked).length
    count.textContent=n+' seleccionados · mínimo 6'
    submit.disabled=n<6
  }
  checks.forEach(c=>c.addEventListener('change',update));update()
  modal('Crear grupo',el('h3',{},className(slot)+' · '+when(start)),txt(db.settings.zone+' · 60 minutos. Tienen 72 horas para pagar, como máximo hasta una hora antes de la clase.'),
    txt('Elige al menos a seis. Se han marcado primero las solicitudes más antiguas.'),
    box('list',people.map((o,i)=>el('label',{class:'check candidate'},checks[i],box('person',el('strong',{},o.name),el('small',{},o.email+' · Contacto en '+langs[o.lang].toLowerCase()),txt(o.goal))))),
    box('between',count,submit))
}
// A return is a separate order. Until it is paid it never changes the roster.
function cancellationAlert(o,expanded=false){
  const past=db.orders.filter(p=>p.type==='group'&&p.email===o.email&&p.paidAt&&p.cancellation&&
    p.id!==o.id&&p.cancellation.at<=o.created).sort((a,b)=>a.cancellation.at-b.cancellation.at)
  if(past.length<2)return null
  const returned=past.reduce((total,p)=>total+(p.refund?.amount||0),0)
  const same=past.every(p=>p.cancellation.group===o.rejoin.group)
  const scope=same?' en este grupo':' en clases grupales'
  return box('repeat-alert',
    el('strong',{},icon('warning'),'Cancelaciones recurrentes'),
    el('span',{},past.length+' cancelaciones'+scope+' · '+money(returned)+' '+currency()+' devueltos'),
    expanded&&past.map((p,i)=>btn([
      el('span',{},'Inscripción '+(i+1)+' · '+when(p.cancellation.at)),
      el('b',{},p.refund?money(p.refund.amount)+' reembolsados':'Reembolso pendiente'),icon('next')
    ],()=>detail(p),'history-entry')))
}
function rejectRejoin(o,c){
  const reason=el('textarea',{name:'reason',rows:2,maxlength:240})
  modal('Rechazar solicitud',
    el('h3',{},o.name+' · '+className(c)),txt(groupTime(c.start)+' · '+db.settings.zone),
    txt('El alumno verá que su solicitud no fue aprobada. No podrá pagar con este pedido ni volver a solicitarlo desde el mismo recibo.'),
    txt('El grupo sigue con '+c.ids.length+' alumnos. Los reembolsos anteriores se conservan.'),
    field('Nota privada · opcional',reason),
    box('between',btn('Volver',()=>reviewRejoin(o,c),'button light'),btn('Confirmar rechazo',()=>
      act({action:'rejectRejoin',id:o.id,group:c.id,reason:reason.value},'Solicitud rechazada. Sin cobro.',()=>detail(db.orders.find(p=>p.id===o.id))),'button danger')))
}
function reviewRejoin(o,c){
  const fee=money(o.total)+' '+currency(),count=c.ids.length
  const original=db.orders.find(p=>p.id===o.rejoin.from)
  const attempt=1+db.orders.filter(p=>p.email===o.email&&p.cancellation?.group===c.id&&p.cancellation.at<=o.created).length
  modal('Revisar reingreso',
    box('between',el('h3',{},o.name+' · '+className(c)),chip(paymentLabel(c),'paid')),
    box('person',el('strong',{},'Solicitud de inscripción n.º '+attempt),el('small',{},groupTime(c.start)+' · '+db.settings.zone),
      el('small',{},'Hora del alumno · '+when(c.start,o.zone)+' · '+o.zone)),
    cancellationAlert(o,true)||txt('Pedido anterior · '+money(original.refund.amount)+' '+currency()+' reembolsados'),
    box('facts',fact('Alumnos si paga',el('strong',{},count+' → '+(count+1))),fact('Nuevo pago',el('strong',{},fee))),
    txt('El grupo sigue confirmado. Si apruebas, '+o.name+' podrá pagar durante 72 horas o hasta una hora antes de clase, lo que ocurra primero.'),
    box('between',btn('Rechazar',()=>rejectRejoin(o,c),'button danger'),btn('Aprobar e invitar a pagar',()=>
      act({action:'inviteRejoin',id:o.id,group:c.id,count},'Invitación creada. El reingreso queda pendiente de pago.',()=>go('agenda')),'button yellow','next')))
}
function rejoinLinks(o){
  if(!demo)return null
  const next=o.refund&&db.orders.find(p=>p.rejoin?.from===o.id)
  const earlier=o.rejoin&&db.orders.find(p=>p.id===o.rejoin.from)
  const c=o.rejoin&&db.cohorts.find(g=>g.id===o.rejoin.group)
  return [
    next&&btn('Ver nuevo pedido',()=>detail(next),'button light','next'),
    earlier&&box('subform',
      o.rejoin.invitedAt&&txt('Invitación de reingreso · '+when(o.rejoin.invitedAt)),
      o.rejoin.declinedAt&&box('person',el('strong',{},'Rechazo sin cobro · '+when(o.rejoin.declinedAt)),
        o.rejoin.reason&&fact('Nota privada',o.rejoin.reason)),
      state(o)==='rejoin_requested'&&cancellationAlert(o),
      state(o)==='rejoin_requested'&&c&&btn('Revisar reingreso',()=>reviewRejoin(o,c),'button yellow','next'),
      btn(earlier.rejoin?'Ver reembolso anterior':'Ver reembolso original',()=>detail(earlier),'button light','next'))
  ]
}
function rejoinCards(criteria={},group){
  if(!demo)return []
  return db.orders.filter(o=>o.rejoin&&(!group||o.rejoin.group===group)&&Date.parse(o.start)>Date.now()&&acceptsClass(o,criteria))
    .map(o=>{
      const status=state(o),c=db.cohorts.find(g=>g.id===o.rejoin.group)
      const paid=status==='paid',requested=status==='rejoin_requested'
      if(!c||(!requested&&status!=='quoted'&&!paid)||(paid&&(group||o.group!==c.id)))return null
      const fee=money(o.total)+' '+currency(),n=o.rejoin.paidCount
      const label=paid?'Reingreso confirmado':requested?'Solicitud de reingreso':'Invitación de reingreso'
      const note=paid?(n-1)+' → '+n+' alumnos · +'+fee:
        requested?'El pago anterior se reembolsó. Solicita volver al mismo grupo.':
        fee+' pendientes · Vence el '+when(o.until)
      return box('rejoin-card '+status,
        box('between',el('h3',{},label),requested?chip(fee,'quoted'):badge(o)),
        box('person',el('strong',{},o.name+' · '+className(c)),el('small',{},groupTime(c.start))),
        (requested&&cancellationAlert(o))||txt(note),box('pills',
          requested&&btn('Revisar reingreso',()=>reviewRejoin(o,c),'button yellow','next'),
          status==='quoted'&&link(privateUrl(o),'Abrir pedido de prueba'),
          btn(paid?'Ver nuevo pedido':'Ver solicitud',()=>detail(o),'plain','next')))
    })
}
function inviteVacancy(o,c){
  const fee=money(db.settings.prices.group)+' '+currency()
  modal('Invitar a la vacante',box('between',el('h3',{},o.name),chip(className(o),'paid')),
    txt(o.goal),box('facts',fact('Grupo existente',groupTime(c.start)),fact('Hora del alumno',when(c.start,o.zone)+' · '+o.zone),
      fact('Pagos actuales',paymentLabel(c)),fact('Importe',fee)),
    txt('El lugar se aparta hasta que pague o venza la invitación en 72 horas, o una hora antes de la sesión si ocurre primero. Los demás alumnos conservan sus pagos.'),
    txt('Beta privada. Puedes simular el pago desde la agenda. No se enviarán correos.'),
    box('between',btn('Cancelar',dismiss,'button light'),btn('Invitar a pagar '+fee,()=>
      act({action:'fillVacancy',id:o.id,group:c.id},'Lugar apartado para '+o.name+'. Falta su pago.',()=>go('agenda')),'button yellow','next')))
}
function pendingInvitation(o){
  const expiring=o.until-Date.now()<=10000
  return box('person',box('between',el('strong',{},o.name),chip('Pago pendiente','quoted')),
    txt(expiring?'La invitación está por vencer. La lista se actualizará automáticamente.':
      'Lugar apartado hasta '+when(o.until)+' · '+money(o.total)+' '+currency()),
    box('pills',link(privateUrl(o),'Abrir pedido de prueba'),!expiring&&btn('Simular vencimiento en 10 s',()=>
      act({action:'simulateExpiry',id:o.id},'El plazo de prueba de '+o.name+' vence en 10 segundos.'),'plain')))
}
function vacancyCards({group,student,criteria={}}={}){
  if(!demo)return []
  const cards=[]
  for(const c of db.cohorts.filter(c=>c.needsReview&&Date.parse(c.start)>Date.now()&&(!group||group===c.id)&&acceptsClass(c,criteria))){
    const candidates=(db.suggestions||[]).filter(s=>s.group===c.id&&(!student||s.id===student))
      .map(s=>db.orders.find(o=>o.id===s.id)).filter(o=>o&&state(o)==='waiting'&&sameClass(o,c)&&o.options.includes(c.start))
    const pending=members(c).filter(o=>o.vacancy&&state(o)==='quoted'&&!student)
    const released=!student&&c.ids.length<6&&db.orders.filter(o=>o.cancellation?.group===c.id||
      (o.status==='expired'&&o.vacancy?.group===c.id))
      .sort((a,b)=>(b.cancellation?.at??b.vacancy.expiredAt)-(a.cancellation?.at??a.vacancy.expiredAt))[0]
    const cancelled=released?.cancellation
    const queue=c.ids.length===6&&pending.length?waiting().filter(o=>sameClass(o,c)&&o.options.includes(c.start)&&
      !members(c).some(p=>p.email===o.email)).reverse():[]
    if(!candidates.length&&!pending.length&&!released)continue
    cards.push(box('vacancy',
      box('between',el('h3',{},className(c)+' · '+groupTime(c.start)),chip(paymentLabel(c),'quoted')),
      released&&box('release',box('between',el('strong',{},cancelled?'Lugar liberado por cancelación':'Lugar liberado'),
        btn(cancelled?(released.refund?'Ver reembolso':'Gestionar reembolso'):'Ver pedido vencido',()=>detail(released),'plain')),
        txt(released.name+' · '+(cancelled?(released.refund?'Reembolso simulado de ':'Reembolso pendiente de ')+money(released.total)+' '+currency():
          'El plazo venció sin pago el '+when(released.vacancy.expiredAt)+'.'))),
      candidates.length?el('strong',{},cancelled?'Sugerencia para cubrir la vacante':released?'Siguiente en la lista de espera':'Sugerencia para cubrir la vacante'):null,
      candidates.map((o,index)=>{
        const repeat=db.orders.some(p=>p.id===o.renewedFrom&&p.vacancy?.group===c.id)
        return box('between',box('person',el('strong',{},o.name),el('small',{},repeat?'Confirmó que sigue interesado. El enlace anterior sigue vencido.':released&&index===0?'Sugerencia automática · Coinciden idioma, nivel y horario.':'Coinciden idioma, nivel y horario.')),
          btn(repeat?'Revisar y volver a invitar':'Revisar e invitar',()=>inviteVacancy(o,c),'button yellow','next'))
      }),
      pending.map(pendingInvitation),
      queue.length?box('person',el('strong',{},'En espera · '+queue[0].name),txt('Podrás invitarle si se libera el lugar.')):null))
  }
  return cards
}
function vacancyHistory(o){
  const v=o.vacancy
  const step=(title,copy)=>box('person line',el('strong',{},title),txt(copy))
  modal('Cómo se cubrió la vacante',box('between',el('h3',{},o.name),chip('Pagado','paid')),
    txt(className(o)+' · '+groupTime(v.start)+' · '+db.settings.zone),
    box('list',
      step('1. Coincidencia automática','El idioma, el nivel y el horario de la solicitud coincidieron con una vacante del grupo. El panel sugirió invitar a '+o.name+'.'),
      step('2. Invitación a pagar · '+when(v.invitedAt),'Se apartó el lugar en la sesión existente.'),
      step('3. Pago recibido · '+when(v.paidAt),'Se registraron '+money(o.total)+' '+currency()+'. El grupo pasó de '+(v.paidCount-1)+' a '+v.paidCount+' pagos.'+(v.paidCount===6?' Alcanzó el mínimo de seis.':''))),
    btn('Ver ficha de '+o.name,()=>detail(o),'button light','grupos'))
}
function lastVacancy(criteria={}){
  const o=db.orders.filter(o=>o.status==='paid'&&o.vacancy?.paidAt&&o.group===o.vacancy.group&&Date.parse(o.vacancy.start)>Date.now()&&acceptsClass(o,criteria))
    .sort((a,b)=>b.vacancy.paidAt-a.vacancy.paidAt)[0]
  if(!o)return null
  const v=o.vacancy
  return box('last-transfer',box('between',el('h3',{},'Vacante cubierta'),btn('Ver historial',()=>vacancyHistory(o),'plain','next')),
    el('strong',{},o.name+' · '+className(o)),txt(groupTime(v.start)+' · +'+money(o.total)+' '+currency()),
    box('pills',chip((v.paidCount-1)+' → '+v.paidCount+' pagos','paid'),v.paidCount===6&&chip('Mínimo alcanzado','paid')))
}
function groups() {
  const selectors=classFilters(groupFilters,values=>{groupFilters=values;render()})
  const visible=o=>acceptsClass(o,groupFilters)
  const filtered=waiting().filter(visible).reverse()
  const cohorts=db.cohorts.filter(c=>c.status!=='cancelled'&&visible(c))
  const byClass=new Map()
  for(const o of filtered) {
    for(const start of o.options) {
      if(!times.includes(start))continue
      const key=[subject(o),o.level,start].join('|')
      if(!byClass.has(key))byClass.set(key,{subject:subject(o),level:o.level,start,people:new Map()})
      const people=byClass.get(key).people
      if(!people.has(o.email))people.set(o.email,o)
    }
  }
  const matches=[]
  for(const slot of byClass.values())
    if(slot.people.size>=6)matches.push({...slot,people:[...slot.people.values()]})
  matches.sort((a,b)=>a.start.localeCompare(b.start))
  return box('stack',txt('Para abrir un grupo se necesitan seis alumnos con correos distintos que coincidan en idioma de clase, nivel y horario. La invitación de Calendar se envía cuando todos pagan. Con seis pagos o más puedes cerrar la lista y confirmar el grupo. Horarios en '+db.settings.zone+'.'),
    box('filters',selectors.fields),slotError&&alertLine(slotError),
    rejoinCards(groupFilters),vacancyCards({criteria:groupFilters}),lastVacancy(groupFilters),
    box('panel',heading('Horarios compatibles',chip(matches.length+(matches.length===1?' opción':' opciones'),'paid')),
      !matches.length&&blank('Aún no coinciden seis personas en un horario libre. Revisa sus opciones y el nivel estimado.'),
      matches.map(m=>box('between line',box('person',el('strong',{},className(m)+' · '+when(m.start)),el('small',{},m.people.length+' candidatos disponibles')),btn('Elegir alumnos',()=>formGroup(m))))),
    box('columns',box('panel',heading('En espera',chip(filtered.length)),filtered.map(row),!filtered.length&&blank('Sin solicitudes en espera.')),
      box('panel',heading('Grupos creados',chip(cohorts.length)),cohorts.map(sessionRow),!cohorts.length&&blank('Aquí verás los pagos de cada grupo.'))))
}
function sessions(){
  return [...db.orders.filter(o=>o.start&&!o.group&&!o.rejoin&&['paid','quoted','checkout','hold','processing'].includes(state(o))),...db.cohorts.filter(c=>c.status!=='cancelled')]
    .filter(x=>Date.parse(x.end)>Date.now()).sort((a,b)=>a.start.localeCompare(b.start))
}
function sessionRow(o) {
  const group=o.kind==='cohort'
  const paid=group&&progress(o)
  const entry=el('button',{type:'button',class:'order',onclick:()=>group?cohort(o):detail(o)},
    box('person',el('strong',{},group?className(o)+' · '+o.ids.length+' alumnos':o.name),
      el('small',{},group?groupTime(o.start)+'–'+hh(o.end):details(o))),
    group?box('cost',chip(paymentLabel(o,paid),o.needsReview?'review':paid>=6&&paid===o.ids.length?'paid':'quoted'),
      el('strong',{},money(groupTotal(o))+' '+currency())):badge(o),icon('next'),
    group&&o.needsReview&&el('span',{class:'shortage'},vacancyStatus(o)))
  const sync=page==='agenda'&&googleLesson(o)
  return sync?box('google-session',entry,sync):entry
}
function lastTransfer(criteria={}){
  const student=db.orders.filter(o=>o.transfers?.length&&Date.parse(o.end)>Date.now()&&acceptsClass(o,criteria))
    .sort((a,b)=>b.transfers.at(-1).at-a.transfers.at(-1).at)[0]
  if(!student)return null
  return box('last-transfer',box('between',el('h3',{},'Último cambio de grupo'),btn('Ver ficha',()=>detail(student),'plain','next')),
    el('strong',{},student.name+' · '+className(student)),movement(student,student.transfers.at(-1)))
}
function weeklyHours(s){
  const names=['Dom','Lun','Mar','Mié','Jue','Vie','Sáb']
  const weekdays=[1,2,3,4,5,6,0].filter(n=>s.days.includes(n))
  const days=weekdays.join(',')==='1,2,3,4,5'?'Lunes a viernes':weekdays.map(n=>names[n]).join(', ')
  const times=[...s.hours].sort((a,b)=>a-b).map(h=>String(h).padStart(2,'0')+':00')
  const count=weekdays.length*times.length
  return box('panel',heading('Horario semanal',chip(count+(count===1?' turno':' turnos'),'paid')),
   el('strong',{},days+' · '+(s.zone==='America/Mexico_City'?'Ciudad de México':s.zone)),
   box('pills',times.map(h=>chip(h))),
   txt('Cada clase dura '+privateMinutes()+' minutos. '+(db.google?.connected?'Crea un evento «Ocupado» en tu calendario principal de Google. De 17:00 a 19:00 se bloquean las clases de las 17:00 y las 18:00. Para cerrar la fecha completa, elige «Todo el día» y «Ocupado». Se conservan las reservas anteriores.':'Bloquea turnos puntuales aquí o días completos en Ajustes. Tu horario semanal se conserva.')),
   btn('Gestionar turnos por fecha',()=>{
     const target=document.querySelector('.slot-filter')
     target?.focus({preventScroll:true})
     document.querySelector('#turnos')?.scrollIntoView({block:'start'})
   },'button yellow slot-jump','agenda'))
}
let onlyBlocked=false
function slotPanel(){
  const now=Date.now()
  const blocked=new Set((db.settings.blockedStarts||[]).map(Date.parse).filter(t=>t>now))
  const free=new Set(times.map(Date.parse).filter(t=>t>now&&!blocked.has(t)))
  const stamps=[...free,...blocked].sort((a,b)=>a-b)
  const zone=db.settings.zone
  const zoneName=zone==='America/Mexico_City'?'Ciudad de México':zone
  const content=box('slot-list')
  const filter=btn('Solo bloqueados',()=>{
    onlyBlocked=!onlyBlocked
    draw()
  },'button light slot-filter')
  function toggle(button,stamp,isBlocked,label){
    if(saving)return
    const start=new Date(stamp).toISOString()
    const question=isBlocked
      ?'¿Quitar el bloqueo de este turno?\n\n'+label+'\n\nSolo volverá a ofrecerse si lo permiten tu horario semanal, los demás bloqueos y el calendario conectado.'
      :'¿Bloquear solo este turno?\n\n'+label+'\n\nLos alumnos no podrán reservarlo. Tus demás fechas y tu horario semanal no cambian.'
    if(!confirm(question))return
    const top=button.getBoundingClientRect().top
    const index=[...content.querySelectorAll('.slot-toggle')].indexOf(button)
    act({action:'setSlotBlock',start,blocked:!isBlocked},
      isBlocked?'Bloqueo retirado. La disponibilidad depende de tu agenda.':'Turno bloqueado solo para esa fecha.',()=>{
        if(page!=='agenda')return
        const replacement=document.querySelector('[data-turn="'+stamp+'"]')
        const remaining=document.querySelectorAll('#turnos .slot-toggle')
        const target=replacement||remaining[Math.min(index,remaining.length-1)]||document.querySelector('.slot-filter')
        if(!target)return
        target.focus({preventScroll:true})
        window.scrollBy(0,target.getBoundingClientRect().top-top)
      })
  }
  function draw(){
    filter.setAttribute('aria-pressed',String(onlyBlocked))
    const days=new Map()
    for(const stamp of stamps){
      const isBlocked=blocked.has(stamp)
      if(onlyBlocked&&!isBlocked)continue
      const dateLabel=date(stamp,{weekday:'long',day:'numeric',month:'long',year:'numeric'})
      const time=hh(stamp),label=dateLabel+' · '+time+' · '+zoneName
      const button=el('button',{type:'button',class:'slot-toggle','data-turn':stamp,
        'aria-label':(isBlocked?'Quitar bloqueo de ':'Bloquear ')+label,
        onclick:event=>toggle(event.currentTarget,stamp,isBlocked,label)},
        el('b',{},time),el('span',{},isBlocked?'Bloqueado':'Libre'))
      if(isBlocked)button.classList.add('blocked')
      if(!days.has(dateLabel))days.set(dateLabel,[])
      days.get(dateLabel).push(button)
    }
    content.replaceChildren(...[...days].map(([label,buttons])=>
      box('availability',el('strong',{},label),box('slot-grid',buttons))))
    if(!days.size&&!slotError)content.append(blank(onlyBlocked?'No hay turnos bloqueados individualmente.':'Sin horas libres.'))
  }
  draw()
  return el('section',{class:'panel slot-panel',id:'turnos','aria-label':'Turnos por fecha'},
    heading('Turnos por fecha',filter),txt('Horario de '+zoneName+'. Toca un turno para bloquearlo o desbloquearlo solo en esa fecha.'),
    db.google?.connected&&txt('Las horas ocupadas en Google se ocultan. «Solo bloqueados» muestra los turnos que bloqueaste aquí.'),
    box('pills',!slotError&&chip(free.size+(free.size===1?' libre':' libres'),'paid'),chip(blocked.size+(blocked.size===1?' bloqueado':' bloqueados'),'review')),
    slotError&&alertLine(slotError),content)
}
function agenda(){
  const selectors=classFilters(agendaFilters,values=>{agendaFilters=values;render()})
  const booked=sessions().filter(o=>acceptsClass(o,agendaFilters))
  const days=new Map()
  if(!db.commercial)for(const t of times){
    const d=day(t)
    if(!days.has(d))days.set(d,[])
    days.get(d).push(hh(t))
  }
  const paused=db.google?.configured&&!db.google.connected
  return box('stack',db.commercial&&weeklyHours(db.settings),
    (paused||db.google?.issue)&&alertLine(paused?'Agenda y compras en pausa. Vuelve a conectar Google.':'Revisa la conexión con Google Calendar antes de confirmar horarios.',btn('Ir a Ajustes',()=>go('ajustes'),'button light','ajustes')),
    box('between',txt(db.commercial?'Próximos 28 días · Mínimo 8 horas de antelación':db.settings.zone+' · Próximos 28 días · Individuales de '+privateMinutes()+' min y grupos de 60 min · Mínimo 8 horas de antelación'),btn('Editar horario',()=>go('ajustes'),'button light','ajustes')),
    box('columns',box('panel',heading('Reservas del sitio'),box('filters',selectors.fields),txt(db.google?.connected?'Abre una clase para ver su reunión o sustituir el enlace por otro de Meet o Zoom.':db.commercial?'Abre una clase para asignar el enlace de Meet o Zoom.':'Sin filtros también verás los servicios de interpretación.'),
      manualMeetShortcut(),rejoinCards(agendaFilters),vacancyCards({criteria:agendaFilters}),booked.map(sessionRow),!booked.length&&blank('No hay reservas próximas para esta selección.'),lastVacancy(agendaFilters),lastTransfer(agendaFilters)),
      db.commercial?slotPanel():box('panel',heading('Horas disponibles',chip(times.length,'paid')),slotError&&alertLine(slotError),!slotError&&!times.length&&blank('Sin horas libres.'),
       [...days].map(([d,hours])=>box('availability',el('strong',{},d),box('pills',hours.map(h=>chip(h,'paid'))))))))
}

function brochure(){
  const {mx,intl}=db.tariffs??{}
  const title=heading('Tarifas de clases individuales',chip('Solo lectura'))
  if(!mx?.plans||!intl?.plans)return box('panel stack',title,txt('No se pudo cargar el catálogo. Actualiza el panel.'))
  const head=(region,market)=>el('th',{scope:'col'},region+' · '+db.tariffs[market].currency.toUpperCase(),
    db.commercial&&chip(db.enabledMarkets?.[market]?'Abierto':'Pendiente',db.enabledMarkets?.[market]?'paid':'quoted'))
  const totals=(tariff,n)=>el('td',{},Number.isSafeInteger(tariff.plans[n])?money(tariff.plans[n],tariff.currency):'—')
  return box('panel stack',title,
    txt(privateMinutes()+' minutos por clase. '+(db.taxMode==='inclusive'?'Cada importe es el precio final del paquete con IVA incluido cuando corresponda.':'Los importes corresponden al paquete completo de cada mercado.')),
    el('table',{class:'brochure'},el('thead',{},el('tr',{},el('th',{scope:'col'},'Clases'),head('México','mx'),head('Internacional','intl'))),
    el('tbody',{},Object.keys(mx.plans).map(n=>
      el('tr',{},el('th',{scope:'row'},n),totals(mx,n),totals(intl,n))))))
}
function mailSettings(){
  const secret=el('input',{type:'password',autocomplete:'new-password',autocapitalize:'none',spellcheck:'false',required:true})
  const status=el('p',{class:'note',role:'status',hidden:true})
  const activate=btn('Verificar y activar correo',setup,'button yellow')
  const panel=el('details',{class:'panel',ontoggle:event=>{if(!event.currentTarget.open)secret.value=''}},
    el('summary',{},'Verificación por correo · Resend'),
    box('stack',txt('Remitente · Báimù <baimu@quechino.com>. Al activar se enviará un mensaje de comprobación a baimu@quechino.com.'),
      field('Clave de envío de Resend',secret),activate,status))
  const inform=text=>{status.textContent=text;status.hidden=false}
  async function setup(){
    if(saving||!panel.isConnected||!db.commercial||db.services?.email)return
    const key=secret.value.trim()
    secret.value=''
    if(!key){secret.focus();return inform('Introduce la clave de envío.')}
    if(document.querySelector('#settings')?.dataset.edited)return inform('Guarda los cambios de Ajustes antes de activar el correo.')
    saving=true
    secret.disabled=activate.disabled=true
    panel.setAttribute('aria-busy','true')
    inform('Verificando el envío…')
    let activated=false
    try{
      await api('mail/setup',{key})
      activated=true
      await load()
      toast('Correo activado. Revisa el mensaje de comprobación.')
    }catch{
      if(activated){
        inform('Correo activado. Actualiza el panel para ver el estado.')
      }else{
        // Another administrator may already have completed setup.
        try{await load()}catch{}
        const message=db.services?.email?'El correo ya está activo.':'No se pudo activar el correo. Revisa la configuración de Resend.'
        if(panel.isConnected)inform(message)
        else toast(message)
      }
    }finally{
      saving=false
      secret.value=''
      secret.disabled=activate.disabled=activated||!!db.services?.email
      panel.removeAttribute('aria-busy')
    }
  }
  return panel
}
function settings() {
  const s=db.settings
  const closedDates=new Set(s.closed)
  const closures=box('pills')
  const dateField=input('closedDate','',{type:'date','aria-label':'Fecha sin clases'})
  function updateDates(){
    form.dataset.edited='yes'
    closures.replaceChildren(...[...closedDates].sort().map(d=>btn(d,()=>{closedDates.delete(d);updateDates()},'button light tiny','close')))
  }
  const addDate=()=>{
    if(!dateField.value||!dateField.reportValidity())return toast('Elige una fecha válida.')
    if(closedDates.size>=366)return toast('Puedes bloquear hasta 366 fechas.')
    closedDates.add(dateField.value);dateField.value='';updateDates()
  }
  const zones=el('datalist',{id:'zones'},['UTC',...Intl.supportedValuesOf('timeZone')].map(z=>el('option',{value:z})))
  const scheduleOption=(key,id,label)=>el('label',{class:'choice'},input(key,id,{type:'checkbox',checked:s[key].includes(id)}),el('span',{},label))
  const zone=input('zone',s.zone,{list:'zones',required:true,maxlength:80,autocomplete:'off'})
  const hasDraft=k=>db.commercial&&!s.policy[k]?.trim()&&!!db.policyDraft?.[k]
  const area=(key,lang,max,rows)=>{
    const draft=key==='policy'&&hasDraft(lang)
    return field(langs[lang]+(draft?' · Borrador editable':''),el('textarea',{lang,rows,name:key+'_'+lang,maxlength:max,required:key==='intro'},draft?db.policyDraft[lang]:s[key][lang]))
  }
  const wasOpen=s.salesOpen===true
  const sales=input('salesOpen','yes',{type:'checkbox',checked:wasOpen,disabled:!db.services.stripe&&!wasOpen,autocomplete:'off','aria-describedby':'sales-help'})
  const pauseNotice='Si pausas las ventas, los alumnos podrán usar su saldo. Para impedir cobros con enlaces anteriores, desactívalos también en Stripe.'
  const salePanel=db.commercial&&box('panel stack',
    heading('Venta de paquetes',chip(db.ready?'Abierta':'Cerrada',db.ready?'paid':'quoted')),
    el('p',{id:'sales-help',class:'note'},db.beta?'Modo de prueba. Las compras no generan cobros reales.':'Al abrir, aceptas los horarios y las condiciones en los tres idiomas. Los alumnos podrán pagar con Stripe en la cuenta de Quechino.'),
    el('label',{class:'alert check'},sales,el('strong',{},'Abrir ventas de clases individuales')),
    !db.services.stripe&&!wasOpen&&txt('Esta opción se habilitará cuando Stripe esté configurado.'),
    txt(pauseNotice+' Los reembolsos se tramitan manualmente en Stripe.'))
  const form=el('form',{id:'settings',class:'stack',oninput:e=>{e.currentTarget.dataset.edited='yes'}},
    box('panel stack',heading('Portada'),
      box('gallery',Object.entries({shenzhen:'Calle en Shenzhen',yuyuan:'Yuyuan',taxi:'Taxi en Shenzhen'}).map(([id,label])=>
        el('label',{class:'photo'},input('hero',id,{type:'radio',checked:s.hero===id}),el('img',{src:'/'+id+'.webp?v=5',alt:''}),el('span',{},label)))),
      el('h3',{},'Presentación'),txt('Hasta 230 caracteres por idioma.'),box('grid3',Object.keys(langs).map(k=>area('intro',k,230,6)))),
    brochure(),
    !db.commercial&&box('panel stack',heading('Tarifas de simulación · '+currency()),txt('Estos importes se usan en la simulación. Los paquetes conservan los precios del catálogo. Las clases grupales duran 60 minutos y la tarifa es por alumno.'),
      box('grid3',Object.entries(s.prices).map(([k,p])=>field(names[k],dollars('price_'+k,p))))),
    box('panel stack',heading(db.commercial?'Disponibilidad para clases individuales':'Horario de atención'),field('Zona horaria de la agenda',zone),zones,
      el('h3',{},'Días'),box('days',['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'].map((d,i)=>scheduleOption('days',(i+1)%7,d))),
      el('h3',{},'Horas de inicio'),box('hours',Array.from({length:24},(_,i)=>scheduleOption('hours',i,String(i).padStart(2,'0')+':00'))),
      el('h3',{},'Días bloqueados'),txt('Las reservas existentes se conservan. Quita una fecha pulsando su botón.'),
      box('inline',dateField,btn('Bloquear día',addDate,'button light')),closures),
    box('panel stack',heading('Contacto y redes'),field('Correo público',input('contact',s.contact,{type:'email',maxlength:254,placeholder:'contacto@ejemplo.com'})),
      txt('Usa enlaces HTTPS completos. Deja un campo vacío para ocultar esa red.'),
      box('grid2',Object.entries(s.socials).map(([name,url])=>field(name,input('social_'+name,url,{type:'url',placeholder:'https://',maxlength:500}))))),
    box('panel stack',heading('Condiciones de venta y privacidad'),
      db.commercial&&!s.approved&&txt('Revisa y edita los borradores. Solo se publicarán cuando apruebes las condiciones y confirmes la apertura de ventas al guardar.'),
      txt('Verifica tus datos de contacto, la privacidad, los pagos, las reglas para cambiar de horario y los reembolsos. Máximo 5,000 caracteres por idioma.'),
      Object.keys(langs).map(k=>area('policy',k,5000,db.commercial?9:5))),
    integrations(),salePanel,box('save',txt('Guarda para aplicar los cambios.'),el('button',{type:'submit',class:'button yellow'},'Guardar cambios')))
  updateDates();delete form.dataset.edited
  form.onsubmit=e=>{
    e.preventDefault()
    const data=new FormData(form), next=structuredClone(s)
    next.hero=data.get('hero')
    next.contact=data.get('contact').trim()
    next.zone=data.get('zone').trim()
    try{if(!/^[a-z]/i.test(next.zone))throw Error();new Intl.DateTimeFormat('es',{timeZone:next.zone})}catch{zone.focus();return toast('Selecciona una zona horaria válida.')}
    for(const k of ['hours','days']){
      next[k]=data.getAll(k).map(Number)
      if(!next[k].length)return toast('Selecciona al menos un día y una hora de inicio.')
    }
    next.closed=[...closedDates].sort()
    if(!db.commercial)for(const k in s.prices)next.prices[k]=cents(form.elements.namedItem('price_'+k))
    for(const k in langs){
      next.intro[k]=data.get('intro_'+k).trim()
      next.policy[k]=data.get('policy_'+k).trim()
      if(!next.intro[k])return toast('Completa las tres presentaciones.')
    }
    for(const name in s.socials) {
      const url=data.get('social_'+name).trim()
      if(!url){next.socials[name]='';continue}
      try{
        const parsed=new URL(url)
        if(parsed.protocol!=='https:'||parsed.username||parsed.password||parsed.port)throw Error()
        next.socials[name]=parsed.href
      }catch{return toast('Revisa el enlace HTTPS de '+name+'.')}
    }
    let message='Cambios guardados.'
    if(db.commercial){
      next.salesOpen=sales.checked
      if(next.salesOpen){
        if(!db.services.stripe&&!wasOpen)return toast('Completa la configuración de Stripe antes de abrir ventas.')
        if(!next.contact){form.elements.contact.focus();return toast('Indica el correo de contacto para abrir ventas.')}
        for(const k in langs)if(!next.policy[k]){
          form.elements.namedItem('policy_'+k).focus()
          return toast('Completa las condiciones en '+langs[k].toLowerCase()+'.')
        }
        if(!wasOpen){
          const days=next.days.map(d=>['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'][d]).join(', ')
          const hours=next.hours.map(h=>String(h).padStart(2,'0')+':00').join(', ')
          const exceptions=next.closed.length?'\nFechas bloqueadas · '+next.closed.length:''
          const charge=db.beta?'Se habilitarán pagos de prueba.':'Stripe procesará cobros reales en la cuenta de Quechino.'
          const total=db.taxMode==='inclusive'?' Los precios finales incluyen el IVA aplicable.':''
          if(!confirm('¿Apruebas las condiciones en los tres idiomas y este horario de la agenda interna?\n\n'+days+'\n'+hours+'\n'+next.zone+exceptions+'\n\n'+charge+total+'\n\n¿Publicar las condiciones y abrir ventas?')){
            sales.checked=false
            return
          }
          message=db.beta?'Compras de prueba habilitadas.':'Apertura guardada. Revisa el estado de ventas.'
        }
      }else if(wasOpen){
        if(!confirm('¿Pausar la venta de clases individuales?\n\n'+pauseNotice))return
        message='Ventas en pausa. Revisa los enlaces anteriores en Stripe.'
      }
    }else if(db.ready&&!demo&&(!next.contact||Object.values(next.policy).some(p=>!p))&&!confirm('Falta el correo o alguna condición. Si guardas, se cerrarán las ventas. ¿Continuar?'))return
    act({action:'settings',settings:next},message)
  }
  const teacher=db.teacherEmail&&box('panel',heading('Cuenta docente'),
    el('strong',{style:'overflow-wrap:anywhere'},db.teacherEmail),
    txt('Este correo es para entrar al panel. El calendario del profesor se configura por separado.'))
  return db.commercial?box('stack',teacher,db.services&&!db.services.email&&mailSettings(),db.google&&googleSettings(),form):form
}
async function init(){
  try{
    demo=(await api('config')).demo
    const url=new URL(location.href)
    const result=url.searchParams.get('google')
    const callback=['connected','failed'].includes(result)
    if(callback){
      url.searchParams.delete('google')
      url.hash='ajustes'
      history.replaceState(null,'',url)
    }
    page=linkedPage()
    await load()
    if(callback&&db.google)toast(result==='connected'&&db.google.connected?'Se conectó tu calendario principal.':'No se completó la conexión. Revisa los permisos e inténtalo de nuevo.')
  }catch(err){
    if(!document.querySelector('.access'))app.replaceChildren(box('loading',txt(err.message),btn('Reintentar',init)))
  }
}
init()


