import assert from 'node:assert/strict'
import {test} from 'node:test'
import {lessonCatalog,lessonOptions,planNextLesson} from './lesson-planner.mjs'

// Fragmentos sintéticos. Los libros y los datos de alumnos no forman parte del repositorio.
const base={
 id:1,title:'El café',part:'A',page:12,wb:3,goal:'Pedir una taza de café.',
 dialogue:[['喝咖啡吗？','Hē kāfēi ma?','¿Tomas café?'],['好。','Hǎo.','Sí.']],
 note:'Al final, 吗 es breve.',prompts:['Haz una pregunta.','Cambia la bebida.','Anota el pedido.'],
 practice:'Pidan dos bebidas.',homework:'Graba el pedido.'
}
const second={
 ...base,id:'b1',part:'B',title:'El vaso',page:14,wb:42,
 prompts:['Ofrece un vaso de agua.'],bridge:{pronunciation:'Marca el tercer tono en 水.',prompt:'Pide dos vasos.'}
}
const reading={
 id:'c1',part:'C',title:'El menú',page:16,wb:43,
 words:[['水','shuǐ','agua'],['茶','chá','té']],
 reading:{prompts:['¿Qué venden?','¿Qué incluye el menú?','Pide un té.']},
 practice:'Averigua el precio del té.',prompts:['Haz una lista.']
}
const optional=(id,title,route)=>({...base,id,part:undefined,title,route,goal:title,homework:undefined})
const sound={
 id:'f1',title:'Tonos',page:5,wb:91,goal:'Reconocer los tonos.',
 sounds:[{examples:[['买 mǎi   卖 mài','comprar · vender','Marca el tono con la mano.']],prompt:'Escucha dos sílabas.'}],
 prompts:['Anota los tonos.'],practice:'Alternen las dos palabras.'
}
const catalog={levels:[
 {id:1,lessons:[base,second,reading,{...base,id:5},{...base,id:7}],
  extras:[optional('o1','El tren','Viaje'),optional('o10','La cotización','Negocios')],sounds:[sound]},
 {id:7,lessons:[base,second]}
]}
const plan=fields=>planNextLesson({catalog,level:1,...fields})

test('La biblioteca privada usa la última edición completa y comparte solo la lectura de cada versión',async()=>{
 let reads=0,ready=false
 const source={
  version:'nueva',ready:async()=>ready,
  read:async id=>{
   assert.equal(id,'lessons')
   reads++
   return new Response(JSON.stringify(catalog)).body
  },
  previous:{version:'anterior',ready:async()=>true,read:async()=>JSON.stringify({levels:[catalog.levels[0]]})}
 }
 assert.equal((await lessonCatalog(source)).levels.length,1)
 ready=true
 const editions=await Promise.all([lessonCatalog(source),lessonCatalog(source)])
 assert.deepEqual(editions[0],JSON.parse(JSON.stringify(catalog)))
 assert.equal(editions[0],editions[1])
 assert.equal(reads,1)
 assert.deepEqual(await lessonCatalog({...source}),editions[0])
 assert.equal(reads,1)
})

test('Un fallo de la biblioteca no revela otra edición ni bloquea el siguiente intento',async()=>{
 await assert.rejects(lessonCatalog())
 await assert.rejects(lessonCatalog({ready:async()=>false}))
 await assert.rejects(lessonCatalog({version:'falla',read:async()=>'{}'}))
 const data=await lessonCatalog({version:'falla',read:async()=>JSON.stringify(catalog)})
 assert.equal(data.levels.length,2)
})

test('Solo ofrece identificadores válidos del volumen y permite corregir la selección',()=>{
 assert.deepEqual(lessonOptions(1,catalog).map(x=>x.unit),['1','b1','c1','5','7','o1','o10','f1'])
 assert.deepEqual(lessonOptions(0,catalog),[])
 assert.equal(plan({level:0}),null)
 assert.equal(planNextLesson({level:1}),null)
 for(const input of [{unit:'6'},{targetUnit:'1A'},{targetUnit:'f1',level:7}])assert.throws(()=>plan(input),RangeError)
 assert.equal(plan({unit:'',targetUnit:''}).unit,'1')
 assert.equal(plan({unit:'1',targetUnit:'o10',review:'las cifras',autonomy:0}).unit,'o10')
})

test('Avanza sin inventar la sesión 6, evita repeticiones y conserva el nivel al terminar',()=>{
 assert.equal(plan({unit:'5'}).unit,'7')
 assert.equal(plan({unit:'1',autonomy:2,review:'Sin pendientes.'}).unit,'b1')
 assert.equal(plan({unit:'1',history:[{level:1,unit:'b1'}]}).unit,'c1')
 assert.equal(plan({unit:'1',history:[{level:7,unit:'b1'}]}).unit,'b1')
 assert.equal(plan({unit:'',history:[{level:1,unit:'b1'}]}).unit,'c1')
 const end=plan({level:7,unit:'b1',history:[{level:7,unit:'1',autonomy:1}]})
 assert.equal(end.mode,'consolidate')
 assert.equal(end.level,7)
 assert.equal(end.unit,'1')
})

