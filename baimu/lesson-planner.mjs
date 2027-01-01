// Solo se importa en el servidor. El catálogo pertenece a la biblioteca privada.
// La caché conserva una edición, nunca los avances o las guías de alumnos.
let cached

async function readLessons(source){
 const catalog=await new Response(await source.read('lessons')).json()
 if(!Array.isArray(catalog?.levels)||!catalog.levels.length)throw Error('Catálogo de lecciones incompleto')
 return catalog
}

export async function lessonCatalog(source){
 // Misma edición activa que libraryRoute, incluso mientras se instala una nueva.
 if(source?.ready&&!await source.ready()){
  source=source.previous
  if(!source||!await source.ready())throw Error('La biblioteca está en preparación')
 }
 if(!source?.read)throw Error('No se pudo abrir la biblioteca')
 const {version}=source
 if(!version)return readLessons(source)
 if(cached?.version===version)return cached.pending
 const pending=readLessons(source)
 cached={version,pending}
 try{return await pending}
 catch(error){
  if(cached?.pending===pending)cached=undefined
  throw error
 }
}

function unitsFor(level,catalog){
 const volume=catalog?.levels?.find(item=>item.id===level)
 if(!volume||level<1||level>7)return []
 return [...(volume.lessons||[]),...(volume.extras||[]),...(volume.sounds||[])]
}

const key=lesson=>String(lesson.id)
const digits=lesson=>key(lesson).replace(/^[ofbc]/,'').padStart(2,'0')
function code(lesson){
 const prefix=lesson.sounds?'P':lesson.route?'E':'U'
 return prefix+digits(lesson)+(lesson.part||'')
}

export function lessonOptions(level,catalog){
 return unitsFor(Number(level),catalog).map(lesson=>({unit:key(lesson),title:code(lesson)+' · '+lesson.title}))
}

const normalize=value=>typeof value==='string'?value.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').trim():''
const noIssue=/^(?:no|ningun[oa]?|nada|todo bien|sin pendientes?|sin dificultades?|ningun[oa]? pendiente|no hay pendientes?|ningun[oa]? por ahora|nada por ahora|nada que repasar)[.!]*$/
const needsHelp=/\b(?:le cuesta|se confunde|confunde|se atora|necesita (?:apoyo|repasar|ayuda)|se le dificulta|no (?:pudo|logro|distingu[eio]+|recuerda))\b/

// Las coincidencias solo eligen material. El texto del expediente nunca se
// inserta en el plan ni en la ficha que se puede entregar al alumno.
function keywords(text){
 const words=normalize(text).match(/[a-z]{4,}|\b(?:ng|zh|sh|ch)\b|\p{Script=Han}+/gu)||[]
 const stop=/^(?:para|poder|pedir|bien|otra|otro|como|quiero|necesita|aprender|clase|proxima|chino|mandarin|practicar|mejorar|repasar|trabajar|hablar|tiene|hace|hacer|puede|cuando|sobre|esta|este|todas|todos|unas|unos|usar|debe)$/
 return [...new Set(words.filter(word=>!stop.test(word)))].slice(0,20)
}

function topicScore(lesson,terms){
 if(!terms.length)return 0
 const words=text=>normalize(text).match(/[a-z]+|\p{Script=Han}+/gu)||[]
 const title=words(lesson.title)
 // B y C heredan como meta el título de A. La consigna expresa la tarea real.
 const objective=words(lesson.reading?.prompts?.[2]||lesson.bridge&&lesson.prompts?.[0]||lesson.goal)
 const examples=words([...(lesson.words||[]).flat(),...(lesson.dialogue||[]).flat()].join(' '))
 let score=0
 for(const term of terms){
  if(objective.includes(term))score+=5
  else if(title.includes(term))score+=4
  else if(examples.includes(term))score+=2
  else if(/\p{Script=Han}/u.test(term)){
   if(examples.some(word=>word.includes(term)))score+=2
  }else if(term.length>=5&&term.endsWith('s')){
   const stem=term.slice(0,-1)
   if(title.includes(stem)||objective.includes(stem)||examples.includes(stem))score++
  }
 }
 return Math.min(score,8)
}

