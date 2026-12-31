import {icon} from './icons.js'
import {mountWriting} from './trazos.js'
const $=s=>document.querySelector(s)
const root=$('#library'),params=new URLSearchParams(location.search)
const languages=['es','en','zh']
let lang=languages.includes(params.get('lang'))?params.get('lang'):'es'
const T=(...text)=>text[languages.indexOf(lang)]
const esc=value=>String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch])
const n=value=>String(value).padStart(2,'0')
const api='/api/library'
const hsk=i=>'HSK '+(i===7?'7–9':i)
let title,portal,trackNames,label,labels,saved,nextLabel,libraryLabel
function localize(){
 title=T('Mi biblioteca','My library','我的书架')
 portal='/alumno.html?lang='+lang
 trackNames={f:T('Pronunciación','Pronunciation','语音'),u:T('Unidades','Units','单元'),o:T('Optativas','Electives','选修课')}
 label={f:trackNames.f,u:T('Unidad','Unit','单元'),o:T('Optativa','Elective','选修课')}
 labels={
  book:T('Libro del alumno','Student’s book','学生用书'),
  workbook:T('Cuaderno de ejercicios','Workbook','练习册'),
  practice:T('Práctica HSK 3.0','HSK 3.0 practice','HSK 3.0 练习'),
  writing:T('Cuaderno de planas','Handwriting book','习字册')
 }
 saved=T('Clase completada','Lesson complete','本课已完成')
 nextLabel=T('Siguiente clase','Next lesson','下一课')
 libraryLabel=T('Biblioteca de mandarín','Mandarin library','汉语书架')
 document.documentElement.lang=lang==='zh'?'zh-Hans':lang
 document.title=title+' · Báimù 白暮'
}
const mainLink=(href,text)=>`<a class="button" href="${href}">${text} ${icon('arrow',19)}</a>`
let catalog,levels,lesson,level,track,done,quiz,attempts=new Map()
localize()

