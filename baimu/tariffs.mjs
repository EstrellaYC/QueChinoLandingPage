// December 21 brochures + the confirmed MXN 12-class price. Prices are per pack, in cents.
// Markets are explicit. Selecting a language never converts a price.
const lessonMinutes=60
export const tariffs={
 mx:{currency:'mxn',plans:{1:60000,4:200000,8:360000,12:499900},mentoring:120000,groups:{8:149000,16:269000},lessonMinutes},
 intl:{currency:'usd',plans:{1:3300,4:11200,8:20000,12:27000},mentoring:10000,groups:{8:9900,16:17900},lessonMinutes}
}
export const marketFor=(subject,market,lang)=>subject==='es'?'intl':['mx','intl'].includes(market)?market:lang==='es'?'mx':'intl'