function trackScore(lesson,focus){
 switch(focus){
  case 'pronunciacion':return lesson.sounds?9:lesson.bridge?.pronunciation?3:0
  case 'lectura':return lesson.reading?7:0
  case 'negocios':return lesson.route==='Negocios'?7:lesson.route==='Trabajo'?4:0
  case 'viajes':return lesson.route==='Viaje'?7:0
  case 'conversacion':return lesson.dialogue?2:0
  default:return 0
 }
}

function chooseLesson(units,input,history){
 const {unit,targetUnit,review,autonomy,notes,focus,nextGoal,goal}=input
 const find=id=>units.find(item=>key(item)===String(id))
 const current=unit?find(unit):find(history[0]?.unit)
 const manual=targetUnit?find(targetUnit):null
 if((unit&&!current)||(targetUnit&&!manual))throw RangeError('La lección no pertenece al volumen elegido')
 const previous=new Set(history.map(record=>String(record.unit)))
 if(current)previous.add(key(current))
 const pending=normalize(review)
 const reviewNeeded=autonomy===0||!!(pending&&!noIssue.test(pending))||needsHelp.test(normalize(notes))
 if(manual)return {lesson:manual,mode:previous.has(key(manual))?'review':current?'advance':'start',current,reviewNeeded}
 if(current&&reviewNeeded)return {lesson:current,mode:'review',current,reviewNeeded}

 const start=units.indexOf(current)+1
 const ordered=[...units.slice(start),...units.slice(0,start)]
 const unused=ordered.filter(lesson=>!previous.has(key(lesson)))
 // Tras completar el volumen se retoma una clase que necesitó apoyo sin subir de nivel.
 if(!unused.length){
  const prior=history.find(record=>[0,1].includes(record.autonomy)&&find(record.unit)&&find(record.unit)!==current)
  return {lesson:find(prior?.unit)||ordered[0],mode:'consolidate',current,reviewNeeded}
 }
 const next=keywords(nextGoal),aim=keywords(goal),hints=keywords(reviewNeeded?review:notes)
 let best=-1,lesson
 for(const option of unused){
  const score=trackScore(option,focus)+topicScore(option,next)*4+topicScore(option,aim)*2+topicScore(option,hints)
  if(score>best){best=score;lesson=option}
 }
 return {lesson,mode:current?'advance':'start',current,reviewNeeded}
}

// Se conservan los personajes del curso y el reparto de papeles.
function classroomText(text=''){
 return text.replace(/\d{7,}/g,'___').trim()
}

function example([zh,pinyin='',es='']){
 // La lección de teléfonos se completa con una serie inventada en clase.
 if(/\d{7,}/.test(es)){
  zh=zh.replace(/[零一二三四五六七八九幺]{7,}/g,'___')
  pinyin=pinyin.replace(/(?:(?:^|\s)(?:líng|yī|yāo|èr|sān|sì|wǔ|liù|qī|bā|jiǔ)){7,}/gi,' ___')
 }
 return {zh:classroomText(zh),pinyin:classroomText(pinyin),es:classroomText(es)}
}

function soundExample([pair,meaning]){
 const parts=pair.split(/\s{2,}/).map(word=>word.split(/\s+/))
 return example([parts.map(([zh])=>zh).join(' · '),parts.map(([, ...py])=>py.join(' ')).join(' · '),meaning])
}

