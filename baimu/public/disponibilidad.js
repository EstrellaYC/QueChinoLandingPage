import {icon} from './icons.js'

const dayMS=86400000
const mexico='America/Mexico_City'

// Group by civil day in the selected zone, including across DST and midnight.
function calendar(slots,zone,locale){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'})
 const dayOf=ms=>{
  const values=Object.fromEntries(parts.formatToParts(ms).map(p=>[p.type,p.value]))
  return Date.UTC(+values.year,+values.month-1,+values.day)
 }
 const now=Date.now(), today=dayOf(now)
 const groups=new Map()
 for(const ms of slots){
  if(ms<=now)continue
  const day=dayOf(ms)
  if(!groups.has(day))groups.set(day,[])
  groups.get(day).push(ms)
 }
 // The 28-day rolling horizon can include a partial day at either end.
 const start=groups.has(today)?today:today+dayMS
 const end=Math.max(start+27*dayMS,...groups.keys())
 const range=new Intl.DateTimeFormat(locale,{timeZone:'UTC',month:'short',day:'numeric'})
 const label=new Intl.DateTimeFormat(locale,{timeZone:'UTC',weekday:'short',day:'numeric',month:'short'})
 const time=new Intl.DateTimeFormat(locale,{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
 const withOffset=new Intl.DateTimeFormat(locale,{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZoneName:'shortOffset'})
 return Array.from({length:4},(_,index)=>{
  const from=start+index*7*dayMS, to=index===3?end:from+6*dayMS
  const rows=[]
  for(const [day,times] of groups){
   if(day<from||day>to)continue
   const clock=new Set(times.map(time.format)).size===times.length?time:withOffset
   const items=times.map(ms=>'<time datetime="'+new Date(ms).toISOString()+'">'+clock.format(ms)+'</time>').join('')
   rows.push('<li><strong>'+label.format(day)+'</strong><div>'+items+'</div></li>')
  }
  return {title:range.formatRange(from,to),rows}
 })
}

export function showAvailability({modal,dialog,T,locale,zone,portal}){
 const localLabel=T('Tu hora local','Your local time','当地时间')
 const mexLabel=T('Ciudad de México','Mexico City','墨西哥城')
 const refreshLabel=T('Actualizar','Refresh','刷新')
 const noHold=T('Consultar un horario no lo reserva.','Checking a time does not reserve it.','查看时段不会自动预约。')
 const city=zone.split('/').pop().replaceAll('_',' ')
 modal(T('Horarios disponibles','Available times','可预约时段'),`
  <div class="avail-caption">${icon('date',18)} ${T('Clases uno a uno','Private lessons','一对一课程')} · <span id="avail-duration">60 ${T('min','min','分钟')}</span> · ${T('28 días','28 days','28 天')}</div>
  <p class="avail-note"></p>
  <div class="avail-zones" role="group" aria-label="${T('Zona horaria','Time zone','时区')}" ${zone===mexico?'hidden':''}>
   <button type="button" data-zone="local" aria-pressed="true">${localLabel}</button>
   <button type="button" data-zone="mx" aria-pressed="false">${mexLabel}</button>
  </div>
  <div class="avail-header">${icon('globe',16)} <span id="avail-zone"></span></div>
  <div class="avail-week" hidden>
   <button type="button" data-step="-1" aria-label="${T('Semana anterior','Previous week','上一周')}">${icon('prev',19)}</button>
   <strong aria-live="polite"></strong>
   <button type="button" data-step="1" aria-label="${T('Semana siguiente','Next week','下一周')}">${icon('arrow',19)}</button>
  </div>
  <div class="avail-grid"></div>
  <div class="avail-bottom"><span role="status"></span><button type="button">${refreshLabel}</button></div>
  <a class="btn" data-portal>${T('Ir a Mis clases','Go to My lessons','进入我的课程')} ${icon('arrow',18)}</a>
 `,'availability')
 const root=dialog.querySelector('.in'), get=s=>root.querySelector(s)
 const grid=get('.avail-grid'), header=get('.avail-week'), feedback=get('[role=status]')
 const reload=get('.avail-bottom button'), note=get('.avail-note')
 get('[data-portal]').href=portal
 let snapshot,week=0,displayZone=zone,controller,timer,alive=true
 const active=()=>alive&&dialog.open&&root.isConnected&&!document.hidden
 function draw(){
  const local=displayZone===zone
  for(const button of root.querySelectorAll('[data-zone]'))button.setAttribute('aria-pressed',String((button.dataset.zone==='local')===local))
  get('#avail-zone').textContent=T('Hora de inicio','Start time','上课时间')+' · '+(displayZone===mexico?mexLabel:city)
  if(!snapshot)return
  const weeks=calendar(snapshot.slots,displayZone,locale)
  const page=weeks[week],hasAny=weeks.some(w=>w.rows.length)
  header.hidden=!hasAny
  get('.avail-week strong').textContent=page.title
  get('[data-step="-1"]').disabled=week===0
  get('[data-step="1"]').disabled=week===3
  get('#avail-duration').textContent=snapshot.lessonMinutes+T(' min',' min',' 分钟')
  note.textContent=snapshot.ready?noHold:T('Puedes consultar los horarios. Las reservas aún no están abiertas.','You can check availability now. Booking is not open yet.','暂未开放购课，目前只能查看时间，无法预约。')
  const empty=hasAny?T('No hay horas libres esta semana. Prueba otra.','This week is full. Try another week.','本周暂无空位，请查看其他周。'):T('No hay horas libres en los próximos 28 días.','There are no free times in the next 28 days.','未来 28 天暂无可预约时段。')
  const html=page.rows.length?'<ul>'+page.rows.join('')+'</ul>':'<p>'+empty+'</p>'
  if(grid.innerHTML!==html)grid.innerHTML=html
 }
 async function refresh(){
  if(!active()||controller)return
  clearTimeout(timer)
  controller=new AbortController()
  const timeout=setTimeout(()=>controller?.abort(),12000)
  reload.disabled=true
  if(!snapshot)feedback.textContent=T('Consultando la agenda…','Checking availability…','正在查询时间…')
  try{
   const res=await fetch('/api/availability',{cache:'no-store',signal:controller.signal})
   if(!res.ok)throw Error()
   const body=await res.json()
   if(!active())return
   if(!Array.isArray(body.slots)||typeof body.ready!=='boolean'||!Number.isSafeInteger(body.lessonMinutes))throw Error()
   const slots=[...new Set(body.slots.map(iso=>Date.parse(iso)))].sort((a,b)=>a-b)
   if(!slots.every(Number.isFinite))throw Error()
   snapshot={slots,ready:body.ready,lessonMinutes:body.lessonMinutes}
   draw()
   reload.textContent=refreshLabel
   feedback.textContent=T('Actualizado','Updated','已更新')+' · '+new Date().toLocaleTimeString(locale,{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})
  }catch{
   if(!active())return
   snapshot=null
   header.hidden=true
   note.textContent=noHold
   grid.replaceChildren()
   reload.textContent=T('Reintentar','Retry','重试')
   feedback.textContent=T('No pudimos consultar la agenda.','Could not load availability.','暂时无法查询时间。')
  }finally{
   clearTimeout(timeout)
   controller=null
   reload.disabled=false
   if(active())timer=setTimeout(refresh,30000)
  }
 }
 function visibility(){
  clearTimeout(timer)
  if(!document.hidden)void refresh()
 }
 root.onclick=ev=>{
  const button=ev.target.closest('button')
  if(!button||button.disabled)return
  if(button===reload)return void refresh()
  if(button.dataset.step)week+=Number(button.dataset.step)
  else if(button.dataset.zone)displayZone=button.dataset.zone==='local'?zone:mexico
  draw()
 }
 document.addEventListener('visibilitychange',visibility)
 note.textContent=noHold
 draw()
 void refresh()
 return ()=>{
  alive=false
  clearTimeout(timer)
  controller?.abort()
  document.removeEventListener('visibilitychange',visibility)
 }
}
