// A link only selects a date. The portal supplies the student's own lesson IDs.
export function feedbackTarget({hash,search}){
 const match=/^#opinion(?:-([1-9]\d{12}))?$/.exec(hash)
 if(match)return match[1]||'latest'
 const fromLogin=new URLSearchParams(search).get('opinion')
 return /^(?:latest|[1-9]\d{12})$/.test(fromLogin||'')?fromLogin:''
}
export function canReview(data,o){
 return !!(data?.student&&!data.isOwner&&!data.demo&&!data.beta&&o?.id&&
  o.status==='confirmed'&&Date.parse(o.start)<Date.parse(o.end)&&Date.parse(o.end)<=Date.now())
}
export function feedbackLesson(data,target){
 const past=data.lessons.filter(o=>canReview(data,o))
 if(target==='latest')return past.sort((a,b)=>Date.parse(b.start)-Date.parse(a.start))[0]
 const found=past.filter(o=>Date.parse(o.start)===Number(target))
 if(found.length===1)return found[0]
}

async function request(lesson,payload){
 const response=await fetch('/api/feedback?id='+encodeURIComponent(lesson.id),{
  credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(18000),
  ...(payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{})
 })
 if(!response.ok)throw Error(String(response.status))
 const {feedback}=await response.json()
 if(feedback===null&&!payload)return null
 if(!feedback||!Number.isInteger(feedback.revision))throw Error('invalid')
 return feedback
}

