// The strokes belong to this lesson view only. Each character gets its own sheet.
export function mountWriting(host,words,T){
 const entries=words.map(([zh,py,es])=>({
  zh,py,es,chars:zh.match(/\p{Script=Han}[\uFE00-\uFE0F\u{E0100}-\u{E01EF}]?/gu)||[]
 })).filter(w=>w.chars.length)
 if(!entries.length)return
 const panel=document.createElement('details')
 panel.className='trazos'
 panel.innerHTML=`
  <summary>${T('Practica tus trazos','Handwriting practice','汉字书写练习')}</summary>
  <div class="trazos-layout">
   <div>
    <label>${T('Elige una palabra','Choose a word','选择词语')}<select></select></label>
    <p class="muted" lang="es" aria-live="polite"></p>
    <div class="trazos-chars" role="group" aria-label="${T('Elige un carácter','Choose a character','选择汉字')}"></div>
    <label class="trazos-toggle"><input type="checkbox" checked>${T('Mostrar guía','Show guide','显示描红')}</label>
    <small>${T('Escribe con el dedo, el lápiz o el mouse. Los trazos se borran al salir de la lección.','Write with a finger, stylus or mouse. Your strokes are cleared when you leave this lesson.','用手指、触控笔或鼠标书写。离开本课后，笔迹会被清除。')}</small>
   </div>
   <div class="trazos-pad">
    <div class="trazos-grid"><span aria-hidden="true" lang="zh-Hans"></span><canvas width="768" height="768" role="img"></canvas></div>
    <div class="trazos-tools">
     <button type="button" disabled>${T('Deshacer','Undo','撤销')}</button>
     <button type="button" disabled>${T('Borrar todo','Clear all','清空')}</button>
    </div>
   </div>
  </div>`
 const select=panel.querySelector('select'), chars=panel.querySelector('.trazos-chars')
 const guide=panel.querySelector('span'), toggle=panel.querySelector('input')
 const canvas=panel.querySelector('canvas'), ink=canvas.getContext('2d')
 if(!ink)return
 const [undo,clear]=panel.querySelectorAll('.trazos-tools button')
 const sheets=new Map()
 let strokes, pointer=null
 ink.lineWidth=13
 ink.lineCap=ink.lineJoin='round'
 ink.strokeStyle='#161614'
 function redraw(){
  ink.clearRect(0,0,canvas.width,canvas.height)
  for(const path of strokes)ink.stroke(path)
  undo.disabled=clear.disabled=!strokes.length
 }
 function choose(index){
  pointer=null
  const key=select.selectedIndex+'-'+index
  if(!sheets.has(key))sheets.set(key,[])
  strokes=sheets.get(key)
  const char=entries[select.selectedIndex].chars[index]
  guide.textContent=char
  canvas.setAttribute('aria-label',T('Cuadrícula de escritura','Writing grid','米字格')+' · '+char)
  Array.from(chars.children).forEach((button,i)=>button.setAttribute('aria-pressed',String(i===index)))
  redraw()
 }
 function changeWord(){
  const word=entries[select.selectedIndex]
  panel.querySelector('p').textContent=word.es
  chars.replaceChildren(...word.chars.map((char,i)=>{
   const button=document.createElement('button')
   button.type='button'
   button.lang='zh-Hans'
   button.textContent=char
   button.setAttribute('aria-label',char+' · '+(i+1)+' / '+word.chars.length)
   button.addEventListener('click',()=>choose(i))
   return button
  }))
  choose(0)
 }
 function draw(e,start){
  const rect=canvas.getBoundingClientRect()
  if(!rect.width||!rect.height)return
  const x=(e.clientX-rect.left)*canvas.width/rect.width
  const y=(e.clientY-rect.top)*canvas.height/rect.height
  if(start){
   const path=new Path2D()
   path.moveTo(x,y)
   path.lineTo(x+.01,y) // A tap also leaves a dot.
   strokes.push(path)
  }else strokes.at(-1).lineTo(x,y)
  redraw()
 }
 canvas.addEventListener('pointerdown',e=>{
  if(!e.isPrimary||e.button!==0||pointer!==null)return
  canvas.setPointerCapture(e.pointerId)
  pointer=e.pointerId
  draw(e,true)
 })
 canvas.addEventListener('pointermove',e=>{if(e.pointerId===pointer)draw(e,false)})
 for(const event of ['pointerup','pointercancel','lostpointercapture']){
  canvas.addEventListener(event,e=>{if(e.pointerId===pointer)pointer=null})
 }
 undo.addEventListener('click',()=>{pointer=null;strokes.pop();redraw()})
 clear.addEventListener('click',()=>{pointer=null;strokes.length=0;redraw()})
 toggle.addEventListener('change',()=>{guide.hidden=!toggle.checked})
 for(const {zh,py} of entries)select.add(new Option(zh+' · '+py))
 select.addEventListener('change',changeWord)
 changeWord()
 host.replaceChildren(panel)
}
