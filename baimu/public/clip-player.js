// Start playback during the tap, even when mobile browsers defer metadata.
export function createClipPlayer(video,render){
 const events=new AbortController()
 const on=(type,handler)=>video.addEventListener(type,handler,{signal:events.signal})
 let timer,attempt=0,pendingTime=null
 function state(next){
  clearTimeout(timer)
  render(next)
 }
 function loading(){
  state('active')
  timer=setTimeout(()=>state('slow'),9000)
 }
 function seek(){
  if(pendingTime===null||video.readyState<1)return
  video.currentTime=pendingTime
  pendingTime=null
 }
 function failed(){
  attempt++
  state('error')
 }
 function play(time=null){
  if(events.signal.aborted)return
  const id=++attempt
  if(time!==null)pendingTime=time
  function rejected(error){
   if(id!==attempt)return
   if(error?.name==='NotAllowedError'||error?.name==='AbortError')state('start')
   else failed()
  }
  try{
   if(video.error)video.load()
   loading()
   seek()
   // Seeking within buffered video may resolve play() without a new playing event.
   video.play()?.then(()=>{if(id===attempt)state('active')},rejected)
  }catch(error){rejected(error)}
 }
 function retry(){
  if(events.signal.aborted)return
  // Keep the exercise position if the connection dropped partway through.
  pendingTime??=video.currentTime||null
  video.load()
  play()
 }
 on('loadedmetadata',seek)
 on('error',failed)
 on('play',loading)
 on('waiting',()=>{if(!video.paused)loading()})
 on('playing',()=>state('active'))
 on('pause',()=>{if(!video.error)state('active')})
 state(video.error?'error':'start')
 return {play,retry,dispose(){
  attempt++
  events.abort()
  clearTimeout(timer)
  video.pause()
  video.removeAttribute('src')
  video.load()
 }}
}
