const weekdays=['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
const monthStart=d=>new Date(d.getFullYear(),d.getMonth(),1,12);
const moveMonth=(d,n)=>new Date(d.getFullYear(),d.getMonth()+n,1,12);
let monthCursor=monthStart(new Date()), reportCursor=monthStart(new Date());
let selectedStaff=0, featureMode='', featureStaff=0, editingLeave=0;
const monthLabel=d=>fmt(d,{month:'long',year:'numeric'});
const staffOptions=id=>state.staff.map(p=>'<option value="'+p.id+'" '+(p.id===id?'selected':'')+'>'+esc(p.name)+'</option>').join('');
const featureHead=(kicker,title,controls='')=>'<div class="panel-head"><div><div class="section-kicker">'+kicker+'</div><h2>'+title+'</h2></div>'+controls+'</div>';
const monthControls=target=>'<div class="week-controls"><button class="icon-button" data-month-nav="'+target+':-1" aria-label="Previous month">‹</button><button class="today-button" data-month-nav="'+target+':0">Today</button><button class="icon-button" data-month-nav="'+target+':1" aria-label="Next month">›</button></div>';
function renderFeatures(){
  if(['overview','schedule','team'].includes(view))return;
  const panel=$('feature-panel');
  if(!backendReady){
    panel.innerHTML='<p class="empty">Restart the Python app from the updated ShiftMate folder to use these features.</p>';
    return;
  }
  if(view==='month'){
    const first=monday(monthCursor), last=new Date(monthCursor.getFullYear(),monthCursor.getMonth()+1,0,12);
    const count=Math.ceil((((monthCursor.getDay()+6)%7)+last.getDate())/7)*7;
    const cells=Array.from({length:count},(_,i)=>{
      const d=addDays(first,i), key=localDay(d);
      const cards=state.shifts.filter(s=>s.day===key).map(s=>{
        const p=person(s.staff_id);
        return '<button class="shift-card '+(p?.color||'mint')+'" data-shift="'+s.id+'"><strong>'+esc(p?.name||'Unknown')+'</strong><small>'+esc(timeLabel(s.start))+'</small></button>';
      }).join('');
      return '<div class="month-day '+(d.getMonth()!==monthCursor.getMonth()?'outside':'')+'"><div class="month-number">'+d.getDate()+'</div>'+cards+'<button class="add-day" data-day="'+key+'">+ Add</button></div>';
    }).join('');
    panel.innerHTML=featureHead('MONTHLY VIEW',esc(monthLabel(monthCursor)),monthControls('calendar'))+
      '<div class="calendar-scroll"><div class="month-grid">'+weekdays.map(d=>'<div class="month-weekday">'+d.slice(0,3)+'</div>').join('')+cells+'</div></div>';
  }else if(view==='availability'){
    if(!person(selectedStaff))selectedStaff=state.staff[0]?.id||0;
    const configured=state.configured.includes(selectedStaff);
    const ranges=state.availability.filter(r=>r.staff_id===selectedStaff);
    panel.innerHTML=featureHead('RECURRING HOURS','Weekly availability')+
      (selectedStaff?'<div class="feature-body"><label class="field">Team member<select id="availability-person">'+staffOptions(selectedStaff)+'</select></label>'+
      '<p class="feature-note">'+(configured?'Only the hours below can be scheduled.':'No restrictions set. Any day and time can be scheduled.')+'</p>'+
      '<div class="availability-list">'+weekdays.map((day,i)=>{
        const r=ranges.find(x=>x.weekday===i);
        return '<div class="detail-row"><strong>'+day+'</strong><span>'+(configured?(r?timeLabel(r.start)+' – '+timeLabel(r.end):'Unavailable'):'Unrestricted')+'</span></div>';
      }).join('')+'</div><button class="primary" data-feature="availability">Edit availability</button></div>':
      '<p class="empty">Add a team member first.</p>');
  }else if(view==='leave'){
    panel.innerHTML=featureHead('REQUESTS','Leave history')+
      (state.leaves.length?state.leaves.map(r=>'<div class="list-row"><div class="row-info"><strong>'+esc(person(r.staff_id)?.name||'Unknown')+'</strong><small>'+esc(r.first_day)+' – '+esc(r.last_day)+(r.reason?' · '+esc(r.reason):'')+'</small></div><span class="status '+r.status+'">'+esc(r.status)+'</span>'+
      (r.status==='pending'?'<button class="row-edit" data-leave-edit="'+r.id+'">Edit</button><button class="row-edit" data-decision="'+r.id+':approved">Approve</button><button class="row-edit" data-decision="'+r.id+':declined">Decline</button>':'')+'</div>').join(''):'<p class="empty">No leave requests yet.</p>');
  }else if(view==='reports'){
    const prefix=localDay(reportCursor).slice(0,7);
    const shifts=state.shifts.filter(s=>s.day.startsWith(prefix));
    const rows=state.staff.map(p=>{
      const total=shifts.filter(s=>s.staff_id===p.id).reduce((a,s)=>a+hours(s),0);
      const cost=p.hourly_rate==null?null:total*p.hourly_rate;
      return {p,total,cost};
    });
    const total=rows.reduce((a,r)=>a+r.total,0);
    const cost=rows.reduce((a,r)=>a+(r.cost||0),0);
    const missing=rows.some(r=>r.total>0&&r.cost===null);
    panel.innerHTML=featureHead('MONTHLY REPORT',esc(monthLabel(reportCursor)),monthControls('report'))+
      '<div class="feature-body"><div class="report-summary"><div><small>Scheduled hours</small><strong>'+total.toFixed(1)+'</strong></div><div><small>'+(missing?'Known wage estimate':'Estimated wages')+'</small><strong>'+cost.toFixed(2)+'</strong></div></div>'+
      '<p class="feature-note">Amounts use the hourly rates entered in Team. No currency conversion, taxes or overtime rules are applied.'+(missing?' Some rates are missing.':'')+'</p>'+
      '<div class="report-table"><table><thead><tr><th>Team member</th><th>Hours</th><th>Hourly rate</th><th>Estimate</th><th>Action</th></tr></thead><tbody>'+
      rows.map(r=>'<tr><td>'+esc(r.p.name)+'</td><td>'+r.total.toFixed(1)+'</td><td>'+(r.p.hourly_rate==null?'Not set':Number(r.p.hourly_rate).toFixed(2))+'</td><td>'+(r.cost===null?'—':r.cost.toFixed(2))+'</td><td><button class="row-edit" data-staff="'+r.p.id+'">Edit rate</button></td></tr>').join('')+'</tbody></table></div></div>';
  }else if(view==='notifications'){
    const now=new Date(), limit=new Date(now.getTime()+86400000);
    const upcoming=state.shifts.filter(s=>{
      const d=new Date(s.day+'T'+s.start+':00');return d>=now&&d<=limit;
    });
    const unread=state.notifications.filter(n=>!n.is_read).length;
    panel.innerHTML=featureHead('WORKSPACE ACTIVITY','Notifications',unread?'<button class="row-edit" data-feature="read">Mark all read</button>':'')+
      '<div class="feature-body"><h3>Next 24 hours</h3>'+
      (upcoming.length?upcoming.map(s=>'<div class="detail-row"><strong>'+esc(person(s.staff_id)?.name||'Unknown')+'</strong><span>'+esc(s.day)+' · '+timeLabel(s.start)+'</span></div>').join(''):'<p class="feature-note">No shifts starting in the next 24 hours.</p>')+
      '<h3 class="activity-heading">Recent activity</h3>'+
      (state.notifications.length?state.notifications.map(n=>'<div class="detail-row"><span class="'+(!n.is_read?'unread':'')+'">'+esc(n.message)+'</span><small>'+esc(n.created.replace('T',' '))+'</small></div>').join(''):'<p class="feature-note">No activity yet.</p>')+'</div>';
  }
}
async function featurePost(path,data){
  const res=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  const result=await res.json();
  if(!res.ok)throw Error(result.error||'Could not save changes.');
}
function openFeatureEditor(mode, leave=null){
  if(!backendReady){toast('Restart the updated Python app first.');return;}
  if(!state.staff.length){toast('Add a team member first.');return;}
  featureMode=mode;featureStaff=selectedStaff||state.staff[0].id;
  editingLeave=leave?.id||0;
  $('feature-error').textContent='';
  if(mode==='leave'){
    $('feature-title').textContent=leave?'Edit leave request':'Request leave';
    $('feature-fields').innerHTML='<label class="field">Team member<select name="staff_id">'+staffOptions(leave?.staff_id||featureStaff)+'</select></label>'+
      field('First day','first_day',leave?.first_day||localDay(new Date()),'date')+field('Last day','last_day',leave?.last_day||localDay(new Date()),'date')+
      '<label class="field">Reason (optional)<input name="reason" maxlength="200" value="'+esc(leave?.reason||'')+'"></label>';
  }else{
    $('feature-title').textContent='Edit weekly availability';
    const configured=state.configured.includes(featureStaff);
    const ranges=state.availability.filter(r=>r.staff_id===featureStaff);
    $('feature-fields').innerHTML='<p class="feature-note">For '+esc(person(featureStaff)?.name||'')+'. Select one time range per available day.</p>'+
      '<label class="check-field"><input type="checkbox" name="unrestricted" '+(!configured?'checked':'')+'> No restrictions</label>'+
      weekdays.map((day,i)=>{
        const r=ranges.find(x=>x.weekday===i);
        return '<div class="availability-input"><label class="check-field"><input type="checkbox" name="day'+i+'" '+(r?'checked':'')+'> '+day+'</label>'+
          '<input type="time" aria-label="'+day+' start" name="start'+i+'" value="'+(r?.start||'09:00')+'">'+
          '<input type="time" aria-label="'+day+' end" name="end'+i+'" value="'+(r?.end||'17:00')+'"></div>';
      }).join('');
  }
  $('feature-editor').showModal();
}
$('feature-close').onclick=$('feature-cancel').onclick=()=>$('feature-editor').close();
$('feature-form').onsubmit=async e=>{
  e.preventDefault();
  const data=Object.fromEntries(new FormData(e.target));
  try{
    if(featureMode==='leave')await featurePost(editingLeave?'leave/'+editingLeave+'/edit':'leave',data);
    else{
      const unrestricted=!!data.unrestricted;
      const days=unrestricted?[]:weekdays.flatMap((_,i)=>data['day'+i]?[{weekday:i,start:data['start'+i],end:data['end'+i]}]:[]);
      await featurePost('availability',{staff_id:featureStaff,unrestricted,days});
    }
    $('feature-editor').close();await load();toast('Saved successfully.');
  }catch(err){$('feature-error').textContent=err.message;}
};
document.addEventListener('change',e=>{
  if(e.target.id==='availability-person'){selectedStaff=Number(e.target.value);render();}
  if(e.target.name==='unrestricted'&&e.target.checked){
    weekdays.forEach((_,i)=>{const box=$('feature-form').elements['day'+i];if(box)box.checked=false;});
  }else if(/^day[0-6]$/.test(e.target.name)&&e.target.checked){
    const box=$('feature-form').elements.unrestricted;if(box)box.checked=false;
  }
});
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-month-nav],[data-feature],[data-decision],[data-leave-edit]');
  if(!b)return;
  try{
    if(b.dataset.monthNav){
      const [target,n]=b.dataset.monthNav.split(':');
      const current=target==='calendar'?monthCursor:reportCursor;
      const next=Number(n)===0?monthStart(new Date()):moveMonth(current,Number(n));
      if(target==='calendar')monthCursor=next;else reportCursor=next;
      render();
    }else if(b.dataset.leaveEdit)openFeatureEditor('leave',state.leaves.find(r=>r.id===Number(b.dataset.leaveEdit)));
    else if(b.dataset.feature==='availability')openFeatureEditor('availability');
    else if(b.dataset.feature==='read'){await featurePost('notifications/read',{});await load();}
    else if(b.dataset.decision){
      const [id,status]=b.dataset.decision.split(':');
      await featurePost('leave/'+id,{status});await load();toast('Request reviewed.');
    }
  }catch(err){toast(err.message);}
});
if(typeof render==='function')render();