function materials(lesson,turn,focus){
 const {reading,bridge,sounds,words,dialogue,prompts=[]}=lesson
 const task=classroomText(lesson.practice)
 if(sounds?.length){
  const entries=sounds.map((part,i)=>part.examples[(turn+i)%part.examples.length])
  return {
   goal:lesson.goal,dialogue:entries.map(soundExample),
   label:'Sonidos',prompt:sounds[turn%sounds.length].prompt,
   correction:entries.map(entry=>entry[2]).join(' '),practice:task,
   homework:prompts[turn%prompts.length]
  }
 }
 if(reading){
  const cues=reading.prompts
  const selected=[...words.slice(turn%words.length),...words.slice(0,turn%words.length)].slice(0,3)
  return {
   goal:'Leer «'+lesson.title+'» y responder en chino con una frase que el texto permita comprobar.',
   dialogue:selected.map(example),label:'Expresiones del texto',prompt:cues[0],
   correction:'Pide que señale la frase que respalda su respuesta. Luego pregunta «'+cues[1]+'»',
   practice:task||prompts[0],homework:cues[2]||prompts[0]
  }
 }
 if(bridge){
  // El campo goal de la parte B solo nombra la unidad principal.
  return {
   goal:classroomText(prompts[0]),dialogue:dialogue.map(example),label:'Diálogo',
   prompt:'Lean cada turno. Tapen la segunda línea y ensayen una respuesta que conserve el sentido.',
   correction:focus==='pronunciacion'?bridge.pronunciation:turn%2&&lesson.contrast?lesson.contrast:lesson.note,
   practice:'Representen el diálogo. Luego resuelvan la consigna de la meta sin leer el ejemplo.',
   homework:classroomText(bridge.prompt)
  }
 }
 return {
  goal:lesson.goal,dialogue:dialogue.map(example),label:'Diálogo',
  prompt:classroomText(prompts[turn%Math.min(3,prompts.length)]||lesson.practice),
  correction:lesson.note,practice:task,homework:classroomText(lesson.homework||prompts[(turn+1)%prompts.length])
 }
}

const skills=[
 [/\b(?:tonos?|tonal|pronuncia\w*|entonacion|silabas?|pinyin|sonidos?)\b/,'Di el ejemplo despacio, marca el tono con la mano y repítelo a velocidad normal.'],
 [/\b(?:lectura|leer|lee|caracter\w*|hanzi|escritura|escrib\w*|trazos?)\b/,'Tapa el pinyin y pide que localice dos caracteres conocidos. Comprueben juntos cómo suenan.'],
 [/\b(?:escuch\w*|comprension|auditiv\w*|oido)\b/,'Lee el ejemplo sin mostrarlo y pide que identifique una palabra al oído. Compruébenla en el libro.'],
 [/\b(?:gramatica|orden|estructura\w*|particulas?|sintaxis)\b/,'Separa la frase en bloques. Pide que los acomode y compruebe el orden con el ejemplo.'],
 [/\b(?:vocabulario|palabras?|memoria|lexico)\b/,'Muestra una expresión en chino, pide el significado y luego prueba en sentido inverso.'],
 [/\b(?:numeros?|cifras?|precios?|horas?|fechas?|cantidades)\b/,'Pide que anote el dato al escucharlo y lo diga en voz alta. Compárenlo con la página.'],
 [/\b(?:hablar|fluidez|conversacion|oral|dialogo)\b/,'Pide una respuesta breve sin leer. Espera a que termine antes de dar una pista.']
]
const strategy=text=>skills.find(([pattern])=>pattern.test(normalize(text)))?.[1]

function exitCheck(level,lesson){
 if(lesson.sounds)return 'Lee cinco ejemplos en desorden. Anota cuántos reconoce al primer intento y cuál necesita oír otra vez.'
 if(lesson.reading)return 'Pide una respuesta sin consultar la traducción y comprueba si puede señalar la frase que la respalda.'
 if(level<=2)return 'Repite la situación sin enseñar el texto. Comprueba si logra responder dos veces sin leer el pinyin.'
 if(level<=4)return 'Cambia un dato del intercambio y comprueba si ajusta la respuesta sin perder el sentido.'
 return 'Pide una segunda versión con una precisión adicional. Comprueba si mantiene el sentido y explica su elección de palabras.'
}

