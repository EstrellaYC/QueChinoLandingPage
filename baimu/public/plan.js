// The assistant can describe a learner's needs. Only the catalog decides the amount.
import {answer} from './faq.js'

export const goals=['private','trial','group','single','advice','fair','trip']
export const clean=q=>q.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().trim()
export const asksPlan=q=>/recomiend|recomend|me conviene|elegir|que (plan|paquete) (elijo|elegir|escojo)|help me choose|recommend|which (plan|pack)|适合我|推荐|怎么选/.test(clean(q))

export function extractLocal(message,current){
 const q=clean(message),p={...current}
 if(/grup|group|小班|小组/.test(q))p.goal='group'
 else if(/prueba|probar|trial|试听/.test(q))p.goal='trial'
 else if(/asesori|reforzar|coaching|辅导/.test(q))p.goal='advice'
 else if(/una (clase|sesion) suelta|solo una (sesion|clase)|single lesson|one lesson only|只上一次/.test(q))p.goal='single'
 else if(/privad|individual|uno a uno|private|one.to.one|一对一/.test(q))p.goal='private'
 else if(/canton|广交会/.test(q))p.goal='fair'
 else if(/viaj|turis|trip|travel|旅游|旅行/.test(q))p.goal='trip'
 const pace=q.match(/\b(1|una?|once|one|2|dos|twice|two|3|tres|three)(?:\s*(?:vez|veces|clases?|classes|times?|lessons?))?\s*(?:(?:por|a la|per|a|each|cada)\s*|\/)?(?:semana|week)/)
 const han=q.match(/(?:每|一)(?:周|星期)\s*([一二两三123])\s*(?:次|节)/)
 if(pace||han){
  const f=pace?.[1]||han?.[1]
  p.pace=Number(f)||({un:1,una:1,one:1,once:1,一:1,dos:2,twice:2,two:2,两:2,二:2,tres:3,three:3,三:3})[f]
  p.goal??='private'
 }
 const budget=q.replace(/(?<=\d),(?=\d{3}\b)/g,'').match(/(?:presupuesto(?: de)?|hasta|tope(?: de)?|budget(?: of)?|up to|预算|\$)\s*\$?\s*(\d{1,6})(?![.\d])|(\d{1,6})\s*(?:mxn|pesos|usd|dollars|dolares|美元|墨西哥比索)/)
 if(budget)p.budget=Number(budget[1]||budget[2])
 else if(/sin (tope|limite)|omitir|no limit|skip|不限|跳过/.test(q))p.budget=-1
 return p
}

