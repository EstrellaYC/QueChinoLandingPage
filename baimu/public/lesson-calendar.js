// One event per confirmed lesson. The provider only needs the student's
// portal URL, never an email, meeting password, lesson notes or a checkout ID.
function stamp(iso) {
  return new Date(iso).toISOString().replace(/[-:]/g,'').slice(0,15)+'Z'
}
function escapeText(t){
  return t.replaceAll('\\','\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/[,;]/g,c=>'\\'+c)
}
function fold(s){
  let row='',bytes=0
  const encoder=new TextEncoder()
  for(const c of s){
    const size=encoder.encode(c).length
    if(bytes+size>75){row+='\r\n ';bytes=1}
    row+=c
    bytes+=size
  }
  return row
}
export function lessonCalendar(lesson,title,portal,zone,now=Date.now()){
  if(lesson.status!=='confirmed'||Date.parse(lesson.start)<=now||!(Date.parse(lesson.end)>Date.parse(lesson.start)))return null
  const start=stamp(lesson.start),end=stamp(lesson.end)
  const google=new URL('https://calendar.google.com/calendar/r/eventedit')
  google.search=new URLSearchParams({action:'TEMPLATE',dates:start+'/'+end,stz:zone,etz:zone,details:portal,text:title})
  const uid=lesson.id.replace(/[^a-z0-9_-]/gi,'')+'@'+new URL(portal).hostname
  const ics=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Baimu//Lessons//ES','CALSCALE:GREGORIAN',
    'BEGIN:VEVENT','UID:'+uid,'DTSTAMP:'+stamp(now),'DTSTART:'+start,'DTEND:'+end,
    'SUMMARY:'+escapeText(title),'DESCRIPTION:'+escapeText(portal),'URL:'+portal,
    'CLASS:PRIVATE','STATUS:CONFIRMED','END:VEVENT','END:VCALENDAR',''].map(fold).join('\r\n')
  return {google:google.href,ics}
}
