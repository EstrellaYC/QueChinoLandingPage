// Shared by the private simulator and the Node service. Money and balances are
// derived from the ledger. Neither is taken from the buyer's browser.
export function school({tariffs,marketFor,units,exam,settings,all,findRecord,get,save,uid,check,transaction,ready,demo,beta,
  str,email,zone,period,blocks,slots,available,syncMeeting,queue,checkout,origin,moveEvent,identity}){
 const marketOf=s=>marketFor(s.subject,s.market||'intl',s.lang)
 const priceList=s=>tariffs[marketOf(s)]
 const lessonPeriod=(start,minutes)=>({start,end:new Date(Date.parse(start)+minutes*60000).toISOString()})
 const currentOffer=(pack,rates)=>pack.total===rates.plans[pack.count]&&pack.currency===rates.currency&&pack.lessonMinutes===rates.lessonMinutes
 const pick=(lang,es,en,zh)=>({es,en,zh})[lang]||es
 const allowed=student=>{check(!student.paused,403,'closed');if(beta)check(beta.accepts(student.email),403,'closed')}
 const ledger=student=>all('pack').filter(p=>p.studentId===student.id)
 const used=student=>all('order').filter(o=>o.packageLesson&&o.studentId===student.id&&o.status==='paid')
 const balance=student=>ledger(student).reduce((n,x)=>n+(x.status==='paid'?x.count:0),0)-used(student).length
 function details(s,admin=false){
  const purchases=ledger(s).filter(p=>p.status==='paid'||p.status==='processing'||p.status==='pending'&&p.until>Date.now()).map(p=>({
   id:p.id,count:p.count,total:p.total,currency:p.currency,review:!!p.holdId,lessonMinutes:p.lessonMinutes||60,paidAt:p.paidAt,status:p.status==='paid'?'paid':'pending',created:p.created
  }))
  const lessons=used(s).map(o=>({id:o.id,start:o.start,end:o.end,goal:o.goal,subject:o.subject,meet:o.googleIssue&&!o.manualMeet?undefined:o.meet,
   meetingState:o.googleIssue?'review':o.googlePending?'pending':undefined,
   status:o.issue||!o.synced||o.moving?'issue':'confirmed'})).sort((a,b)=>Date.parse(a.start)-Date.parse(b.start))
  const {name,email,subject,zone,paused}=s
  const profile={name,email,subject,zone,market:marketOf(s),currency:priceList(s).currency,paused:!!paused,balance:balance(s)}
  return admin?{...profile,id:s.id,purchases,lessons,study:s.study&&{...s.study,answers:undefined}}:{student:profile,purchases,lessons}
 }
 function pause(b){
  const student=get(b.id,'student')
  check(typeof b.paused==='boolean')
  student.paused=b.paused
  save(student)
 }
 function applied(p){
  if(p.status==='paid')return
  const s=get(p.studentId,'student')
  p.status='paid';p.paidAt=Date.now()
  delete p.url
  save(p)
  queue(s.email,pick(s.lang,'Baimu · Clases acreditadas','Baimu · Lessons credited','白暮 · 课时已到账'),
    pick(s.lang,'Clases añadidas','New lessons','新增课时')+' · '+p.count+'\n'+origin+'/alumno.html?lang='+s.lang+'&subject='+s.subject+'&market='+marketOf(s))
 }
 function payment(event,session){
  const p=findRecord(session.metadata.orderId,'pack')
  if(!p)return false
  check(p.session===session.id&&session.client_reference_id===p.id&&session.amount_total===p.total&&session.currency===p.currency)
  if(p.status==='paid')return true
  if(['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)){
   if(session.payment_status==='paid')transaction(()=>applied(p))
   else if(p.status==='pending'){p.status='processing';save(p)}
  }else if(event.type==='checkout.session.async_payment_failed'||event.type==='checkout.session.expired'&&p.status==='pending'){
   p.status='expired';delete p.url;save(p)
  }
  return true
 }
 async function buy(s,b){
  check(b.accept===true&&[1,4,8,12].includes(b.count))
  const open=ledger(s).find(p=>p.status==='processing'||p.status==='pending'&&p.until>Date.now())
  if(open){
   check(open.status==='pending'&&open.url&&open.count===b.count&&currentOffer(open,priceList(s)),409,'conflict')
   return {url:open.url}
  }
  const {plans,currency,lessonMinutes}=priceList(s)
  // A rounded per-lesson average must never be multiplied back into the charge.
  const total=plans[b.count]
  check(Number.isSafeInteger(total)&&total>0)
  const p={kind:'pack',id:uid(),studentId:s.id,count:b.count,total,currency,lessonMinutes,market:marketOf(s),subject:s.subject,
   created:Date.now(),until:Date.now()+35*60000,status:'pending',acceptedAt:Date.now()}
  if(demo){transaction(()=>applied(p));return {ok:true}}
  save(p)
  const dest=origin+'/alumno.html?lang='+s.lang+'&subject='+s.subject+'&market='+marketOf(s)
  try{
   const session=await checkout({id:p.id,email:s.email,items:[{
    name:p.count+' × '+pick(s.lang,'Clase individual','Private lesson','一对一课程')+' · '+lessonMinutes+pick(s.lang,' min',' min',' 分钟'),quantity:1,unitAmount:total}],
    currency:p.currency,lang:s.lang,successUrl:dest,cancelUrl:dest,expiresAt:Math.floor(p.until/1000)})
   p.session=session.id;p.url=session.url;save(p)
   return {url:session.url}
  }catch{
   p.status='failed';save(p);check(false,503,'payment')
  }
 }
 async function finishMove(o){
  check(o.moving,409,'conflict')
  try{
   if(!demo)await moveEvent(o.id,o,o.moving)
  }catch(error){
   const latest=get(o.id,'order')
   if(latest.moving?.start!==o.moving.start)return
   if(error.occupiedBeforeUpdate){delete latest.moving;latest.issue=false;save(latest);check(false,409,'busy')}
   latest.issue=true;save(latest)
   check(false,503,'calendar')
  }
  const latest=get(o.id,'order')
  if(latest.moving?.start!==o.moving.start)return
  latest.history??=[]
  latest.history.push({start:latest.start,end:latest.end,changedAt:Date.now()})
  Object.assign(latest,latest.moving,{issue:false,synced:true})
  delete latest.moving
  save(latest)
  queue(latest.email,pick(latest.lang,'Baimu · Cambio de horario','Baimu · Time changed','白暮 · 上课时间变更'),
    new Date(latest.start).toLocaleString(latest.lang,{timeZone:latest.zone})+' · '+latest.zone+'\n'+origin+'/alumno.html?lang='+latest.lang+'&subject='+latest.subject+'&market='+latest.market)
 }
 async function schedule(s,b){
  const move=b.action==='move'
  if(!move)check(balance(s)>0,409,'balance')
  const start=str(b.start,40)
  check((await available()).includes(start),409,'busy')
  let lesson
  transaction(()=>{
   const now=get(s.id,'student')
   allowed(now)
   check(slots(settings,blocks()).includes(start),409,'busy')
   if(move){
    lesson=get(b.id,'order')
    check(lesson.studentId===s.id&&lesson.packageLesson&&lesson.status==='paid'&&!lesson.moving&&!lesson.issue&&!lesson.googlePending&&!lesson.googleIssue&&lesson.synced&&Date.parse(lesson.start)>Date.now(),409,'conflict')
    check(!b.previousStart||lesson.start===b.previousStart,409,'conflict')
    // Moving an existing booking preserves the time reserved when it was made.
    lesson.moving=lessonPeriod(start,(Date.parse(lesson.end)-Date.parse(lesson.start))/60000)
   }else{
    check(balance(now)>0,409,'balance')
    lesson={kind:'order',id:uid(),type:'one',packageLesson:true,studentId:s.id,name:s.name,email:s.email,zone:s.zone,
     subject:s.subject,lang:s.lang,goal:str(b.goal,1200,0)||pick(s.lang,'Clase individual','Private lesson','一对一课程'),
     created:Date.now(),paidAt:Date.now(),total:0,status:'paid',consent:true,market:marketOf(s),currency:priceList(s).currency,...lessonPeriod(start,priceList(s).lessonMinutes)}
   }
   save(lesson)
  })
  if(move)await finishMove(lesson)
  else await syncMeeting(lesson.id,'order')
  return {ok:true}
 }
 function notebook(s){
  if(!s)return {signedIn:false}
  return {signedIn:true,account:s.id,subject:s.subject,progress:s.study||null}
 }
 function study(s,b){
  check(s&&b.account===s.id,401,'login')
  check(s.subject===b.subject)
  const {done,answers}=b
  check(Array.isArray(done)&&done.length<=units.length&&done.every(n=>Number.isInteger(n)&&n>=0&&n<units.length))
  check(Array.isArray(answers)&&answers.length<=exam.length&&answers.every((n,i)=>Number.isInteger(n)&&n>=0&&n<exam[i][2].length))
  const previous=s.study?.revision||0
  check(b.revision===previous,409,'conflict')
  const completed=answers.length===exam.length
  const review=completed?[...new Set(exam.filter((row,i)=>answers[i]!==row[3]).map(row=>row[0]))]:[]
  const score=completed?exam.reduce((n,row,i)=>n+Number(row[3]===answers[i]),0):null
  s.study={done:[...new Set(done)].sort((a,b)=>a-b),answers,score,review,total:units.length,questions:exam.length,updated:Date.now(),revision:previous+1}
  save(s)
  return notebook(s)
 }
 function loadStudy(){
  const current=identity.current()
  return notebook(current&&findRecord(current,'student'))
 }
 async function portal(post,b,lang,params={}){
  const current=identity.current()
  const s=current&&findRecord(current,'student')
  const market=s?marketOf(s):marketFor(params.subject,params.market,lang)
  const rates=tariffs[market]
  if(!post){
   const active=s&&ledger(s).find(p=>p.status==='pending'&&p.until>Date.now())
   const result={demo,beta:!!beta,ready:ready()&&!s?.paused,currency:rates.currency,plans:rates.plans,market,lessonMinutes:rates.lessonMinutes,unitPrice:rates.plans[1],authMode:'code',
    policy:settings.policy[lang]||settings.policy.es,contact:settings.contact,student:null,lessons:[],purchases:[],slots:[],
    pendingUrl:!s?.paused&&active&&currentOffer(active,rates)?active.url:undefined}
   if(s){
    Object.assign(result,details(s))
    if(result.ready)try{result.slots=await available()}catch{result.calendarIssue=true}
   }
   return result
  }
  if(b.action==='saveStudy')return study(s,b)
  if(b.action==='logout'){identity.logout();return {ok:true}}
  if(b.action==='code'){
   check(demo||ready(),503,'closed')
   const address=email(b.email)
   if(beta)check(beta.accepts(address),403,'closed')
   const name=str(b.name,90)
   check(!/[\r\n<>]/.test(name)&&['zh','es'].includes(b.subject))
   return identity.send({email:address,name,market:marketFor(b.subject,b.market,b.lang),zone:zone(b.zone),lang:['es','zh','en'].includes(b.lang)?b.lang:'es',subject:b.subject})
  }
  if(b.action==='login'){
   const address=email(b.email)
   const profile=identity.verify(address,str(String(b.code),8))
   let student=all('student').find(s=>s.email===address&&s.subject===profile.subject&&marketOf(s)===profile.market)
   if(!student)student=save({id:uid(),kind:'student',...profile,created:Date.now(),paused:false})
   else {student.zone=profile.zone;student.lang=profile.lang;save(student)}
   identity.login(student.id)
   return {ok:true}
  }
  check(s,401,'login')
  check(ready(),503,'closed')
  allowed(s)
  check((!b.subject||b.subject===s.subject)&&(!b.market||b.market===market),409,'conflict')
  if(b.action==='buy'){
   check((b.unitPrice===undefined||b.unitPrice===rates.plans[1])&&(b.amount===undefined||b.amount===rates.plans[b.count])&&(b.lessonMinutes===undefined||b.lessonMinutes===rates.lessonMinutes),409,'conflict')
   return buy(s,b)
  }
  if(b.action==='book'||b.action==='move')return schedule(s,b)
  check(false)
 }
 return {portal,loadStudy,payment,pause,finishMove,students:()=>all('student').map(s=>details(s,true))}
}