// For one month of individual lessons, never upsell above the requested pace or ceiling.
export function suggest(p,ctx){
 const {config,lang,market,subject}=ctx
 const T=(es,en,zh)=>({es,en,zh}[lang]||es)
 const tariff=config.tariffs?.[market]
 const option=(key,label)=>[key,label]
 const result=(text,more={})=>({text,market,subject,...more})
 const support=()=>result(T('Consulta las opciones directamente con Báimù.','Ask Báimù about your options.','请直接联系白暮咨询。'),{action:'support'})
 if(!tariff)return support()
 const price=cents=>(cents/100).toLocaleString('en-US')+' '+tariff.currency.toUpperCase()
 const langName=subject==='es'?T('Español','Spanish','西班牙语'):T('Mandarín','Mandarin','中文')
 if(!p.goal)return result(langName+' · '+T('¿Qué buscas en este momento?','What would you like to do?','你现在的学习目标是什么？'),{
  step:'goal',choices:[
   option('private',T('Estudiar uno a uno','Study one-to-one','一对一学习')),
   option('trial',T('Clase de prueba','Trial lesson','试听课')+' · '+price(tariff.trial)),
   option('group',T('Unirme a un grupo','Join a group','参加小班')),
   option('single',T('Tomar una sola clase','Take one lesson','只上一节课')),
   option('advice',T('Reforzar un tema','Focus on one skill','专项辅导')),
   ...(subject==='zh'?[option('fair',T('Ir a la Feria de Cantón','Attend Canton Fair','参加广交会')),option('trip',T('Viajar a China','Travel to China','去中国旅行'))]:[])
  ]})
 if(['trip','fair'].includes(p.goal)){
  if(subject!=='zh')return support()
  return p.goal==='fair'?result(T('Para la Feria de Cantón empezaría con el curso de 5 lecciones sobre muestras, precios y entregas. Pide el programa y el precio antes de decidir.','For Canton Fair, start with the five lessons on samples, prices and deliveries. Ask for the syllabus and fee first.','建议先了解广交会课程，5 节课练习询样、谈价和交货。报名前请确认大纲和学费。'),{action:'quote:fair'}):result(T('Para un primer viaje te recomiendo el curso de 5 lecciones sobre comida y transporte. Pide el programa y el precio antes de decidir.','For your first trip I’d start with the five lessons on food and transportation. Ask for the syllabus and fee first.','首次旅行可以先了解 5 节出行中文课，练习点餐和出行。报名前请确认大纲和学费。'),{action:'quote:trip'})
 }
 const within=cents=>p.budget==null||p.budget===-1||cents<=p.budget*100
 if(['group','trial','advice'].includes(p.goal)){
  const total=({group:tariff.groups[8],trial:tariff.trial,advice:tariff.mentoring})[p.goal]
  if(!within(total))return support()
  return answer(({group:'grupo',trial:'prueba',advice:'asesoría'})[p.goal],ctx)
 }
 if(!['single','private'].includes(p.goal))return support()
 if(p.goal==='private'&&![1,2,3].includes(p.pace))return result(T('En las próximas 4 semanas, ¿cuántas clases podrías tomar por semana?','Over the next 4 weeks, how many lessons could you take per week?','接下来 4 周，你每周能上几节课？'),{
  step:'pace',choices:[1,2,3].map(n=>option(n,n+T(n===1?' clase':' clases',n===1?' lesson':' lessons',' 节课')))})
 const wanted=p.goal==='single'?1:p.pace*4
 if(p.goal==='private'&&p.budget==null)return result(T('¿Cuánto quieres gastar como máximo en esas 4 semanas? Elige un tope o escribe «hasta 2500» en tu moneda','What is your maximum total for all 4 weeks? Choose a cap or type “up to 300” in','这 4 周的总预算是多少？可以选一个上限，也可以直接输入「预算 300」，币种')+' · '+tariff.currency.toUpperCase(),{
  step:'budget',choices:[...[1,4,8,12].filter(n=>n<=wanted).map(n=>option(tariff.plans[n]/100,price(tariff.plans[n]))),option(-1,T('Sin tope','No limit','不限'))]})
 const count=[12,8,4,1].find(n=>n<=wanted&&within(tariff.plans[n]))
 if(!count){
  if(!within(tariff.trial))return result(T('No veo una clase dentro de tu presupuesto. Puedes empezar con el material gratuito.','No lesson fits this budget. You can start with free practice materials.','暂无符合预算的课程，可以先使用免费学习资料。'),{action:'materials'})
  return answer('prueba',ctx)
 }
 const reason=count<wanted?T('A tu ritmo necesitarías '+wanted+' clases. Para respetar tu presupuesto, empezaría con menos sesiones.','Your pace adds up to '+wanted+' lessons. Start with fewer to stay within budget.','按你的计划需要 '+wanted+' 节课。建议先少上几节，控制预算。'):count===1?T('Si solo necesitas una sesión, compra una clase suelta.','For a one-time session, choose a single lesson.','只上一次的话，建议选单节课。'):T('Con '+p.pace+(p.pace===1?' clase':' clases')+' por semana durante 4 semanas, te recomiendo este paquete.','For '+p.pace+(p.pace===1?' lesson':' lessons')+' a week over 4 weeks, this pack fits your pace.','按每周 '+p.pace+' 节课、连续 4 周的计划，建议选这个课包。')
 const unit=price(tariff.plans[count]/count)
 const details=answer('paquete '+count,ctx)
 return result(reason+'\n\n'+details.text+(count>1?'\n'+unit+T(' por clase',' per lesson',' / 节课'):''),{count,action:'plan'})
}
