import {createHash,randomBytes} from 'node:crypto'
const hash=value=>createHash('sha256').update(value).digest('hex')
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}
const json=(body,status=200)=>Response.json(body,{status,headers})
const reject=(status,error='invalid')=>json({error},status)
const services=['group','course','interpretation','mentoring']
const read=(db,id)=>db.prepare("SELECT body FROM docs WHERE kind='inquiry' AND id=?").bind(id).first()
async function allowed(db,key,period,max,now){
 const window=Math.floor(now/period)
 const result=await db.prepare('INSERT INTO auth_limits(id,hits,expires) VALUES(?,1,?) ON CONFLICT(id) DO UPDATE SET hits=auth_limits.hits+1 RETURNING hits')
  .bind(hash('inquiry/'+period+'/'+window+'/'+key),(window+1)*period).first()
 return result.hits<=max
}
// Requests are private correspondence, separate from orders, balances and reservations.
export async function serviceRequests(req,db,identity,ip){
 const admin=identity?.admin===true
 if(req.method==='GET'){
  if(!admin)return reject(403,'closed')
  const url=new URL(req.url),state=url.searchParams.get('state')||'new'
  const page=Number(url.searchParams.get('page')||0)
  if(!['new','done'].includes(state)||!Number.isSafeInteger(page)||page<0||page>100000)return reject(400)
  const query=await db.prepare("SELECT body FROM docs WHERE kind='inquiry' AND json_extract(body,'$.state')=? ORDER BY rowid DESC LIMIT 21 OFFSET ?").bind(state,page*20).all()
  return json({requests:query.results.slice(0,20).map(row=>JSON.parse(row.body)),more:query.results.length>20})
 }
 if(req.method!=='POST')return reject(405)
 if(req.headers.get('origin')!==new URL(req.url).origin)return reject(403,'closed')
 if(!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))return reject(415)
 if(Number(req.headers.get('content-length'))>8192)return reject(413)
 let input
 try{
  const raw=await req.text()
  if(raw.length>8192)return reject(413)
  input=JSON.parse(raw)
 }catch{return reject(400)}
 if(!input||typeof input!=='object'||Array.isArray(input))return reject(400)
 if('action' in input){
  if(!admin)return reject(403,'closed')
  if(input.action!=='setState'||!['new','done'].includes(input.state)||!/^inq_[a-f0-9]{32}$/.test(input.id))return reject(400)
  const row=await read(db,input.id)
  if(!row)return reject(404,'missing')
  const item=JSON.parse(row.body)
  const result=await db.prepare("UPDATE docs SET body=? WHERE id=? AND kind='inquiry' AND body=?")
   .bind(JSON.stringify({...item,state:input.state,changed:Date.now()}),item.id,row.body).run()
  return result.meta.changes===1?json({ok:true}):reject(409,'conflict')
 }
 const clean=key=>typeof input[key]==='string'?input[key].trim():''
 const service=clean('service'),lang=clean('lang'),name=clean('name'),email=clean('email').toLowerCase(),details=clean('details')
 if(!services.includes(service)||!['es','en','zh'].includes(lang)||input.consent!==true||
    name.length<2||name.length>90||/[\x00-\x1f\x7f]/.test(name)||email.length>254||
    !/^[^\s@<>,;:\x00-\x1f\x7f]+@[^\s@<>,;:\x00-\x1f\x7f]+\.[^\s@<>,;:\x00-\x1f\x7f]+$/.test(email)||
    details.length<8||details.length>1200||/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(details))return reject(400)
 const created=Date.now()
 if(!await allowed(db,'ip/'+ip,3600000,15,created)||!await allowed(db,'mail/'+email,86400000,8,created))return reject(429,'rate')
 await db.prepare('DELETE FROM auth_limits WHERE expires<=?').bind(created).run()
 const fingerprint=hash(JSON.stringify([service,email,details,name,lang,Math.floor(created/86400000)]))
 const key='inq_'+fingerprint.slice(0,32)
 const item={id:key,kind:'inquiry',state:'new',service,lang,name,email,details,created,consent:true,reference:randomBytes(6).toString('hex')}
 await db.prepare("INSERT INTO docs(id,kind,owner,body) VALUES(?,'inquiry','inbox',?) ON CONFLICT(id) DO NOTHING").bind(key,JSON.stringify(item)).run()
 const saved=await read(db,key)
 return json({ok:true,id:JSON.parse(saved.body).reference})
}
