import {icon} from './icons.js'
const $=s=>document.querySelector(s)
const root=$('#library'),params=new URLSearchParams(location.search)
const languages=['es','en','zh']
const lang=languages.includes(params.get('lang'))?params.get('lang'):'es'
const T=(...text)=>text[languages.indexOf(lang)]
const esc=value=>String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch])
const n=value=>String(value).padStart(2,'0')
const title=T('Mi biblioteca','My library','我的书架')
const portal='/alumno.html?lang='+lang
const api='/api/library'
const label=T('Clase','Lesson','课')
const hsk=i=>'HSK '+(i===7?'7–9':i)
const labels={
 book:T('Libro del alumno','Student’s book','学生用书'),
 workbook:T('Cuaderno de ejercicios','Workbook','练习册'),
 practice:T('Práctica HSK 3.0','HSK 3.0 practice','HSK 3.0 练习')
}
const saved=T('Clase completada','Lesson complete','本课已完成')
const nextLabel=T('Siguiente clase','Next lesson','下一课')
const libraryLabel=T('Biblioteca de mandarín','Mandarin library','汉语书架')
const mainLink=(href,text)=>`<a class="button" href="${href}">${text} ${icon('arrow',19)}</a>`
let catalog,levels,lesson,level,done,quiz,attempts=new Map()
document.documentElement.lang=lang==='zh'?'zh-Hans':lang
document.title=title+' · Báimù 白暮'

