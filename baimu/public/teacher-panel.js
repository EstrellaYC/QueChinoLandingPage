// Teaching records stay on the server. All free text goes through text nodes.
export function createTeacherPanel({el,box,txt,btn,field,pick,link,when,api,levels,chip,order,owner}){
 const root=el('section',{class:'teach','aria-label':'Material y avance'},txt('Abriendo la clase…'))
 const endpoint='teaching?id='+encodeURIComponent(order.id)
 const route='/api/teaching/'
 const focusList={general:'General',negocios:'Negocios',conversacion:'Conversación',viajes:'Viajes',pronunciacion:'Pronunciación',lectura:'Lectura',examen:'Examen HSK'}
 const doc=(file,label,which)=>link(route+file+'?id='+encodeURIComponent(order.id)+(which?'&which='+which:''),label)
 const select=(key,items,value)=>pick(key,items,value,{autocomplete:'off'})
 const note=(name,value,placeholder,rows=2)=>el('textarea',{name,rows,placeholder,autocomplete:'off',maxlength:name==='notes'?2400:1000},value||'')
 const title=t=>el('h3',{},t)
 const fold=(name,...items)=>el('details',{},el('summary',{},name),box('teach-content',...items))
 let busy=false
 async function load(){
  try{paint(await api(endpoint))}catch{root.replaceChildren(txt('No pude abrir el material. Tu reserva sigue igual.'),btn('Intentar otra vez',load,'button light'))}
 }
 function planView(plan,which){
  const resource='/biblioteca.html?lang=es#'+plan.level+'-'+encodeURIComponent(plan.unit)
  return box('teach-plan',title(plan.title),txt(plan.goal),box('pills',doc('guide','Mi guía',which),doc('screen','Para compartir',which)),
   el('a',{href:resource,target:'_blank',rel:'noopener noreferrer',class:'teach-book'},[plan.book,plan.workbook].filter(Boolean).join(' · ')||'Abrir la lección'),
   fold('Ver los 60 minutos',plan.steps.map(step=>box('teach-step',el('strong',{},step.minutes+' min · '+step.title),txt(step.activity))),
     txt('Para la casa · '+plan.homework)))
 }
 function paint(data,action){
  const {record,previous,plan,next,options,history,suggestedKit}=data
  const saved=!!record?.savedAt,kit=record?.kit,prior=previous||{}
  const focus=saved?record.focus:prior.focus||(kit==='negocios'?'negocios':kit==='conversacion'?'conversacion':'general')
  const priorLevel=saved?record.level:prior.level||0
  const status=el('div',{class:'teach-status',role:'status'})
  const top=box('teach-head',box('between',title('Tu clase'),chip(saved?'Avance guardado':'Solo tú','paid')),
    el('strong',{},when(order.start)),order.goal&&txt('“'+order.goal+'”'))
  const today=box('teach-today')
  const task=box('teach-content')
  if(kit){
   today.append(title(kit==='negocios'?'¿Qué pidió el cliente?':'¿Qué te gustaría decir?'),
     box('pills',doc('guide.pdf','Mi guía'),doc('screen.pdf','Para compartir')),
     txt('En Meet, comparte solo la pestaña de la práctica o la prueba.'))
   if(kit==='negocios'&&!saved)today.append(txt('Anotó HSK 3 al pedir grupo. Confírmalo con él antes de guardar el nivel.'))
  }else if(suggestedKit){
   today.append(btn('Vincular guía y práctica',()=>submit({action:'attach',kit:suggestedKit}),'button yellow'),txt('Solo se agregan los archivos de esta reserva.'))
  }else if(!plan){
   today.append(title('¿Qué quiere aprender?'),txt('Pídele un ejemplo en chino sin mostrarle el diálogo. Usa la prueba si necesitas ubicar su nivel.'))
  }
  if(plan)today.append(planView(plan,'plan'))
  today.append(box('pills',doc('placement.pdf','Prueba de nivel'),link('/biblioteca.html?lang=es','Mis libros')))
  if(previous)today.append(fold('La vez pasada · '+when(prior.start),prior.level?chip(levels[prior.level]):null,
   ...[['Ya le sale',prior.strengths],['Repasar',prior.review],['Para hoy',prior.nextGoal],['Apuntes',prior.notes]].filter(x=>x[1]).map(([k,v])=>box('fact',el('small',{},k),txt(v)))))
  const level=select('level',{0:'Por confirmar',...levels},priorLevel)
  const unit=select('unit',{},''),target=select('targetUnit',{},'')
  const autonomy=select('autonomy',{'':'Aún no lo evalué',0:'Con el ejemplo a la vista',1:'Con una pista',2:'Sin ayuda'},saved?record.autonomy:'')
  if(!saved||record.autonomy==null)autonomy.value=''
  function list(active='',wanted=''){
   const items=options?.[level.value]||[]
   for(const [select,value,label] of [[unit,active,'Práctica libre o diagnóstico'],[target,wanted,'Elegir según el avance']]){
    select.replaceChildren(el('option',{value:''},label),...items.map(o=>el('option',{value:o.unit},o.title)))
    if(value&&!items.some(o=>String(o.unit)===String(value)))select.append(el('option',{value},'Lección '+value))
    select.value=value||''
   }
  }
  list(saved?record.unit:plan?.unit||'',saved?record.targetUnit:'')
  level.onchange=()=>list()
  const form=el('form',{class:'teach-form',autocomplete:'off'},
   box('grid2',field('Nivel que observaste',level),field('¿Qué le interesa?',select('focus',focusList,focus))),
   field('¿Qué quiere poder hacer?',note('goal',saved?record.goal:prior.goal||(kit==='negocios'?'Vocabulario en general y conversaciones de negocios':''),'Por ejemplo, hablar con un proveedor.')),
   field('¿Qué practicaron hoy?',unit),field('¿Cómo lo resolvió?',autonomy),
   field('¿Qué ya le sale?',note('strengths',record?.strengths,'¿Qué dijo sin que se lo soplaras?')),
   field('¿Qué le costó trabajo?',note('review',record?.review,'Una palabra, un tono o una frase para repasar.')),
   field('¿Qué quieres practicar la próxima vez?',note('nextGoal',record?.nextGoal,'Si lo dejas en blanco, usaré lo que anotaste arriba.')),
   field('Próxima lección',target),
   field('Apuntes privados',note('notes',record?.notes,'Anota lo que te conviene recordar.',3)),
   txt('Con un nivel confirmado, el panel arma la próxima clase con tus libros. Estos apuntes solo aparecen en el panel docente.'),
   el('button',{class:'button yellow',type:'submit'},'Guardar avance y preparar clase'))
  form.addEventListener('input',()=>{root.dataset.dirty='true'})
  form.addEventListener('submit',e=>{
   e.preventDefault()
   const body=Object.fromEntries(new FormData(form))
   submit({...body,action:'save',level:Number(body.level),autonomy:body.autonomy===''?null:Number(body.autonomy)})
  })
  const log=fold(saved?'Ver o corregir el avance':'Registrar nivel y avance',form)
  if(action==='attach')status.textContent='Guía y práctica vinculadas a la reserva.'
  if(action==='save'){
   status.textContent=next?'Guardado. Ya puedes revisar la siguiente clase.':record?.level?'Avance guardado. Vuelve a abrir la clase para consultar los libros cuando estén disponibles.':'Avance guardado. Confirma el nivel para preparar la siguiente clase.'
  }
  const future=next?box('teach-future',el('strong',{class:'teach-label'},'PRÓXIMA CLASE'),planView(next,'next'),
    txt('Al abrir su siguiente reserva verás esta propuesta. Puedes cambiar la lección al editar el avance.')):null
  task.append(log,status)
  if(future)task.append(future)
  if(history?.length)task.append(fold('Historial de clases · '+history.length,[...history].sort((a,b)=>Date.parse(b.start)-Date.parse(a.start)).map(item=>box('lesson-record',
    el('strong',{},when(item.start)),chip(levels[item.level]||'Nivel por confirmar'),
    item.strengths&&txt('Ya le sale · '+item.strengths),item.review&&txt('Repasar · '+item.review),item.nextGoal&&txt('Siguiente clase · '+item.nextGoal)))))
  root.replaceChildren(top,today,task)
  delete root.dataset.dirty
  if(action&&root.isConnected)(action==='save'?status:top).scrollIntoView({block:'center'})
  async function submit(body){
   if(busy)return
   if(body.action==='attach'&&root.dataset.dirty)return alert('Guarda primero tus apuntes para conservar lo que acabas de escribir.')
   busy=true
   const fields=[...root.querySelectorAll('input,textarea,select,button')]
   fields.forEach(n=>{n.disabled=true})
   status.textContent='Guardando…'
   try{
    const fresh=await api(endpoint,{...body,id:order.id,studentId:owner.id,expectedStart:order.start,revision:record?.revision||0})
    paint(fresh,body.action)
   }catch(err){
    fields.forEach(n=>{n.disabled=false})
    status.textContent='No se guardó. '+err.message+' Tus cambios siguen en pantalla.'
    if(root.isConnected)status.scrollIntoView({block:'center'})
   }finally{busy=false}
  }
 }
 load()
 return root
}