export function showFeedback({lesson,T,esc,when,modal,dialog,afterSave,lock,paused}){
 const title=paused?T('Permiso de publicación','Review permission','评价授权'):T('¿Qué tal la clase?','How was class?','这节课怎么样？')
 const closed=T('No encuentro esta clase. Revisa que hayas entrado con la cuenta que usaste para reservar.','I can’t find this class. Sign in with the account you used to book it.','找不到这节课，请确认你登录的是预约时所用的账号。')
 const retry=T('Volver a intentar','Try again','重试')
 const loading=T('Abriendo tu opinión…','Loading your feedback…','正在加载反馈…')
 modal(title,`<div class="opinion"><p role="status">${loading}</p></div>`)
 const panel=dialog.querySelector('.opinion')
 const current=()=>dialog.open&&panel.isConnected
 const denied=e=>['401','403','404'].includes(e.message)
 async function load(){
  panel.innerHTML=`<p role="status">${loading}</p>`
  try{
   const saved=await request(lesson)
   if(current())edit(saved)
  }catch(e){
   if(!current())return
   if(denied(e)){panel.textContent=closed;return}
   panel.innerHTML=`<p role="alert">${T('No se pudo abrir la encuesta.','Couldn’t load the survey.','暂时无法加载。')}</p><button class="plain" type="button">${retry}</button>`
   panel.querySelector('button').onclick=load
  }
 }
 function edit(saved){
  if(paused&&!saved?.consent){
   panel.textContent=T('No hay permiso para publicar una reseña de esta clase.','There’s no permission to publish a review for this lesson.','这节课的评价未授权公开。')
   return
  }
  const scale=[
   T('Muy mala','Very poor','很不满意'),T('Mala','Poor','不满意'),T('Regular','Fair','一般'),
   T('Buena','Good','满意'),T('Excelente','Excellent','很满意')
  ]
  const privateLabel=T('Solo lo ve Báimù','Only Báimù can see this','仅白暮可见')
  const opt=T('Opcional','Optional','选填')
  const fieldsHTML=paused?`<p>${esc(saved.review)}</p>`:`
   <fieldset>
    <legend>${T('¿Cómo calificarías esta clase?','How would you rate this class?','你对这节课满意吗？')}</legend>
    <div class="opinion-scale">${scale.map((label,i)=>`<label><input type="radio" name="rating" value="${i+1}" aria-label="${i+1} · ${label}" required ${saved?.rating===i+1?'checked':''}><span>${i+1}</span></label>`).join('')}</div>
    <div class="row"><small>${scale[0]}</small><small>${scale[4]}</small></div>
   </fieldset>
   <label>${T('¿Qué te sirvió? ¿Qué cambiarías?','What helped? What would you change?','哪里对你有帮助？还有什么可以改进？')}
    <small>${privateLabel} · ${opt}</small>
    <textarea name="privateComment" maxlength="600" rows="2">${esc(saved?.privateComment)}</textarea>
   </label>
   <details ${saved?.review||saved?.consent?'open':''}>
    <summary>${T('Dejar una reseña','Write a review','写一条评价')} · ${opt}</summary>
    <div class="opinion-share">
     <label>${T('¿Qué le dirías a alguien que quiere tomar clase conmigo?','What would you tell someone thinking of taking a class with me?','如果朋友想跟我上课，你会怎么介绍这节课？')}
      <small>${T('Evita nombres y datos personales.','Leave out names and personal details.','请勿填写姓名或个人信息。')}</small>
      <textarea name="review" maxlength="500" rows="3">${esc(saved?.review)}</textarea>
     </label>
     <label class="check"><input type="checkbox" name="consent" ${saved?.consent?'checked':''}>${T('Autorizo que se publique solo esta reseña, sin mi nombre, en Quechino.','I agree to share just this review on Quechino without my name.','我同意仅在 Quechino 网站上匿名展示这段评价。')}</label>
     <small>${T('Sin permiso, la reseña queda privada. Puedes retirar tu permiso cuando quieras. Si cambias el texto, tendré que revisarlo otra vez antes de publicarlo.','Without your permission, your review stays private. You can withdraw permission anytime. I’ll review any edits before publishing again.','未经许可，评价仅限内部查看。你可随时撤回授权。修改后需重新审核才能展示。')}</small>
     ${saved?.consent?`<p class="opinion-visible">${saved.published?T('Tu reseña está publicada.','Your review is public.','你的评价已公开。'):T('Tu reseña tiene permiso para publicarse.','You’ve authorized publication of this review.','你已授权公开这段评价。')} ${T('Para retirar el permiso, desmarca la casilla y guarda.','To withdraw permission, uncheck the box and save.','取消勾选并保存即可撤回授权。')}</p>`:''}
    </div>
   </details>`
  const button=paused?T('Retirar permiso','Withdraw permission','撤回授权'):saved?T('Guardar cambios','Save changes','保存修改'):T('Enviar mi opinión','Send feedback','提交反馈')
  panel.innerHTML=`<form autocomplete="off">
   <p>${esc(when(lesson.start))}</p>
   ${fieldsHTML}
   <p class="attention" role="alert" hidden></p>
   <button type="button" class="plain opinion-refresh" hidden>${T('Abrir la versión guardada','Load saved version','查看已保存的版本')}</button>
   <button type="submit" class="btn yellow" data-online>${button}</button>
  </form>`
  const form=panel.querySelector('form'),fields=form.elements
  const warning=form.querySelector('[role="alert"]'),refresh=form.querySelector('.opinion-refresh')
  const submit=form.querySelector('[type="submit"]'),label=submit.textContent
  const original=saved?.review||''
  let saving=false
  refresh.onclick=load
  if(!paused)fields.review.oninput=()=>{
   if(!fields.review.value.trim()||(saved?.consent&&fields.review.value.trim()!==original))fields.consent.checked=false
  }
  form.onsubmit=async event=>{
   event.preventDefault()
   event.stopPropagation()
   if(saving||!current()||submit.disabled)return
   warning.hidden=true
   const body=paused?{rating:saved.rating,privateComment:saved.privateComment,review:saved.review,consent:false,revision:saved.revision}:
    {rating:Number(fields.rating.value),privateComment:fields.privateComment.value.trim(),
    review:fields.review.value.trim(),consent:fields.consent.checked,revision:saved?.revision??0}
   if(body.consent&&!body.review){
    form.querySelector('details').open=true
    warning.textContent=T('Escribe tu reseña o desmarca el permiso para publicar.','Write a review or uncheck the permission box.','请填写评价或取消勾选授权。')
    warning.hidden=false
    fields.review.focus()
    return
   }
   saving=true
   form.inert=true
   submit.textContent=T('Guardando…','Saving…','保存中…')
   lock(true)
   let result
   try{result=await request(lesson,body)}
   catch(e){
    if(!current())return
    const conflict=e.message==='409'
    warning.textContent=conflict?T('Tu opinión cambió en otra pestaña. Copia lo que quieras conservar antes de abrir la versión guardada.','Your feedback changed in another tab. Copy any edits you want to keep before loading the saved version.','反馈已在另一页面更新。加载前请先复制想保留的修改。'):
     denied(e)?closed:T('No pude confirmar el envío. Revisa tu conexión y vuelve a intentarlo.','I couldn’t confirm your submission. Check your connection and try again.','无法确认是否已提交。请检查网络后重试。')
    warning.hidden=false
    refresh.hidden=!conflict
   }finally{
    saving=false
    form.inert=false
    submit.textContent=label
    lock(false)
   }
   if(!result||!current())return
   dialog.querySelector('#modalTitle').textContent=saved?.consent&&!result.consent?T('Permiso retirado','Permission withdrawn','已撤回授权'):T('¡Gracias por contarme!','Thanks for letting me know!','谢谢你的反馈！')
   panel.innerHTML=`<div class="stack"><p role="status">${saved?.consent&&!result.consent?
    T('Tu reseña es privada.','Your review is private.','你的评价不会公开。'):
    T('Guardé tu opinión. Me sirve mucho para preparar mejor las clases.','Feedback saved. This helps me plan better lessons.','反馈已保存。你的建议能帮我把课备得更好。')}</p>${saved?.consent&&!result.consent?'':afterSave()}
    <button type="button" class="plain" data-do="close">${T('Volver a mis clases','Back to my lessons','返回我的课程')}</button></div>`
   dialog.scrollTop=0
   panel.querySelector('button').focus({preventScroll:true})
  }
 }
 load()
}