function stepsFor(data,choice,input,turn){
 const {level,autonomy,strengths,focus,review,notes,nextGoal}=input
 const {mode,current,lesson,reviewNeeded}=choice
 const revisiting=mode==='review'||mode==='consolidate'
 const reviewFirst=reviewNeeded||revisiting||autonomy===1
 const times=reviewFirst?[12,8,10,10,15,5]:[6,10,12,9,18,5]
 const opener=current?'Retoma «'+current.title+'».':'Abre la lección en el libro.'
 const first=strategy(strengths)||(revisiting?'Pide un primer intento con el libro cerrado. Toma nota del punto donde hace falta ayuda.':'Pregunta qué reconoce antes de mostrar la traducción.')
 const model=autonomy===0?'Haz una demostración breve. Repítanla juntos y deja un turno sin apoyo.':
  autonomy===1?'Espera unos segundos antes de dar una sola pista. En el segundo intento retírala.':
  level<=2?'Escuchen primero. Muestra el pinyin solo para comprobar la pronunciación.':
  'Pide una primera versión sin traducción y comparen después las dos versiones.'
 const cue=strategy(review)||strategy(notes)||strategy(nextGoal)
 const correction=classroomText(data.correction)+' '+(cue&&cue!==first?cue:'Señala un solo detalle. Pide otro intento y escucha qué cambió.')
 const retry=turn%2?'Al terminar, repitan la parte que les costó más trabajo.':'Hagan un último intento con el libro cerrado.'
 const approach=focus==='examen'?'Reserven el último intento para resolverlo sin pistas y revisar el resultado.':retry
 const activities=[
  [reviewFirst?'Repaso':'Para empezar',opener+' '+first],
  [data.label,model+'\n'+lines(data.dialogue)],
  [lesson.sounds?'Escucha guiada':lesson.reading?'Lectura guiada':lesson.bridge?'Ensayo con apoyo':'Trabajo en el cuaderno',data.prompt],
  ['Corrección',correction],
  ['Práctica en pareja',data.practice+' '+approach],
  ['Cierre',exitCheck(level,lesson)+' Registra si necesitó el ejemplo, una pista o ninguna ayuda.']
 ]
 return activities.map(([title,activity],i)=>({title,activity,minutes:times[i]}))
}

const lines=dialogue=>dialogue.map(row=>[row.zh,row.pinyin,row.es].filter(Boolean).join(' · ')).join('\n')

export function planNextLesson(input={}){
 const level=Number(input.level)
 const units=unitsFor(level,input.catalog)
 if(!units.length)return null
 const history=(Array.isArray(input.history)?input.history:[]).filter(record=>Number(record?.level)===level&&record.unit)
 const choice=chooseLesson(units,input,history)
 const {lesson,mode}=choice
 const unit=key(lesson)
 const turn=history.filter(record=>String(record.unit)===unit).length+Number(String(input.unit)===unit)
 const {title,page,wb}=lesson
 if(!Number.isInteger(page)||!Number.isInteger(wb)||page<1||wb<1)throw Error('La lección no tiene páginas verificadas')
 const data=materials(lesson,turn,input.focus)
 const {goal,dialogue,practice,homework}=data
 const steps=stepsFor(data,choice,{...input,level},turn)
 const correction=steps[3].activity
 const book='Libro del alumno · Vol. '+level+' · p. '+page
 const workbook='Cuaderno de ejercicios · Vol. '+level+' · p. '+wb
 const heading=code(lesson)+' · '+title+'\n'+book+'\n'+workbook
 const teacherGuide=[
  heading,'Meta\n'+goal,
  ...steps.map(step=>step.minutes+' min · '+step.title+'\n'+step.activity),
  'Tarea\n'+homework
 ].join('\n\n')
 // Construir la ficha por separado, sin copiar texto de la guía privada.
 const studentMaterial=[
  heading,'Meta\n'+goal,data.label+'\n'+lines(dialogue),'Práctica\n'+practice,'Tarea\n'+homework
 ].join('\n\n')
 return {level,unit,mode,title,goal,book,workbook,dialogue,steps,correction,practice,homework,teacherGuide,studentMaterial}
}
