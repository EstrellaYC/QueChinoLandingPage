import {createHash} from 'node:crypto'
import {tariffs} from './tariffs.mjs'

// Only the fingerprints of the approved, immutable deployment belong in Git.
export const version='e3a4cc52bebe051f70da6c308f0978107c6f2a934c5fab71e37b0e25d4be3f15'
const terms='f15c444a1abcf0828625a645f3f5e2bc54a075af89fe684788b31b60f7066adb'
const key='checkout/'+version
const sha=data=>createHash('sha256').update(data).digest('hex')
const schedule=JSON.stringify({zone:'America/Mexico_City',days:[1,2,3,4,5],hours:[9,10,11,17,18,19]})

function validate(raw){
 if(!raw||sha(raw)!==version)return null
 const {secret,links}=JSON.parse(raw)
 if(!/^whsec_[a-zA-Z0-9_]{20,160}$/.test(secret)||Object.keys(links).length!==8)return null
 for(const market of ['mx','intl']){
  const {currency,plans,lessonMinutes}=tariffs[market]
  for(const n of [1,4,8,12]){
   const value=links[market+'_'+n]
   if(lessonMinutes!==60||value?.total!==plans[n]||value.currency!==currency||value.taxMode!=='inclusive'||
     !/^plink_[a-zA-Z0-9]+$/.test(value.id)||!/^https:\/\/buy\.stripe\.com\/[a-zA-Z0-9_-]+$/.test(value.url)||value.url.includes('/test_'))return null
  }
 }
 return {PAYMENT_MODE:'live',OPEN_PACKAGES:'live',STRIPE_ACCOUNT_LABEL:'Quechino',
  STRIPE_WEBHOOK_SECRET:secret,STRIPE_LINKS_JSON:JSON.stringify(links)}
}

export async function livePackages(store){
 const settings={TEACHING_SCHEDULE:schedule,INITIAL_CLASS_OFFER:terms,PAYMENT_MODE:'live'}
 const raw=await store.get(key,{type:'text',consistency:'strong'})
 return {...settings,...validate(raw)}
}

// First installation accepts only the exact preapproved payload. There is no
// read, replacement, or deletion operation, even for whoever knows its contents.
export async function installCheckout(req,store){
 const answer=(status,ok=false)=>Response.json(ok?{version}:{error:'closed'},{status,headers:{'Cache-Control':'private, no-store'}})
 if(req.method!=='POST'||req.headers.get('content-type')!=='application/octet-stream'||!req.body)return answer(403)
 if(Number(req.headers.get('content-length'))>12000)return answer(413)
 const chunks=[]
 let size=0
 for await(const chunk of req.body){
  size+=chunk.byteLength
  if(size>12000)return answer(413)
  chunks.push(chunk)
 }
 const raw=Buffer.concat(chunks).toString('utf8')
 if(!validate(raw))return answer(403)
 await store.set(key,raw,{onlyIfNew:true})
 const installed=await livePackages(store)
 return installed.OPEN_PACKAGES==='live'?answer(200,true):answer(503)
}
