// Match a question locally. Never use user text as a URL, HTML, a command or a source of prices.
const normal = s=>s.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().trim()
const examples={
 private:['cuanto cuestan las clases','cual es el precio del paquete de doce','cuanto me sale una clase particular','quiero clases individuales','cuanto cuesta aprender chino','how much for private lessons','what are your prices','how much is a package','一对一课程费用','学费多少钱','课包价格'],
 trial:['puedo probar una clase','puedo tomar una clase de muestra','can i try a lesson first','is there a trial lesson','可以先试一节课吗'],
 advice:['busco una asesoria personalizada','quiero reforzar un tema','i need personal coaching','我想要专项辅导'],
 group:['como me apunto al grupo','cuantas personas se necesitan para abrir un grupo','cuando abren un grupo','how many people per group','how can i join a group','小组课怎么报名','几个人开班'],
 interpreting:['necesito un interprete en china','busco traductor para una junta','need an interpreter','can you interpret on site','可以陪同翻译吗'],
 courses:['quiero ir a china de viaje','voy a la feria de canton','quiero aprender para mi primer viaje','i am going to china on business','first trip to china','第一次去中国旅游'],
 schedule:['a que hora tienes clases','cuando tienes tiempo','que dias das clase','hay espacio para manana','cuando puedo tomar clase','what times do you teach','when can i book a class','什么时候可以上课','近期有空吗'],
 change:['puedo mover mi clase','necesito cambiar el dia','puedo cambiar una sola sesion','how do i move a lesson','can i change the time','可以换时间吗'],
 payment:['ya pague pero no aparece mi saldo','ya me cobraron dos veces','como puedo pagar','i paid but my credits are missing','how can i pay','付款后没到账','怎么付钱'],
 level:['no se nada de chino','puedo empezar de cero','como se cual es mi nivel','i have never studied chinese','i am a beginner','零基础能学吗'],
 account:['como me registro','donde veo mis clases','como entro a mi cuenta','where can i see my lessons','how do i sign up','如何查看我的课程'],
 help:['quiero hablar con una persona','como contacto a baimu','necesito ayuda','i need human support','contact baimu','我想找人工客服']
}
// A nearest-example classifier for phrasing variants and typos. Require a close match.
function features(q){
 const out=new Set()
 for(const w of q.match(/[\p{L}\d]+/gu)||[]){
  const token=' '+w+' '
  for(let i=2;i<token.length;i++)out.add(token.slice(i-2,i+1))
 }
 return out
}
const samples=Object.entries(examples).flatMap(([category,qs])=>qs.map(q=>[category,features(q)]))
function nearest(q){
 const terms=features(q)
 let best=.62, topic='unknown'
 for(const [candidate,words] of samples){
  let common=0
  for(const term of terms)if(words.has(term))common++
  const score=2*common/(terms.size+words.size)
  if(score>best){best=score;topic=candidate}
 }
 return topic
}
const paid=/\b(pague|pagado|pagada|cobraron|pagamos|paid|charged|missing credits|pago duplicado|pagar otra vez)\b|已付|已经付|付过|付了|没到账|重复扣款|扣款/
export const asksTrial=q=>/prueba|muestra|probar|\btrial\b|try (?:a|one) (?:class|lesson)|试听|体验课|试课|试一节课/.test(q)
function classify(q){
 if(/@|(?:\d[\s._()-]*){7,}|\bqc-[a-z0-9]+|\b(cvv|cvc|contrasena|password|codigo de recuperacion|recovery code|pin)\s*[:=]|\b(sk|pk)_(test|live)_|密码[是：:]|验证码[是：:]|https?:\/\//.test(q))return 'sensitive'
 if(/reembols|rembols|devolucion|refund|退款|退费|cancel|取消/.test(q))return 'change'
 if(/(?:google )?meet\b|enlace (?:de |para )?(?:mi |la )?clase|lesson link|meeting link|上课链接|入会链接/.test(q)&&!/interpre|口译|翻译/.test(q))return 'platform'
 if(paid.test(q))return 'payment'
 if(/^(hola|hi|hello|buenas|你好|您好)[\s!！.,，?]*$/.test(q))return 'hello'
 if(/prueba (?:de )?(?:nivel|ubicacion|colocacion)|placement test|分级测试/.test(q))return 'level'
 if(asksTrial(q)&&!/grup|group|小班|小组/.test(q))return 'trial'
 if(/compr(ar|o)|adquir(ir|o)|inscribirme|\bbuy\b|purchase|购买|怎么买课|我想买课/.test(q)&&!/grup|group|小班|小组|curso|course|专题|viaj|trip|asesor|coach|口译|interpret|canton|广交会|旅行/.test(q))return 'private'
 if(/idiomas|languages|语种|哪些语言|quiero (aprender|estudiar)|want to learn|我想学|教西班牙语|教中文/.test(q)&&!/precio|cuesta|horario|grup|group|cost|price|小班|小组|多少|interpret|traduc|viaj|travel|旅游|canton|prueba|trial|试听|desde cero|零基础|hsk/.test(q))return 'languages'
 if(/zoom|meet\b|plataforma|video call|上课平台/.test(q)&&/clases?|lessons?|上课/.test(q)&&!/horario|apartas|reserv|availab|预约/.test(q))return 'platform'
 if(/reschedul|reagend|reprogram|cambi\w* (el |mi |de |una |la )?(dia|hora|fecha|clase|sesion)|mover .{0,12}(clase|sesion)|move (my |a |one )?(lesson|class)|change .{0,12}(time|lesson|class)|改期|调课|换时间|改时间|vigencia|caduc|expir|有效期/.test(q))return 'change'
 if(/interpre|traduct|traduccion|translat|junta|consecutiva|simultanea|en sitio|on[ -]?site|zoom|口译|翻译|交传|同传/.test(q))return 'interpreting'
 if(/disponib|horario|agenda|reserv|apartas|hueco|manana a las|cupo|book(ing)?\b|schedule|availab|time zone|slots?\b|google meet|when can|预约|空位|时区|时间表|上课时间|有空/.test(q)&&!/grup|group|小班|小组/.test(q))return 'schedule'
 if(/grup|group|小班|组班|小组|开班|拼班|几人班|几个人|团体/.test(q))return 'group'
 if(/asesor|mentori|coaching|reforzar|辅导/.test(q))return 'advice'
 if(/canton|viaj|turis|feria|trip|travell?|touris|self.paced|广交会|旅游|旅行|自学课|\bcursos\b|\bcourses\b/.test(q))return 'courses'
 if(/nivel|principiant|desde cero|hsk|quiz|examen|beginner|placement|level|零基础|水平|分级|测试/.test(q))return 'level'
 if(/registr|cuenta|sesion|contrasena|mi saldo|mis clases|log[ -]?in|account|sign[ -]?(up|in)|password|balance|注册|登录|账号|账户|余额|密码|我的课/.test(q))return 'account'
 if(/\bpagar\b|pago|tarjeta|factur|stripe|\bpay(ment)?\b|credit card|付款|支付|付钱/.test(q))return 'payment'
 if(/contact|whatsapp|wechat|hablar con|soporte|ayuda|support|human|人工|联系|微信|客服/.test(q))return 'help'
 if(/(^|\s)(1|4|8|12|doce|twelve)([?!. ]|$)|paquete|individual|particular|uno a uno|1[ -]?(a|on)[ -]?1|tarifa|precios?$|cuanto cobras|privat|prices?$|pricing|lesson pack|一对一|课包|学费|节课|节多少钱/.test(q))return 'private'
 if(/clase|mandarin|chino|espanol|lesson|chinese|spanish|课程|西语|西班牙语|中文|汉语/.test(q)&&/precio|dura|cuest|cuant|sale|cost|how much|how long|price|多少钱|多长|多久/.test(q))return 'private'
 return nearest(q)
}

export function answer(question,{config,lang,market,subject}){
 const q=normal(String(question).slice(0,300))
 const T=(es,en,zh)=>({es,en,zh}[lang]||es)
 const topic=classify(q)
 const language=/espanol|spanish|西班牙语|西语/.test(q)?'es':/chino|mandarin|chinese|汉语|中文/.test(q)?'zh':subject
 const region=language==='es'||/usd|dolares|dollars|internacional|international|美元/.test(q)?'intl':/mxn|mexico|pesos|墨西哥/.test(q)?'mx':market
 const t=config.tariffs?.[region]
 const price=cents=>(cents/100).toLocaleString('en-US',{maximumFractionDigits:2})+' '+t.currency.toUpperCase()
 const available=config.commercial&&config.ready&&config.enabledMarkets?.[region]&&!config.beta&&!config.demo
 const closed=T('El pago en esta página aún no está habilitado.','Checkout on this page is not open yet.','本页暂未开放付款。')
 const tax=config.taxMode==='inclusive'?T('IVA incluido cuando aplica.','Includes applicable VAT.','已含适用的增值税。'):''
 const course=language==='es'?T('Español','Spanish','西班牙语'):T('Mandarín','Mandarin','中文')
 const reply=(text,action)=>({topic,text:text.trim(),action,subject:language,market:region})
 const buy=T('Elige tu paquete y entra con tu cuenta o crea una. Paga en línea y reserva con tu saldo en Mis clases.','Choose a pack and sign in or create an account. Pay online and book with your credits in My lessons.','选好课包后登录或注册，在线付款后就能在「我的课程」里用课时预约。')
 if(!t&&['trial','private','advice','group'].includes(topic))return reply(T('No tengo el catálogo disponible. Confirma el precio con Báimù.','The catalog is unavailable. Contact Báimù to confirm pricing.','暂时无法获取价格，请联系白暮确认。'),'support')
 switch(topic){
 case 'hello':return reply(T('¡Hola! Puedo ayudarte con horarios, niveles, grupos, clases individuales o interpretación. ¿Qué quieres saber?','Hi! Ask me about schedules, levels, group or private lessons, or interpreting.','你好！可以问我上课时间、水平、小班、一对一课程或口译方面的问题。'),'')
 case 'languages':return reply(T('Báimù ofrece clases de mandarín y de español. Hay clases individuales y grupos por nivel y horario. Las clases de español usan la tarifa internacional en USD.','Báimù teaches Mandarin and Spanish in private lessons and groups matched by level and schedule. Spanish lessons use international USD pricing.','白暮提供中文和西班牙语课程，可以选一对一，也可以按水平和时间参加小班。西班牙语课按国际标准以美元计价。'),'rates')
 case 'platform':return reply(T('En Mis clases, abre tu próxima clase y usa el enlace de la reserva para entrar a la videollamada. Si el enlace sigue pendiente, vuelve a revisar más tarde.','Open your upcoming lesson in My lessons and use the link in your booking to join the video call. If the link is pending, check back later.','打开「我的课程」中的下一节课，点击预约里的链接加入视频通话。若链接还未生成，请稍后刷新查看。'),'portal')
 case 'private':{
  const count=/\b(doce|twelve)\b|十二/.test(q)?12:Number(q.match(/(?:^|\s|(?<=\p{Script=Han}))(12|8|4|1)(?!\d|,\d)/u)?.[1])
  const plans=Object.entries(t.plans).filter(([n])=>!t.plans[count]||Number(n)===count).map(([n,value])=>{
   const total=n+T(+n===1?' clase':' clases',+n===1?' lesson':' lessons',' 节课')+' · '+(+n>1?T('','','共 '):'')+price(value)
   if(+n===1)return total
   const average=(value%n?'≈ ':'')+price(value/n)+T(' por clase',' per lesson',' / 节')
   return total+T(' en total',' total','')+' ('+average+')'
  })
  const direct=available&&Object.hasOwn(t.plans,count)
  return {...reply(course+T(' uno a uno',' one-to-one','一对一')+' · '+t.lessonMinutes+T(' min',' min',' 分钟')+'\n'+plans.join('\n')+'\n'+tax+' '+(available?buy:closed),direct?'checkout':'rates'),...(direct?{count}:{})}
 }
 case 'group':return reply(course+' · '+T('Grupos de 6 a 8 personas con nivel y horario compatibles. Cada clase dura 60 minutos. Precios por alumno','Groups of 6–8 with matching levels and schedules. Each class is 60 minutes. Per student','6 至 8 人小班，按水平和时间分班。每节 60 分钟，每人学费')+'\n'+Object.entries(t.groups).map(([n,total])=>n+T(' clases',' lessons',' 节课')+' · '+price(total)).join('\n')+'\n'+tax+' '+T('Solicitar lugar no confirma el grupo.','Applying does not confirm a group.','申请后需等待开班确认。'),'group')
 case 'trial':return {...reply(course+' · '+T(
  'Empiezas con una clase individual completa de '+t.lessonMinutes+' minutos por '+price(t.plans[1])+'. Puedes tomar solo esa clase y decidir después si quieres continuar.',
  'You start with a full '+t.lessonMinutes+'-minute private lesson for '+price(t.plans[1])+'. You can take just that lesson and decide later whether to continue.',
  '第一节就是完整的一对一课程，时长 '+t.lessonMinutes+' 分钟，学费为 '+price(t.plans[1])+'。可以先上一节，再决定是否继续。'
 )+'\n'+tax+' '+(available?buy:closed),available?'checkout':'rates'),...(available?{count:1}:{})}
 case 'advice':return reply(course+' · 60 min · '+price(t.mentoring)+'\n'+T('En la solicitud de asesoría, indica qué quieres reforzar y en qué horarios puedes.','In the coaching form, tell me what you want to practice and when you are free.','请在辅导申请表中填写想练习的内容和方便上课的时间。')+' '+tax,'advice')
 case 'schedule':return reply(T('Abre la agenda para ver las clases individuales disponibles en tu zona horaria. Consultar un horario no aparta el lugar. Para reservar necesitas saldo en Mis clases.','Open the live schedule to see private lessons in your time zone. Viewing a slot does not hold it. Use your credits in My lessons to book.','打开课表，查看你所在时区可约的一对一课程。查看不会占位，预约需在「我的课程」中使用课时。'),'availability')
 case 'change':
  if(/reembols|rembols|devolucion|refund|退款|退费|cancel|取消|vigencia|caduc|expir|有效期/.test(q))return reply(T('Revisa las condiciones de tu compra y escribe a Báimù para consultar la vigencia, una cancelación o un reembolso. Esta conversación no cambia tu saldo ni tu reserva.','Check your purchase terms and email Báimù about expiry, cancellation or a refund. This chat does not change your credits or bookings.','请查看购买条款，联系白暮确认有效期、取消或退款事宜。这里不会变更你的课时或预约。'),'support')
  return reply(T('En Mis clases, abre la sesión que quieres mover y revisa los horarios disponibles. Para cancelar o pedir un reembolso, contacta a Báimù. Este chat no modifica reservas.','Open the lesson in My lessons to check alternative times. For cancellations or refunds, contact Báimù. This chat cannot change bookings.','在「我的课程」中打开要改期的课程，查看其他可选时间。取消或退款请联系白暮。这里无法修改预约。'),'portal')
 case 'account':return reply(T('En Mis clases puedes registrarte con tu correo, consultar tu saldo y reservar tus sesiones.','Use your email to sign up in My lessons, check your credits and book sessions.','在「我的课程」用邮箱注册，查看剩余课时并预约。'),'portal')
 case 'payment':return paid.test(q)?reply(T('No pagues otra vez. Revisa tu saldo con la misma cuenta. Si falta el abono, escribe a soporte con la referencia del pago. No envíes datos de tarjeta.','Do not pay twice. Check your balance in the same account. If credits are missing, email support with the payment reference. Do not share card details.','请勿重复付款。用原账号查看余额，若课时未到账，请通过邮件向客服提供付款单号。请勿发送银行卡信息。'),'support'):reply(available?buy:closed,available?'portal':'support')
 case 'interpreting':{
  const site=/en sitio|presencial|planta|on[ -]?site|现场|陪同|工厂/.test(q)
  return reply((site?T('Los proyectos en sitio se cotizan por fechas y ciudad. Vuelos, hospedaje y viáticos van aparte.','On-site work is quoted by city and dates. Flights, lodging and travel expenses are separate.','现场口译按城市和日期报价，机票、住宿和差旅费另计。'):T('La interpretación consecutiva en línea tiene un mínimo de 2 horas por intérprete, incluso para una junta más corta. Son 3,000 MXN o 1,020 RMB. La simultánea se cotiza aparte.','Online consecutive interpreting has a two-hour minimum per interpreter, even for shorter meetings. The minimum is 3,000 MXN or 1,020 RMB. Simultaneous interpreting is quoted separately.','线上交传每位译员至少按 2 小时收费，即 3,000 墨西哥比索或 1,020 元。线上同传另行报价。'))+' '+T('Se suma el IVA aplicable. Báimù debe confirmar disponibilidad.','Applicable VAT is extra. Báimù must confirm availability.','适用的增值税另计，档期需由白暮确认。'),site?'site':'online')
 }
 case 'courses':return reply(T('Para negociar con proveedores, elige Feria de Cantón. Para pedir comida y moverte por China, Mi primer viaje a China. Cada curso tiene 5 lecciones.','Choose Canton Fair for supplier negotiations or My first trip to China for eating out and travel. Each course has five lessons.','想和供应商谈生意，可以选「广交会中文」。想练习点餐、出行，可以选「第一次来中国」。每门课 5 节。'),'courses')
 case 'level':return language==='es'?reply(T('Puedes empezar español desde cero. Indica tu nivel en la solicitud de grupo.','You can start Spanish from scratch. Select your level on the group application.','西班牙语可以从零开始。请在小班申请表中选择你的水平。'),'group'):reply(T('Puedes empezar desde cero. El quiz de mandarín te orienta sobre tu nivel para elegir grupo. No es un certificado HSK.','Beginners are welcome. Take the Mandarin quiz for a placement estimate. It is not an HSK certificate.','零基础也可以学。中文小测可帮你估计分班水平，不能代替 HSK 证书。'),'quiz')
 case 'sensitive':return reply(T('Para protegerte, omití ese mensaje. Pregunta sin datos personales, códigos, enlaces ni datos de pago.','I skipped that message. Ask without personal details, codes, links or payment information.','已略过这条消息。请勿输入个人信息、验证码、链接或付款信息。'),'')
 case 'help':return reply(T('Puedes escribirle directamente a Báimù. Este chat no reenvía la conversación.','You can email Báimù directly. This chat does not forward your messages.','你可以直接给白暮发邮件。这里的对话不会转发。'),'support')
 default:return reply(T('No tengo una respuesta segura. Prueba con precios, horarios o grupos, o escríbele directamente a Báimù.','I’m not sure. Ask about pricing, schedules or groups, or email Báimù directly.','这个问题我不太确定。你可以问学费、时间或小班，也可以直接联系白暮。'),'support')
 }
}
