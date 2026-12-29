// Allow only complete, dated numeric blocks from the public snapshot.
const day=86400000
const dateOK=value=>typeof value==='string' && /^\d{4}-\d\d-\d\d$/.test(value)
 && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value

export function mergeKit(current,patch,today,strict=false){
 if(!patch || typeof patch!=='object'||Array.isArray(patch))throw Error('Expected an object')
 const result={...current}
 for(const [name,next] of Object.entries(patch)){
  const prev=current[name]
  const fail=()=>{if(strict)throw Error('Invalid or stale block: '+name)}
  if(!Object.hasOwn(current,name)||!next||typeof next!=='object'||Array.isArray(next)
    ||Object.keys(next).length!==Object.keys(prev).length
    ||!Object.keys(prev).every(key=>Object.hasOwn(next,key)&&(
     ['asOf','start','end'].includes(key)?dateOK(next[key]):
     name==='youtubeAudience'&&['women','men','age18to34'].includes(key)?
     Number.isFinite(next[key])&&next[key]>=0&&next[key]<=100:
     name==='tiktokPosts28'&&key==='median'?Number.isSafeInteger(next[key]*2)&&typeof next[key]==='number'&&next[key]>=0:
     Number.isSafeInteger(next[key])&&next[key]>=0
    ))){fail();continue}
  if(next.asOf<prev.asOf||next.asOf>today||
    (next.start&&(next.end>=next.asOf||next.end<prev.end||Date.parse(next.end)-Date.parse(next.start)!==27*day))||
    ['followers','subscribers','followersFloor','base','ageBase','views','videos','posts'].some(k=>next[k]===0)||
    ['reels','shorts','longForm','median'].some(k=>next[k]>next.views)||
    (name==='youtube28'&&next.shorts+next.longForm>next.views)||
    (name==='instagramAudience'&&(next.age18to24+next.age25to34+next.age35to44>next.ageBase||
      next.men+next.women+next.unspecified!==next.ageBase))||
    (name==='youtubeAudience'&&next.men+next.women>100.2)||
    (name.endsWith('Audience')&&['mexico','argentina','usa','colombia','chile','spain','peru']
      .reduce((s,k)=>s+(next[k]||0),0)>(next.base??next.views))
  ){fail();continue}
  result[name]=Object.fromEntries(Object.keys(prev).map(k=>[k,next[k]]))
 }
 return result
}
