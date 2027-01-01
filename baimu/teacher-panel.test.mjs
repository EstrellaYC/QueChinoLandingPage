import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createTeacherPanel} from './public/teacher-panel.js'

// Exercise the same change listener as the teacher form. The app's el()
// flattens children, but native replaceChildren() stringifies arrays.
test('Al elegir el nivel se puede escoger cualquier lección del volumen en ambos menús',async()=>{
 const menus=new Map()
 function el(tag,attrs={},...kids){
  const elem={tag,attrs,dataset:{},value:attrs.value||'',children:kids.flat(Infinity),
   addEventListener(){},
   replaceChildren(...nodes){this.children=nodes.map(n=>Array.isArray(n)?String(n):n)},
   append(...nodes){this.children.push(...nodes)}
  }
  return elem
 }
 const wrap=(...children)=>el('div',{},...children)
 const pick=(key,items,current)=>{
  const node=el('select',{value:String(current??'')})
  menus.set(key,node)
  return node
 }
 const items=Array.from({length:40},(_,i)=>({unit:'u'+i,title:'Lección '+(i+1)}))
 const priorPlan={level:3,unit:'u7',title:'Una clase',steps:[],book:'Libro',workbook:'Cuaderno'}
 const args={el,pick,box:wrap,txt:wrap,btn:wrap,field:wrap,link:wrap,when:String,chip:wrap,
  api:async()=>({previous:{level:3},plan:priorPlan,options:{3:items,4:items.slice(0,3)},history:[]}),
  levels:{3:'HSK 3',4:'HSK 4'},order:{id:'demo'},owner:{id:'learner'}}
 createTeacherPanel(args)
 await new Promise(resolve=>setImmediate(resolve))
 const level=menus.get('level')
 assert.equal(menus.get('unit').value,'u7')
 for(const key of ['unit','targetUnit']){
  const menu=menus.get(key)
  assert.equal(menu.children.length,41)
  assert.equal(menu.children[40].tag,'option')
  assert.equal(menu.children[40].attrs.value,'u39')
  assert.equal(menu.children[40].children[0],'Lección 40')
 }
 level.value='4'
 level.onchange()
 for(const key of ['unit','targetUnit']){
  assert.equal(menus.get(key).children.length,4)
  assert.equal(menus.get(key).value,'')
 }
 level.value='0'
 level.onchange()
 assert.equal(menus.get('unit').children.length,1)
})
