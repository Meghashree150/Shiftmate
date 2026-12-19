const $ = id => document.getElementById(id);
const icons = {
  grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  users:'<circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v1"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  bell:'<path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>'
};
const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[name]+'</svg>';
document.querySelectorAll('[data-icon]').forEach(el => el.innerHTML = icon(el.dataset.icon));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const localDay = d => [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
const parseDay = s => new Date(s+'T12:00:00');
function addDays(d,n){const v=new Date(d);v.setDate(v.getDate()+n);return v;}
function monday(d){return addDays(d,-((d.getDay()+6)%7));}
function fmt(d,options){return d.toLocaleDateString('en-US',options);}
function timeLabel(t){const [h,m]=t.split(':').map(Number);return (h%12||12)+':'+String(m).padStart(2,'0')+(h<12?' AM':' PM');}
function hours(s){const mins=t=>{const [h,m]=t.split(':').map(Number);return h*60+m;};return (mins(s.end)-mins(s.start))/60;}
let week=monday(new Date()), view='overview', state={staff:[],shifts:[],availability:[],configured:[],leaves:[],notifications:[]}, editing=null, backendReady=false, canEditLeave=false;
const colors=['mint','peach','lavender','blue','rose'];
const person=id=>state.staff.find(p=>p.id===id);
const initials=name=>name.trim().split(/\s+/).slice(0,2).map(w=>w[0].toUpperCase()).join('');
const weekShifts=()=>state.shifts.filter(s=>s.day>=localDay(week)&&s.day<=localDay(addDays(week,6)));
async function load(){
  const res=await fetch('/api/state');
  if(!res.ok) throw Error('Could not load workspace.');
  const loaded=await res.json();
  backendReady=['availability','configured','leaves','notifications'].every(key=>Array.isArray(loaded[key]));
  canEditLeave=loaded.version>=3;
  state={staff:[],shifts:[],availability:[],configured:[],leaves:[],notifications:[],...loaded};
  render();
}
function render(){
  if(typeof renderFeatures==='function') renderFeatures();
  else if(['month','availability','leave','reports','notifications'].includes(view)){
    $('feature-panel').innerHTML='<p class="empty">Feature pages could not load. Restart ShiftMate from the updated project folder and refresh this page.</p>';
  }
  $('today').textContent=fmt(new Date(),{weekday:'short',month:'short',day:'numeric',year:'numeric'});
  const info={
    overview:['WORKSPACE OVERVIEW','Shift overview','Your team’s schedule at a glance.','Add shift','Overview'],
    schedule:['SHIFT PLANNING','Schedule','Plan and edit your team’s weekly shifts.','Add shift','Schedule'],
    team:['WORKSPACE PEOPLE','Team','Manage the people on your schedule.','Add member','Team'],
    month:['SHIFT PLANNING','Monthly calendar','See scheduled shifts across the month.','Add shift','Monthly calendar'],
    availability:['TEAM PLANNING','Availability','Set recurring weekly working hours.','','Availability'],
    leave:['TIME OFF','Leave requests','Request and review time off.','Request leave','Leave requests'],
    reports:['WORKSPACE REPORTS','Hours and wages','Review scheduled hours and estimated wages.','','Reports'],
    notifications:['WORKSPACE ACTIVITY','Notifications','Recent updates and upcoming shifts.','','Notifications']
  }[view];
  $('eyebrow').textContent=info[0];$('heading').textContent=info[1];$('subtitle').textContent=info[2];$('action-label').textContent=info[3];$('crumb').textContent=info[4];
  document.querySelectorAll('.nav').forEach(b=>{b.classList.toggle('active',b.dataset.view===view);b.setAttribute('aria-current',b.dataset.view===view?'page':'false');});
  $('metrics').hidden=view!=='overview';$('calendar-panel').hidden=!['overview','schedule'].includes(view);$('list-panel').hidden=view!=='overview';$('team-panel').hidden=view!=='team';
  $('main-action').hidden=['availability','reports','notifications'].includes(view);
  $('feature-panel').hidden=['overview','schedule','team'].includes(view);
  const shifts=weekShifts();
  const metrics=[['Shifts this week',shifts.length,'Scheduled shifts','calendar'],['Team members',state.staff.length,'In your workspace','users'],['Scheduled hours',Number(shifts.reduce((a,s)=>a+hours(s),0).toFixed(1)),'Across this week','clock']];
  $('metrics').innerHTML=metrics.map(([label,value,note,ic])=>'<article class="metric"><div class="metric-top"><span>'+label+'</span><span class="metric-icon">'+icon(ic)+'</span></div><div class="metric-value">'+value+'</div><div class="metric-note">'+note+'</div></article>').join('');
  const end=addDays(week,6);
  $('week-title').textContent=fmt(week,{month:'long',day:'numeric'})+' – '+fmt(end,{month:'long',day:'numeric',year:'numeric'});
  $('calendar').innerHTML=Array.from({length:7},(_,i)=>{
    const d=addDays(week,i), key=localDay(d);
    const cards=shifts.filter(s=>s.day===key).map(s=>{
      const p=person(s.staff_id);
      return '<button class="shift-card '+(p?.color||'mint')+'" data-shift="'+s.id+'"><strong>'+esc(p?.name||'Unknown')+'</strong><small>'+esc(timeLabel(s.start))+' – '+esc(timeLabel(s.end))+'</small></button>';
    }).join('');
    return '<div class="day '+(key===localDay(new Date())?'is-today':'')+'"><div class="day-heading"><span>'+fmt(d,{weekday:'short'})+'</span><span class="day-number">'+d.getDate()+'</span></div>'+cards+'<button class="add-day" data-day="'+key+'">+ Add</button></div>';
  }).join('');
  $('shift-list').innerHTML=shifts.length?shifts.map(s=>{
    const p=person(s.staff_id);
    return '<div class="list-row"><span class="avatar '+(p?.color||'mint')+'">'+esc(initials(p?.name||'?'))+'</span><div class="row-info"><strong>'+esc(p?.name||'Unknown')+'</strong><small>'+esc(p?.role||'')+' · '+esc(s.location)+'</small></div><span class="row-meta">'+fmt(parseDay(s.day),{weekday:'short',month:'short',day:'numeric'})+' · '+timeLabel(s.start)+' – '+timeLabel(s.end)+'</span><button class="row-edit" data-shift="'+s.id+'">Edit</button></div>';
  }).join(''):'<p class="empty">No shifts scheduled for this week.</p>';
  $('team-list').innerHTML=state.staff.length?state.staff.map(p=>'<div class="team-row"><span class="avatar '+p.color+'">'+esc(initials(p.name))+'</span><div class="row-info"><strong>'+esc(p.name)+'</strong><small>'+esc(p.role)+'</small></div><button class="row-edit" data-staff="'+p.id+'">Edit</button></div>').join(''):'<p class="empty">Add your first team member to start scheduling.</p>';
}
function field(label,name,value,type='text',extra=''){
  return '<label class="field">'+label+'<input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+extra+' required></label>';
}
function openEditor(kind,item=null,day=null){
  editing={kind,id:item?.id||null};
  $('dialog-kicker').textContent=kind==='staff'?'TEAM':'SCHEDULE';
  $('dialog-title').textContent=(item?'Edit ':'Add ')+(kind==='staff'?'member':'shift');
  $('delete').hidden=!item;$('error').textContent='';
  if(kind==='staff'){
    $('fields').innerHTML=field('Full name','name',item?.name||'','text','maxlength="80"')+field('Role','role',item?.role||'','text','maxlength="60"')+
      '<label class="field">Hourly rate (optional)<input name="hourly_rate" type="number" min="0" max="100000" step="0.01" value="'+esc(item?.hourly_rate??'')+'"></label>'+
      '<label class="field">Color<select name="color">'+colors.map(c=>'<option value="'+c+'" '+(c===(item?.color||'mint')?'selected':'')+'>'+c[0].toUpperCase()+c.slice(1)+'</option>').join('')+'</select></label>';
  }else{
    if(!state.staff.length){toast('Add a team member first.');view='team';render();return;}
    const defaultDay=localDay(monday(new Date()))===localDay(week)?localDay(new Date()):localDay(week);
    $('fields').innerHTML='<label class="field">Team member<select name="staff_id" required>'+state.staff.map(p=>'<option value="'+p.id+'" '+(p.id===item?.staff_id?'selected':'')+'>'+esc(p.name)+'</option>').join('')+'</select></label>'+
      field('Date','day',item?.day||day||defaultDay,'date')+'<div class="field-pair">'+field('Start','start',item?.start||'09:00','time')+field('End','end',item?.end||'17:00','time')+'</div>'+
      field('Location','location',item?.location||'Main site','text','maxlength="80"');
  }
  $('editor').showModal();
}
let toastTimer;
function toast(msg){$('toast').textContent=msg;$('toast').style.display='block';clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').style.display='none',2600);}
async function save(method,data){
  const path='/api/'+editing.kind+(editing.id?'/'+editing.id:'');
  const res=await fetch(path,{method,headers:{'Content-Type':'application/json'},body:method==='DELETE'?undefined:JSON.stringify(data)});
  const result=await res.json();
  if(!res.ok)throw Error(result.error||'Could not save changes.');
  $('editor').close();await load();toast(method==='DELETE'?'Deleted successfully.':'Saved successfully.');
}
document.querySelectorAll('.nav').forEach(b=>b.addEventListener('click',()=>{view=b.dataset.view;render();}));
$('main-action').onclick=()=>view==='leave'?openFeatureEditor('leave'):openEditor(view==='team'?'staff':'shifts');
$('prev').onclick=()=>{week=addDays(week,-7);render();};
$('next').onclick=()=>{week=addDays(week,7);render();};
$('current').onclick=()=>{week=monday(new Date());render();};
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-shift],[data-staff],[data-day]');
  if(!b)return;
  if(b.dataset.shift)openEditor('shifts',state.shifts.find(s=>s.id===Number(b.dataset.shift)));
  else if(b.dataset.staff)openEditor('staff',person(Number(b.dataset.staff)));
  else openEditor('shifts',null,b.dataset.day);
});
$('close').onclick=$('cancel').onclick=()=>$('editor').close();
$('edit-form').onsubmit=async e=>{
  e.preventDefault();
  try{await save(editing.id?'PUT':'POST',Object.fromEntries(new FormData(e.target)));}catch(err){$('error').textContent=err.message;}
};
$('delete').onclick=async()=>{
  const message=editing.kind==='staff'?'Delete this member and all their shifts?':'Delete this shift?';
  if(!confirm(message))return;
  try{await save('DELETE');}catch(err){$('error').textContent=err.message;}
};
load().catch(err=>toast(err.message));

