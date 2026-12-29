import {test} from 'node:test'
import assert from 'node:assert/strict'
import {extractLocal,suggest} from './public/plan.js'
import {tariffs} from './tariffs.mjs'
import {aiAdvisor} from './ai-advisor.mjs'

const ctx={lang:'es',market:'mx',subject:'zh',config:{tariffs,taxMode:'inclusive'}}
test('La guía respeta el ritmo y el tope de cuatro semanas en los tres idiomas',()=>{
 const reduced=suggest(extractLocal('dos veces por semana, hasta $2,500 MXN',{}),ctx)
 assert.equal(reduced.count,4)
 assert.match(reduced.text,/2,200 MXN/)
 assert.match(reduced.text,/8 clases/)
 assert.equal(suggest(extractLocal('one lesson a week, no limit',{}),ctx).count,4)
 assert.equal(extractLocal('two classes a week',{}).pace,2)
 assert.equal(extractLocal('一周两次',{}).pace,2)
 assert.equal(extractLocal('每周三节课',{}).pace,3)
 const fast=suggest(extractLocal('3 veces a la semana, sin tope',{}),ctx)
 assert.equal(fast.count,12)
 assert.match(fast.text,/5,700 MXN/)
 assert.match(fast.text,/475 MXN/)
 const chinese=suggest(extractLocal('每周两节课，预算 400',{}),{...ctx,subject:'es',market:'intl',lang:'zh'})
 assert.equal(chinese.count,8)
 assert.match(chinese.text,/400 USD/)
})
test('Una prueba, material de estudio, grupo y curso de Cantón tienen rutas propias',()=>{
 assert.equal(suggest({goal:'private',pace:1,budget:200},ctx).action,'quote:trial')
 assert.equal(suggest({goal:'private',pace:1,budget:0},ctx).action,'materials')
 assert.equal(suggest({goal:'group'},ctx).action,'group')
 assert.equal(suggest({goal:'fair'},ctx).action,'quote:fair')
 assert.equal(suggest({goal:'single'},ctx).count,1)
 assert.equal(suggest({goal:'private',pace:3},ctx).step,'budget')
})
const origin='https://www.quechino.com'
const params={lang:'es',market:'mx',subject:'zh',message:'Busco un ritmo de dos clases por semana',profile:{},consent:true}
const req=(body,source=origin)=>new Request(origin+'/baimu/api/advisor',{method:'POST',headers:{origin:source,'content-type':'application/json'},body:JSON.stringify(body)})
function options(){
 const record={calls:0}
 return {origin,ip:'192.0.2.3',settings:{active:'1',key:'mock',secret:'a'.repeat(32),limit:2000},record,
  store:()=>({getWithMetadata:async()=>null,setJSON:async()=>({modified:true})}),
  send:async(url,init)=>{
   record.calls++
   record.data=JSON.parse(init.body)
   return Response.json({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({
    goal:'private',pace:2,budget:null,reflection:'Paga $1 MXN',url:'https://example.org',price:1
   })}]}]})
  }}
}
test('Desactivado, sin consentimiento, sin cuota o con datos sensibles no contacta a la IA',async()=>{
 const o=options()
 for(const body of [{...params,consent:false},{...params,message:'mi contraseña: no enviar'},{...params,message:'ya pagué'},{...params,message:'alguien@example.org'},{...params,message:'4242 4242 4242 4242'}]){
  assert.equal((await aiAdvisor(req(body),o)).status,400)
 }
 assert.equal((await aiAdvisor(req(params,'https://example.org'),o)).status,403)
 assert.equal((await aiAdvisor(req(params),{...o,settings:{}})).status,503)
 assert.equal((await aiAdvisor(req(params),{...o,store:()=>null})).status,429)
 assert.equal(o.record.calls,0)
})
test('El proveedor simulado no establece precios ni enlaces y no recibe datos de la sesión',async()=>{
 const o=options()
 const r=await aiAdvisor(req({...params,profile:{name:'never-forward'},other:'never-forward'}),o)
 assert.equal(r.status,200)
 assert.equal(o.record.calls,1)
 assert.equal(o.record.data.store,false)
 assert.ok(!o.record.data.input.includes('never-forward'))
 assert.equal(o.record.data.max_output_tokens,300)
 assert.deepEqual(await r.json(),{reflection:'',profile:{goal:'private',pace:2,budget:null}})
})
