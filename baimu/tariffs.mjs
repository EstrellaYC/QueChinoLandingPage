// Official launch brochures, December 2026. Amounts are in minor units.
// Markets are explicit. Selecting a language never converts a price.
export const tariffs={
 mx:{currency:'mxn',plans:{1:59900,4:220000,8:400000,12:570000},trial:19900,mentoring:120000,groups:{8:149000,16:269000},lessonMinutes:50},
 intl:{currency:'usd',plans:{1:6000,4:22000,8:40000,12:54000},trial:2500,mentoring:10000,groups:{8:9900,16:17900},lessonMinutes:50}
}
export const marketFor=(subject,market,lang)=>subject==='es'?'intl':['mx','intl'].includes(market)?market:lang==='es'?'mx':'intl'
