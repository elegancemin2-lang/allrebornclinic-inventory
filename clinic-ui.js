/* Presentation helpers only. Inventory writes continue through the existing RPCs. */
'use strict';
const clinicIconPaths={
 home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/><path d="M9 21v-8h6v8"/>',
 box:'<path d="m3 7 9-4 9 4v11l-9 4-9-4z"/><path d="m3 7 9 4 9-4M12 11v11M7.5 5l9 4"/>',
 scan:'<path d="M8 3H4a1 1 0 0 0-1 1v4m13-5h4a1 1 0 0 1 1 1v4M3 16v4a1 1 0 0 0 1 1h4m8 0h4a1 1 0 0 0 1-1v-4M3 12h18M7 7v2m4-2v2m6-2v2M7 15v2m4-2v2m6-2v2"/>',
 chart:'<path d="M4 3v18h17M9 16v-4m5 4V7m5 9v-6"/>',
 bell:'<path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/>',
 purchase:'<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M9 10h6m-6 4h6m-6 4h3"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 check:'<path d="m6 12 4 4 8-9"/><rect x="3" y="3" width="18" height="18" rx="4"/>',
 upload:'<path d="M12 16V3m-5 5 5-5 5 5M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
 count:'<path d="M9 5h12M9 12h12M9 19h12M3 4v3m0 4v3m0 4v3M2 5h2m-2 7h2m-2 7h2"/>',
 settings:'<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3" fill="var(--surface,#fff)"/><circle cx="15" cy="17" r="3" fill="var(--surface,#fff)"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 use:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
 in:'<path d="M12 15V3m-5 5 5-5 5 5M4 16v5h16v-5"/>',
 trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
 pin:'<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0"/><circle cx="12" cy="10" r="2"/>',
 search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
 filter:'<path d="M4 6h16M7 12h10M10 18h4"/>',
 refresh:'<path d="M20 7v5h-5M4 17v-5h5M5 8a8 8 0 0 1 14-2l1 2M4 16l1 2a8 8 0 0 0 14-2"/>',
 arrow:'<path d="M5 12h14m-5-5 5 5-5 5"/>',
 eye:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7"/><circle cx="12" cy="12" r="3"/>',
 more:'<path d="M4 6h16M4 12h16M4 18h16"/>',
 shield:'<path d="m12 2 8 4v6c0 5-8 10-8 10S4 17 4 12V6z"/><path d="m8 12 3 3 5-6"/>'
};
function clinicIcon(name){return `<svg class="clinic-icon" viewBox="0 0 24 24" aria-hidden="true">${clinicIconPaths[name]||clinicIconPaths.box}</svg>`}
const clinicDescriptions={inventory:'품목·위치·유통기한별 재고를 확인하고 바로 작업하세요.',scan:'바코드와 QR로 품목을 찾아 빠르게 처리하세요.',purchase:'요청부터 승인, 발주, 입고까지 진행 상황을 확인하세요.',history:'입고·사용·폐기 작업의 기록을 확인하세요.',usage:'실제 사용 이력을 바탕으로 발주량을 살펴보세요.',alerts:'저재고와 유통기한, 구매 진행 상황을 확인하세요.',count:'시스템 재고와 실제 재고를 비교하세요.',import:'Excel 재고를 검토한 뒤 반영하세요.',audit:'재고 변경 기록과 관리자 확인 내역을 살펴보세요.',admin:'직원 권한과 품목·보관위치를 관리하세요.'};
let clinicPreviousFocus=null;
function initClinicUI(){
 document.querySelectorAll('[data-icon]').forEach(e=>e.innerHTML=clinicIcon(e.dataset.icon));
 document.querySelectorAll('input,select,textarea').forEach(e=>{
  if(e.type==='hidden'||e.getAttribute('aria-label'))return;
  const label=e.closest('.field')?.querySelector('label');
  if(label){if(e.id){label.htmlFor=e.id;}else e.setAttribute('aria-label',label.textContent.trim())}
  else if(e.id)e.setAttribute('aria-label',e.placeholder||({invCategory:'품목 분류',invLocation:'보관 위치',invExpiryFilter:'유통기한 필터',invStockFilter:'재고 상태',invSort:'재고 정렬'}[e.id])||e.options?.[0]?.textContent||e.id);
 });
 document.querySelectorAll('.table-wrap').forEach(e=>{e.tabIndex=0;e.setAttribute('aria-label','표 · 가로로 스크롤할 수 있습니다')});
 document.querySelectorAll('.notice[id]').forEach(e=>e.setAttribute('aria-live','polite'));
 document.getElementById('modal')?.addEventListener('input',e=>{if(e.target.id==='txQty')renderTransactionPreview()});
 document.getElementById('modal')?.addEventListener('change',e=>{if(['txProduct','txLotSelect'].includes(e.target.id))renderTransactionPreview()});
 document.addEventListener('keydown',e=>{
  const modal=document.getElementById('modal');if(e.key!=='Tab'||!modal||modal.classList.contains('hide'))return;
  const items=[...modal.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]')].filter(x=>x.getClientRects().length);
  if(!items.length)return;
  const first=items[0],last=items.at(-1);
  if(e.shiftKey&&(document.activeElement===first||!modal.contains(document.activeElement))){e.preventDefault();last.focus()}
  else if(!e.shiftKey&&(document.activeElement===last||!modal.contains(document.activeElement))){e.preventDefault();first.focus()}
 });
 clinicPageChanged('dashboard');
}
function clinicPageChanged(page){
 document.getElementById('appView').dataset.view=page;
 const description=document.getElementById('pageDescription');if(description)description.textContent=clinicDescriptions[page]||'';
 document.querySelectorAll('.nav button[data-page],.mobile-nav button[data-page]').forEach(b=>{const active=b.dataset.page===page;b.classList.toggle('active',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
 const more=document.querySelector('.mobile-nav [data-more]');if(more)more.classList.toggle('active',!['dashboard','inventory','purchase'].includes(page));
}
function clinicModalOpened(){
 const modal=document.getElementById('modal');if(!modal.contains(document.activeElement))clinicPreviousFocus=document.activeElement;
 document.body.classList.add('modal-open');
 modal.querySelectorAll('.field').forEach(f=>{const label=f.querySelector('label'),input=f.querySelector('input:not([type="hidden"]),select,textarea');if(label&&input?.id)label.htmlFor=input.id});
 modal.querySelectorAll('button').forEach(b=>{if(!b.type)b.type='button'});
 modal.querySelector('.sheet').focus({preventScroll:true});
}
function clinicModalClosed(){document.body.classList.remove('modal-open');if(clinicPreviousFocus?.isConnected)clinicPreviousFocus.focus({preventScroll:true});clinicPreviousFocus=null}
function toggleClinicPassword(){const input=document.getElementById('loginPw'),button=document.getElementById('clinicPasswordToggle'),shown=input.type==='password';input.type=shown?'text':'password';button.setAttribute('aria-label',shown?'비밀번호 숨기기':'비밀번호 보기');button.setAttribute('aria-pressed',String(shown))}
function toggleInventoryFilters(){const box=document.getElementById('inventoryFilters'),expanded=box.classList.toggle('filters-open');document.getElementById('inventoryFilterToggle').setAttribute('aria-expanded',String(expanded))}
function resetClinicInventoryFilters(){['invCategory','invLocation','invExpiryFilter','invStockFilter'].forEach(id=>document.getElementById(id).value='all');document.getElementById('invSort').value='name';document.getElementById('invQ').value='';renderInventory()}
function clearClinicFilter(id){document.getElementById(id).value=id==='invQ'?'':'all';renderInventory()}
function renderClinicInventory(rows){
 document.getElementById('inventoryCount').textContent=`전체 ${products.length}품목 · 표시 ${rows.length}품목`;
 const chips=['invQ','invCategory','invLocation','invExpiryFilter','invStockFilter'].map(id=>{const el=document.getElementById(id);if(!el.value||el.value==='all')return '';const text=id==='invQ'?`검색: ${el.value}`:el.selectedOptions[0]?.textContent||el.value;return `<button class="filter-chip" onclick="clearClinicFilter('${id}')" aria-label="${esc(text)} 필터 해제">${esc(text)} ×</button>`}).join('');
 document.getElementById('inventoryFilterChips').innerHTML=chips;
 document.getElementById('mobileInventory').innerHTML=rows.map(p=>{
  const qty=productQty(p.id),available=productAvailableQty(p.id),low=available<gradeStockThreshold(p),category=[p.category,p.subcategory].filter(Boolean).join(' · ')||'미분류';
  const locationsText=productLocations(p.id).map(x=>`<span class="loc-chip">${esc(x.id?byId(locations,x.id)?.name||'미등록':'위치 미지정')} <b>${fmt(x.qty)}</b></span>`).join('')||'<span class="tiny muted">보관 중인 재고가 없습니다.</span>';
  return `<article class="inventory-card"><div class="inventory-card-top"><div><button class="inventory-card-title" onclick="openProductDetail('${p.id}')">${esc(p.name)}</button><div class="inventory-card-category">${esc(category)}</div></div><div class="inventory-card-quantity" aria-label="사용 가능 ${fmt(available)}, 총재고 ${fmt(qty)}"><div class="inventory-card-total">사용 가능</div>${fmt(available)}<small>${esc(p.base_unit||'개')}</small><div class="inventory-card-total">총 ${fmt(qty)}${esc(p.base_unit||'개')}</div></div></div><div class="inventory-card-meta"><span>${esc(expiryText(productNearestExpiry(p.id)))}</span><span class="badge ${low?'b-low':'b-ok'}">${low?'저재고':'정상'}</span></div><div>${locationsText}</div><div class="inventory-card-actions"><button class="primary" onclick="openTransaction('USE','${p.id}')">사용</button><button class="secondary" onclick="openTransaction('IN','${p.id}')">입고</button><button class="secondary" onclick="openProductDetail('${p.id}')">상세</button></div></article>`
 }).join('')||`<div class="empty-state">${clinicIcon('search')}<b>조건에 맞는 품목이 없습니다.</b><small>검색어나 필터를 변경해보세요.</small><button class="ghost" style="margin-top:12px" onclick="resetClinicInventoryFilters()">필터 초기화</button></div>`;
}
let dashboardAlertPeriod='all', activityRange=7, activityDate='', activityDays=[];
const activityTypes={IN:'입고',USE:'사용',DISCARD:'폐기'};
const dashboardDateFormat=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',month:'long',day:'numeric',weekday:'short'});

function renderClinicDashboard(alertCount){
 const date=document.getElementById('clinicDate');
 date.textContent=dashboardDateFormat.format(new Date());
 date.dateTime=clinicTodayISO();
 const avatar=document.getElementById('clinicAvatar');if(avatar)avatar.textContent=(me?.name||'AR').slice(0,1);
 const role=document.getElementById('sideRole');if(role)role.textContent={SUPER_ADMIN:'최고관리자',HOSPITAL_ADMIN:'병원 관리자',STAFF:'직원'}[me?.role]||me?.role||'';
 const badge=document.getElementById('navAlertCount');
 badge.textContent=fmt(alertCount);badge.classList.toggle('hide',alertCount===0);
 renderDashboardAlerts();
 renderDashboardActivity();
}

function openDashboardAlerts(period=dashboardAlertPeriod){
 $('alertKind').value=period==='all'?'all':'유통기한';
 alertPeriod=period;
 setAlertTab('current');
 showPage('alerts');
}
function selectDashboardAlerts(period){
 dashboardAlertPeriod=period;
 renderDashboardAlerts();
}
function renderDashboardAlerts(){
 const current=orderCurrentAlertsByExpiry(alertsData('all'));
 const lists=expiryPeriodLists(current);
 lists.all=current;
 $('kExpired').textContent=fmt(lists.expired.length);
 $('kExp7').textContent=fmt(lists[7].length);
 $('kExpiryMissing').textContent=fmt(lists.missing.length);
 $('dashboardAlertFilters').querySelectorAll('[data-dashboard-period]').forEach(button=>{
  const key=button.dataset.dashboardPeriod;
  button.setAttribute('aria-pressed',String(key===dashboardAlertPeriod));
  const count=button.querySelector('b');
  if(count)count.textContent=fmt(lists[key].length);
 });
 const rows=lists[dashboardAlertPeriod].slice(0,4).map(a=>{
  const expiry=alertExpiryDate(a);
  const expired=a.kind==='유통기한'&&expiry&&daysUntil(expiry)<0;
  const missing=a.kind==='유통기한'&&a.raw.stage==='미등록';
  const tag=expired?'만료':missing?'미등록':a.kind;
  const tone=expired||a.kind==='저재고'?'urgent':a.kind==='유통기한'&&!missing?'expiry':'other';
  const action=a.kind==='저재고'?'구매요청':expired&&a.raw.stage==='만료'&&a.expiryDate?'폐기처리':'상세';
  return `<div class="alert-item"><span class="queue-tag" data-tone="${tone}">${esc(tag)}</span>
   <div class="alert-copy"><strong>${esc(a.title)}</strong><div class="muted small">${esc(a.text)}</div></div>
   <button type="button" class="queue-action" onclick="${esc(a.action)}" aria-label="${esc(a.title)} ${action}">${action}</button></div>`;
 });
 $('dashboardAlerts').innerHTML=rows.join('')||`<div class="dashboard-empty">${clinicIcon('check')}<b>해당하는 알림이 없습니다.</b></div>`;
}

function selectActivityRange(range){
 activityRange=range;
 renderDashboardActivity();
}
function selectActivityDay(key){
 const day=activityDays.find(d=>d.key===key);
 if(!day)return;
 activityDate=key;
 $('activityChart').querySelectorAll('[data-activity-date]').forEach(button=>{
  button.setAttribute('aria-pressed',String(button.dataset.activityDate===key));
 });
 const counts=Object.entries(activityTypes).map(([type,label])=>
  `<span><i data-series="${type}"></i>${label} <b>${fmt(day[type])}</b></span>`).join('');
 $('activityDayDetail').innerHTML=`<strong>${day.label} <b>${fmt(day.total)}건</b></strong><div>${counts}</div>`;
}
function renderDashboardActivity(){
 const today=clinicTodayISO();
 activityDays=Array.from({length:activityRange},(_,i)=>{
  const key=addDaysISO(i-activityRange+1,today);
  const [,month,day]=key.split('-').map(Number);
  return {key,label:`${month}/${day}`,IN:0,USE:0,DISCARD:0,total:0};
 });
 const buckets=new Map(activityDays.map(day=>[day.key,day]));
 for(const transaction of transactions){
  const type=transaction.tx_type;
  if(!Object.hasOwn(activityTypes,type))continue;
  const date=dateObj(transaction.created_at),day=date&&buckets.get(clinicTodayISO(date));
  if(day){day[type]++;day.total++;}
 }
 const total=activityDays.reduce((sum,day)=>sum+day.total,0);
 $('activityTotal').innerHTML=`<b>${fmt(total)}</b><span>건 / 최근 ${activityRange}일</span>`;
 $('activityRanges').querySelectorAll('[data-range]').forEach(button=>{
  button.setAttribute('aria-pressed',String(Number(button.dataset.range)===activityRange));
 });
 const max=Math.max(4,...activityDays.map(day=>day.total)), target=max/4;
 const magnitude=10**Math.floor(Math.log10(target));
 const step=[1,2,5,10].find(unit=>unit*magnitude>=target)*magnitude;
 const tickCount=Math.ceil(max/step),scale=tickCount*step;
 const ticks=Array.from({length:tickCount+1},(_,i)=>({value:i*step,position:100*i/tickCount}));
 const labels=ticks.map(t=>`<span style="--level:${t.position}%">${fmt(t.value)}</span>`).join('');
 const grid=ticks.map(t=>`<i style="--level:${t.position}%"></i>`).join('');
 const columns=activityDays.map(day=>{
  const types=Object.entries(activityTypes);
  const counts=types.map(([type,label])=>`${label} ${fmt(day[type])}건`).join(', ');
  const stack=types.filter(([type])=>day[type]).map(([type])=>
   `<i data-series="${type}" style="flex-grow:${day[type]}"></i>`).join('');
  const size=100*day.total/scale;
  return `<button type="button" class="activity-day" data-activity-date="${day.key}" onclick="selectActivityDay('${day.key}')"
   aria-label="${day.key}, ${counts}, 합계 ${fmt(day.total)}건" aria-pressed="false">
   <span class="activity-track" style="--size:${size}%" aria-hidden="true">
    ${day.total?`<span class="activity-stack">${stack}</span><b class="activity-bar-count">${fmt(day.total)}</b>`:''}</span>
   <span class="activity-day-label" aria-hidden="true">${day.label}</span></button>`;
 }).join('');
 $('activityChart').innerHTML=`<div class="activity-plot" data-days="${activityRange}" style="--days:${activityRange}">
  <div class="activity-axis" aria-hidden="true">${labels}</div>
  <div class="activity-grid" aria-hidden="true">${grid}</div>
  <div class="activity-columns" role="group" aria-label="날짜별 재고 작업 건수">${columns}</div></div>`;
 selectActivityDay(buckets.has(activityDate)?activityDate:today);
}
function renderTransactionPreview(){
 const qtyField=document.getElementById('txQty'),type=document.getElementById('txType')?.value;if(!qtyField||!['USE','DISCARD'].includes(type))return;
 let preview=document.getElementById('transactionPreview');if(!preview){preview=document.createElement('div');preview.id='transactionPreview';preview.className='transaction-preview';preview.setAttribute('aria-live','polite');qtyField.closest('.field').appendChild(preview)}
 const lot=selectedTxLot(type),qty=Number(qtyField.value),valid=Boolean(lot)&&Number.isInteger(qty)&&qty>0&&qty<=Number(lot.quantity);
 preview.classList.toggle('bad',!valid);
 if(!lot){preview.textContent='선택할 수 있는 재고가 없습니다.';return}
 const stock=Number(lot.quantity);preview.innerHTML=valid?`<span>${type==='USE'?'사용':'폐기'} 후 선택 재고<small>저장 전 예상 수량</small></span><strong>${fmt(stock)} → ${fmt(stock-qty)}<small>${esc(byId(locations,lot.location_id)?.name||'위치 미지정')}</small></strong>`:`<span>1~${fmt(stock)}개 범위의 정수를 입력하세요.</span>`;
}
