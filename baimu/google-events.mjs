// Google Calendar v3. The supplied call owns authorization and transport.
// Never forward Google response bodies, URLs or details in errors.
function gcalFail(status=502){
  throw Object.assign(new Error('calendar'),{status,code:'calendar'})
}
async function gcalCall(call,path,options={}){
  try { return await call(path,options) }
  catch(error) {
    const status=error?.status
    gcalFail(Number.isInteger(status)&&status>=400&&status<=599?status:502)
  }
}
function gcalTime(value){
  if(value instanceof Date)value=value.getTime()
  if(typeof value==='string'){
    if(!/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value))gcalFail()
    const day=value.slice(0,10), d=Date.parse(day+'T00:00:00Z')
    if(!Number.isFinite(d)||new Date(d).toISOString().slice(0,10)!==day)gcalFail()
    value=Date.parse(value)
  }
  if(!Number.isSafeInteger(value)||Math.abs(value)>8640000000000000)gcalFail()
  return value
}
function gcalIso(ms){return new Date(ms).toISOString()}

export async function googleBusy(call,start,end){
  const a=gcalTime(start), b=gcalTime(end)
  if(a>=b)gcalFail(400)
  const result=await gcalCall(call,'/freeBusy',{method:'POST',body:{
    // Ask for whole seconds outwards so provider truncation cannot create a gap.
    timeMin:gcalIso(Math.floor(a/1000)*1000),timeMax:gcalIso(Math.ceil(b/1000)*1000),
    timeZone:'UTC',items:[{id:'primary'}]
  }})
  const calendar=result?.calendars?.primary
  if(result?.error||!Array.isArray(calendar?.busy)||calendar.error||
    [result.errors,calendar.errors].some(x=>x!==undefined&&(!Array.isArray(x)||x.length))||
    result.timeMin!==undefined&&gcalTime(result.timeMin)>a||
    result.timeMax!==undefined&&gcalTime(result.timeMax)<b)gcalFail()
  return calendar.busy.map(slot=>{
    if(typeof slot?.start!=='string'||typeof slot.end!=='string')gcalFail()
    const from=gcalTime(slot.start),to=gcalTime(slot.end)
    if(to<=from)gcalFail()
    return {start:gcalIso(from),end:gcalIso(to)}
  })
}

function gcalUrl(value,meet){
  if(typeof value!=='string'||value.length>2048)return ''
  let u
  try{u=new URL(value)}catch{return ''}
  if(u.protocol!=='https:'||u.port||u.username||u.password)return ''
  if(meet){
    if(u.hostname!=='meet.google.com'||!/^\/[a-z]{3}-[a-z]{4}-[a-z]{3}\/?$/.test(u.pathname))return ''
    return u.origin+u.pathname.replace(/\/$/,'')
  }
  if(!(u.hostname==='www.google.com'&&u.pathname.startsWith('/calendar/')||u.hostname==='calendar.google.com'))return ''
  const eid=u.searchParams.get('eid')
  // Preserve the event selector only. Do not expose calendar names or addresses.
  if(!/^\/(?:calendar\/)?(?:u\/\d+\/)?(?:event|r\/eventedit(?:\/[a-zA-Z0-9_-]+)?)\/?$/.test(u.pathname))return ''
  return u.origin+u.pathname+(eid&&/^[a-zA-Z0-9_=-]+$/.test(eid)?'?eid='+encodeURIComponent(eid):'')
}
function gcalMeet(event){
  const data=event.conferenceData
  if(data?.entryPoints!==undefined&&!Array.isArray(data.entryPoints))gcalFail()
  const video=data?.entryPoints?.find(e=>e?.entryPointType==='video')?.uri
  return gcalUrl(video,true)||gcalUrl(event.hangoutLink,true)
}
function gcalConference(){
  return {createRequest:{requestId:crypto.randomUUID(),conferenceSolutionKey:{type:'hangoutsMeet'}}}
}
function gcalPause(ms){return new Promise(resolve=>setTimeout(resolve,ms))}

export async function googleSyncEvent(call,order){
  if(typeof order?.id!=='string'||!/^[a-f0-9]{48}$/.test(order.id))gcalFail(400)
  const start=gcalTime(order.start), end=gcalTime(order.end)
  const previous=order.googleStart==null?null:gcalTime(order.googleStart)
  // Support older reservations while requiring the exact booked duration on every sync.
  const duration=end-start
  if(duration!==60*60000&&duration!==50*60000)gcalFail(400)
  const manual=order.manualMeet===true
  const events='/calendars/primary/events', id='baimu'+order.id, path=events+'/'+id
  const writeQuery='?conferenceDataVersion=1&sendUpdates=none'
  const summary='Báimù · Clase individual'
  const times={start:{dateTime:gcalIso(start)},end:{dateTime:gcalIso(end)}}
  const read=()=>gcalCall(call,path)
  function verify(event,allowMove=false){
    if(event?.id!==id||event.status!=='confirmed'||event.visibility!=='private'||
       event.extendedProperties?.private?.baimu!==order.id||
       event.summary!==summary||event.attendees?.length||event.attendeesOmitted||
       event.recurrence||event.recurringEventId||event.organizer?.self===false||
       event.transparency==='transparent'||event.eventType&&event.eventType!=='default')gcalFail(409)
    const current=gcalTime(event.start?.dateTime)
    if(gcalTime(event.end?.dateTime)-current!==duration||current!==start&&(!allowMove||current!==previous))gcalFail(409)
    if(!manual&&event.conferenceData?.conferenceSolution?.key?.type&&
       event.conferenceData.conferenceSolution.key.type!=='hangoutsMeet')gcalFail(409)
    if(!manual&&order.meet&&gcalMeet(event)!==gcalUrl(order.meet,true))gcalFail(409)
    return current
  }

  let event, inserted=false
  try {event=await read()}
  catch(error){
    if(error.status!==404||previous!==null)throw error
    const body={id,summary,...times,visibility:'private',transparency:'opaque',
      extendedProperties:{private:{baimu:order.id}}}
    if(!manual)body.conferenceData=gcalConference()
    try{
      event=await gcalCall(call,events+writeQuery,{method:'POST',body})
      inserted=true
    }catch(race){
      if(race.status!==409)throw race
      // A concurrent insert won. Read its event and check ownership before use.
      event=await read()
    }
  }
  const current=verify(event,!inserted)
  const state=()=>event.conferenceData?.createRequest?.status?.statusCode
  const patch=current===start?{}:{...times}
  // A failed conference is retried only on the next explicit synchronization.
  if(!inserted&&!manual&&state()==='failure')patch.conferenceData=gcalConference()
  if(Object.keys(patch).length){
    if(typeof event.etag!=='string'||!event.etag||/[\r\n*]/.test(event.etag))gcalFail(409)
    event=await gcalCall(call,path+writeQuery,{method:'PATCH',body:patch,headers:{'If-Match':event.etag}})
    verify(event)
  }

  // A pending conference must not trigger another creation request.
  for(const delay of [120,300,0]){
    const calendar=gcalUrl(event.htmlLink,false)
    if(manual)return {meet:'',calendar,pending:false}
    const meet=gcalMeet(event)
    if(state()==='failure')gcalFail()
    if(meet&&state()!=='pending')return {meet,calendar,pending:false}
    if(state()!=='pending'&&!(inserted&&!event.conferenceData))gcalFail()
    if(!delay)return {meet:'',calendar,pending:true}
    await gcalPause(delay)
    event=await read()
    verify(event)
  }
}

