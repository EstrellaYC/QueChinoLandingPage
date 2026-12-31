import {addHistory} from './kit-history.js'
import {showStats} from './kit-stats.js'
const lang=new URLSearchParams(location.search).get('lang')
const code=['es','en','zh'].includes(lang)?lang:'es'
const T=(es,en,zh)=>({es,en,zh})[code]
const node=id=>document.getElementById(id)
const set=(id,value)=>{node(id).textContent=value}
document.documentElement.lang=code==='zh'?'zh-Hans':code
document.querySelector('nav').setAttribute('aria-label',T('Idioma','Language','语言'))
document.querySelector('nav [lang="'+code+'"]').setAttribute('aria-current','page')
node('back').href='/?lang='+code+'#colaboraciones'
node('back').setAttribute('aria-label',T('Volver a Báimù','Back to Báimù','返回白暮主页'))
document.title='Báimù 白暮 · '+T('Media kit','Media kit','媒体资料')
set('kit',T('Media kit','Media kit','媒体资料'))
set('headline',T('China, contada desde México.','China through Mexican eyes.','从墨西哥看中国。'))
set('bio',T('Soy Báimù, creador mexicano e intérprete de mandarín, español e inglés. Converso con la gente en China y comparto esas historias con una audiencia principalmente hispanohablante en México y Latinoamérica.','I’m Báimù, a Mexican creator and interpreter working in Mandarin, Spanish and English. I talk to people across China and share their stories with a mostly Spanish-speaking audience in Mexico and Latin America.','我是白暮，来自墨西哥的内容创作者，也是中西英三语口译员。我用中文和当地人聊天，把这些故事分享给墨西哥和拉丁美洲以西班牙语为主的观众。'))
set('number',T('2M+','2M+','200 万+'))
set('label',T('vistas promedio al mes en short form','average monthly views on short-form videos','短视频月均播放量'))
set('work',T('Colaboraciones','Selected work','合作案例'))
set('formats',T('Formatos','Ways to collaborate','合作形式'))
set('story',T('¿Y tú dónde aprendiste chino?','From Xalapa to China','从哈拉帕到中国'))
set('overview',T('Mi comunidad','My community','我的社交平台'))
function row(id,title,text){
 const block=document.createElement('article'),h=document.createElement('h3'),p=document.createElement('p')
 h.textContent=title
 p.textContent=text
 block.append(h,p)
 node(id).append(block)
}
row('projects','DiDi · Xiaohongshu',T('Conté cómo China me cambió la vida antes de conocerla en persona.','I told the story of how China changed my life before I ever visited.','分享第一次去中国之前，中国就已改变我人生的故事。'))
row('projects','CRRC · Instagram',T('Creé una pieza para Instagram en colaboración con CRRC.','I created an Instagram collaboration with CRRC.','为中国中车创作 Instagram 合作内容。'))
row('projects',T('Jetour · Ecuador','Jetour · Ecuador','捷途 · 厄瓜多尔'),T('Participé frente a cámara y en la dirección creativa. Coordiné el comercial desde la búsqueda de productora.','I worked on camera and in creative direction, coordinating the commercial from the production company search onward.','参与出镜和创意指导，从寻找制作公司开始统筹广告片拍摄。'))
row('services','Reels · TikTok · Shorts',T('Muestro tu producto en una situación cotidiana, en el idioma de tu público.','I show your product in everyday use in the language of your audience.','用受众熟悉的语言，把产品放进日常使用场景。'))
row('services',T('YouTube · Documental de marca','YouTube · Branded documentary','YouTube · 品牌纪录片'),T('Viajes, visitas a planta y entrevistas en mandarín con la gente detrás de tu marca.','Travel, factory visits and Mandarin interviews with the people behind your brand.','实地走访、探厂，用中文采访品牌背后的人。'))
row('services',T('Campañas multiplataforma','Cross-platform campaigns','跨平台推广'),T('Adapto una misma historia al ritmo y al público de cada red, en dos o tres idiomas.','I adapt a story to each platform and its audience in two or three languages.','根据平台和受众的特点，用两种或三种语言讲述同一个故事。'))
row('services',T('Talento y producción','On-camera talent and production','出镜与制作'),T('Puedo presentar tu comercial, dirigir la parte creativa y coordinar el rodaje con la productora.','I can host your commercial, lead creative direction and coordinate the shoot with the production team.','我可以出镜主持广告片，负责创意方向，并与制作团队协调拍摄。'))
addHistory({T,row,node})
node('print').disabled=true
showStats({T,node}).finally(()=>{node('print').disabled=false})
set('note',T('Cuéntame tu idea, las fechas y dónde se publicará. Cotizo por proyecto según los entregables, los derechos de uso y la exclusividad.','Tell me your idea, timing and channels. I quote a project fee based on deliverables, usage rights and exclusivity.','欢迎提供创意、时间和发布平台。项目报价取决于交付内容、使用权和独家合作要求。'))
set('print',T('Imprimir o guardar PDF','Print or save PDF','打印或保存 PDF'))
node('print').onclick=()=>window.print()
set('share',T('Copiar enlace','Copy link','复制链接'))
node('share').onclick=async()=>{
 try{await navigator.clipboard.writeText(location.href);set('share',T('Enlace copiado','Link copied','已复制'))}
 catch{const link=document.createElement('input');link.readOnly=true;link.value=location.href;node('share').replaceWith(link);link.select()}
}