function header(){
 const hash=/^#[1-7](?:-[fuobc]?\d{0,2})?$/.test(location.hash)?location.hash:''
 $('.top').innerHTML=`<a class="logo" href="/?lang=${lang}"><img src="/sello.png" alt="">BÁIMÙ</a>
 <nav aria-label="${T('Idioma','Language','语言')}">${languages.map((l,i)=>`<a lang="${l}" href="?lang=${l}${hash}" ${l===lang?'aria-current="page"':''}>${['ES','EN','中文'][i]}</a>`).join('')}</nav>
 <a href="${portal}">${T('Mis clases','My lessons','我的课程')} ${icon('up',16)}</a>`
}
function lock(status){
 catalog=levels=lesson=level=track=done=quiz=null
 attempts.clear()
 const session=status===401||status===403
 const msg=status===401?T('Entra con la cuenta que usaste al pagar tus clases. Los libros y ejercicios se habilitan cuando se confirma tu pago.','Sign in with the account you used to buy lessons. Books and exercises unlock once payment is confirmed.','请使用购买课程的账号登录。付款确认后即可使用教材和练习。'):
 status===402?T('Los libros y ejercicios se desbloquean con el primer pago confirmado de clases. Si ya pagaste, revisa el estado en Mis clases antes de volver a comprar.','Your first confirmed lesson payment unlocks the books and exercises. Already paid? Check My lessons before buying again.','首次课程付款确认后即可使用教材和练习。若已付款，请先在“我的课程”中查看订单状态，以免重复支付。'):
 status===403?T('Necesitas un perfil de alumno activo. Completa tu registro en Mis clases o revisa si tu perfil está en pausa.','You need an active student profile. Finish registration in My lessons or check whether your profile is paused.','需要有效的学生档案。请在“我的课程”中完成注册或检查档案是否已暂停。'):
 T('No pudimos cargar la biblioteca. Vuelve a intentarlo en un momento.','The library could not load. Please try again shortly.','书架暂时无法加载，请稍后重试。')
 root.innerHTML=`<section class="gate wrap"><div class="eyebrow">${T('Acceso de alumnos','Student access','学生专区')}</div>
 <h1>${libraryLabel}</h1><p role="status">${msg}</p>
 ${status===402?mainLink(portal,T('Ver clases y pagos','View lessons and payments','查看课程和付款')):session?mainLink(portal+'&amp;subject=zh&amp;library=1',status===401?T('Entrar o registrarme','Sign in or register','登录或注册'):T('Ver mi perfil','View my profile','查看档案')):`<button class="button" data-do="retry">${T('Reintentar','Try again','重试')}</button>`}</section>`
}
async function request(url,payload){
 const r=await fetch(url,{cache:'no-store',signal:AbortSignal.timeout(18000),...(payload?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}:{})})
 if(!r.ok)throw Object.assign(Error('Library'),{status:r.status})
 return r.json()
}
async function start(retry=true){
 header()
 try{
  const info=await request(api)
  const data=await request(api+'/lessons'+(info.version?'?version='+encodeURIComponent(info.version):''))
  catalog=info
  levels=data.levels
  done=new Set(info.done)
  render()
 }catch(error){
  if(retry&&error.status===409)return start(false)
  lock(error.status)
 }
}
const tracks=lv=>[['f',lv.sounds],['u',lv.lessons],['o',lv.extras]].filter(([,items])=>items?.length)
const all=lv=>tracks(lv).flatMap(([,items])=>items)
const total=()=>levels.reduce((sum,x)=>sum+all(x).length,0)
const link=(lv,unit)=>lv.id+'-'+unit.id
const id=()=>link(level,lesson)
const firstMissing=(lv,items=all(lv))=>items.find(x=>!done.has(link(lv,x)))
const numberOf=unit=>(unit.sounds?'P':unit.route?'E':'')+n(String(unit.id).replace(/^[ofbc]/,''))+(unit.part||'')
const lessonName=unit=>label[track[0]]+' '+numberOf(unit)
const trackHome=()=>`#${level.id}-${track[0]}`
function bookCard(file){
 const url=api+'/books/'+file.id+'.pdf'
 const name=labels[file.type]
 return `<article class="book ${file.type}"><span class="spine" aria-hidden="true">${({book:'课',workbook:'习',practice:'练',writing:'字'})[file.type]}</span>
 <div><h3>${name}</h3><small>PDF · ${(file.size/1000000).toFixed(1)} MB</small>
 <div class="files"><a href="${url}" target="_blank" rel="noopener" aria-label="${T('Abrir','Open','打开')} ${name}">${T('Abrir','Open','打开')} ${icon('up',14)}</a>
 <a href="${url}?download=1" download aria-label="${T('Descargar','Download','下载')} ${name}">${T('Descargar','Download','下载')}</a></div></div></article>`
}
function overview(){
 const [section,items]=track
 const current=firstMissing(level,items)
 const count=items.filter(u=>done.has(link(level,u))).length
 const progress=levels.reduce((sum,lv)=>sum+all(lv).filter(u=>done.has(link(lv,u))).length,0)
 return `<section class="hero"><div class="wrap">
 <div class="eyebrow">${libraryLabel} · ${trackNames[section]}</div>
 <div class="headline"><h1 lang="es">${esc(level.title)}</h1>
 ${mainLink('#'+link(level,current||items[0]),current?(count?T('Continuar','Continue','继续学习'):T('Empezar','Start','开始学习')):T('Repasar','Review','复习'))}</div>
 <p lang="es">${esc(level.goal)}</p>
 <nav class="levels" aria-label="${T('Volúmenes','Volumes','各卷')}">${levels.map(l=>`<a href="#${l.id}" ${level===l?'aria-current="page"':''}>${hsk(l.id)}</a>`).join('')}</nav>
 </div></section>
 <div class="wrap shelf"><div class="line"><h2>${T('Mis libros','My books','我的教材')}</h2><small>${T('Español y mandarín','Spanish and Mandarin','西班牙语和汉语')}</small></div>
 <div class="books">${catalog.books.filter(b=>b.level===level.id).map(bookCard).join('')}</div>
 <div class="line" id="paths" tabindex="-1"><h2>${T('Lecciones en línea','Online lessons','在线课程')}</h2><strong>${count} / ${items.length}</strong></div>
 ${tracks(level).length>1?`<nav class="tracks" aria-label="${T('Recorridos','Study paths','学习路径')}">${tracks(level).map(([key])=>`<a href="#${level.id}-${key}" ${key===section?'aria-current="page"':''}>${trackNames[key]}</a>`).join('')}</nav>`:''}
 <progress value="${count}" max="${items.length}" aria-label="${hsk(level.id)} · ${trackNames[section]}"></progress>
 <p class="muted">${section==='f'?T('Empieza por las sílabas, las iniciales y las finales. Luego practica los tonos.','Start with syllables, initials and finals. Then practice tones.','从音节、声母和韵母开始，再练声调。'):section==='o'?T('Elige una situación según lo que quieras practicar.','Choose a situation you want to practice.','按自己的需要选择场景练习。'):T('Las sesiones 6 y 12 se trabajan con tu profe. La numeración sigue la del libro.','Sessions 6 and 12 are led by your teacher. Numbers follow the book.','第 6 和 12 课由老师带领，课号与教材一致。')}</p>
 <div class="list">${items.map(u=>`<a href="#${link(level,u)}" class="${u.part==='A'?'unit':''}"><b>${numberOf(u)}</b><span lang="es">${u.route?`<small>${esc(u.route)}</small>`:''}${esc(u.title)}</span>
 ${done.has(link(level,u))?`<span class="complete" aria-label="${saved}">${icon('check',20)}</span>`:icon('arrow',20)}</a>`).join('')}</div>
 <p class="muted">${T('Avance total','Total progress','总进度')} · ${progress} / ${total()}</p></div>`
}
function reveal([zh,py,es]){
 return `<details><summary><span lang="zh">${esc(zh)}</span>${icon('down',19)}</summary><b>${esc(py)}</b><p lang="es">${esc(es)}</p></details>`
}
function vocab(words){
 return `<div class="vocab">${words.map(([zh,py,es])=>`<div><b lang="zh">${esc(zh)}</b><span>${esc(py)}</span><small lang="es">${esc(es)}</small></div>`).join('')}</div>`
}
function prompts(){
 return [...(lesson.sounds||[]).map(p=>p.prompt),...(lesson.bridge?[lesson.bridge.prompt]:[]),...(lesson.reading?.prompts||[]),...lesson.prompts]
}
function field(p,i){
 return `<label lang="es">${i+1}. ${esc(p)}<textarea rows="2" maxlength="1600" autocomplete="off" data-prompt="${i}">${esc(attempts.get(id())?.[i]||'')}</textarea></label>`
}
function bridgeCard(b){
 return `<section class="bridge">
 <div class="eyebrow">${T('¿Cómo lo dirías en mandarín?','From Spanish to Mandarin','从西班牙语到汉语')}</div>
 <h2 lang="es">${esc(b.title)}</h2><p lang="es">${esc(b.explanation)}</p>
 ${reveal(b.model)}
 <p lang="es"><b>Compara con <span lang="zh">${esc(b.contrast)}</span></b></p><p lang="es">${esc(b.why)}</p>
 <p class="tip" lang="es">${esc(b.pronunciation)}</p>
 ${field(b.prompt,0)}</section>`
}
function readingCard(r){
 return `<section class="reading">
 <div class="eyebrow">${T('Lectura','Reading','阅读')}</div>
 <p class="muted">${T('Lee primero en chino. Toca el texto para ver las pistas y la traducción.','Read in Chinese first. Tap the text for hints and a translation.','先读中文，再点击原文查看提示和翻译。')}</p>
 ${reveal(r.text)}
 <details class="expressions"><summary>${T('Expresiones de la lectura','Useful expressions','常用表达')} ${icon('down',19)}</summary>${vocab(lesson.words)}</details>
 ${r.prompts.map((p,i)=>field(p,i+(lesson.bridge?1:0))).join('')}</section>`
}
function soundCard(part,i){
 return `<section>
 <div class="eyebrow">${T('Parte','Part','第')} ${i+1} / 2</div>
 <h2 lang="es">${esc(part.title)}</h2>
 <p lang="es">${esc(part.intro)}</p><p class="tip" lang="es">${esc(part.note)}</p>
 ${part.examples.map(([sound,meaning,tip])=>`<details class="sound"><summary><span lang="zh">${esc(sound)}</span>${icon('down',19)}</summary><b lang="es">${esc(meaning)}</b><p lang="es">${esc(tip)}</p></details>`).join('')}
 ${field(part.prompt,i)}</section>`
}
function exercise(){
 const offset=prompts().length-lesson.prompts.length
 const downloads=catalog.books.filter(b=>b.level===level.id&&b.type!=='practice')
 return `<section class="hero"><div class="wrap"><a class="back" href="${trackHome()}">${icon('prev',18)} ${title} · ${trackNames[track[0]]}</a>
 <div class="eyebrow">${hsk(level.id)} · ${lessonName(lesson)}${lesson.route?' · '+esc(lesson.route):''}</div>
 <h1 lang="es">${esc(lesson.title)}</h1><p lang="es">${esc(lesson.goal)}</p></div></section>
 <div class="wrap grid"><aside><h2>${T('En esta clase','In this lesson','本课内容')}</h2>
 ${lesson.sounds?`<p>${T('Toca cada ejemplo para ver el significado y cómo pronunciarlo.','Tap an example for its meaning and pronunciation tips.','点击例子查看释义和发音提示。')}</p>`:lesson.reading?`<p>${T('Busca los datos clave del texto y usa las expresiones en situaciones nuevas.','Find the key details and reuse the expressions in new situations.','找出关键信息，在新情境中运用这些表达。')}</p>`:`<p lang="es">${esc(lesson.note)}</p>`}
 ${downloads.map(b=>{
  const page=b.type==='book'?lesson.page:b.type==='workbook'?lesson.wb:null
  return `<a href="${api}/books/${b.id}.pdf${page?'#page='+page:''}" target="_blank" rel="noopener">${labels[b.type]}${page?' · '+T('p. ','p. ','第 ')+page+T('','',' 页'):''} ${icon('up',16)}</a>`
 }).join('')}
 </aside><div class="work">
 ${lesson.sounds?lesson.sounds.map(soundCard).join(''):''}
 ${lesson.bridge?bridgeCard(lesson.bridge):''}
 ${lesson.dialogue?`<section><h2>${T('Diálogo','Dialogue','对话')}</h2><p class="muted">${T('Lee en voz alta. Toca cada frase para ver el pinyin y el español.','Read aloud. Tap each line for pinyin and Spanish.','请朗读。点击句子查看拼音和西班牙语。')}</p>
 ${lesson.dialogue.map(reveal).join('')}${lesson.contrast?`<p class="tip" lang="es">${esc(lesson.contrast)}</p>`:''}</section>`:''}
 ${lesson.reading?readingCard(lesson.reading):''}
 ${lesson.words?`<section><h2>${T('Vocabulario','Vocabulary','词汇')}</h2>
 ${lesson.reading?'':vocab(lesson.words)}
 <div class="quiz" id="quiz" tabindex="-1"></div><div id="writing"></div></section>`:''}
 <section><h2>${lesson.reading?T('Cambia de situación','Try a new situation','换个情境'):T('Cuaderno','Workbook','练习册')}</h2>
 <p class="muted">${T('Estas respuestas son para revisar con tu profe. Descárgalas antes de salir de la biblioteca.','Review these answers with your teacher. Download them before leaving the library.','这些答案请与老师一起核对。离开书架前，请先下载你的答案。')}</p>
 ${lesson.prompts.map((p,i)=>field(p,offset+i)).join('')}
 <button data-do="export" class="text">${T('Descargar mis respuestas','Download my answers','下载我的答案')}</button></section>
 ${lesson.practice?`<section><h2>${T('En pareja','In pairs','双人练习')}</h2>
 ${lesson.pairs?`<p>${T('Pide a tu pareja que elija una opción de cada par y la lea. Señala cuál escuchaste y cambien de turno.','Ask a partner to read one option in each pair. Point out which one you heard, then switch.','请搭档从每组中选一个读出来。指出你听到的选项，然后交换角色。')}</p><div class="vocab">${lesson.pairs.map(([a,b])=>`<div><strong>${esc(a)} · ${esc(b)}</strong></div>`).join('')}</div>`:''}
 <p lang="es" class="pair-practice">${esc(lesson.practice)}</p>
 ${lesson.homework?`<h2>${T('Tarea','Homework','作业')}</h2><p lang="es">${esc(lesson.homework)}</p>`:''}</section>`:''}
 <div id="finish"></div><p class="muted" role="status" id="status"></p></div></div>`
}
function finish(){
 const next=track[1][track[1].indexOf(lesson)+1]||(track[0]==='f'?firstMissing(level,level.lessons):null)
 if(catalog.readOnly){
  $('#finish').innerHTML=mainLink(next?'#'+link(level,next):trackHome(),next?nextLabel:title)
  return
 }
 $('#finish').innerHTML=done.has(id())?`<span class="complete">${icon('check',19)} ${saved}</span> ${mainLink(next?'#'+link(level,next):trackHome(),next?nextLabel:title)}`:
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
 const content=[lesson.title,...prompts().map((q,i)=>q+'\n'+(attempts.get(id())?.[i]||''))].join('\n\n')
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob(['\uFEFF',content],{type:'text/plain;charset=utf-8'}))
 a.download='Baimu-'+id()+'.txt'
 a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
