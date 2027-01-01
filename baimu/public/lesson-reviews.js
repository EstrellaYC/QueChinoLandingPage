// Only the public projection is eligible here. Reject any unexpected fields.
export async function showReviews(classes,T){
 if(!classes?.isConnected)return
 const response=await fetch('/api/reviews',{
  cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(6000)
 })
 if(!response.ok)return
 const {reviews}=await response.json()
 if(!classes.isConnected||!Array.isArray(reviews)||!reviews.length||reviews.length>6)return
 if(!reviews.every(r=>r&&Object.keys(r).length===1&&typeof r.text==='string'&&
  r.text.trim()&&r.text.length<=500))return

 const make=(tag,text)=>{
  const element=document.createElement(tag)
  if(text!==undefined)element.textContent=text
  return element
 }
 const section=make('section'),intro=make('div'),heading=make('h3',T('Así les fue en clase','What my students say','听听同学们怎么说'))
 section.className='lesson-reviews'
 heading.id='lesson-reviews-title'
 section.setAttribute('aria-labelledby',heading.id)
 const label=make('span',T('Reseñas anónimas','Anonymous reviews','匿名评价'))
 label.className='kicker'
 intro.append(label,heading)
 const quote=make('blockquote',reviews[0].text)
 quote.dir='auto'
 if(reviews.length>1){
  let index=0
  const controls=make('div'),number=make('span','1 / '+reviews.length)
  controls.className='lesson-review-controls'
  quote.setAttribute('aria-live','polite')
  quote.setAttribute('aria-atomic','true')
  const arrow=(direction,name)=>{
   const button=make('button',direction===1?'→':'←')
   button.type='button'
   button.setAttribute('aria-label',name)
   button.addEventListener('click',()=>{
    index=(index+reviews.length+direction)%reviews.length
    quote.textContent=reviews[index].text
    number.textContent=(index+1)+' / '+reviews.length
   })
   return button
  }
  controls.append(arrow(-1,T('Reseña anterior','Previous review','上一条评价')),number,
   arrow(1,T('Siguiente reseña','Next review','下一条评价')))
  intro.append(controls)
 }
 section.append(intro,quote)
 classes.append(section)
}
