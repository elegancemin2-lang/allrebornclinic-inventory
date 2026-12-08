CREATE OR REPLACE FUNCTION public.refresh_alert_events()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
 v_hospital uuid:=public.current_hospital_id(); v_now timestamptz; v_today date; v_count int:=0; r record;
 v_active_keys text[]:='{}';
 v_threshold numeric; v_days int; v_stage text; v_severity text; v_key text; v_detail text; v_short numeric; v_order numeric;
begin
 if v_hospital is null then raise exception 'no hospital'; end if;
 -- Concurrent refreshes for this hospital update the same alert keys.
 perform pg_advisory_xact_lock(hashtext('inventory.refresh_alert_events'),hashtext(v_hospital::text));
 v_now:=clock_timestamp();
 v_today:=(v_now at time zone 'Asia/Seoul')::date;

 for r in
  with usable as (
   select product_id,sum(quantity) as quantity
   from public.inventory_lot_balances
   where hospital_id=v_hospital and quantity>0 and (expiry_date is null or expiry_date>=v_today)
   group by product_id
  )
  select p.id,p.name,p.stock_sensitivity,p.low_stock_threshold,p.low_stock_override,p.package_qty,
         coalesce(u.quantity,0) as qty,coalesce(b.quantity,0) as total_qty
  from public.products p
  left join usable u on u.product_id=p.id
  left join public.inventory_product_balances b on b.product_id=p.id and b.hospital_id=v_hospital
  where p.hospital_id=v_hospital and p.active=true
 loop
  v_threshold:=coalesce(r.low_stock_override,case lower(coalesce(r.stock_sensitivity,'')) when 'a' then 20 when 'b' then 10 when 'c' then 5 else r.low_stock_threshold end,0);
  if r.qty < v_threshold then
   v_short:=greatest(v_threshold-r.qty,0);
   v_order:=case when coalesce(r.package_qty,0)>0 then ceil(v_short/r.package_qty)*r.package_qty else v_short end;
   v_key:='LOW:'||r.id; v_active_keys:=array_append(v_active_keys,v_key);
   v_detail:=format('사용 가능 %s / 기준 %s 미만 · %s개 부족%s · 총재고 %s개',trim_scale(r.qty),trim_scale(v_threshold),trim_scale(v_short),
                    case when v_order>v_short then format(' · 권장구매 %s개',trim_scale(v_order)) else '' end,trim_scale(r.total_qty));
   insert into public.alert_events(hospital_id,alert_key,kind,product_id,title,detail,status,severity,stage,quantity,first_seen_at,last_seen_at,resolved_at)
   values(v_hospital,v_key,'저재고',r.id,r.name,v_detail,'OPEN','HIGH','저재고',r.qty,v_now,v_now,null)
   on conflict(hospital_id,alert_key) do update set title=excluded.title,detail=excluded.detail,status='OPEN',severity='HIGH',stage='저재고',quantity=excluded.quantity,last_seen_at=v_now,resolved_at=null;
  end if;
 end loop;

 for r in select p.id,p.name,p.expiry_sensitivity,l.expiry_date,l.location_id,l.quantity,l.lot_no,coalesce(loc.name,'위치 미지정') location_name
          from public.products p join public.inventory_lot_balances l on l.product_id=p.id and l.hospital_id=v_hospital and l.quantity>0 and l.expiry_date is not null
          left join public.locations loc on loc.id=l.location_id
          where p.hospital_id=v_hospital and p.active=true
 loop
  v_days:=r.expiry_date-v_today; v_stage:=null; v_severity:=null;
  if v_days<0 then v_stage:='만료'; v_severity:='CRITICAL';
  elsif upper(coalesce(r.expiry_sensitivity,''))='A' then
    if v_days<=180 then v_stage:='3단계 긴급';v_severity:='HIGH'; elsif v_days<=365 then v_stage:='2단계 주의';v_severity:='MEDIUM'; elsif v_days<=548 then v_stage:='1단계 관심';v_severity:='LOW'; end if;
  elsif upper(coalesce(r.expiry_sensitivity,''))='B' then
    if v_days<=180 then v_stage:='2단계 긴급';v_severity:='HIGH'; elsif v_days<=365 then v_stage:='1단계 주의';v_severity:='MEDIUM'; end if;
  elsif upper(coalesce(r.expiry_sensitivity,''))='C' then
    if v_days<=180 then v_stage:='1단계 긴급';v_severity:='HIGH'; end if;
  else
    if v_days<=90 then v_stage:='기본 경고';v_severity:='MEDIUM'; end if;
  end if;
  if v_stage is not null then
   v_key:='EXP:'||r.id||':'||r.expiry_date||':'||coalesce(r.location_id::text,'NONE')||':'||coalesce(r.lot_no,'')||':'||v_stage;
   v_active_keys:=array_append(v_active_keys,v_key);
   v_detail:=case when v_days<0 then format('%s · %s일 초과 · %s · %s개',r.expiry_date,abs(v_days),r.location_name,r.quantity)
                  when v_days=0 then format('%s · 오늘 만료 · %s · %s개',r.expiry_date,r.location_name,r.quantity)
                  else format('%s · %s일 남음 · %s · %s개',r.expiry_date,v_days,r.location_name,r.quantity) end;
   insert into public.alert_events(hospital_id,alert_key,kind,product_id,title,detail,status,severity,stage,expiry_date,location_id,quantity,first_seen_at,last_seen_at,resolved_at)
   values(v_hospital,v_key,'유통기한',r.id,r.name,v_detail,'OPEN',v_severity,v_stage,r.expiry_date,r.location_id,r.quantity,v_now,v_now,null)
   on conflict(hospital_id,alert_key) do update set detail=excluded.detail,status='OPEN',severity=excluded.severity,stage=excluded.stage,quantity=excluded.quantity,last_seen_at=v_now,resolved_at=null;
  end if;
 end loop;

 for r in select pr.id,pr.status,pr.due_date,pr.requested_qty,p.name from public.purchase_requests pr join public.products p on p.id=pr.product_id where pr.hospital_id=v_hospital loop
  if r.status='PENDING_APPROVAL' then
   v_key:='PURCHASE_PENDING:'||r.id; v_active_keys:=array_append(v_active_keys,v_key);
   insert into public.alert_events(hospital_id,alert_key,kind,purchase_request_id,title,detail,status,severity,stage,first_seen_at,last_seen_at,resolved_at)
   values(v_hospital,v_key,'승인대기',r.id,r.name,format('%s개 구매요청',r.requested_qty),'OPEN','MEDIUM','승인대기',v_now,v_now,null)
   on conflict(hospital_id,alert_key) do update set detail=excluded.detail,status='OPEN',last_seen_at=v_now,resolved_at=null;
  end if;
  if r.due_date is not null and r.due_date<v_today and r.status not in ('DONE','REJECTED','CANCELLED') then
   v_key:='PURCHASE_DELAY:'||r.id; v_active_keys:=array_append(v_active_keys,v_key);
   insert into public.alert_events(hospital_id,alert_key,kind,purchase_request_id,title,detail,status,severity,stage,first_seen_at,last_seen_at,resolved_at)
   values(v_hospital,v_key,'입고지연',r.id,r.name,format('예상입고일 %s · %s일 초과',r.due_date,v_today-r.due_date),'OPEN','HIGH','입고지연',v_now,v_now,null)
   on conflict(hospital_id,alert_key) do update set detail=excluded.detail,status='OPEN',last_seen_at=v_now,resolved_at=null;
  end if;
 end loop;

 update public.alert_events set status='RESOLVED',resolved_at=v_now,last_seen_at=v_now where hospital_id=v_hospital and status='OPEN' and not (alert_key = any(v_active_keys));
 select count(*) into v_count from public.alert_events where hospital_id=v_hospital and status='OPEN'; return v_count;
end;
$function$;
