-- DEV scratch volume: 30 routes x 2 trips x 400 school days; 400 purchases x 6 events (deleted with the scratch workspace).
insert into public.academyos_transport_routes(id,workspace_id,campus_id,code,name)
select ('dbdbdbdb-1000-4000-8000-'||lpad(g::text,12,'0'))::uuid,'dbdbdbdb-0000-4000-8000-000000000001','qa-main','R'||g,'Route '||g from generate_series(1,30) g
on conflict do nothing;
insert into public.academyos_transport_trips(id,workspace_id,campus_id,route_id,service_on,direction,started_at,completed_at)
select gen_random_uuid(),'dbdbdbdb-0000-4000-8000-000000000001','qa-main',('dbdbdbdb-1000-4000-8000-'||lpad(r::text,12,'0'))::uuid,current_date-d,dir,
 (current_date-d)::timestamptz,(current_date-d)::timestamptz+interval '1 hour'
from generate_series(1,30) r, generate_series(1,400) d, unnest(array['pickup','dropoff']) dir;
insert into public.academyos_stores_items(id,workspace_id,campus_id,code,name,category,unit,minimum)
values('dbdbdbdb-2000-4000-8000-000000000001','dbdbdbdb-0000-4000-8000-000000000001','qa-main','PERF1','Perf item','stationery','box',1) on conflict do nothing;
insert into public.academyos_store_purchases(id,workspace_id,campus_id,item_id,quantity,estimated_paise,supplier,reason)
select ('dbdbdbdb-3000-4000-8000-'||lpad(g::text,12,'0'))::uuid,'dbdbdbdb-0000-4000-8000-000000000001','qa-main','dbdbdbdb-2000-4000-8000-000000000001',1,100,'Supplier','Restock' from generate_series(1,400) g on conflict do nothing;
insert into public.academyos_store_purchase_events(id,workspace_id,purchase_id,action,actor_id,note,created_at)
select gen_random_uuid(),'dbdbdbdb-0000-4000-8000-000000000001',('dbdbdbdb-3000-4000-8000-'||lpad(g::text,12,'0'))::uuid,'requested','e19779d1-47c4-45a0-b605-179775bd8f70','{}',now()-(e||' hours')::interval from generate_series(1,400) g, generate_series(1,6) e;
analyze public.academyos_transport_trips; analyze public.academyos_store_purchase_events;
select (select count(*) from public.academyos_transport_trips), (select count(*) from public.academyos_store_purchase_events);
