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
let week=monday(new Date()), view='overview', state={staff:[],shifts:[],availability:[],configured:[],leaves:[],notifications:[]}, editing=null, backendReady=false;
const colors=['mint','peach','lavender','blue','rose'];
const person=id=>state.staff.find(p=>p.id===id);
const initials=name=>name.trim().split(/\s+/).slice(0,2).map(w=>w[0].toUpperCase()).join('');
const weekShifts=()=>state.shifts.filter(s=>s.day>=localDay(week)&&s.day<=localDay(addDays(week,6)));
async function load(){
  const res=await fetch('/api/state');
  if(!res.ok) throw Error('Could not load workspace.');
  const loaded=await res.json();
  backendReady=loaded.version===2;
  $('version-banner').hidden=backendReady;
  state={staff:[],shifts:[],availability:[],configured:[],leaves:[],notifications:[],...loaded};
  render();
}
function render(){
  if(typeof renderFeatures==='function') renderFeatures();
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
