import {asksPlan,extractLocal,suggest} from './plan.js'

export function advisor({T,context,log,bubble,button,show,finish}){
 const endpoint='/api/advisor'
 let state=null,options,consent=false,generation=0,ready=false
 // Check capability only. No chat text, identity or school session is attached.
 fetch(endpoint,{credentials:'omit',signal:AbortSignal.timeout(4000)})
  .then(r=>r.ok?r.json():{}).then(r=>{
   ready=r.enabled===true
   if(ready&&state)enableOption()
  }).catch(()=>{})
 const label=T('Ayúdame a elegir','Help me choose','帮我选课')
 function enableOption(){
  if(!options||!ready||consent||options.querySelector('.ai-choice'))return
  button(options,T('Probar con IA','Try AI','试试 AI'),()=>{
   if(!state)return
   const note=bubble(T('Si aceptas, tus próximos mensajes y preferencias de estudio se enviarán a OpenAI para orientarte. No escribas datos personales. También puedes seguir con los botones.','If you agree, your next messages and study preferences will be sent to OpenAI for guidance. Leave out personal details. You can also continue using the buttons.','如果同意，接下来的消息和学习偏好将发送给 OpenAI 来协助选课。请勿输入个人信息。也可以继续使用按钮。'))
   const privacy=document.createElement('a')
   privacy.href='/privacidad.html#'+context().lang
   privacy.target='_blank'
   privacy.rel='noopener'
   privacy.textContent=T(' Aviso de privacidad',' Privacy notice',' 隐私说明')
   note.append(privacy)
   button(note,T('Aceptar y usar IA','Agree and use AI','同意使用 AI'),()=>{
    if(!state||!ready)return
    consent=true
    note.remove()
    prompt()
   })
   button(note,T('Seguir sin IA','Continue without AI','暂不使用 AI'),()=>note.remove())
   finish()
  })
  options.lastChild.classList.add('ai-choice')
 }
 function clear(){
  generation++
  options?.remove()
  options=null
  state=null
  consent=false
 }
 function prompt(){
  options?.remove()
  const result=suggest(state.preferences,state.ctx)
  state.step=result.step
  show(result)
  options=document.createElement('div')
  options.className='bm-choices bm-decide'
  log.append(options)
  if(result.choices){
   for(const [value,title] of result.choices)button(options,title,()=>{
    generation++
    bubble(title,'bm-user')
    state.preferences[result.step]=value
    prompt()
   })
   if(consent)button(options,T('Desactivar IA','Turn off AI','关闭 AI'),()=>{generation++;consent=false;prompt()})
   else enableOption()
  }else{
   state=null
   consent=false
   button(options,T('Comparar otro plan','Compare another plan','比较其他方案'),()=>start())
  }
  button(options,T('Otras preguntas','More questions','其他问题'),()=>{clear();log.replaceChildren();show({intro:true});finish()})
  finish()
 }
 function start(message='',data=context()){
  clear()
  state={preferences:extractLocal(message,{}),ctx:data}
  prompt()
 }
 function accepts(question,topic){
  if(['payment','help','sensitive','schedule','change','account','interpreting'].includes(topic))return false
  return Boolean(state||asksPlan(question))
 }
 async function handle(message,data){
  if(!state){start(message,data);return}
  const stamp=++generation
  const ctx=state.ctx,previous=state.preferences
  let next=extractLocal(message,previous)
  const number=message.trim()
  if(state.step==='budget'&&/^\d{1,6}$/.test(number))next.budget=Number(number)
  if(state.step==='pace'&&/^[123]$/.test(number))next.pace=Number(number)
  if(ctx.subject!=='es'&&data.market!==ctx.market&&/mxn|usd|pesos|d[oó]lares|dollars|美元|比索/i.test(message)){
   if(previous.budget===next.budget)delete next.budget
   ctx.market=data.market
  }
  if(data.subject!==ctx.subject&&/español|spanish|西班牙语|mandar[ií]n|中文|chino/i.test(message)){
   if(previous.budget===next.budget)delete next.budget
   ctx.subject=data.subject
   ctx.market=data.market
  }
  if(consent&&ready){
   const status=bubble(T('Un momento…','One moment…','请稍等…'))
   finish()
   try{
    const r=await fetch(endpoint,{method:'POST',credentials:'omit',signal:AbortSignal.timeout(11000),
     headers:{'Content-Type':'application/json'},body:JSON.stringify({message,profile:previous,consent:true,
      lang:ctx.lang,subject:ctx.subject,market:ctx.market})})
    if(!r.ok)throw Error()
    const out=await r.json()
    if(stamp!==generation)return
    for(const key of ['goal','pace','budget']){
     // Keep numeric constraints explicit. Never increase a known ceiling from an inference.
     if(next[key]===previous[key]&&out.profile[key]!=null&&(key!=='budget'||previous.budget==null))next[key]=out.profile[key]
    }
    if(out.reflection)bubble(T('IA · ','AI · ','AI · ')+out.reflection)
   }catch{
    if(stamp!==generation)return
    ready=consent=false
    bubble(T('Seguimos con la guía sin IA.','We’ll continue without AI.','接下来使用普通选课指南。'))
   }finally{status.remove()}
  }
  state.preferences=next
  prompt()
 }
 return {label,start,accepts,handle,clear}
}