const profileKey='shiftmate-welcome-profile';
function readProfile(){
  try{return JSON.parse(sessionStorage.getItem(profileKey)||'null');}catch{return null;}
}
function showProfile(profile){
  $('profile-name').textContent='Welcome, '+profile.username;
  $('profile-role').textContent=profile.role+' · Change';
  $('profile-initial').textContent=profile.username.charAt(0).toUpperCase();
  document.body.classList.remove('welcome-open');
}
function openProfile(){
  const profile=readProfile();
  $('welcome-name').value=profile?.username||'';
  $('welcome-role').value=profile?.role||'';
  document.body.classList.add('welcome-open');
  $('welcome-name').focus();
}
$('welcome-form').onsubmit=e=>{
  e.preventDefault();
  const username=$('welcome-name').value.trim(), role=$('welcome-role').value;
  if(!username||!role){$('welcome-name').focus();return;}
  const profile={username,role};
  try{sessionStorage.setItem(profileKey,JSON.stringify(profile));}catch{}
  showProfile(profile);
};
$('profile-switch').onclick=openProfile;
const savedProfile=readProfile();
if(savedProfile?.username&&savedProfile?.role)showProfile(savedProfile);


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
    panel.innerHTML='<p class="empty">To use this feature, stop the running app with Ctrl+C, then run <code>py -3 app.py</code> from the updated ShiftMate folder. Refresh the page.</p>';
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
      (r.status==='pending'?((canEditLeave?'<button class="row-edit" data-leave-edit="'+r.id+'">Edit</button>':'')+'<button class="row-edit" data-decision="'+r.id+':approved">Approve</button><button class="row-edit" data-decision="'+r.id+':declined">Decline</button>'):'')+'</div>').join(''):'<p class="empty">No leave requests yet.</p>');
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
