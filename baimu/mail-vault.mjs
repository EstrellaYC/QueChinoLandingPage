import {createHash} from 'node:crypto'

const endpoint='https://www.quechino.com/baimu/api/mail/setup'
const slot='sender/v1'
const address='baimu@quechino.com'
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}
const failure=status=>Response.json({error:'unavailable'},{status,headers})
const maxBytes=512

// Limit the actual stream as well as Content-Length. Never reflect submitted
// data, provider errors or storage errors into the response.
async function readKey(req){
 if(!req.body)return null
 const chunks=[]
 let size=0
 for await(const chunk of req.body){
  size+=chunk.byteLength
  if(size>maxBytes)return false
  chunks.push(chunk)
 }
 const body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks,size)))
 if(!body||Object.keys(body).length!==1||!Object.hasOwn(body,'key')||
    typeof body.key!=='string'||!/^re_[a-zA-Z0-9_-]{12,256}$/.test(body.key))return null
 return body.key
}

export async function setupSender(req,identity,store){
 if(req.url!==endpoint)return failure(404)
 if(req.method!=='POST')return failure(405)
 if(identity?.admin!==true||req.headers.get('origin')!=='https://www.quechino.com')return failure(403)
 if(req.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!=='application/json')return failure(415)
 if(Number(req.headers.get('content-length'))>maxBytes)return failure(413)
 let key
 try{key=await readKey(req)}catch{return failure(400)}
 if(key===false)return failure(413)
 if(!key)return failure(400)
 try{
  if(await store.get(slot,{type:'text',consistency:'strong'})!==null)return failure(409)
  const fingerprint=createHash('sha256').update('baimu/sender/v1/'+key).digest('hex')
  const result=await fetch('https://api.resend.com/emails',{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
   headers:{Authorization:'Bearer '+key,'Content-Type':'application/json','Idempotency-Key':'baimu-sender-'+fingerprint},
   body:JSON.stringify({from:'Báimù <'+address+'>',to:[address],subject:'Báimù · Prueba de correo',
    text:'Este mensaje comprueba el envío de correos de Báimù. No necesitas responder.'})
  })
  if(!result.ok)return failure(502)
  const receipt=await result.json()
  if(typeof receipt?.id!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(receipt.id))return failure(502)
  const written=await store.set(slot,key,{onlyIfNew:true})
  if(written?.modified!==true)return failure(409)
  return Response.json({ok:true},{headers})
 }catch{return failure(503)}
}
