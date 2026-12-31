import {units,exam} from './unidades.js'
import {icon} from './icons.js'
const $=s=>document.querySelector(s), q=new URLSearchParams(location.search)
const langs=['es','en','zh'], lang=langs.includes(q.get('lang'))?q.get('lang'):'es'
const t=a=>a[langs.indexOf(lang)], T=(...a)=>t(a), num=n=>String(n).padStart(2,'0')
const subject=['zh','es'].includes(q.get('subject'))?q.get('subject'):lang==='zh'?'es':'zh'
const target=subject==='zh'?2:0, bridge=subject===lang?(target===2?0:2):langs.indexOf(lang)
const teacher=q.get('profe')==='1', test=q.get('examen')==='1'
let session
if(!teacher)try{
 const response=await fetch('/api/study',{cache:'no-store',signal:AbortSignal.timeout(5000)})
 if(response.ok)session=await response.json()
}catch{}
const linked=!!session?.signedIn&&session.subject===subject
const key='baimu-aula-1-'+subject+(linked?'-'+session.account:teacher?'-profe':'')
let saved={},storage=true,revision=session?.progress?.revision||0
try{saved=JSON.parse(localStorage.getItem(key))||{}}catch{storage=false}
if(linked&&session.progress&&revision>(saved.revision||0))saved=session.progress
let done=new Set(Array.isArray(saved.done)?saved.done.filter(i=>units[i]&&Number.isInteger(i)):[])
let answers=Array.isArray(saved.answers)?saved.answers.filter((a,i)=>Number.isInteger(a)&&exam[i]?.[2]?.[a]):[]
let score=()=>answers.reduce((s,a,i)=>s+Number(a===exam[i][3]),0)
function save(){
 try{localStorage.setItem(key,JSON.stringify({done:[...done],answers,revision}))}catch{storage=false}
 const status=$('#save-status')
 if(status)status.textContent=T('Los cambios aún no se han compartido.','Changes have not been shared yet.','新进度尚未分享。')
}
const savePanel=()=>!linked?'':'<button id="share" type="button" class="primary">'+T('Guardar y compartir con Baimu','Save and share with Baimu','保存并分享给白暮')+'</button><p id="save-status" class="muted" role="status">'+T('Sube a tu cuenta las clases completadas y tus respuestas del examen.','Save completed lessons and practice test answers to your account.','把已完成的课程和模拟测试答案保存至账户。')+'</p>'
async function share(){
 const output=$('#save-status')
 const snapshot={action:'saveStudy',done:[...done],answers:[...answers],revision,account:session.account,subject}
 $('#share').disabled=true
 try{
  const response=await fetch('/api/portal',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(snapshot)})
  if(!response.ok){
   if(response.status===409){output.textContent=T('Tu cuenta tiene cambios más recientes. Recarga antes de guardar.','There are newer changes. Reload before saving.','其他设备有新进度，请刷新后再保存。');return}
   throw Error()
  }
  revision=(await response.json()).progress.revision
  save()
  if(JSON.stringify([snapshot.done,snapshot.answers])===JSON.stringify([[...done],answers]))
   output.textContent=T('Guardado en tu cuenta. Baimu ya puede ver tu avance.','Saved. Baimu can now see your progress.','已保存，白暮可以查看你的学习进度。')
 }catch{output.textContent=T('No se guardó en tu cuenta. Comprueba tu sesión y vuelve a intentarlo.','Could not save to your account. Check your sign-in and try again.','保存失败，请确认登录状态后重试。')}
 finally{$('#share').disabled=false}
}
const u=Number(q.get('unidad'))-1, first=units.findIndex((x,i)=>!done.has(i))
const index=units[u]?u:Math.max(first,0), item=units[index]
const step=(i=index)=>T('Clase','Lesson','第')+' '+num(i+1)+(lang==='zh'?' 课':'')
const title=T('Aula de Baimu','Baimu’s classroom','白暮课堂')
const subjectName=subject==='zh'?T('Mandarín','Mandarin','中文'):T('Español','Spanish','西班牙语')
const field=teacher?T('Guía del profe','Teaching guide','教学指南'):T('Mi cuaderno','My notebook','学习笔记')
const examName=T('Examen muestra','Practice test','模拟测试')
const path=({s=subject,l=lang,p=teacher,e=test,n=index}={})=>'/estudio.html?lang='+l+'&subject='+s+(p?'&profe=1':'')+(e?'&examen=1':'')+'&unidad='+(n+1)
const lesson=i=>path({n:i,e:false})+'#sesion'
const active=x=>x?' aria-current="page"':''
const app=$('#aula')
document.documentElement.lang=lang==='zh'?'zh-Hans':lang
document.title=(test?examName:field)+' · '+subjectName+' | BÁIMÙ'
const v=(row,n=target)=>`<span lang="${langs[n]}">${row[n]}</span>`
const btn=(a,label,extra='')=>`<button type="button" data-action="${a}" ${extra}>${label}</button>`
const switcher=`<div class="subjects"><a href="${path({s:'zh',e:false,n:0})}"${active(target===2)}>${T('Mandarín','Mandarin','中文')}</a><a href="${path({s:'es',e:false,n:0})}"${active(!target)}>${T('Español','Spanish','西班牙语')}</a></div>`
const shell=()=>`<header><div class="wrap bar"><a class="brand" href="/?lang=${lang}"><img src="/sello.png" alt="">BÁIMÙ</a><span class="name">${title}</span>
<nav aria-label="${T('Idioma','Language','语言')}">${langs.map((l,i)=>`<a href="${path({l})}" lang="${l}"${active(l===lang)}>${['ES','EN','中文'][i]}</a>`).join('')}</nav>
<a class="primary" href="/alumno.html?lang=${lang}&subject=${subject}">${T('Mis clases','My lessons','我的课程')}</a></div></header>
<section class="banner"><div class="wrap"><div class="over">${teacher?T('Material docente','Teaching resources','教学资料'):T('Nivel inicial','Beginner','初级')} &nbsp; / &nbsp; ${units.length+' '+T('clases de 60 min','lessons · 60 min each','节课 · 每节 60 分钟')}</div>
<h1>${test?examName:field} <em>${subjectName}</em></h1>
${switcher}</div></section>
<main class="wrap"><aside><div class="between"><strong>${T('Programa','Syllabus','课程大纲')}</strong><span id="counter">${done.size} / ${units.length}</span></div><progress value="${done.size}" max="${units.length}" aria-label="${T('Progreso','Progress','学习进度')}"></progress>
<div class="mobile"><label for="choose">${T('Elegir clase','Pick a lesson','选择课程')}</label><select id="choose">${units.map((x,i)=>`<option value="${i}" ${i===index&&!test?'selected':''}>${num(i+1)} · ${t(x.title)}</option>`).join('')}${test?'<option value="test" selected>'+examName+'</option>':''}</select></div>
<div class="list">${units.map((x,i)=>`<a id="unit${i}" href="${lesson(i)}"${active(!test&&i===index)}><b>${num(i+1)}</b>${t(x.title)}<span>${done.has(i)?icon('check',18):''}</span></a>`).join('')}</div>
<a class="exam-link" href="${path({e:true})}#sesion"${active(test)}>${icon('book',18)} ${examName}</a>
${session?.libraryAccess?`<a class="exam-link library-entry" href="/biblioteca.html?lang=${lang}">${icon('book',18)} ${T('Biblioteca de mandarín','Mandarin library','汉语书架')} ${icon('arrow',17)}</a>`:''}
<p class="muted">${storage?T('El avance se guarda en este navegador.','Progress is saved in this browser.','进度保存在此浏览器。'):T('Avance disponible solo en esta página.','Progress is temporary.','进度仅在本页有效。')}</p>
${savePanel()}</aside><article id="sesion"></article></main>
<footer><div class="wrap between"><a href="/?lang=${lang}">BÁIMÙ 白暮</a><a href="${path({p:!teacher,e:false})}">${teacher?T('Vista del alumno','Student view','学生视角'):T('Guía docente de muestra','Sample teaching guide','示范教案')}</a></div></footer>`
const guide=()=>`<section class="guide"><div class="between"><h3>${T('Tu clase en 60 minutos','Your 60-minute plan','60 分钟教案')}</h3>${btn('print',T('Imprimir','Print','打印'))}</div>
${[
 ['00–05',T('Pide un primer intento sin mostrar el modelo. Anota qué le falta para lograr el objetivo.','Ask for an attempt before showing the model. Note what the learner needs to meet the goal.','先不展示范例，请学生试一次。记录离目标还差什么。')],
 ['05–13',T('Lee el diálogo dos veces. Primero pide identificar la situación y después reconocer dos expresiones.','Read the dialogue twice. Ask for the setting on the first pass and two expressions on the second.','朗读对话两遍。第一遍请学生判断场景，第二遍找出两个表达。')],
 ['13–20',t(item[subject])+' '+T('Pide dos ejemplos nuevos.','Ask for two new examples.','请学生另举两例。')],
 ['20–32',t(item.guide)],
 ['32–45',t(item.task)+' '+T('Intercambien los papeles. Repite con menos apoyo.','Swap roles. Repeat with fewer prompts.','交换角色，减少提示再来一次。')],
 ['45–55',T('Cambia un dato de la escena sin avisar. Pide al alumno que aclare qué cambió, confirme el nuevo dato y termine la conversación sin leer. Corrijan una frase y repitan el intercambio.','Change one detail in the scene without warning. Have the learner ask what changed, confirm the new detail and finish the conversation without reading. Correct one sentence together and try the exchange again.','临时改变场景中的一个细节。让学生问清变化、确认新信息，再脱稿完成对话。一起修改一句话，然后再练一遍。')],
 ['55–60',index===units.length-1?T('Contrasta el mensaje con lo que acordaron. Pide corregir cualquier discrepancia y entregar una versión final. Anota un logro y un objetivo para el siguiente nivel.','Compare the message with the agreement. Have the learner fix discrepancies and submit a final version. Record one achievement and one next-level goal.','把确认信息与双方约定对照。请学生纠正不一致之处并提交最终版本。记录一个成果和一个进阶目标。'):T('Evalúa si consiguió la tarea, transmitió los datos y respondió sin leer. Con menos de dos logros, retoma la escena al inicio de la próxima clase.','Check task completion, accurate details and an unscripted reply. If fewer than two are met, revisit this scene next time.','检查三个目标：完成任务、信息准确、脱稿回应。达成不足两项，下节课先复习这个场景。')]
].map(([min,task])=>`<div class="time"><b>${min}</b><p>${task}</p></div>`).join('')}</section>`
const choices=(rows,act)=>`<div class="choices">${rows.map((r,i)=>btn(act,'<b>'+String.fromCharCode(65+i)+'</b>'+v(r),'data-i="'+i+'"')).join('')}</div>`
const unit=()=>`<div class="over">${step()} · ${T('60 min','60 min','60 分钟')}</div><h2>${t(item.title)}</h2><p class="goal">${t(item.goal)}</p>
${teacher?guide():''}
<section><div class="between head"><h3>${T('La conversación','Conversation','对话')}</h3><div class="toggles">${target?btn('sounds',T('Pinyin','Pinyin','拼音'),'aria-pressed="true"'):''}${btn('translation',T('Traducción','Translation','翻译'),'aria-pressed="true"')}</div></div>
<div class="dialogue">${item.dialogue.map((r,i)=>`<div class="line"><b>${i%2?'B':'A'}</b><div><strong>${v(r)}</strong>${target?'<div class="sounds" lang="zh-Latn">'+r[3]+'</div>':''}<div class="translation">${v(r,bridge)}</div></div></div>`).join('')}</div></section>
${index===5&&target?'<a class="clip" href="/?lang='+lang+'#clip">'+icon('play',16)+T('Escucha el precio en mi video del reloj','Hear the price in my watch video','听我在视频里问手表的价格')+'</a>':''}
<section class="check"><div class="over">${T('Práctica','Practice','随堂练习')}</div><h3>${t(item.check[0])}</h3>${choices(item.check[1].map(i=>item.dialogue[i]),'answer')}<div id="review" role="status"></div></section>
<section class="task"><h3>${T('Ahora te toca','Your turn','轮到你了')}</h3><p>${t(item.task)}</p></section>
<div class="between end">${btn('done','','id="complete"')}<a class="primary" href="${index+1<units.length?lesson(index+1):path({e:true})+'#sesion'}">${index+1<units.length?T('Clase siguiente','Next lesson','下一课'):examName}</a></div>`
function complete(){
 const on=done.has(index)
 $('#complete').setAttribute('aria-pressed',String(on))
 $('#complete').innerHTML=(on?icon('check',19):'')+(on?T('Clase completada','Lesson complete','已学完'):T('Marcar como completada','Mark complete','标记为已完成'))
 $('#counter').textContent=done.size+' / '+units.length
 $('progress').value=done.size
 $('#unit'+index+' span').innerHTML=on?icon('check',18):''
}
const correct=T('¡Correcto!','Correct!','回答正确！'), revise=T('Revisa esta respuesta','Review this answer','请复习这一题')
function testPage(){
 const n=answers.length,finished=n===exam.length
 const result=finished?score()+' / '+n:T('Pregunta ','Question ','第 ')+(n+1)+' / '+exam.length
 const head=`<div class="between"><span class="over">${subjectName} · ${T('Nivel inicial','Beginner','初级')}</span>${n?btn('reset',T('Reiniciar','Start over','重做')):''}</div>
 <h2>${result}</h2><progress aria-label="${examName}" value="${n}" max="${exam.length}"></progress>
 <p>${T('Prueba de lectura y uso del idioma. El resultado es orientativo y no otorga una certificación.','Reading and language practice. This is a self-check with no official certification.','阅读和语言运用练习。成绩仅供参考，不提供官方证书。')}</p>`
 if(!finished){
 const [,question,options]=exam[n]
 return head+`<section class="check"><h3>${t(question)}</h3>${choices(options,'pick')}</section>${n?btn('back',T('Pregunta anterior','Previous question','上一题')):''}`
 }
 const missed=new Set(exam.filter((x,i)=>answers[i]!==x[3]).map(x=>x[0]))
 return head+`<section><h3>${missed.size?T('Clases para repasar','Recommended review','建议复习'):T('¡Todas correctas!','All correct!','全部正确！')}</h3><div class="tags">${[...missed].map(i=>`<a href="${lesson(i)}">${step(i)} · ${t(units[i].title)}</a>`).join('')}</div></section>
 ${exam.map(([i,question,rows,answer],j)=>`<section class="feedback"><b>${num(j+1)} · ${answers[j]===answer?correct:revise}</b><h3>${t(question)}</h3>
 ${answers[j]!==answer?'<p>'+T('Elegiste','You chose','你的选择')+' · '+v(rows[answers[j]])+'</p>':''}
 <p><strong>${v(rows[answer])}</strong> · ${v(rows[answer],bridge)}</p><p>${t(units[i][subject])}</p></section>`).join('')}
 ${btn('reset',T('Repetir examen','Retake test','再考一次'),'class="primary"')}`
}
function redraw(){
 $('#sesion').innerHTML=testPage()
 const h=$('#sesion h2')
 h.tabIndex=-1
 h.focus({preventScroll:true})
 $('#sesion').scrollIntoView({block:'start'})
}
app.innerHTML=shell()
if(linked)$('#share').onclick=share
$('#sesion').innerHTML=test?testPage():unit()
if(!test)complete()
$('#choose').onchange=e=>{if(e.target.value!=='test')location.assign(lesson(Number(e.target.value)))}
app.addEventListener('click',e=>{
 const b=e.target.closest('button[data-action]')
 if(!b)return
 const a=b.dataset.action,i=Number(b.dataset.i)
 if(a==='print')window.print()
 if(a==='translation'||a==='sounds'){
  const hide=b.getAttribute('aria-pressed')==='true'
  b.setAttribute('aria-pressed',String(!hide))
  document.querySelectorAll('.'+a).forEach(row=>row.hidden=hide)
 }
 if(a==='answer'){
  const match=item.check[1][i]===item.check[2],right=item.dialogue[item.check[2]]
  for(const choice of document.querySelectorAll('.choices button')){
   choice.className=item.check[1][Number(choice.dataset.i)]===item.check[2]?'right':choice===b?'wrong':''
  }
  $('#review').innerHTML='<strong>'+(match?correct:revise)+'</strong><p>'+v(right)+' · '+v(right,bridge)+'</p><p>'+t(item[subject])+'</p>'
 }
 if(a==='done'){if(done.has(index))done.delete(index);else done.add(index);save();complete()}
 if(a==='reset'&&confirm(T('¿Borrar las respuestas de este examen?','Clear your answers for this test?','清除本次测试的答案吗？'))){answers=[];save();redraw()}
 if(a==='pick'){answers.push(i);save();redraw()}
 if(a==='back'){answers.pop();save();redraw()}
})
