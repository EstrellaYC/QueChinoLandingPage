// This is the frozen December 2026 media kit. Never use these values in a live aggregate.
export function addHistory({T, row, node}){
 const el=(tag,text,cls)=>{
  const element=document.createElement(tag)
  if(text)element.textContent=text
  if(cls)element.className=cls
  return element
 }
 const background=node('background')
 const bio=T(
  'Acá en México. Soy de Xalapa, Veracruz, y empecé a estudiar mandarín en 2018. La primera vez que pisé China fue en 2024 y para entonces ya había trabajado en dos empresas chinas. En OPPO México fui asistente e intérprete del director regional de ventas (2020–2022). Luego me fui a Huawei como especialista en cadena de suministro para Latinoamérica (2022–2023). También he trabajado como intérprete en plantas industriales.',
  'I’m from Xalapa, Veracruz. I started learning Mandarin in Mexico in 2018. Before my first trip to China in 2024, I worked as assistant and interpreter to OPPO Mexico’s regional sales director (2020–2022) and as a Latin America supply chain specialist at Huawei (2022–2023). I’ve also interpreted on factory floors.',
  '我来自墨西哥韦拉克鲁斯州的哈拉帕，2018 年在墨西哥开始学中文。2024 年第一次去中国之前，我曾担任 OPPO 墨西哥区域销售总监的助理兼口译员（2020 至 2022 年），后来在华为负责拉美供应链业务（2022 至 2023 年）。我也做过工厂现场口译。'
 )
 if(background.tagName==='P')background.textContent=bio
 else background.append(el('p',bio))

 const projects=node('projects')
 function campaign(index,value,source){
  const result=el('p',null,'campaign-result')
  result.append(el('strong',value),el('br'),el('small',source))
  projects.children[index].append(result)
 }
 campaign(0,T('10,107 vistas · 1,067 Me gusta','10,107 views · 1,067 likes','10,107 次播放 · 1,067 次点赞'),
  T('Resultado histórico de la campaña según la captura de la publicación original.','Historical campaign results from a screenshot of the original post.','历史合作数据，来自原帖截图。'))
 campaign(1,T('163.5K vistas','163.5K views','16.35 万次播放'),
  T('Resultado histórico de la campaña reportado por Báimù.','Historical campaign result reported by Báimù.','历史合作数据，由白暮提供。'))

 const details=el('details')
 details.append(el('summary',T('Archivo del media kit · Diciembre de 2026','Media kit archive · December 2026','媒体资料存档 · 2026 年 12 月')))
 function table(title,headers,records,note){
  const scroll=el('div',null,'history-scroll')
  scroll.tabIndex=0
  scroll.setAttribute('role','region')
  scroll.setAttribute('aria-label',title)
  const grid=el('table')
  grid.append(el('caption',title))
  const head=el('thead'),tr=el('tr'),body=el('tbody')
  for(const title of headers){
   const cell=el('th',title)
   cell.scope='col'
   tr.append(cell)
  }
  head.append(tr)
  for(const [platform,...data] of records){
   const line=el('tr'),name=el('th',platform)
   name.scope='row'
   line.append(name,...data.map(value=>el('td',value)))
   body.append(line)
  }
  grid.append(head,body)
  scroll.append(grid)
  details.append(scroll,el('p',note,'history-note'))
 }
 const network=T('Red','Platform','平台')
 table(T('Vistas y audiencia por periodo','Views and audience by period','各时段播放量与受众'),
  [network,T('Periodo','Period','统计时段'),T('Vistas','Views','播放量'),T('Compartidos','Shares','分享次数'),T('Público medido','Audience measured','统计对象'),T('México','Mexico','墨西哥占比'),T('18–34 años','Ages 18–34','18 至 34 岁占比')],
  [
   ['Instagram',T('30 sep – 29 oct 2026','Sep 30 – Oct 29, 2026','2026 年 9 月 30 日至 10 月 29 日'),T('10.13M','10.13M','1,013 万'),'—',T('Seguidores','Followers','粉丝'),'49.8%','69.7%'],
   ['TikTok',T('2–29 oct 2026','Oct 2–29, 2026','2026 年 10 月 2 日至 29 日'),T('5.3M','5.3M','530 万'),T('61K','61K','6.1 万'),T('Espectadores','Viewers','观众'),'50.1%','85.9%']
  ],
  T('Datos de los paneles de Instagram y TikTok de octubre de 2026. Cada red mide un público y un periodo distintos. Una persona puede generar varias vistas. El guion indica que no hay un dato publicado.',
    'From Instagram and TikTok analytics in October 2026. Each platform covers a different audience and time period. One person can generate multiple views. A dash means no figure was published.',
    '数据来自 2026 年 10 月的 Instagram 和 TikTok 后台。两平台的统计时段和受众口径不同，同一人可产生多次播放。横线表示未公布数据。'))
 const dec=T('9 dic 2026','Dec 9, 2026','2026 年 12 月 9 日')
 table(T('Comunidad por plataforma','Community by platform','各平台粉丝与订阅人数'),
  [network,T('Fecha de referencia','As of','数据日期'),T('Seguidores o suscriptores','Followers or subscribers','粉丝或订阅人数'),T('Fuente','Source','来源')],
  [
   ['TikTok',dec,T('109.9K','109.9K','10.99 万'),'Keepface'],
   ['Instagram',dec,T('73.4K','73.4K','7.34 万'),'Keepface'],
   ['YouTube',dec,T('3.6K','3.6K','3,600'),'Keepface'],
   [T('Xiaohongshu','Xiaohongshu','小红书'),T('Oct 2026','Oct 2026','2026 年 10 月'),T('Aprox. 20K','Approx. 20K','约 2 万'),T('Báimù','Báimù','白暮')]
  ],
  T('Las tres cifras de Keepface sumaban 186.9K sin descontar a quienes seguían más de una cuenta. La estimación de Xiaohongshu se presenta por separado. Estos resultados históricos no garantizan el rendimiento de futuras campañas.',
    'The three Keepface figures totaled 186.9K, counting people who followed multiple accounts more than once. The Xiaohongshu estimate is separate. Past results do not guarantee future campaign performance.',
    'Keepface 的三项数据合计 18.69 万，未对跨平台关注者去重。小红书的估算数据单列。历史数据不代表未来的推广效果。'))
 node('archive').append(details)
 let wasOpen
 window.addEventListener('beforeprint',()=>{
  wasOpen??=details.open
  details.open=true
 })
 window.addEventListener('afterprint',()=>{
  if(wasOpen!==undefined)details.open=wasOpen
  wasOpen=undefined
 })
}
