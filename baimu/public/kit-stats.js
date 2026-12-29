import {mergeKit} from './kit-data.js'

async function read(file){
 const abort=new AbortController()
 const timer=setTimeout(()=>abort.abort(),6000)
 try{
  const r=await fetch(new URL(file,import.meta.url),{signal:abort.signal,cache:'no-store',credentials:'omit'})
  if(!r.ok)throw Error('Unavailable')
  return await r.json()
 }catch{return null}
 finally{clearTimeout(timer)}
}

const cacheKey='baimu:public-kit:v1'
export async function showStats({T,node}){
 const status=node('stats')
 const local=read('./kit-base.json'),latest=read('./metricas.json')
 try{
  let data=await local
  if(!data)data=await latest
  if(!data)throw Error('Missing data')
  // A device with an incorrect clock must still display the built-in snapshot.
  const today=new Date().toISOString().slice(0,10)
  try{data=mergeKit(data,JSON.parse(localStorage.getItem(cacheKey)),today)}catch{}
  render(data,T,node)
  const update=await latest
  if(update){
   const refreshed=mergeKit(data,update,today)
   if(JSON.stringify(data)!==JSON.stringify(refreshed))render(refreshed,T,node)
   try{localStorage.setItem(cacheKey,JSON.stringify(refreshed))}catch{}
  }
 }catch{
  node('overview').textContent=T('No se pudieron cargar las cifras. Vuelve a intentarlo en unos minutos.','Metrics are unavailable. Please retry in a few minutes.','暂时无法加载数据，请稍后重试。')
 }finally{status.setAttribute('aria-busy','false')}
}