async function complete(button){
 if(!catalog||catalog.readOnly)return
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
  if([401,402,403].includes(error.status))return lock(error.status)
  if(button.isConnected){
   button.disabled=false
   $('#status').textContent=T('No se guardó tu avance. Vuelve a intentarlo.','Progress was not saved. Please try again.','进度未保存，请重试。')
  }
 }
}
function render(){
 if(!levels)return
 const [lv,unit]=location.hash.slice(1).split('-')
 level=levels.find(l=>l.id===Number(lv))||levels.find(l=>firstMissing(l))||levels[0]
 const paths=tracks(level)
 track=paths.find(([key,items])=>key===unit||items.some(u=>String(u.id)===unit))||
  paths.find(([,items])=>items.some(u=>done.has(link(level,u)))&&firstMissing(level,items))||
  paths.find(([,items])=>firstMissing(level,items))||paths[0]
 lesson=track[1].find(item=>String(item.id)===unit)
 header()
 root.innerHTML=lesson?exercise():overview()
 if(lesson){
  if(lesson.words){
   newQuiz()
   mountWriting($('#writing'),lesson.words,T)
  }
  finish()
 }
 const pickPath=!lesson&&/^[fuo]$/.test(unit)&&tracks(level).length>1
 if(pickPath)$('#paths').scrollIntoView({block:'start'})
 else window.scrollTo(0,0)
 ;(pickPath?$('#paths'):root).focus({preventScroll:true})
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
$('.top').addEventListener('click',ev=>{
 const item=ev.target.closest('nav a[lang]')
 if(!item||!levels||ev.metaKey||ev.ctrlKey||ev.shiftKey||ev.altKey)return
 ev.preventDefault()
 if(item.lang===lang||!languages.includes(item.lang))return
 const url=new URL(location.href)
 lang=item.lang
 url.searchParams.set('lang',lang)
 history.replaceState(null,'',url)
 localize()
 render()
})
window.addEventListener('hashchange',()=>{
 const locale=new URLSearchParams(location.search).get('lang')||'es'
 if(locale!==lang&&languages.includes(locale)){lang=locale;localize()}
 render()
})
window.addEventListener('pagehide',()=>{root.replaceChildren();catalog=levels=done=lesson=level=track=quiz=null;attempts.clear()})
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
 }catch(e){if([401,402,403].includes(e.status))lock(e.status)}
})
start()