function header(){
 const hash=/^#[1-7](?:-\d{1,2})?$/.test(location.hash)?location.hash:''
 $('.top').innerHTML=`<a class="logo" href="/?lang=${lang}"><img src="/sello.png" alt="">BÁIMÙ</a>
 <nav aria-label="${T('Idioma','Language','语言')}">${languages.map((l,i)=>`<a lang="${l}" href="?lang=${l}${hash}" ${l===lang?'aria-current="page"':''}>${['ES','EN','中文'][i]}</a>`).join('')}</nav>
 <a href="${portal}">${T('Mis clases','My lessons','我的课程')} ${icon('up',16)}</a>`
}
function lock(status){
 catalog=levels=lesson=level=done=quiz=null
 attempts.clear()
 const session=status===401||status===403
 const msg=status===401?T('Inicia sesión o crea tu cuenta de alumno para abrir los libros y practicar.','Sign in or create a student account to open the books and practice.','请先登录或注册学生账户，即可阅读教材并练习。'):
 status===403?T('Necesitas un perfil de alumno activo. Completa tu registro en Mis clases o revisa si tu perfil está en pausa.','You need an active student profile. Finish registration in My lessons or check whether your profile is paused.','需要有效的学生档案。请在“我的课程”中完成注册或检查档案是否已暂停。'):
 T('No pudimos cargar la biblioteca. Vuelve a intentarlo en un momento.','The library could not load. Please try again shortly.','书架暂时无法加载，请稍后重试。')
 root.innerHTML=`<section class="gate wrap"><div class="eyebrow">${T('Acceso de alumnos','Student access','学生专区')}</div>
 <h1>${libraryLabel}</h1><p role="status">${msg}</p>
 ${session?mainLink(portal+'&amp;subject=zh&amp;library=1',status===401?T('Entrar o registrarme','Sign in or register','登录或注册'):T('Ver mi perfil','View my profile','查看档案')):`<button class="button" data-do="retry">${T('Reintentar','Try again','重试')}</button>`}</section>`
}
async function request(url,payload){
 const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(18000),...(payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{})})
 if(!r.ok)throw Object.assign(Error('Library'),{status:r.status})
 return r.json()
}
async function start(){
 header()
 try{
  const info=await request(api)
  const data=await request(api+'/lessons')
  catalog=info
  levels=data.levels
  done=new Set(info.done)
  render()
 }catch(error){lock(error.status)}
}
const total=()=>levels.reduce((sum,x)=>sum+x.lessons.length,0)
const link=(lv,unit)=>lv.id+'-'+unit.id
const id=()=>link(level,lesson)
const firstMissing=lv=>lv.lessons.find(x=>!done.has(link(lv,x)))
const lessonName=unit=>label+' '+n(unit.id)
function bookCard(file){
 const url=api+'/books/'+file.id+'.pdf'
 const name=labels[file.type]
 return `<article class="book ${file.type}"><span class="spine" aria-hidden="true">${({book:'课',workbook:'写',practice:'练'})[file.type]}</span>
 <div><h3>${name}</h3><small>PDF · ${(file.size/1000000).toFixed(1)} MB</small>
 <div class="files"><a href="${url}" target="_blank" rel="noopener" aria-label="${T('Abrir','Open','打开')} ${name}">${T('Abrir','Open','打开')} ${icon('up',14)}</a>
 <a href="${url}?download=1" download aria-label="${T('Descargar','Download','下载')} ${name}">${T('Descargar','Download','下载')}</a></div></div></article>`
}
function overview(){
 const current=firstMissing(level)
 const count=level.lessons.filter(u=>done.has(link(level,u))).length
 return `<section class="hero"><div class="wrap">
 <div class="eyebrow">${libraryLabel} · ${T('Método Báimù','Báimù method','白暮教学法')}</div>
 <div class="headline"><h1 lang="es">${esc(level.title)}</h1>
 ${mainLink('#'+link(level,current||level.lessons[0]),current?(count?T('Continuar','Continue','继续学习'):T('Empezar','Start','开始学习')):T('Repasar','Review','复习'))}</div>
 <p lang="es">${esc(level.goal)}</p>
 <nav class="levels" aria-label="${T('Volúmenes','Volumes','各卷')}">${levels.map(l=>`<a href="#${l.id}" ${level===l?'aria-current="page"':''}>${hsk(l.id)}</a>`).join('')}</nav>
 </div></section>
 <div class="wrap shelf"><div class="line"><h2>${T('Mis libros','My books','我的教材')}</h2><small>${T('Español y mandarín','Spanish and Mandarin','西班牙语和汉语')}</small></div>
 <div class="books">${catalog.books.filter(b=>b.level===level.id).map(bookCard).join('')}</div>
 <div class="line"><h2>${T('Lecciones en línea','Online lessons','在线课程')}</h2><strong>${count} / ${level.lessons.length}</strong></div>
 <progress value="${count}" max="${level.lessons.length}" aria-label="${hsk(level.id)}"></progress>
 <p class="muted">${T('Las sesiones 6 y 12 se trabajan con tu profe. La numeración sigue la del libro.','Sessions 6 and 12 are led by your teacher. Numbers follow the book.','第 6 和 12 课由老师带领，课号与教材一致。')}</p>
 <div class="list">${level.lessons.map(u=>`<a href="#${link(level,u)}"><b>${n(u.id)}</b><span lang="es">${esc(u.title)}</span>
 ${done.has(link(level,u))?`<span class="complete" aria-label="${saved}">${icon('check',20)}</span>`:icon('arrow',20)}</a>`).join('')}</div>
 <p class="muted">${T('Avance total','Total progress','总进度')} · ${done.size} / ${total()}</p></div>`
}
function exercise(){
 return `<section class="hero"><div class="wrap"><a class="back" href="#${level.id}">${icon('prev',18)} ${title}</a>
 <div class="eyebrow">${hsk(level.id)} · ${lessonName(lesson)}</div>
 <h1 lang="es">${esc(lesson.title)}</h1><p lang="es">${esc(lesson.goal)}</p></div></section>
 <div class="wrap grid"><aside><h2>${T('En esta clase','In this lesson','本课内容')}</h2>
 <p lang="es">${esc(lesson.note)}</p>
 <a href="${api}/books/v${level.id}-book.pdf" target="_blank" rel="noopener">${labels.book} ${icon('up',16)}</a>
 <a href="${api}/books/v${level.id}-workbook.pdf" target="_blank" rel="noopener">${labels.workbook} ${icon('up',16)}</a>
 </aside><div class="work">
 <section><h2>${T('Diálogo','Dialogue','对话')}</h2><p class="muted">${T('Lee en voz alta. Toca cada frase para ver el pinyin y el español.','Read aloud. Tap each line for pinyin and Spanish.','请朗读。点击句子查看拼音和西班牙语。')}</p>
 ${lesson.dialogue.map(([zh,py,es])=>`<details><summary><span lang="zh">${esc(zh)}</span>${icon('down',19)}</summary><b>${esc(py)}</b><p lang="es">${esc(es)}</p></details>`).join('')}</section>
 <section><h2>${T('Vocabulario','Vocabulary','词汇')}</h2>
 <div class="vocab">${lesson.words.map(([zh,py,es])=>`<div><b lang="zh">${esc(zh)}</b><span>${esc(py)}</span><small lang="es">${esc(es)}</small></div>`).join('')}</div>
 <div class="quiz" id="quiz" tabindex="-1"></div></section>
 <section><h2>${T('Cuaderno','Workbook','练习册')}</h2>
 <p class="muted">${T('Estas respuestas son para revisar con tu profe. Descárgalas antes de salir de la biblioteca.','Review these answers with your teacher. Download them before leaving the library.','这些答案请与老师一起核对。离开书架前，请先下载你的答案。')}</p>
 ${lesson.prompts.map((p,i)=>`<label lang="es">${i+1}. ${esc(p)}<textarea rows="2" maxlength="1600" autocomplete="off" data-prompt="${i}">${esc(attempts.get(id())?.[i]||'')}</textarea></label>`).join('')}
 <button data-do="export" class="text">${T('Descargar mis respuestas','Download my answers','下载我的答案')}</button></section>
 <section><h2>${T('En pareja','In pairs','双人练习')}</h2><p lang="es">${esc(lesson.practice)}</p>
 <h2>${T('Tarea','Homework','作业')}</h2><p lang="es">${esc(lesson.homework)}</p></section>
 <div id="finish"></div><p class="muted" role="status" id="status"></p></div></div>`
}
function finish(){
 const next=level.lessons[level.lessons.indexOf(lesson)+1]
 $('#finish').innerHTML=done.has(id())?`<span class="complete">${icon('check',19)} ${saved}</span> ${mainLink(next?'#'+link(level,next):'#'+level.id,next?nextLabel:title)}`:
 `<button class="button" data-do="done">${T('Marcar como completada','Mark complete','标为已完成')} ${icon('check',19)}</button>`
}
function shuffle(values){
 const copy=[...values]
 for(let j=copy.length-1;j>0;j--){
  const k=Math.floor(Math.random()*(j+1))
  ;[copy[j],copy[k]]=[copy[k],copy[j]]
 }
 return copy
}
function newQuiz(){
 quiz={order:shuffle(lesson.words.map((_,i)=>i)),index:0,score:0,missed:false}
 question()
}
function question(){
 const current=quiz.order[quiz.index]
 quiz.missed=false
 quiz.answered=false
 const pick=T('Elige el significado','Choose the meaning','请选择含义')
 $('#quiz').innerHTML=`<div class="line"><b>${pick}</b><b>${quiz.index+1} / ${quiz.order.length}</b></div>
 <h3 lang="zh">${esc(lesson.words[current][0])}</h3>
 <div class="options">${shuffle(quiz.order).map(i=>`<button lang="es" data-option="${i}">${esc(lesson.words[i][2])}</button>`).join('')}</div>
 <p role="status" id="feedback"></p><button class="button" data-do="next" hidden>${T('Continuar','Continue','继续')} ${icon('arrow',17)}</button>`
}
function answer(button){
 if(quiz.answered)return
 const current=quiz.order[quiz.index]
 const correct=current===Number(button.dataset.option)
 button.disabled=true
 button.className=correct?'right':'wrong'
 if(!correct){
  quiz.missed=true
  $('#feedback').textContent=T('Intenta otra vez. Pista','Try again. Hint','请再试一次。提示')+' · '+lesson.words[current][1]
  return
 }
 quiz.answered=true
 if(!quiz.missed)quiz.score++
 $('#feedback').textContent=T('¡Bien!','Correct!','答对了！')+' '+lesson.words[current].join(' · ')
 $('#quiz .options').querySelectorAll('button').forEach(b=>b.disabled=true)
 $('#quiz [data-do="next"]').hidden=false
}
function next(){
 if(!quiz.answered)return
 if(++quiz.index===quiz.order.length){
  $('#quiz').innerHTML=`<strong>${T('Aciertos al primer intento','Correct on the first try','首次答对')} · ${quiz.score} / ${quiz.order.length}</strong>
  <button class="button" data-do="again">${T('Volver a practicar','Practice again','再练一次')}</button>`
 }else question()
 $('#quiz').focus({preventScroll:true})
}
function exportNotes(){
 const content=[lesson.title,...lesson.prompts.map((q,i)=>q+'\n'+(attempts.get(id())?.[i]||''))].join('\n\n')
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob(['\uFEFF',content],{type:'text/plain;charset=utf-8'}))
 a.download='Baimu-'+id()+'.txt'
 a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
