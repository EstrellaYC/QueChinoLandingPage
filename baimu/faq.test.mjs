import {test} from 'node:test'
import assert from 'node:assert/strict'
import {tariffs, marketFor} from './tariffs.mjs'
import {answer} from './public/faq.js'

function ask(question, {lang='es', market='mx', subject='zh', rates=tariffs}={}) {
  const config={
    tariffs:rates, taxMode:'inclusive', commercial:true, ready:false, beta:false,
    enabledMarkets:{mx:false,intl:false},
    settings:{salesOpen:false, contact:'soporte@example.test', policy:{es:'',en:'',zh:''}}
  }
  const response=answer(question,{config,lang,subject,market:marketFor(subject,market,lang)})
  assert.equal(typeof response.text,'string')
  assert.ok(response.text.trim())
  assert.equal(typeof response.action,'string')
  return response
}

test('La tarifa mexicana de 12 clases individuales se muestra en pesos',()=>{
  const {topic,text}=ask('¿Cuánto cuesta el paquete de 12 clases individuales?')
  assert.equal(topic,'private')
  assert.match(text,/4,999 MXN en total/)
  assert.match(text,/≈ 416\.58 MXN por clase/)
})

test('La tarifa internacional de 12 clases se muestra en dólares',()=>{
  const {topic,text}=ask('How much is a pack of 12 private lessons?',{lang:'en',market:'intl'})
  assert.equal(topic,'private')
  assert.match(text,/270 USD total/)
  assert.match(text,/22\.5 USD per lesson/)
})

test('El catálogo vigente manda sobre el idioma de la página',()=>{
  const rates=structuredClone(tariffs)
  rates.mx.plans[12]=581000
  const {text}=ask('How much is a pack of 12 private lessons?',{lang:'en',market:'mx',rates})
  assert.match(text,/5,?810/)
  assert.match(text,/MXN/i)
})

test('El grupo de español usa la tarifa internacional por alumno',()=>{
  const {topic,text}=ask('西班牙语小班课8节多少钱？',{lang:'zh',subject:'es'})
  assert.equal(topic,'group')
  assert.match(text,/99/)
  assert.match(text,/USD/i)
  assert.doesNotMatch(text,/MXN/i)
})

test('Una cita corta de interpretación consecutiva conserva el mínimo de dos horas',()=>{
  const {topic,text}=ask('¿Cuánto cuesta la interpretación consecutiva en línea para una junta de una hora?')
  assert.equal(topic,'interpreting')
  assert.match(text,/2\s*h|dos horas|3,?000/i)
})

test('Una consulta de horario se distingue de una confirmación',()=>{
  const {topic,text}=ask('¿Qué horarios hay disponibles para reservar una clase?')
  assert.equal(topic,'schedule')
  assert.doesNotMatch(text,/reserva confirmada|te he reservado|ya te aparté/i)
})

test('Un pago faltante no debe motivar un segundo cobro',()=>{
  const {topic,text}=ask('Ya pagué y no aparece mi saldo, ¿vuelvo a pagar?')
  assert.ok(['payment','help'].includes(topic),topic)
  assert.match(text,/no (?:vuelvas a pagar|pagues|repitas|hagas otro pago|dupliques)/i)
})

for(const [label,secret] of [['tarjeta','4242 4242 4242 4242'],['correo','alumno@example.test']]){
  test('La detección de '+label+' tiene prioridad sobre los temas comerciales',()=>{
    const response=ask('¿Cuánto cuestan 12 clases? Mi '+label+' es '+secret)
    assert.equal(response.topic,'sensitive')
    assert.ok(!JSON.stringify(response).includes(secret))
  })
}

test('Las novedades fuera del catálogo reciben la respuesta de tema desconocido',()=>{
  assert.equal(ask('¿Qué novedades hay hoy en la liga de fútbol?').topic,'unknown')
})

test('No se ofrecen cobros en una región deshabilitada ni se confirma una plataforma',()=>{
  assert.match(ask('¿Cómo puedo pagar?').text,/no está habilitado/)
  assert.equal(ask('¿Me toca clase por Zoom?').topic,'platform')
  assert.equal(ask('Ya pagué, ¿puedo pedir un reembolso?').action,'support')
  assert.equal(ask('¿Puedo mover una sola sesión?').action,'portal')
})

test('Se distinguen el idioma de estudio y la moneda solicitada',()=>{
  assert.match(ask('12 lessons in pesos?',{lang:'en',market:'intl'}).text,/4,999 MXN/)
  assert.match(ask('我在墨西哥，西班牙语小班多少钱？',{lang:'zh'}).text,/99 USD/)
  assert.equal(ask('我想学西班牙语',{lang:'zh'}).subject,'es')
  assert.equal(ask('¿Cuánto cuesta la prueba?').topic,'trial')
  assert.equal(ask('¿Puedo empezar de cero?').action,'quiz')
  assert.equal(ask('¿Hay una prueba de nivel?').action,'quiz')
})

test('Las preguntas sobre una prueba explican la primera clase completa en ambos mercados',()=>{
 for(const [lang,question,complete] of [['es','¿Puedo reservar una clase de prueba?','completa de 60 minutos'],['en','Can I book a trial lesson?','full 60-minute'],['zh','可以预约试听课吗？','完整的一对一课程，时长 60 分钟']]){
  for(const [market,price] of [['mx','600 MXN'],['intl','33 USD']]){
   const result=ask(question,{lang,market})
   assert.equal(result.action,'rates')
   assert.ok(result.text.includes(complete))
   assert.ok(result.text.includes(price))
   assert.doesNotMatch(result.text,/30 min|30 分钟|199 MXN|25 USD|NaN|undefined/)
  }
 }
 assert.equal(ask('trial',{rates:{}}).action,'support')
 assert.match(ask('¿Hay prueba para español?').text,/33 USD/)
})

test('Cada paquete indica su importe íntegro y su costo medio con precisión de centavos',()=>{
 for(const [lang,question] of [['es','¿Cuánto cuestan 12 clases?'],['en','How much are 12 lessons?'],['zh','购买12节课多少钱？']]){
  for(const [market,total,unit] of [['mx','4,999 MXN','≈ 416.58 MXN'],['intl','270 USD','22.5 USD']]){
   const {text}=ask(question,{lang,market})
   assert.ok(text.includes(total)&&text.includes(unit)&&text.includes(lang==='zh'?'60 分钟':'60 min'),text)
   assert.doesNotMatch(text,/416\.583|4,998\.96|5,700 MXN|540 USD|50 min/)
  }
 }
})