function render(d,T,node){
 const locale=T('es-MX','en-US','zh-CN')
 const num=n=>n.toLocaleString(locale)
 const pct=(n,base=100)=>(n/base).toLocaleString(locale,{style:'percent',maximumFractionDigits:1})
 const fmt=new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeZone:'UTC'})
 const date=s=>fmt.format(new Date(s))
 const period=r=>fmt.formatRange(new Date(r.start),new Date(r.end))
 const verified=r=>T('Corte del ','As of ','更新于 ')+date(r.asOf)
 function el(tag,text,cls){
  const obj=document.createElement(tag)
  if(cls)obj.className=cls
  if(text!=null)obj.textContent=text
  return obj
 }
 const note=text=>el('p',text,'source')
 const followers=T('seguidores','followers','粉丝')
 const likes=T('Me gusta','Likes','点赞')
 const views=T('vistas','views','次播放')
 const comments=T('Comentarios','Comments','评论')
 const shares=T('Compartidos','Shares','分享')
 const videos=T('videos','videos','个视频')
 const {instagram:ig,tiktok:tt,youtube:yt,threads,facebook,douyin,xiaohongshu:xhs}=d
 const networks=el('div',null,'platforms')
 const main=el('div',null,'combined')
 main.append(el('strong','≈ '+num(ig.followers+tt.followers+yt.subscribers)),el('span',
  T('Seguidores y suscripciones en Instagram, TikTok y YouTube. Quien sigue más de una cuenta se cuenta en cada una.',
    'Followers and subscriptions on Instagram, TikTok and YouTube. People who follow several accounts count once per account.',
    'Instagram、TikTok 和 YouTube 粉丝及订阅数合计，未做跨平台去重。')))
 networks.append(main)
 function account(name,r,stat='',label=followers,value=num(r.followers)){
  const card=el('div',null,'profile')
  card.append(el('h3',name),el('strong',value),el('span',label))
  if(stat)card.append(note(stat))
  card.append(el('small',date(r.asOf)))
  networks.append(card)
 }
 account('TikTok',tt,num(tt.videos)+' '+videos+' · '+num(tt.likes)+' '+likes)
 account('Instagram',ig,num(ig.posts)+T(' publicaciones',' posts',' 条帖子'))
 account('YouTube',yt,num(yt.videos)+' '+videos,T('suscriptores','subscribers','订阅者'),'≈ '+num(yt.subscribers))
 account('Threads',threads)
 account('Facebook',facebook)
 account(T('Douyin','Douyin','抖音'),douyin,'≈ '+num(douyin.likesApprox)+' '+likes)
 account(T('Xiaohongshu','Xiaohongshu','小红书'),xhs,num(xhs.likesSavesFloor)+T('+ Me gusta y guardados','+ likes and saves','+ 赞与收藏'),followers,num(xhs.followersFloor)+'+')
 node('network').replaceChildren(networks,note(T(
  'Consulté los paneles de Instagram y TikTok y los perfiles públicos de las demás redes. Xiaohongshu solo muestra un mínimo. Los suscriptores de YouTube y los Me gusta de Douyin están redondeados.',
  'Figures come from Instagram, TikTok and the other networks’ public profiles. Xiaohongshu shows lower bounds. YouTube subscribers and Douyin likes are rounded.',
  '数据来自 Instagram 和 TikTok 后台及其他平台的公开主页。小红书仅显示下限，YouTube 订阅数及抖音获赞数为约数。')))
 const results=el('div',null,'results')
 function facts(parent,items){
  const list=el('dl')
  for(const [label,value] of items){
   const pair=el('div')
   pair.append(el('dt',label),el('dd',typeof value==='number'?num(value):value))
   list.append(pair)
  }
  parent.append(list)
 }
 function panel(name,r,units,items,source){
  const panel=el('article',null,'report')
  panel.append(el('h3',name),el('p',period(r),'dates'),el('strong',num(r.views),'count'),el('p',units,'units'))
  if(r.previousViews){
   const change=(r.views-r.previousViews)/r.previousViews
   const diff=change.toLocaleString(locale,{style:'percent',maximumFractionDigits:1,signDisplay:'exceptZero'})
   panel.append(el('p',diff+T(' vs. 28 días previos',' vs. prior 28 days',' 较前 28 天'),'diff'))
   items.unshift([T('Vistas en los 28 días previos','Views in prior 28 days','前 28 天播放量'),r.previousViews])
  }
  facts(panel,items)
  panel.append(note(source),el('small',verified(r)))
  results.append(panel)
 }
 const i=d.instagram28,t=d.tiktokPosts28,y=d.youtube28
 panel('Instagram',i,views,[
  [T('Cuentas alcanzadas','Accounts reached','覆盖账户'),i.reach],
  [T('Vistas de Reels','Reel views','Reels 播放量'),i.reels],
  [T('Cuentas que interactuaron','Accounts engaged','互动账户'),i.accounts_engaged],
  [T('Interacciones totales','Total interactions','互动总数'),i.total_interactions],
  [likes,i.likes],[comments,i.comments],[shares,i.shares],[T('Guardados','Saves','收藏'),i.saves],
  [T('Respuestas','Replies','回复'),i.replies],
  [T('Visitas al perfil','Profile visits','主页访问'),i.profile_views],
  [T('Clics al sitio','Website clicks','网站点击'),i.website_clicks]
 ],T('Instagram Insights. El alcance es estimado. Se muestran las principales interacciones.','Instagram Insights. Reach is estimated. Selected interaction types are shown.','来源为 Instagram Insights。覆盖账户数为估算值，仅列出部分互动类型。'))
 panel('TikTok',t,T('vistas acumuladas en '+num(t.videos)+' videos','total views on '+num(t.videos)+' videos',num(t.videos)+' 个视频的累计播放量'),[
  [T('Videos publicados','Videos published','发布视频'),t.videos],
  [T('Media por video','Mean views per video','平均播放量'),Math.round(t.views/t.videos)],
  [T('Mediana por video','Median views per video','播放量中位数'),t.median],
  [likes,t.likes],[comments,t.comments],[shares,t.shares]
 ],T('TikTok. Solo incluye videos públicos publicados en estas fechas, con sus vistas acumuladas hasta el corte. El total de la cuenta durante el periodo puede ser distinto.',
    'TikTok. Cumulative views at the reporting date for public videos posted in this window only. Account-wide views during the period may differ.',
    '来源为 TikTok。仅统计此期间发布的公开视频截至更新日的累计播放量，与全账号在此期间的播放量口径不同。'))
 panel('YouTube',y,views,[
  [T('Vistas de Shorts','Shorts views','Shorts 播放量'),y.shorts],
  [T('Vistas de videos bajo demanda','On-demand video views','点播视频播放量'),y.longForm],
  [T('Otros formatos','Other formats','其他形式'),y.views-y.shorts-y.longForm],
  [T('Minutos de reproducción','Minutes watched','观看时长（分钟）'),y.minutes],
  [likes,y.likes],[comments,y.comments],[shares,y.shares],
  [T('Nuevos suscriptores','Subscriptions gained','新增订阅'),y.gained],
  [T('Bajas','Subscriptions lost','取消订阅'),y.lost],
  [T('Cambio neto','Net subscribers','订阅净变化'),y.gained-y.lost]
 ],T('YouTube Analytics. Últimos 28 días completos disponibles para el canal.','YouTube Analytics. Latest 28 complete days available for the channel.','数据来自 YouTube Analytics，覆盖频道最近有完整数据的 28 天。'))
 node('performance').replaceChildren(el('h2',T('Resultados por red','Performance by platform','各平台表现')),results)
 const countries={
  mexico:T('México','Mexico','墨西哥'),usa:T('Estados Unidos','United States','美国'),argentina:T('Argentina','Argentina','阿根廷'),
  chile:T('Chile','Chile','智利'),colombia:T('Colombia','Colombia','哥伦比亚'),spain:T('España','Spain','西班牙'),peru:T('Perú','Peru','秘鲁')
 }
 const groups=el('div',null,'groups')
 function demographic(name,r,base,age,extra,source){
  const panel=el('article')
  panel.append(el('h3',name),el('p',r.start?period(r):verified(r),'dates'),
   el('strong',age,'count'),el('span',T('de 18 a 34 años','aged 18 to 34','年龄在 18 至 34 岁之间'),'units'))
  const places=Object.keys(countries).filter(k=>k in r).sort((a,b)=>r[b]-r[a])
  const bars=el('div',null,'bars')
  for(const key of places){
   const line=el('div'),bar=el('meter')
   bar.max=base
   bar.value=r[key]
   bar.setAttribute('aria-label',countries[key])
   line.append(el('span',countries[key]),bar,el('b',pct(r[key],base)))
   bars.append(line)
  }
  panel.append(bars)
  facts(panel,extra)
  panel.append(note(source))
  if(r.start)panel.append(el('small',verified(r)))
  groups.append(panel)
 }
 const a=d.instagramAudience,b=d.youtubeAudience
 const women=T('Mujeres','Women','女性'),men=T('Hombres','Men','男性')
 demographic(T('Seguidores de Instagram','Instagram followers','Instagram 粉丝'),a,a.base,pct(a.age18to24+a.age25to34,a.ageBase),[
  ['18–24',pct(a.age18to24,a.ageBase)],['25–34',pct(a.age25to34,a.ageBase)],['35–44',pct(a.age35to44,a.ageBase)],
  [women,pct(a.women,a.ageBase)],[men,pct(a.men,a.ageBase)],[T('Sin especificar','Unspecified','未注明'),pct(a.unspecified,a.ageBase)]
 ],T('Instagram Insights. Países seleccionados sobre '+num(a.base)+' seguidores. Edad y género sobre '+num(a.ageBase)+' perfiles con datos.',
    'Instagram Insights. Selected countries as a share of '+num(a.base)+' followers. Age and gender based on '+num(a.ageBase)+' profiles with data.',
    'Instagram Insights。所列国家的占比以 '+num(a.base)+' 名粉丝为基数，年龄与性别基于 '+num(a.ageBase)+' 个有数据的账号。'))
 demographic(T('Audiencia de YouTube','YouTube viewers','YouTube 观众'),b,b.views,pct(b.age18to34),[
  [women,pct(b.women)],[men,pct(b.men)]
 ],T('YouTube Analytics. Porcentaje de las '+num(b.views)+' vistas por país seleccionado. Edad y género según la audiencia con datos demográficos disponibles.',
    'YouTube Analytics. Selected countries as a share of '+num(b.views)+' views. Age and gender reflect viewers with available demographic data.',
    'YouTube Analytics。所列国家的占比以 '+num(b.views)+' 次播放为基数。年龄与性别仅统计有相关数据的观众。'))
 node('audience').replaceChildren(el('h2',T('Quién me sigue y quién me ve','Followers and viewers','粉丝和观众画像')),groups)
}