async function complete(button){
 button.disabled=true
 const session=catalog.account,unit=id()
 try{
  const result=await request('/api/portal',{action:'courseProgress',account:session,lesson:unit})
  if(catalog?.account!==session)return
  done=new Set([...done,...result.done])
  if(lesson&&unit===id()){
   finish()
   $('#status').textContent=T('Avance guardado.','Progress saved.','进度已保存。')
  }else if(!lesson)render()
 }catch(error){
  if([401,403].includes(error.status))return lock(error.status)
  if(button.isConnected){
   button.disabled=false
   $('#status').textContent=T('No se guardó tu avance. Vuelve a intentarlo.','Progress was not saved. Please try again.','进度未保存，请重试。')
  }
 }
}
function render(){
 if(!levels)return
 const [lv,unit]=location.hash.slice(1).split('-').map(Number)
 level=levels.find(l=>l.id===lv)||levels.find(firstMissing)||levels[0]
 lesson=level.lessons.find(item=>item.id===unit)
 header()
 root.innerHTML=lesson?exercise():overview()
 if(lesson){newQuiz();finish()}
 window.scrollTo(0,0)
 root.focus({preventScroll:true})
}
root.addEventListener('input',ev=>{
 const index=ev.target.dataset.prompt
 if(index===undefined||!lesson)return
 if(!attempts.has(id()))attempts.set(id(),[])
 attempts.get(id())[index]=ev.target.value
})
root.addEventListener('click',ev=>{
 const button=ev.target.closest('button')
 if(!button||button.disabled)return
 if(button.dataset.option!==undefined)return answer(button)
 switch(button.dataset.do){
  case 'done':return complete(button)
  case 'export':return exportNotes()
  case 'next':return next()
  case 'again':newQuiz();$('#quiz').focus({preventScroll:true});break
  case 'retry':return start()
 }
})
window.addEventListener('hashchange',render)
window.addEventListener('pagehide',()=>{root.replaceChildren();catalog=levels=done=lesson=level=quiz=null;attempts.clear()})
window.addEventListener('pageshow',e=>{if(e.persisted)start()})
document.addEventListener('visibilitychange',async()=>{
 if(document.hidden||!catalog)return
 try{
  const snapshot=await request(api)
  if(snapshot.account!==catalog?.account)return lock(401)
  if(snapshot.done.every(key=>done.has(key)))return
  done=new Set([...done,...snapshot.done])
  if(lesson)finish()
  else if(!document.hidden){
   const top=window.scrollY
   render()
   window.scrollTo(0,top)
  }
 }catch(e){if([401,403].includes(e.status))lock(e.status)}
})
start()