test('Una dificultad activa repaso y cambia la consigna cuando se vuelve a trabajar la misma página',()=>{
 for(const field of [{autonomy:0},{review:'tonos'},{notes:'Le cuesta reconocer la pregunta.'}]){
  const repeated=plan({unit:'1',...field})
  assert.equal(repeated.mode,'review')
  assert.equal(repeated.unit,'1')
  assert.match(repeated.teacherGuide,/Cambia la bebida/)
  assert.ok(repeated.steps[0].minutes>plan({unit:'1'}).steps[0].minutes)
 }
 const cue=plan({unit:'1',autonomy:1})
 assert.equal(cue.unit,'b1')
 assert.equal(cue.mode,'advance')
 assert.equal(cue.steps[0].title,'Repaso')
 assert.ok(cue.steps[0].minutes>plan({unit:'1',autonomy:2}).steps[0].minutes)
 assert.match(cue.teacherGuide,/una sola pista/)
})

test('Conserva personajes y papeles de la lección y deja en blanco los teléfonos',()=>{
 const practice='Yuchen interpreta a A y Báimù a B.\nA dicta la serie y B la repite.'
 const dialogue=[['白暮，你好！','Báimù, nǐ hǎo!','¡Hola, Báimù!'],['一二三四五六七。','yī èr sān sì wǔ liù qī.','1234567.']]
 const material=plan({catalog:{levels:[{id:1,lessons:[{...base,practice,dialogue}]}]}}).studentMaterial
 assert.ok(material.includes(practice))
 assert.match(material,/白暮，你好！/)
 assert.doesNotMatch(material,/1234567|一二三四五六七|yī èr sān sì wǔ liù qī/)
})

test('Ajusta la propuesta al propósito, a las notas y al tipo de lección',()=>{
 for(const [focus,id] of [['negocios','o10'],['viajes','o1'],['lectura','c1'],['pronunciacion','f1']]){
  assert.equal(plan({focus}).unit,id)
 }
 assert.equal(plan({goal:'Quiero pedir una cotización'}).unit,'o10')
 assert.equal(plan({nextGoal:'Llegar en tren'}).unit,'o1')
 assert.match(plan({unit:'1',strengths:'Lectura'}).teacherGuide,/localice dos caracteres/)
 assert.match(plan({unit:'1',review:'Tonos'}).correction,/con la mano/)
 assert.match(plan({targetUnit:'b1',focus:'pronunciacion'}).correction,/tercer tono/)
 assert.equal(plan({targetUnit:'c1'}).dialogue[0].pinyin,'shuǐ')
 assert.deepEqual(plan({targetUnit:'f1'}).dialogue[0],{zh:'买 · 卖',pinyin:'mǎi · mài',es:'comprar · vender'})
})

test('En pronunciación distingue los temas específicos de la introducción a la sílaba',()=>{
 const sounds=[
  {...sound,title:'La sílaba y el tono',goal:'Contar las sílabas y marcar el tono.'},
  {...sound,id:'f8',title:'Finales nasales en n y ng',goal:'Reconocer cada final.'},
  {...sound,id:'f10',title:'Tonos del mandarín',goal:'Colocar las marcas en las vocales.'}
 ]
 const input={catalog:{levels:[{id:1,lessons:[base],sounds}]},focus:'pronunciacion'}
 assert.equal(plan({...input,goal:'Practicar los tonos'}).unit,'f10')
 assert.equal(plan({...input,goal:'Distinguir n y ng'}).unit,'f8')
})

test('El material compartible solo utiliza el contenido de la lección',()=>{
 const a=plan({targetUnit:'b1',strengths:'Escucha',notes:'Orden de las palabras'})
 const b=plan({targetUnit:'b1',strengths:'Tonos',notes:'Lectura'})
 assert.notEqual(a.teacherGuide,b.teacherGuide)
 assert.equal(a.studentMaterial,b.studentMaterial)
})

test('Cada ficha cita ambas páginas y entrega 60 minutos de actividades sin copiar las notas privadas',()=>{
 for(const level of [1,7])for(const {unit} of lessonOptions(level,catalog)){
  const privateText='dato-reservado@example.invalid'
  const guide=plan({level,targetUnit:unit,goal:privateText,notes:privateText,strengths:privateText,
   nextGoal:privateText,review:privateText,history:[{level,unit,notes:privateText}]})
  assert.equal(guide.steps.reduce((sum,x)=>sum+x.minutes,0),60)
  for(const field of ['book','workbook','goal','practice','homework']){
   assert.ok(guide[field]&&guide.teacherGuide.includes(guide[field]))
   assert.ok(guide.studentMaterial.includes(guide[field]))
  }
  assert.ok(guide.dialogue.every(d=>d.zh&&d.pinyin&&d.es))
  assert.ok(guide.teacherGuide.includes(guide.correction))
  assert.doesNotMatch(guide.studentMaterial,/Corrección|Registra si/)
  assert.ok(!JSON.stringify(guide).includes(privateText))
 }
 const item=plan({unit:'1'})
 assert.match(item.book,/Vol\. 1 · p\. 14$/)
 assert.match(item.workbook,/Vol\. 1 · p\. 42$/)
 item.dialogue[0].zh='cambio manual'
 assert.equal(plan({unit:'1'}).dialogue[0].zh,base.dialogue[0][0])
})
