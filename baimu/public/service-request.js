// Private lessons use the student portal. These services need a manual review.
const services={group:'group',advice:'mentoring',fair:'course',trip:'course',shop:'course',online:'interpretation',site:'interpretation'}
const titles={group:'Grupo',advice:'Mentoría',fair:'Feria de Cantón',trip:'Mi primer viaje a China',shop:'Cursos',online:'Interpretación en línea',site:'Interpretación presencial'}
const labels={level:'Nivel',when:'Disponibilidad',zone:'Zona horaria',where:'Lugar o plataforma',languages:'Idiomas'}

export function requestPayload({type,lang,subject},form){
 if(!Object.hasOwn(services,type)||!['es','en','zh'].includes(lang))return null
 const read=key=>String(form.get(key)??'').trim()
 const name=read('name'),email=read('email'),message=read('message')
 const lessons=type==='group'||type==='advice',interpreting=services[type]==='interpretation'
 if(!form.has('consent')||name.length<2||name.length>90||email.length>254||!/^\S+@[^@\s]+\.[^@\s]+$/.test(email)||message.length<4)return null
 if(lessons&&(!['zh','es'].includes(subject)||!read('level')))return null
 if((lessons||interpreting)&&(!read('when')||!read('zone')))return null
 if(interpreting&&(!read('languages')||!read('where')))return null
 const lines=[titles[type]+(lessons?' · '+(subject==='es'?'Español':'Mandarín'):'')]
 for(const key of Object.keys(labels)){
  if(read(key))lines.push(labels[key]+' · '+read(key))
 }
 lines.push(message)
 const details=lines.join('\n')
 if(details.length<8||details.length>1200)return null
 return {service:services[type],name,email,details,lang,consent:true}
}

export async function sendRequest(payload){
 try{
  const response=await fetch('/api/requests',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(18000)})
  if(response.status===429)return {error:'rate'}
  if(response.status===400)return {error:'invalid'}
  if(!response.ok)return {error:'unavailable'}
  const data=await response.json()
  return data?.ok&&data.id?{id:String(data.id)}:{error:'unavailable'}
 }catch{return {error:'unavailable'}}
}

export function requestForm({T,e,lang,type,subject,zone,suggestion,contact}){
 const service=services[type],interpreting=service==='interpretation',group=service==='group',lessons=group||service==='mentoring'
 const spanish=subject==='es'
 const levels=spanish?['A0','A1','A2','B1','B2','C1','C2']:['HSK 1','HSK 2','HSK 3','HSK 4','HSK 5','HSK 6','HSK 7–9']
 const level=!spanish&&suggestion?'HSK '+suggestion.level:''
 const field=(key,title,max,options='',value='')=>`<label class="field"><span>${title}</span><input name="${key}" maxlength="${max}" value="${e(value)}" ${options}></label>`
 const message=group?T('¿Qué te gustaría aprender?','What would you like to learn?','你想学什么？'):
  lessons?T('¿Qué tema quieres reforzar?','What would you like to work on?','想重点练习什么？'):
  interpreting?T('Tema, asistentes y tipo de interpretación','Topic, attendees and interpreting mode','主题、人数和口译方式'):
  T('¿Qué quieres practicar y cuándo viajas?','What would you like to practice and when are you traveling?','你想练习什么？计划什么时候出行？')
 return `<form id="service-request">
  <div class="duo">
   ${field('name',T('Nombre','Name','姓名'),90,'required minlength="2" autocomplete="name"')}
   ${field('email',T('Correo electrónico','Email','电子邮箱'),254,'required type="email" autocomplete="email"')}
  </div>
  ${lessons?`<label class="field"><span>${T('Nivel aproximado','Estimated level','当前水平')}</span>
    <select name="level" required><option value="">${T('Elige tu nivel','Select a level','请选择水平')}</option>
     <option value="Desde cero">${T('Desde cero','Complete beginner','零基础')}</option>
     ${levels.map(l=>`<option ${level===l?'selected':''}>${l}</option>`).join('')}
     <option value="Por determinar">${T('No lo sé todavía','I’m not sure yet','还不确定')}</option>
    </select></label>`:''}
  ${interpreting?`<div class="duo">${field('where',type==='site'?T('Ciudad y país','City and country','城市和国家'):T('Plataforma de reunión','Meeting platform','会议平台'),90,'required')}
   ${field('languages',T('Idiomas','Languages','所需语言'),70,'required')}</div>`:''}
  ${lessons||interpreting?field('when',interpreting?T('Fechas, horas y duración','Dates, times and duration','日期、时间和时长'):T('Días y horarios que te funcionan','Days and times that work for you','方便上课的日期和时间'),150,'required')+
    field('zone',T('Zona horaria','Time zone','时区'),60,'required',zone):''}
  <label class="field"><span>${message}</span><textarea name="message" rows="3" required minlength="4" maxlength="640"></textarea></label>
  <small>${T('Evita incluir información confidencial.','Leave out confidential information.','请勿填写敏感信息。')} <a class="request-privacy" href="/privacidad.html#${lang}" target="_blank" rel="noopener noreferrer">${T('Aviso de privacidad','Privacy notice','隐私声明')}</a></small>
  <label class="check"><input type="checkbox" name="consent" required>${T('Acepto que Báimù guarde estos datos para atender mi solicitud y responderme por correo.','I agree to Báimù storing these details to review my request and reply by email.','我同意白暮保存这些信息以处理我的申请，并通过邮件回复我。')}</label>
  <button class="btn" type="submit">${T('Enviar solicitud','Send request','提交申请')}</button>
  <p role="alert" hidden></p>
  ${contact?`<a class="link" hidden href="mailto:${e(contact)}?subject=${encodeURIComponent(titles[type])}">${T('Pedir ayuda por correo','Get help by email','邮件求助')}</a>`:''}
 </form>`
}
