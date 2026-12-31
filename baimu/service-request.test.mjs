import {test} from 'node:test'
import assert from 'node:assert/strict'
import {requestPayload,requestForm,sendRequest} from './public/service-request.js'
import {answer} from './public/faq.js'
import {tariffs} from './tariffs.mjs'

const sample=values=>new Map(Object.entries({name:'  Ana López  ',email:'ana@example.test',message:'Mi próxima reunión en China',consent:'on',...values}))
const options={subject:'zh',lang:'es',type:'group'}
const schedule={when:'Martes de 17 a 19',zone:'America/Mexico_City'}
const classForm=sample({...schedule,level:'HSK 2'})
test('La solicitud guarda el servicio y el contexto sin abrir el cobro ni guardar datos extra',()=>{
 for(const [type,service] of [['group','group'],['advice','mentoring'],['trip','course'],['fair','course'],['online','interpretation'],['site','interpretation']]){
  const data=type==='group'||type==='advice'?classForm:service==='course'?sample({}):sample({...schedule,where:'Shenzhen',languages:'ES / ZH'})
  const payload=requestPayload({...options,type},data)
  assert.deepEqual(Object.keys(payload).sort(),['consent','details','email','lang','name','service'])
  assert.equal(payload.service,service)
  assert.equal(payload.name,'Ana López')
  assert.equal(payload.consent,true)
  if(service!=='course')assert.match(payload.details,/Martes de 17 a 19.*\n.*America\/Mexico_City/)
  if(service==='group'||service==='mentoring')assert.match(payload.details,/Mandarín\nNivel · HSK 2/)
  if(service==='interpretation')assert.match(payload.details,/Shenzhen\nIdiomas · ES \/ ZH/)
 }
 assert.equal(requestPayload({...options,type:'one'},classForm),null)
 for(const key of ['name','email','message','consent','when','zone','level']){
  const data=new Map(classForm)
  data.delete(key)
  assert.equal(requestPayload(options,data),null,key)
 }
 assert.equal(requestPayload({...options,type:'fair'},sample({message:'a'.repeat(1201)})),null)
})

test('Los formularios conservan la selección del quiz, se traducen e incluyen privacidad',()=>{
 for(const [i,lang] of ['es','en','zh'].entries()){
  const args={...options,lang,T:(...a)=>a[i],e:x=>x,zone:schedule.zone,suggestion:{level:2},contact:'soporte@example.test'}
  const form=requestForm(args)
  assert.match(form,/selected>HSK 2/)
  assert.ok(form.includes('/privacidad.html#'+lang))
  assert.ok(form.includes(['Enviar solicitud','Send request','提交申请'][i]))
  assert.match(form,/name="consent" required/)
  assert.doesNotMatch(form,/wa\.me|forms\.gle|undefined/)
  assert.doesNotMatch(requestForm({...args,subject:'es'}),/HSK/)
 }
})

test('Se confirma solo tras recibir el folio y se controlan los errores de red',async t=>{
 const payload=requestPayload(options,classForm)
 let status=200
 const post=t.mock.method(globalThis,'fetch',async(url,init)=>{
  if(!status)throw Error('offline')
  return Response.json(status===200?{ok:true,id:'consulta123'}:{error:'service'},{status})
 })
 assert.deepEqual(await sendRequest(payload),{id:'consulta123'})
 const [url,init]=post.mock.calls[0].arguments
 assert.equal(url,'/api/requests')
 assert.equal(init.method,'POST')
 assert.equal(init.headers['Content-Type'],'application/json')
 assert.deepEqual(JSON.parse(init.body),payload)
 for(const [code,error] of [[400,'invalid'],[429,'rate'],[503,'unavailable'],[0,'unavailable']]){
  status=code
  assert.deepEqual(await sendRequest(payload),{error})
 }
})

test('Baimumu conserva el paquete elegido y lleva a Mis clases para el enlace',()=>{
 const config={tariffs,commercial:true,ready:true,enabledMarkets:{mx:true,intl:true}}
 for(const [lang,subject,question,meeting] of [
  ['es','zh','Quiero comprar 12 clases','¿Dónde está el enlace de Meet?'],
  ['en','zh','How do I buy 12 lessons?','Where is my lesson link?'],
  ['zh','es','购买12节课多少钱？','上课链接在哪？']
 ]){
  const data={config,lang,subject,market:'mx'}
  const pack=answer(question,data)
  assert.equal(pack.action,'checkout')
  assert.equal(pack.count,12)
  assert.equal(pack.market,subject==='es'?'intl':'mx')
  assert.equal(answer(meeting,data).action,'portal')
  assert.equal(answer(question,{...data,config:{...config,ready:false}}).action,'rates')
 }
})
