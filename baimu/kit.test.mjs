import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {mergeKit} from './public/kit-data.js'
import {showStats} from './public/kit-stats.js'
import {addHistory} from './public/kit-history.js'

const d=JSON.parse(readFileSync(new URL('./public/kit-base.json',import.meta.url)))
const day=d.instagram.asOf
const strict=patch=>mergeKit(d,patch,day,true)
test('baseline and isolated updates',()=>{
 assert.deepEqual(strict(d),d)
 const instagram={...d.instagram,followers:80000}
 const updated=strict({instagram})
 assert.deepEqual(updated,{...d,instagram})
 assert.notEqual(d.instagram.followers,80000)
 assert.equal(strict({tiktokPosts28:{...d.tiktokPosts28,median:1.5}}).tiktokPosts28.median,1.5)
})
test('reject extra fields, partial data, impossible periods and regressions',()=>{
 for(const patch of [
  {tiktok:{...d.tiktok,handle:'foo'}},{extra:{}},{youtube:{subscribers:100}},
  {instagram:{...d.instagram,followers:'100'}},{threads:{...d.threads,followers:-1}},
  {facebook:{...d.facebook,asOf:'2100-01-01'}},{youtube:{...d.youtube,asOf:'2026-02-30'}},
  {instagram:{...d.instagram,asOf:'2025-01-01'}},{youtube28:{...d.youtube28,start:d.youtube28.end}},
  {instagram28:{...d.instagram28,reels:d.instagram28.views+1}},
  {instagramAudience:{...d.instagramAudience,men:0}},{youtubeAudience:{...d.youtubeAudience,women:140}}
 ])assert.throws(()=>strict(patch))
})
test('a bad source cannot erase another source',()=>{
 const youtube={...d.youtube,subscribers:4000}
 const result=mergeKit(d,{instagram:{},youtube},day)
 assert.deepEqual(result,{...d,youtube})
})
class Element{
 constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.open=false}
 append(...children){this.children.push(...children)}
 replaceChildren(...children){this.children=children}
 setAttribute(k,v){this[k]=v}
 content(){return [this.textContent,...this.children.map(x=>x.content())].join(' ')}
}
test('translated page renders with an offline feed and includes history in print',async t=>{
 const events={}
 const ids=Object.fromEntries(['archive','projects','background','stats','network','performance','audience','overview'].map(x=>[x,new Element('div')]))
 const node=k=>ids[k]
 node('projects').append(new Element('article'),new Element('article'))
 globalThis.document={createElement:k=>new Element(k)}
 globalThis.window={addEventListener:(name,func)=>{events[name]=func}}
 t.after(()=>{delete globalThis.document;delete globalThis.window})
 t.mock.method(globalThis,'fetch',async url=>{
  if(url.pathname.endsWith('/metricas.json'))throw Error('offline')
  return {ok:true,json:async()=>d}
 })
 for(let i=0;i<3;i++){
  const T=(...strings)=>strings[i]
  await showStats({node,T})
  assert.equal(node('stats')['aria-busy'],'false')
  assert.ok(node('network').content().includes('110,671'))
  assert.ok(node('performance').content().includes('4,213,664'))
  assert.ok(node('performance').content().includes('608,237'))
  assert.ok(node('audience').content().includes('42.9%'))
  assert.ok(!node('audience').content().includes('NaN'))
  node('archive').replaceChildren()
  addHistory({node,T})
  const details=node('archive').children[0]
  assert.ok(details.content().includes('2026'))
  events.beforeprint()
  assert.equal(details.open,true)
  events.afterprint()
  assert.equal(details.open,false)
 }
})
