// A link only identifies a time. The authenticated account decides which lesson can be reviewed.
export function feedbackInvite({el,box,txt,btn,toast,order,student}){
  const start=Date.parse(order.start),end=Date.parse(order.end)
  if(!order.packageLesson||order.status!=='paid'||order.type!=='one'||student.id!==order.studentId||
     student.paused||!(end>start&&end<=Date.now())||
     !student.lessons.some(l=>l.id===order.id&&l.status==='confirmed'))return null
  const lang=['es','zh','en'].includes(order.lang)?order.lang:'es'
  const url=new URL('/alumno.html',location.origin)
  url.searchParams.set('lang',lang)
  url.searchParams.set('subject',order.subject==='es'?'es':'zh')
  if(['mx','intl'].includes(student.market))url.searchParams.set('market',student.market)
  url.hash='opinion-'+start
  const next=student.lessons.some(l=>l.status==='confirmed'&&Date.parse(l.start)>Date.now())
  const hasCredit=student.balance>0
  const first=String(student.name||'').trim().split(/\s+/)[0]
  const name=/^[\p{L}\p{M}'’-]{1,32}$/u.test(first)?first:''
  const subject={es:'¡Gracias por la clase!',en:'Thanks for joining me!',zh:'谢谢你来上课！'}[lang]
  const copy={
    es:[(name?'¡Gracias por la clase, '+name+'!':'¡Gracias por la clase!')+'\n\n¿Cómo te sentiste? Si tienes un minuto, cuéntame qué te sirvió y qué cambiarías. Ahí mismo puedes dejar una reseña si te late.',
      next?'¡Nos vemos en la próxima clase!':hasCredit?'Cuando quieras agendar tu siguiente clase, revisa qué horarios hay en tu cuenta.':'Me dará mucho gusto volver a verte en clase cuando quieras seguir.'],
    en:[(name?'Thanks for joining me, '+name+'!':'Thanks for joining me!')+'\n\nHow did the lesson go for you? If you have a minute, I’d love to know what helped and what you’d change. You can also leave a review if you like.',
      next?'See you next time!':hasCredit?'When you’re ready for another lesson, check your account for available times.':'I’d love to see you in class again if you’d like to keep going.'],
    zh:['谢谢你来上课！\n\n这节课感觉怎么样？如果你有空，想听听你觉得哪些地方有用，还有哪些地方我可以改进。如果愿意，也可以写几句评价。',
      next?'下节课见！':hasCredit?'想约下一节课的时候，可以登录账号看看有哪些时间可选。':'如果你还想继续学，欢迎再来上课！']
  }[lang]
  const message=[copy[0],url.href,copy[1],lang==='zh'?'白暮':'Báimù'].join('\n\n')
  const email=String(student.email||'').trim()
  // Keep the recipient in the teacher's mail app. Never put it in the survey URL.
  const compose=/^[\p{L}\p{N}_.+'-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}$/u.test(email)&&
    el('a',{class:'button',href:'mailto:'+encodeURIComponent(email).replace('%40','@')+
      '?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(message.replaceAll('\n','\r\n'))},'Preparar correo')
  async function write(value,what){
    try{await navigator.clipboard.writeText(value);toast(what+' copiado.')}
    catch{prompt('Copia el texto para tu alumno',value)}
  }
  return el('details',{class:'opinion-invite'},
    el('summary',{},'Agradecimiento y encuesta'),
    txt(compose?'Se abrirá tu app de correo. Revisa el remitente y el mensaje antes de enviarlo.':'Copia el mensaje para enviárselo al alumno. La encuesta se abre con su cuenta.'),
    el('p',{class:'opinion-copy',lang},message),
    box('pills',compose,btn('Copiar mensaje',()=>write(message,'Mensaje'),'button light','copy'),
      btn('Copiar enlace',()=>write(url.href,'Enlace'),'button light','copy')))
}

export function feedbackPanel({el,box,txt,btn,chip,when,api,orders}){
  const index=new Map(orders.map(o=>[o.id,o]))
  const count=el('span',{class:'chip'},'Cargando…')
  const results=box('opinion-list'),status=el('p',{class:'note',role:'status'})
  const root=el('details',{class:'panel opinion-panel'},
    el('summary',{},el('strong',{},'Opiniones de clase'),count),
    txt('La calificación y el comentario son privados. En Quechino se muestran las seis reseñas más recientes que publiques con permiso.'),
    status,results)
  let items=[],limit=5
  const allowed=item=>item.consent===true&&typeof item.review==='string'&&!!item.review.trim()
  const visible=item=>allowed(item)&&item.published===true
  function card(item){
    const order=index.get(item.id)
    const name=order?.name||'Alumno'
    const published=visible(item)
    const row=el('article',{class:'opinion-row'},
      box('between',box('person',el('strong',{},name),el('small',{},when(item.start))),chip(item.rating+' / 5 · Privada')),
      item.privateComment&&box('opinion-private',el('strong',{},'Solo para ti'),el('p',{dir:'auto'},item.privateComment)))
    if(!allowed(item)){
      row.append(txt('Sin reseña autorizada.'))
      return row
    }
    const notice=el('p',{class:'note',role:'status'})
    const toggle=btn(published?'Retirar del sitio':'Publicar sin nombre',async()=>{
      if(toggle.disabled)return
      const ask=published?'¿Retirar esta reseña de la página?':'Revisa que no incluya nombres ni datos personales. ¿Publicar solo este texto en Quechino, sin el nombre del alumno?'
      if(!confirm(ask+'\n\n'+item.review))return
      toggle.disabled=true
      try{
        const {feedback}=await api('feedback?id='+encodeURIComponent(item.id),{action:published?'unpublish':'publish',revision:item.revision})
        if(!root.isConnected)return
        Object.assign(item,feedback)
        const replacement=card(item)
        row.replaceWith(replacement)
        replacement.querySelector('button')?.focus({preventScroll:true})
        status.textContent=visible(item)?'Reseña publicada sin nombre.':'Reseña retirada.'
      }catch{
        notice.textContent='No pude confirmar el cambio. Actualiza las opiniones. Si la reseña incluye datos de contacto o la cuenta está en pausa, no se puede publicar.'
        notice.append(btn('Actualizar opiniones',load,'plain','refresh'))
      }
    },published?'button light':'button yellow')
    row.append(box('opinion-quote',box('between',el('strong',{},'Reseña anónima'),chip(published?'Publicada':'Autorizada',published?'paid':'quoted')),
      el('p',{dir:'auto'},item.review),toggle,notice))
    return row
  }
  function render(){
    results.replaceChildren(...items.slice(0,limit).map(card))
    if(limit<items.length)results.append(btn('Ver más opiniones',()=>{limit+=5;render()},'button light'))
  }
  async function load(){
    try{
      const data=await api('feedback')
      if(!root.isConnected)return
      items=data.items
      count.textContent=items.length===1?'1 respuesta':items.length+' respuestas'
      status.textContent=items.length?'':'Aquí verás las respuestas cuando tus alumnos contesten. En cada clase pasada puedes copiar el mensaje con la encuesta.'
      render()
    }catch{
      count.textContent='Sin conexión'
      results.replaceChildren(btn('Volver a cargar opiniones',load,'button light','refresh'))
    }
  }
  load()
  return root
}
