/* Run with Playwright and a Chromium executable available. All records are synthetic. */
const fs=require('fs'),path=require('path'),http=require('http'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'..'),output=process.env.CLINIC_QA_OUTPUT||path.join(__dirname,'artifacts');fs.mkdirSync(output,{recursive:true});
const mock=fs.readFileSync(path.join(__dirname,'mock-backend.js'),'utf8');
let server,browser,passed=[];
function pass(name){passed.push(name);console.log('PASS',name)}
async function main(){
 server=http.createServer((req,res)=>{let pathname=decodeURIComponent(req.url.split('?')[0]);let target=path.join(root,pathname==='/'?'index.html':pathname);if(pathname.startsWith('/__qa-fonts/')&&process.env.CLINIC_QA_FONTS){target=path.join(process.env.CLINIC_QA_FONTS,'files',path.basename(pathname));res.setHeader('Content-Type','font/woff2');return fs.existsSync(target)?res.end(fs.readFileSync(target)):res.writeHead(404).end()}if(!target.startsWith(root)||!fs.existsSync(target)){res.writeHead(404);return res.end()}const types={'.js':'text/javascript','.css':'text/css','.jpg':'image/jpeg'};res.setHeader('Content-Type',types[path.extname(target)]||'text/html');res.end(fs.readFileSync(target))}).listen(0,'127.0.0.1');
 await new Promise(r=>server.once('listening',r));
 let executablePath=process.env.CHROMIUM_EXECUTABLE,args=['--no-sandbox'];
 if(!executablePath&&process.env.CLINIC_CHROMIUM_PACKAGE){const module=require(path.join(process.env.CLINIC_CHROMIUM_PACKAGE,'build/index.js'));const binary=module.default||module;executablePath=await binary.executablePath();args=binary.args}
 browser=await chromium.launch({headless:true,executablePath,args});
 const context=await browser.newContext({viewport:{width:1440,height:1020},timezoneId:'Asia/Seoul'});let liveRequests=[];
 await context.route('**/*',async route=>{const u=route.request().url();if(u.includes('supabase.co')){liveRequests.push(u);return route.abort()}if(u.includes('supabase-js'))return route.fulfill({contentType:'text/javascript',body:''});if(u.includes('xlsx.full.min.js'))return route.fulfill({contentType:'text/javascript',body:''});return route.continue()});
 await context.addInitScript(mock+'\ninstallClinicMock();');
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.type()==='confirm'?d.accept():d.dismiss());
 await page.goto(`http://127.0.0.1:${server.address().port}`,{waitUntil:'networkidle'});
 if(process.env.CLINIC_QA_FONTS){const css=['400.css','700.css'].map(name=>fs.readFileSync(path.join(process.env.CLINIC_QA_FONTS,name),'utf8')).join('\n').replaceAll('url(./files/','url(/__qa-fonts/');await page.addStyleTag({content:css});await page.evaluate(()=>document.fonts.ready)}
 assert.match(await page.title(),/V19.0/);await page.locator('#loginView:not(.hide)').waitFor();assert.equal(errors.length,0);pass('login loads without errors');
 await page.screenshot({path:path.join(output,'login-desktop.png')});
 await page.locator('#loginButton').click();assert.match(await page.locator('#loginMsg').textContent(),/아이디/);pass('empty login validation');
 await page.locator('#loginId').fill('qa');await page.locator('#loginPw').fill('test-password');await page.locator('#clinicPasswordToggle').click();assert.equal(await page.locator('#loginPw').getAttribute('type'),'text');await page.locator('#clinicPasswordToggle').click();
 await page.locator('#loginPw').press('Enter');await page.locator('#appView:not(.hide)').waitFor();await page.waitForFunction(()=>document.getElementById('kProducts').textContent==='8');pass('Enter login, password toggle and session flow');
 const uuids=await page.evaluate(()=>Array.from({length:100},()=>uid()));assert.equal(new Set(uuids).size,100);assert(uuids.every(x=>/^[\da-f]{8}-[\da-f-]{27}$/i.test(x)));pass('unique operation IDs without recursion');
 await page.screenshot({path:path.join(output,'dashboard-desktop.png')});
 assert.equal(await page.evaluate(async()=>{
  const background=getComputedStyle(document.querySelector('.dashboard-hero')).backgroundImage;
  const image=new Image();image.src=background.match(/url\("([^"]+)"\)/)?.[1]||'';
  await image.decode();
  return image.naturalWidth;
 }),1280);
 const chartDates=await page.evaluate(async()=>{
  const today=clinicTodayISO(),previous=addDaysISO(-1,today),older=addDaysISO(-9,today);
  const entry=(id,tx_type,created_at)=>({id,tx_type,created_at,product_id:'p1',quantity:100,actor_profile_id:'qa-admin'});
  __clinicMock.transactions.push(
   entry('chart-kst','IN',previous+'T15:00:00Z'),
   entry('chart-older','DISCARD',older+'T04:00:00Z'),
   entry('chart-skip','MOVE',today+'T00:00:00Z')
  );
  await reloadAll();
  return {today,older};
 });
 const chartDays=page.locator('#activityChart [data-activity-date]');
 assert.equal(await chartDays.count(),7);
 assert.equal(await page.locator('#activityTotal b').textContent(),'19');
 await chartDays.filter({has:page.locator('.activity-stack')}).last().press('Enter');
 assert.equal(await chartDays.last().getAttribute('aria-pressed'),'true');
 assert.match(await chartDays.last().getAttribute('aria-label'),new RegExp('^'+chartDates.today+'.*합계 4건$'));
 await page.locator('#activityRanges [data-range="14"]').click();
 assert.equal(await chartDays.count(),14);
 assert.equal(await page.locator('#activityTotal b').textContent(),'20');
 await page.locator(`#activityChart [data-activity-date="${chartDates.older}"]`).click();
 assert.match(await page.locator('#activityDayDetail').textContent(),/1건.*입고 0.*사용 0.*폐기 1/);
 await page.locator('#activityRanges [data-range="7"]').click();
 assert.equal(await chartDays.last().getAttribute('aria-pressed'),'true');
 await page.evaluate(async()=>{
  __clinicMock.transactions=__clinicMock.transactions.filter(tx=>!tx.id.startsWith('chart-'));
  await reloadAll();
 });
 pass('clinic photo loads and activity totals, Seoul date boundaries, keyboard selection, and both ranges are correct');
 for(const name of ['dashboard','inventory','scan','purchase','alerts','history','usage','count','import','audit','admin']){await page.locator(`.nav button[data-page="${name}"]`).click();assert.equal(await page.locator(`#page-${name}`).isVisible(),true)}pass('all eleven desktop pages navigate');
 await page.locator('.nav button[data-page="inventory"]').click();await page.locator('#invQ').fill('레스틸렌');assert.equal(await page.locator('#inventoryBody tr').count(),1);assert.equal(await page.locator('#mobileInventory .inventory-card').count(),1);assert.match(await page.locator('#inventoryFilterChips').textContent(),/레스틸렌/);await page.locator('#inventoryFilterChips button').click();assert.equal(await page.locator('#inventoryBody tr').count(),8);pass('inventory search and filter-chip reset');
 await page.locator('#invCategory').selectOption({label:'의료 소모품'});assert.equal(await page.locator('#inventoryBody tr').count(),4);await page.locator('.filter-controls button').click();await page.locator('#invLocation').selectOption('__UNASSIGNED__');assert.equal(await page.locator('#inventoryBody tr').count(),1);await page.locator('.filter-controls button').click();pass('category and unassigned-location filters');
 await page.evaluate(()=>openTransaction('USE','p1'));await page.locator('#useLotCards .use-lot-card').first().waitFor();await page.locator('#txQty').fill('3');assert.match(await page.locator('#transactionPreview').textContent(),/20 → 17/);assert.match(await page.locator('#useProductSummary').textContent(),/32/);await page.locator('#modalFoot .primary').click();await page.locator('#modal').waitFor({state:'hidden'});assert.equal(await page.evaluate(()=>productQty('p1')),29);assert.equal(await page.evaluate(()=>__clinicMock.lotBalances.find(l=>l.lot_no==='LOT-A').quantity),17);pass('use 3: total 32→29 and selected lot 20→17');
 await page.evaluate(()=>openTransaction('USE','p1'));await page.locator('#txQty').fill('99');assert(await page.locator('#transactionPreview').evaluate(e=>e.classList.contains('bad')));const before=await page.evaluate(()=>__clinicMock.calls.filter(c=>c.name==='record_inventory_transaction_v18').length);await page.locator('#modalFoot .primary').click();assert.equal(await page.evaluate(()=>__clinicMock.calls.filter(c=>c.name==='record_inventory_transaction_v18').length),before);await page.keyboard.press('Escape');pass('overstock input blocked without a write');
 await page.evaluate(()=>openTransaction('USE','p2'));await page.locator('#useLotCards .use-lot-card').waitFor();assert(!await page.locator('#useLotCards').textContent().then(t=>t.includes('초과')));await page.keyboard.press('Escape');pass('expired lots excluded from use');
 await page.evaluate(()=>openTransaction('IN','p1'));await page.locator('#txQty').fill('3');await page.locator('#txExpiry').fill('2027-12-31');await page.locator('#txLotNo').fill('NEW');await page.locator('#txLocation').selectOption('l1');await page.locator('#modalFoot .primary').click();await page.locator('#modal').waitFor({state:'hidden'});assert.equal(await page.evaluate(()=>productQty('p1')),32);pass('stock receipt and refresh');
 await page.evaluate(()=>openTransaction('DISCARD','p2'));await page.locator('#txQty').fill('1');await page.locator('#txDiscardReason').selectOption({label:'유통기한 만료'});await page.locator('#txEmpNo').fill('QA001');await page.locator('#modalFoot .danger').click();await page.locator('#modal').waitFor({state:'hidden'});assert.equal(await page.evaluate(()=>__clinicMock.lotBalances.find(l=>l.lot_no==='EXPIRED').quantity),1);pass('discard selects expired stock and verifies operator');
 await page.evaluate(()=>openTransaction('USE','p1'));await page.locator('#useLotCards .use-lot-card').first().waitFor();await page.locator('#txQty').fill('1');const writes=await page.evaluate(()=>__clinicMock.calls.filter(c=>c.name==='record_inventory_transaction_v18').length);await page.evaluate(()=>Promise.all([submitTransaction('USE'),submitTransaction('USE')]));assert.equal(await page.evaluate(()=>__clinicMock.calls.filter(c=>c.name==='record_inventory_transaction_v18').length),writes+1);pass('simultaneous submit produces one inventory write');
 await page.evaluate(()=>openScanHub('TEST-001'));await page.waitForFunction(()=>document.getElementById('modalBody').textContent.includes('레스틸렌'));await page.keyboard.press('Escape');pass('registered barcode lookup');
 await page.evaluate(()=>openPurchase('p8'));await page.locator('#prQty').fill('10');await page.locator('#modalFoot .primary').click();await page.locator('#modal').waitFor({state:'hidden'});assert.equal(await page.evaluate(()=>purchases.find(p=>p.product_id==='p8').requested_qty),10);pass('purchase request and refresh');
 const alertDetails=page.locator('#alertsBody .alert-item .small');
 await page.evaluate(()=>showPage('alerts'));
 await page.locator('#alertKind').selectOption({label:'유통기한'});
 const fallbackDates=(await alertDetails.allTextContents()).map(text=>text.slice(0,10));
 assert(fallbackDates.length>1);
 assert.deepEqual(fallbackDates,[...fallbackDates].sort());
 await page.evaluate(()=>showPage('dashboard'));
 assert(await page.locator('#dashboardAlerts').textContent().then(t=>t.includes('저재고')));
 pass('computed alerts sort by expiry and dashboard alerts ignore the alerts-page filter');
 const alertCases={
  lowStock:{kind:'저재고',detail:'현재 8.000 / 기준 10.500 미만 · 2.500개 부족 · 권장구매 3.000개',display:'현재 8 / 기준 10.5 미만 · 2.5개 부족 · 권장구매 3개'},
  later:{kind:'유통기한',expiryDate:'2027-12-07',detail:'2027-12-07 · 364일 남음 · 냉장고실 · 8.000개',display:'2027-12-07 · 364일 남음 · 냉장고실 · 8개'},
  legacy:{kind:'유통기한',detail:'2027-12-01 · 358일 남음 · 데스크 · 1.125개',display:'2027-12-01 · 358일 남음 · 데스크 · 1.125개'},
  approval:{kind:'승인대기',detail:'5.000개 구매요청',display:'5개 구매요청'},
  delay:{kind:'입고지연',detail:'예상입고일 2027-12-07 · 3일 초과',display:'예상입고일 2027-12-07 · 3일 초과'},
  resolved:{kind:'유통기한',status:'RESOLVED',expiryDate:'2026-11-30',detail:'2026-11-30 · 8일 초과 · 데스크 · 0.250개',display:'2026-11-30 · 8일 초과 · 데스크 · 0.25개'},
  expired:{kind:'유통기한',expiryDate:'2026-11-20',detail:'2026-11-20 · 18일 초과 · 주사실 · 105.000개',display:'2026-11-20 · 18일 초과 · 주사실 · 105개'},
  undated:{kind:'유통기한',detail:'유통기한 미확인 · 데스크 · 1.000개',display:'유통기한 미확인 · 데스크 · 1개'},
  sameDate:{kind:'유통기한',expiryDate:'2027-12-01',detail:'2027-12-01 · 358일 남음 · 필러방 · 4.000개',display:'2027-12-01 · 358일 남음 · 필러방 · 4개'}
 };
 const recordedAlerts=Object.values(alertCases);
 await page.evaluate(async cases=>{
  __clinicMock.alerts=cases.map(({kind,detail,expiryDate,status='OPEN'},i)=>({kind,detail,status,expiry_date:expiryDate,title:`테스트 알림 ${i+1}`,product_id:'p1',first_seen_at:new Date(Date.now()-i*1000).toISOString()}));
  await reloadAll();
  $('alertKind').value='all';
  showPage('alerts');
 },recordedAlerts);
 const expiryOrder=[alertCases.expired,alertCases.legacy,alertCases.sameDate,alertCases.later,alertCases.undated];
 const currentOrder=[alertCases.lowStock,expiryOrder[0],expiryOrder[1],alertCases.approval,alertCases.delay,...expiryOrder.slice(2)];
 assert.deepEqual(await alertDetails.allTextContents(),currentOrder.map(({display})=>display));
 await page.locator('#alertKind').selectOption({label:'유통기한'});
 assert.deepEqual(await alertDetails.allTextContents(),expiryOrder.map(({display})=>display));
 await page.locator('#alertKind').selectOption('all');
 await page.locator('#alertTabHistory').click();
 assert.deepEqual(await alertDetails.allTextContents(),recordedAlerts.map(({display})=>display));
 await page.locator('#alertTabCurrent').click();
 await page.evaluate(()=>showPage('dashboard'));
 assert.deepEqual(await page.locator('#dashboardAlerts .alert-copy .small').allTextContents(),currentOrder.slice(0,4).map(({display})=>display));
 pass('current expiry alerts sort by date and alert quantities are formatted across views');
 await page.evaluate(async()=>{
  const pid='qa-alert-product';
  const p={id:pid,name:'만료 재고 테스트',category:'테스트',active:true,base_unit:'개',expiry_managed:true,stock_sensitivity:'B',package_qty:1};
  __clinicMock.products.push(p);
  __clinicMock.products.push({...p,id:'qa-no-expiry',name:'유통기한 관리 제외',expiry_managed:false});
  const specs=[[-1,'EXPIRED-A',5],[-1,"EXPIRED:B'2",1],[0,'TODAY',2],[7,'DAY-7',1],[8,'DAY-8',1],[30,'DAY-30',1],[31,'DAY-31',1],[null,'UNDATED',1]];
  const lots=specs.map(([offset,lot_no,quantity])=>({product_id:pid,location_id:'l1',expiry_date:offset==null?null:addDaysISO(offset,clinicTodayISO()),lot_no,quantity}));
  __clinicMock.lotBalances.push(...lots,{product_id:'qa-no-expiry',location_id:'l1',expiry_date:null,lot_no:'NO-EXPIRY',quantity:3});
  __clinicMock.alerts=lots.filter(lot=>lot.expiry_date).map(lot=>{
   const stage=daysUntil(lot.expiry_date)<0?'만료':'1단계 주의';
   return {kind:'유통기한',status:'OPEN',title:p.name,stage,product_id:pid,location_id:lot.location_id,expiry_date:lot.expiry_date,
    alert_key:`EXP:${pid}:${lot.expiry_date}:${lot.location_id}:${lot.lot_no}:${stage}`,detail:`${expiryText(lot.expiry_date)} · 냉장고 1 · ${lot.quantity}.000개`,first_seen_at:new Date().toISOString()};
  });
  const rpc=sb.rpc.bind(sb);
  sb.rpc=async(name,args)=>{
   if(name==='refresh_alert_events'&&window.qaAlertFailure)return {error:{message:'QA refresh failed'}};
   const response=await rpc(name,args);
   if(name==='refresh_alert_events'){
    for(const event of __clinicMock.alerts){
     const row=__clinicMock.lotBalances.find(lot=>lot.product_id===pid&&lot.lot_no===alertLotNo(event));
     if(!row||row.quantity<=0)event.status='RESOLVED';
    }
   }
   return response;
  };
  await reloadAll();
  showPage('alerts');
 });
 const pill=key=>page.locator(`#alertPeriods [data-period='${key}']`);
 const rows=page.locator('#alertsBody .alert-item');
 assert.deepEqual(await page.locator('#alertPeriods button b').allTextContents(),['7','2','2','4','1']);
 await page.locator('.nav button[data-page="dashboard"]').click();
 assert.deepEqual(await page.locator('#dashboardAlertFilters button b').allTextContents(),['2','2','4','1']);
 assert.equal(await page.locator('#kExpired').textContent(),'2');
 assert.equal(await page.locator('#kExp7').textContent(),'2');
 assert.equal(await page.locator('#kExpiryMissing').textContent(),'1');
 await page.locator('#dashboardAlertFilters [data-dashboard-period="missing"]').click();
 assert.match(await page.locator('#dashboardAlerts').textContent(),/LOT UNDATED/);
 await page.locator('.dashboard-metric.metric-near').click();
 assert.equal(await pill('7').getAttribute('aria-pressed'),'true');
 pass('dashboard expiry totals and filters open the matching alert center view');
 await pill('7').click();
 assert.equal(await rows.count(),2);
 assert.match(await rows.nth(0).textContent(),/LOT TODAY/);
 assert.match(await rows.nth(1).textContent(),/LOT DAY-7/);
 await pill('30').click();
 assert.equal(await rows.count(),4);
 assert.match(await rows.last().textContent(),/LOT DAY-30/);
 await pill('missing').click();
 assert.equal(await rows.count(),1);
 assert.match(await rows.first().textContent(),/미등록.*LOT UNDATED/);
 await rows.first().getByRole('button',{name:'상세보기'}).click();
 assert.match(await page.locator('#modalBody').textContent(),/사용 가능 7개/);
 await page.keyboard.press('Escape');
 pass('expiry ranges include today and their boundary dates, and missing dates link to the affected product');

 await pill('expired').click();
 const target=rows.filter({hasText:"LOT EXPIRED:B'2"});
 await target.getByRole('button',{name:'폐기처리'}).click();
 assert.equal(await page.locator('#txLotNo').inputValue(),"EXPIRED:B'2");
 await page.evaluate(async()=>{__clinicMock.lotBalances.reverse();await reloadAll();});
 assert.equal(await page.evaluate(()=>selectedTxLot('DISCARD').lot_no),"EXPIRED:B'2");
 await page.locator('#txDiscardReason').selectOption({label:'유통기한 만료'});
 await page.locator('#txEmpNo').fill('QA001');
 await page.locator('#modalFoot .danger').click();
 await page.waitForFunction(()=>!document.querySelector('#alertsBody')?.textContent.includes("EXPIRED:B'2"));
 assert.equal(await rows.count(),1);
 assert.equal(await pill('expired').getAttribute('aria-pressed'),'true');
 assert.equal(await page.evaluate(()=>__clinicMock.lotBalances.find(lot=>lot.lot_no==='EXPIRED-A').quantity),5);
 assert.equal(await page.evaluate(()=>__clinicMock.lotBalances.find(lot=>lot.lot_no==="EXPIRED:B'2").quantity),0);
 pass('expiry alert selects the exact LOT after list reordering and refreshes the open list after discard');

 await page.evaluate(()=>{window.qaAlertFailure=true;});
 await page.getByRole('button',{name:'데이터 새로고침'}).click();
 await page.waitForFunction(()=>document.getElementById('syncState').textContent.includes('일부 오류'));
 await page.locator('#alertKind').selectOption({label:'저재고'});
 const low=rows.filter({hasText:'만료 재고 테스트'});
 assert.match(await low.textContent(),/사용 가능 7 \/ 기준 10 미만 · 3개 부족 · 총재고 12개/);
 await page.evaluate(async()=>{
  window.qaAlertFailure=false;
  const first=reloadAll(),second=reloadAll();
  if(first!==second)throw new Error('Second refresh started concurrently.');
  await second;
 });
 assert.match(await page.locator('#syncState').textContent(),/^동기화 /);
 await page.evaluate(()=>showPage('inventory'));
 await page.locator('#invStockFilter').selectOption('low');
 const inventoryRow=page.locator('#inventoryBody tr').filter({hasText:'만료 재고 테스트'});
 assert.match(await inventoryRow.textContent(),/12사용 가능 7/);
 assert.match(await inventoryRow.locator('.badge').textContent(),/저재고/);
 await page.locator('#invStockFilter').selectOption('all');
 await page.evaluate(()=>{$('alertKind').value='all';changeAlertKind();});
 pass('failed alert refresh falls back to available-stock calculations, and concurrent refresh requests are queued');
 for(const width of [1440,1280,1024,820,680,390,360]){
  await page.setViewportSize({width,height:950});
  for(const name of ['dashboard','inventory','scan','purchase','history','usage','alerts','count','import','audit','admin']){
   await page.evaluate(p=>showPage(p),name);const overflow=await page.evaluate(()=>({window:innerWidth,doc:document.documentElement.scrollWidth}));assert(overflow.doc<=overflow.window+1,`${name} overflows at ${width}: ${JSON.stringify(overflow)}`)
  }
 }pass('eleven pages fit desktop, tablet and mobile widths');
 await page.setViewportSize({width:390,height:844});await page.evaluate(()=>showPage('inventory'));assert(await page.locator('#mobileInventory').isVisible());assert(!await page.locator('.desktop-inventory').isVisible());await page.locator('#inventoryFilterToggle').click();assert(await page.locator('#invCategory').isVisible());await page.locator('#invCategory').selectOption({label:'시술 제품'});assert.equal(await page.locator('#mobileInventory .inventory-card').count(),4);await page.locator('#inventoryFilterToggle').click();await page.screenshot({path:path.join(output,'inventory-mobile.png'),fullPage:true});pass('mobile cards and expandable filters');
 assert.match(await page.locator('#mobileInventory .inventory-card-quantity').first().textContent(),/사용 가능.*총/);
 await page.locator('#mobileInventory .inventory-card').first().getByRole('button',{name:'사용',exact:true}).click();await page.locator('#txQty').fill('3');await page.screenshot({path:path.join(output,'use-mobile.png')});await page.keyboard.press('Tab');assert(await page.evaluate(()=>document.getElementById('modal').contains(document.activeElement)));await page.keyboard.press('Escape');assert(!await page.locator('#modal').isVisible());pass('mobile use action and modal keyboard focus');
 await page.evaluate(()=>{me.role='STAFF';document.querySelectorAll('.admin-only').forEach(e=>e.classList.add('hide'));showPage('inventory');openMobileMore()});assert(!await page.locator('#modalBody').textContent().then(t=>t.includes('사용량 분석')));await page.keyboard.press('Escape');await page.evaluate(()=>showPage('usage'));assert(await page.locator('#page-inventory').isVisible());pass('staff menu and admin-page guard');
 assert.deepEqual(errors,[]);assert.deepEqual(liveRequests,[]);pass('no uncaught JavaScript errors or live backend writes');
 fs.writeFileSync(path.join(output,'results.json'),JSON.stringify({passed,errors,liveRequests,viewports:[1440,1280,1024,820,680,390,360],timestamp:new Date().toISOString()},null,2));
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(browser)await browser.close();if(server)server.close()});
