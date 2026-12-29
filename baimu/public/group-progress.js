import {icon} from './icons.js'

// Counts belong to one class time. A person who chose two times counts once in each.
function meter(n,target,label){
 const value=Math.min(n,target)
 const marks=Array.from({length:target},(_,j)=>'<span'+(j<value?' class="filled"':'')+'></span>').join('')
 return '<div class="groupMeter" role="progressbar" aria-label="'+label+'" aria-valuemin="0" aria-valuenow="'+value+'" aria-valuemax="'+target+'">'+marks+'</div>'
}

function slotRow(slot,minimum,zone,T,date){
 const {count,start,kind}=slot
 const day=date(start,'day',zone),time=date(start,'time',zone)
 const caption='<b>'+day+' · '+time+'</b>'
 const single=T('Solicitud','Application','报名')
 if(kind!=='open'){
  const text={
   unavailable:T('Horario no disponible. Elige otra opción.','Unavailable. Pick another time.','此时段已不可选，请修改时间。'),
   vacancy:T('Hay una plaza libre. Espera la invitación.','A seat is open. Wait for an invitation.','有空位，请等待补位邀请。'),
   standby:T('Lista de espera. Te avisaré si se libera un lugar.','On the waitlist. I’ll let you know if a seat opens.','正在候补。有空位时我会通知你。')
  }[kind]
  return '<div class="groupSlot">'+caption+'<p>'+text+'</p></div>'
 }
 const left=minimum-count
 const text=left>0?T(left===1?'Falta 1 persona.':'Faltan '+left+' personas.',left===1?'1 more person needed.':left+' more people needed.','已有 '+count+' 人报名，还差 '+left+' 人。'):
  T('Mínimo alcanzado. Falta la invitación.','Minimum reached. Waiting for the invitation.','报名人数已达标，等待白暮发送付款邀请。')
 const total=left>=0?count+' / '+minimum:T(count+' solicitudes',count+' applicants',count+' 人')
 return '<div class="groupSlot"><div class="meterLabel">'+caption+'<strong>'+total+'</strong></div>'+
   meter(count,minimum,single+' · '+day+' '+time)+'<p>'+text+'</p></div>'
}

function paymentText(o,T){
 const {phase,minimum,paid,joined}=o.progress
 if(phase==='confirmed')return T('Tu lugar está confirmado. Guarda la cita en tu calendario.','Your place is confirmed. Save the class to your calendar.','你的名额已确认，记得把上课时间加入日历。')
 if(phase==='review'&&o.status==='quoted')return T('Te invito a ocupar una plaza en este grupo.','You’ve been offered a seat in this group.','你已收到小组课补位邀请。')
 if(phase==='review')return T('Estoy revisando el grupo. Te avisaré cuando haya novedades.','I’m reviewing the group and will let you know when there’s an update.','白暮正在核对小组情况，有进展会通知你。')
 if(phase==='confirming')return T('Ya se alcanzó el mínimo de pagos. Falta confirmar la sesión.','The minimum number of payments is in. The session is awaiting confirmation.','已达到最低付款人数，正在确认上课安排。')
 if(o.status==='processing'||o.status==='checkout')return T('Esperando la verificación del pago.','Waiting for payment verification.','正在等待付款确认。')
 if(o.status!=='paid')return joined>minimum?
  T('Con al menos '+minimum+' pagos, Baimu puede cerrar la lista.','Baimu can finalize the group with at least '+minimum+' payments.','至少 '+minimum+' 人付款后，白暮可确认名单。'):
  T('Paga antes del plazo para reservar tu lugar.','Pay before the deadline to reserve your place.','请在截止时间前付款，保留你的名额。')
 const left=minimum-paid
 return T('Recibí tu pago. '+(left===1?'Falta 1 pago para el mínimo.':'Faltan '+left+' pagos para el mínimo.'),
  'Your payment is in. '+(left===1?'1 more payment needed.':left+' more payments needed.'),
  '你已付款，还差 '+left+' 人付款。')
}

export function groupTitle(o,T){
 if(o.progress?.phase==='confirmed'&&o.status==='paid')return T('Grupo confirmado','Group confirmed','小组课已确认')
 if(o.progress?.phase==='review'&&o.status==='paid')return T('Grupo en revisión','Group under review','小组课待核实')
 if(o.progress?.phase==='confirming'&&o.status==='paid')return T('Pendiente de confirmación','Awaiting confirmation','等待开班确认')
 if(o.progress?.phase==='payments'&&o.status==='paid')return T('Pago recibido','Payment received','付款已收到')
 if(o.progress&&o.status==='quoted')return T('Invitación al grupo','Group invitation','小组课邀请')
 return ''
}

export function groupProgress(o,T,date,escape){
 const {phase,minimum,joined,paid,slots}=o.progress
 const waiting=phase==='waiting',done=phase==='confirmed'
 const target=waiting?minimum:Math.max(joined,minimum)
 const heading=waiting?T('Inscripciones','Applications','报名进度'):
  done?icon('check',20)+T('Pagos completos','All payments in','全员已付款'):T('Pagos del grupo','Group payments','付款进度')
 const suffix=waiting?icon('clock',15)+escape(o.zone):paid+' / '+target
 const top='<div class="meterLabel"><b>'+heading+'</b><strong>'+suffix+'</strong></div>'
 const body=waiting?slots.map(s=>slotRow(s,minimum,o.zone,T,date)).join(''):
  meter(paid,target,T('Pagos recibidos','Payments received','已付款人数'))+'<p>'+paymentText(o,T)+'</p>'
 return '<div class="classProgress" data-phase="'+phase+'">'+top+body+'</div>'
}
