import {answer} from './faq.js'
import {icon} from './icons.js'
import {advisor} from './advisor-ui.js'

export function installFaq({T,context,openAction}){
 const css=document.createElement('link')
 css.rel='stylesheet'
 css.href='/faq.css'
 document.head.append(css)
 const root=document.createElement('div')
 root.id='bm-faq'
 document.body.append(root)
 let panel,launcher,guide,renderIntro,resetReply
 function render(){
  const name='Baimumu'
  root.innerHTML=`<button type="button" class="bm-launch" aria-haspopup="dialog" aria-controls="bm-chat">
   <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 18H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2h-8l-6 4v-4Z"/><path d="M7 9h10M7 13h6"/></svg>
   ${T('¿Dudas?','Questions?','咨询')}</button>
   <dialog id="bm-chat" aria-labelledby="bm-title">
    <div class="bm-top"><span class="bm-face" aria-hidden="true"></span><div><strong id="bm-title">${name}</strong><span>${T('Tu guía de clases','Your lesson guide','你的选课助手')}</span></div>
    <button type="button" autofocus aria-label="${T('Cerrar','Close','关闭')}">${icon('close')}</button></div>
    <div class="bm-thread" role="log" aria-live="polite" aria-relevant="additions" aria-label="${name}" tabindex="0"></div>
    <form autocomplete="off">
     <div class="bm-write"><input type="text" autocapitalize="sentences" maxlength="280" placeholder="${T('Escribe tu pregunta…','Type your question…','请输入你的问题…')}" aria-label="${T('Tu pregunta','Your question','你的问题')}" aria-describedby="bm-tip" required>
     <button type="submit" aria-label="${T('Enviar','Send','发送')}">${icon('arrow')}</button></div>
     <div id="bm-tip">${T('No compartas datos personales ni de pago.','Don’t share personal or payment details.','请勿输入个人信息或付款信息。')}</div>
    </form>
   </dialog>`
  launcher=root.querySelector('.bm-launch')
  panel=root.querySelector('dialog')
  const log=panel.querySelector('[role=log]'),input=panel.querySelector('input')
  const labels={
   plan:T('Ver mi paquete','View my pack','查看课包'),
   checkout:T('Elegir y pagar','Choose and pay','选课并付款'),
   materials:T('Ver material','Study materials','查看资料'),
   'quote:trip':T('Preguntar por el curso','Ask about this course','咨询课程'),
   'quote:fair':T('Preguntar por el curso','Ask about this course','咨询课程'),
   availability:T('Ver horarios','Check availability','查看可约时间'),
   portal:T('Mis clases','My lessons','我的课程'),
   guide:T('Guía del alumno','Student guide','学生指南'),
   rates:T('Ver tarifas','See pricing','查看学费'),
   group:T('Solicitar lugar','Request a place','申请名额'),
   advice:T('Pedir asesoría','Ask about coaching','咨询辅导'),
   courses:T('Ver los cursos','Explore courses','查看专题课程'),
   quiz:T('Hacer el quiz','Take the quiz','开始测试'),
   support:T('Escribir a Báimù','Email Báimù','邮件联系白暮'),
   online:T('Solicitar cotización','Request a quote','询价'),
   site:T('Cotizar proyecto','Get a project quote','项目询价')
  }
  const button=(parent,title,run)=>{
   const b=document.createElement('button')
   b.type='button'
   b.textContent=title
   b.onclick=run
   parent.append(b)
  }
  function bubble(text,style=''){
   const b=document.createElement('div')
   b.className='bm-line '+style
   b.textContent=text
   log.append(b)
   return b
  }
  function intro(){
   bubble(T('¡Hola! Soy Baimumu. Te ayudo a elegir tus clases o a consultar horarios, precios e interpretación.','Hi! I’m Baimumu. I can help you pick lessons or answer questions about schedules, prices and interpreting.','你好！我是 Baimumu。我可以帮你选课，也可以回答关于时间、学费和口译的问题。'))
   const options=document.createElement('div')
   options.className='bm-choices'
   button(options,guide.label,()=>{log.replaceChildren();guide.start()})
   for(const q of [
    T('¿Cómo compro mis clases?','How do I buy lessons?','怎么买课？'),
    T('¿Cuánto cuestan 12 clases?','How much for 12 lessons?','12 节一对一课多少钱？'),
    T('¿Qué horarios hay?','What times are available?','什么时候可以预约？'),
    T('¿Cómo se arma un grupo?','How do groups work?','小班如何开班？'),
    T('Necesito un intérprete','I need an interpreter','我需要口译服务'),
    T('¿Puedo empezar de cero?','I am a beginner','零基础能学吗？')
   ])button(options,q,()=>ask(q))
   log.append(options)
  }
  let last
  function finish(){
   while(log.childElementCount>26)log.firstChild.remove()
   log.scrollTop=log.scrollHeight
  }
  function show(result){
   if(result.intro){intro();return}
   const line=bubble(result.text)
   if(labels[result.action])button(line,labels[result.action]+' ↗',()=>{
    panel.close()
    openAction(result)
   })
  }
  resetReply=()=>{last=null;input.value=""}
  renderIntro=intro
  guide=advisor({T,context,log,bubble,button,show,finish})
  const current=guide
  panel.addEventListener('close',()=>current.clear())
  function ask(value){
   const question=value.trim()
   if(!question)return
   input.value=''
   let data=context(),query=question
   if(last&&['private','group','advice','trial'].includes(last.topic)&&/^[¿\s]*(?:y |and |what about |en |in |para |用|那)?(?:en |in |de |para )?(?:pesos|usd|mxn|mexico|méxico|mexican pesos|dólares|dolares|dollars|美元|墨西哥比索|1|4|8|12|16)(?: clases| lessons|节|呢|[?？.\s])*$/i.test(question)){
    data={...data,market:last.market,subject:last.subject}
    const contextWord={private:'paquete',trial:/\d/.test(question)?'paquete':'prueba',advice:'asesoría',group:'grupo'}[last.topic]
    query=contextWord+' '+(/\d/.test(question)?'':last.count)+' '+question
   }
   const result=answer(query,data)
   if(guide.accepts(question,result.topic)){
    last=null
    bubble(question,'bm-user')
    void guide.handle(question,{...data,market:result.market,subject:result.subject})
    return
   }
   if(result.topic!=='sensitive')guide.clear()
   if(result.topic!=='sensitive'){
    bubble(question,'bm-user')
    last={topic:result.topic,market:result.market,subject:result.subject,count:query.match(/(?:^|\s)(12|8|4|1)(?!\d)/)?.[1]||''}
   }
   show(result)
   finish()
  }
  panel.querySelector('form').onsubmit=event=>{
   event.stopPropagation()
   event.preventDefault()
   ask(input.value)
  }
  launcher.onclick=()=>open(false)
  panel.querySelector('.bm-top button').onclick=()=>panel.close()
  panel.onclick=ev=>{
   if(ev.target!==panel)return
   const r=panel.getBoundingClientRect()
   if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)panel.close()
  }
  intro()
 }
 render()
 function open(plan){
  if(document.querySelector('dialog[open]'))return
  panel.showModal()
  resetReply()
  if(plan){
   panel.querySelector('[role=log]').replaceChildren()
   guide.start()
  }else if(!panel.querySelector('.bm-choices')){
   panel.querySelector('[role=log]').replaceChildren()
   renderIntro()
  }
 }
 // Keep the composer above mobile keyboards that resize only the visual viewport.
 const fit=()=>{
  const v=window.visualViewport
  if(!v||!panel.open)return
  panel.style.setProperty('--bm-height',v.height+'px')
  panel.style.setProperty('--bm-lift',Math.max(0,innerHeight-v.height-v.offsetTop)+'px')
 }
 window.visualViewport?.addEventListener('resize',fit)
 window.visualViewport?.addEventListener('scroll',fit)
 return {render,open}
}
