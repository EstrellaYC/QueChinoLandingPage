import {icon} from './icons.js'

// Deliberately isolated from the portal's forms, API, checkout and real calendar.
// Only example choices exist here. Closing the page discards them.
export function createPractice(subject,pack){
 return {step:0,subject,pack,slot:0,replacement:1,goal:0}
}

export function exampleBalance(example){
 return example.pack - (example.step>=3?1:0)
}

export function installGuide({dialog,T,preferred,subjects,lessons,countOptions,studyLink,lessonMinutes,hasProfile,pack,codesEnabled=()=>false}){
 const times=[
  T('Martes · 10:00','Tuesday · 10:00','周二 · 10:00'),
  T('Jueves · 17:00','Thursday · 17:00','周四 · 17:00'),
  T('Viernes · 09:00','Friday · 09:00','周五 · 09:00')
 ]
 const goals=[T('Pedir un café','Ordering coffee','点咖啡'),T('Negociar un precio','Negotiating a price','谈价格')]
 const minutes=n=>n*lessonMinutes()+T(' min',' min',' 分钟')
 const titles=[
  T('Abre tu perfil','Open your profile','创建学习档案'),
  T('Elige un paquete','Choose a pack','选择课包'),
  T('Reserva tu clase','Book a lesson','预约课程'),
  T('¿Cambio de planes?','Change of plans?','想换个时间？'),
  T('Entra a clase','Join your lesson','进入课堂')
 ]
 const prompts=[
  T('Entra o crea una cuenta. Si usas correo y contraseña, guarda tu código de recuperación. Escribe tu nombre, elige idioma y tarifa y pulsa «Abrir mi perfil».','Sign in or create an account. If you use email and password, save your recovery code. Enter your name, choose a language and pricing, then select “Open my profile”.','登录或注册账号。使用邮箱和密码注册时，请保存恢复码。填写姓名，选择学习语言和价格方案，点击“进入个人主页”。'),
  T('En «Agregar clases», revisa el total y las condiciones. Cuando Stripe confirme el pago, verás tu saldo. Si el pago sigue pendiente, no pagues otra vez.','Under “Add lessons”, check the total and terms. Your balance updates once Stripe confirms payment. If your payment is pending, don’t pay again.','在“购买课时”中核对总价和条款。Stripe 确认付款后，课时会到账。如果付款仍在处理中，请勿重复支付。'),
  T('Pulsa «Reservar clase» y dime qué quieres practicar. Elige un horario en tu hora local con al menos 8 horas de anticipación. Puedes reservar hasta 28 días antes.','Select “Book a lesson” and tell me what you want to practice. Pick a time in your local time zone between 8 hours and 28 days ahead.','点击“预约课程”，告诉我你想练习什么。时间按你的当地时区显示，最少提前 8 小时，最多提前 28 天预约。'),
  T('Antes de que empiece, busca la clase en «Mi agenda» y pulsa «Reprogramar». Elige otro horario y confirma. Solo cambia esa clase y conservas tu saldo.','Before the lesson starts, find it in “My schedule” and select “Reschedule”. Choose another time and confirm. Only this lesson changes. Your balance stays the same.','上课前，在“我的日程”里找到这节课，点击“改期”。选择新时段并确认。只有这一节课会变动，不会再扣课时。'),
  T('En «Mi agenda», pulsa «Entrar a clase» cuando el enlace esté listo. Si guardaste la cita en tu calendario, actualiza la hora ahí también.','In “My schedule”, select “Join lesson” when the link is ready. If you saved the lesson in your own calendar, update the time there too.','会议链接准备好后，在“我的日程”中点击“进入课堂”。如果之前已添加到个人日历，记得同步修改时间。')
 ]
 const nextLabels=[
  T('Siguiente','Next','下一步'),
  T('Simular compra','Simulate purchase','模拟购买'),
  T('Simular reserva','Practice booking','模拟预约'),
  T('Simular cambio','Practice rescheduling','模拟改期'),
  T('Terminar','Finish','完成')
 ]
 const close=T('Cerrar tutorial','Close tutorial','关闭教程')
 const back=T('Atrás','Back','上一步')
 const restart=T('Reiniciar','Restart','重新开始')
 const balance=T('Saldo de ejemplo','Example balance','模拟余额')
 const group=(label,choices,cls='')=>`<fieldset class="guide-options ${cls}"><legend>${label}</legend>${choices.join('')}</fieldset>`
 const option=(key,value,caption)=>`<label><input type="radio" name="sample-${key}" value="${value}" ${example[key]===value?'checked':''}><span>${caption}</span></label>`
 const exampleTime=(key,label)=>group(label,times.map((time,index)=>key==='replacement'&&index===example.slot?'':option(key,index,time)),'guide-hours')
 const strip=(symbol,tag,value)=>`<div class="guide-strip">${icon(symbol,22)}<div><span>${tag}</span><strong>${value}</strong></div></div>`
 let example
 function exercise(){
  const {step,subject,slot,replacement,goal}=example
  const count=exampleBalance(example)
  const credit=`<output class="guide-credit" aria-live="polite">${balance} · ${lessons(count)} · ${minutes(count)}</output>`
  switch(step){
   case 0:
    return strip('book',T('Clases uno a uno','Private lessons','一对一课程'),T('Tu primera clase con Báimù','Your first lesson with Báimù','和白暮上第一节课'))+
     group(T('¿Qué quieres aprender?','What are you learning?','你想学什么？'),['zh','es'].map(k=>option('subject',k,subjects[k])))+
     `<p class="guide-tip">${T('Para ver tu saldo, vuelve con el mismo método de acceso, cuenta, idioma de estudio y tarifa.','Use the same sign-in method, account, lesson language and pricing region to see your balance next time.','下次请使用同一登录方式、账号、学习语言和价格方案，以查看原有课时。')}</p>`
   case 1:
    return group(subjects[subject]+' · '+minutes(1)+T(' por clase',' per lesson',' / 节'),countOptions.map(n=>option('pack',n,lessons(n))))+credit
   case 2:
    return exampleTime('slot',T('Elige un horario de ejemplo','Pick a sample time','选择模拟时段'))+
     group(T('¿Qué quieres practicar?','What would you like to practice?','想练习什么？'),goals.map((g,i)=>option('goal',i,g)))+
     `<p class="guide-tip">${T('Al reservar usarás una clase.','Booking uses one lesson.','预约会扣除一个课时。')}</p>`
   case 3:
    return strip('date',T('Reserva de ejemplo','Sample booking','模拟预约'),times[slot])+
     exampleTime('replacement',T('Elige un horario nuevo','Choose a new time','选择新时段'))+credit
   case 4:
    return strip('check',T('Cambio simulado','Practice complete','模拟改期成功'),times[replacement])+
     `<p class="guide-recap">${subjects[subject]} · ${goals[goal]} · ${minutes(1)}</p>`+credit+
     `<a class="guide-study" href="${studyLink(subject)}">${icon('book',20)}${T('Ir al salón de estudio y al examen muestra','Open the study room and practice test','前往自习室和模拟测试')}</a>`
  }
 }
 function draw(){
  const n=example.step
  dialog.innerHTML=`<div class="guide-pad">
   <div class="row"><div class="kicker">${T('Tutorial','Tutorial','使用教程')} · ${n+1} / ${titles.length}</div>
    <button type="button" class="close" data-tour="close" aria-label="${close}">${icon('close',22)}</button></div>
   <div class="guide-progress" aria-hidden="true">${titles.map((_,i)=>`<span class="${i<=n?'seen':''}"></span>`).join('')}</div>
   <p id="guide-context">${T('Práctica sin cobros ni reservas reales','Practice only. No charges or real bookings.','仅供练习，不扣费、不实际预约')}</p>
   <h2 tabindex="-1" id="guide-title">${titles[n]}</h2>
   <p>${n===0&&codesEnabled()?T('Al registrarte, confirma tu correo con los seis dígitos que recibas y crea una contraseña. Después solo necesitas tu correo y contraseña para entrar. Elige tu idioma y tarifa y pulsa «Abrir mi perfil».','When you sign up, enter the six digits from your email and create a password. After that, just sign in with your email and password. Choose your language and pricing, then select “Open my profile”.','注册时请输入邮件中的六位验证码并设置密码。之后用邮箱和密码登录即可。选择学习语言和价格方案，点击“进入个人主页”。'):prompts[n]}</p>
   <div class="guide-example">${exercise()}</div>
   <div class="guide-footer">
    ${n?`<button class="btn ghost" type="button" data-tour="back">${back}</button>`:''}
    <button class="btn yellow" type="button" data-tour="next">${nextLabels[n]}</button>
   </div>
   ${n?`<button type="button" class="plain guide-start" data-tour="restart">${restart}</button>`:''}
  </div>`
  if(!dialog.open)dialog.showModal()
  dialog.scrollTop=0
  dialog.querySelector('h2').focus({preventScroll:true})
 }
 function start(){
  example=createPractice(preferred(),pack)
  draw()
 }
 function openLink(){
  if(location.hash==='#guia'&&!dialog.open)start()
 }
 dialog.addEventListener('change',event=>{
  const {name,value,checked}=event.target
  if(!checked)return
  if(name==='sample-subject'&&['zh','es'].includes(value))example.subject=value
  if(name==='sample-pack'&&countOptions.includes(Number(value))){
   example.pack=Number(value)
   dialog.querySelector('output').textContent=balance+' · '+lessons(example.pack)+' · '+minutes(example.pack)
  }
  if(name==='sample-goal'&&goals[value])example.goal=Number(value)
  if(name==='sample-slot'&&times[value]){
   example.slot=Number(value)
   if(example.replacement===example.slot)example.replacement=(example.slot+1)%times.length
  }
  if(name==='sample-replacement'&&times[value]&&Number(value)!==example.slot)example.replacement=Number(value)
 })
 dialog.addEventListener('click',event=>{
  const action=event.target.closest('[data-tour]')?.dataset.tour
  if(action==='close')return dialog.close()
  if(action==='restart')return start()
  if(action==='back'&&example.step>0){example.step--;draw()}
  if(action==='next'){
   if(example.step===titles.length-1){
    example=null
    dialog.close()
    document.querySelector(hasProfile()?'#balance':'#welcome form')?.scrollIntoView({block:'nearest'})
   }else{example.step++;draw()}
  }
 })
 dialog.addEventListener('close',()=>{
  if(location.hash==='#guia')history.replaceState(null,'',location.pathname+location.search)
 })
 document.addEventListener('click',event=>{
  if(event.target.closest('[data-guide]')&&!dialog.open)example?draw():start()
 })
 window.addEventListener('hashchange',openLink)
 openLink()
}
