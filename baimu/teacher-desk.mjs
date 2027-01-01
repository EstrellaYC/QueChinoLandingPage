import {createHash} from 'node:crypto'
import {teachingRoute,teachingKit} from './teaching.mjs'

const headers={'Cache-Control':'private, no-store','Vary':'Cookie','X-Robots-Tag':'noindex, nofollow',
 'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Cross-Origin-Resource-Policy':'same-origin'}
const fail=status=>Response.json({error:status===503?'unavailable':'closed'},{status,headers})
const normalize=value=>String(value||'').normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase()

// Only match the initial booking against a private, signed-off list. Once
// attached, the material follows the verified order ID through any moves.
export async function suggestedKit(source,order){
 if(!order?.packageLesson||order.status!=='paid'||order.subject!=='zh'||order.mode!=='live')return ''
 try{
  if(!await source?.ready())return ''
  const data=await new Response(await source.read('matches')).json()
  const input=JSON.stringify([normalize(order.name),Date.parse(order.start),normalize(order.goal)])
  const hash=createHash('sha256').update(input).digest('hex')
  return data.find(entry=>entry.match===hash)?.kit||''
 }catch{return ''}
}
const escape=s=>String(s??'').replace(/[&<>"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]))

// Project a standalone document. Never send private notes or a serialized
// plan to the presentation window, including hidden markup and page titles.
function render(text,screen){
 const caption=screen?'Práctica en clase':'Guía privada · Solo para ti'
 const html='<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
 '<title>Báimù · '+caption+'</title><link rel="stylesheet" href="/baimu/teaching.css?v=1"></head><body class="presentation'+(screen?' screen':'')+'"><main>'+
 '<header><span>Báimù</span><b>'+caption+'</b></header>'+
 text.trim().split(/\n\s*\n/).map((paragraph,n)=>'<section>'+paragraph.split('\n').map((line,i)=>{
  const tag=!n&&!i?'h1':!i?'h2':'p'
  return '<'+tag+(tag==='p'&&/^[\u3400-\u9fff]/.test(line.trim())?' lang="zh-Hans"':'')+'>'+escape(line)+'</'+tag+'>'
 }).join('')+'</section>').join('')+'</main></body></html>'
 return new Response(html,{headers:{...headers,'Content-Type':'text/html; charset=utf-8','Content-Security-Policy':"default-src 'none'; style-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'none'"}})
}
export async function teacherDesk(req,env,identity){
 if(!identity?.admin||!identity.id)return fail(403)
 const url=new URL(req.url),route=url.pathname.slice('/baimu/api/teaching'.length)
 const files=env.TEACHING_FILES
 if(!route)return teachingRoute(req,{...env,suggestedKit:o=>suggestedKit(files,o)},identity)
 if(!['GET','HEAD'].includes(req.method))return fail(405)
 const id=url.searchParams.get('id')
 if(route==='/screen'||route==='/guide'){
  if(req.method!=='GET'||!['next','plan'].includes(url.searchParams.get('which')))return fail(400)
  const path=new URL('/baimu/api/teaching',url)
  path.searchParams.set('id',id||'')
  const data=await teachingRoute(new Request(path,{headers:req.headers}),env,identity)
  if(!data.ok)return fail(data.status)
  const plan=(await data.json())[url.searchParams.get('which')]
  const screen=route==='/screen',text=screen?plan?.studentMaterial:plan?.teacherGuide
  if(!text)return fail(404)
  return render(text,screen)
 }
 const kind={'/placement.pdf':'placement','/guide.pdf':'guide','/screen.pdf':'screen'}[route]
 if(!kind)return fail(404)
 let key=kind
 if(kind!=='placement'){
  const kit=await teachingKit(env,id)
  if(!['negocios','conversacion'].includes(kit))return fail(404)
  key=kit+'-'+kind
 }
 if(!await files?.ready())return fail(503)
 const file=files.books.find(f=>f.id===key)
 if(!file)return fail(404)
 const meta={...headers,'Content-Type':'application/pdf','Content-Length':String(file.size),
  'Content-Disposition':'inline; filename="Baimu-'+key+'.pdf"'}
 return new Response(req.method==='HEAD'?null:await files.read(key),{headers:meta})
}
