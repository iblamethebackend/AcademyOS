const sql=`begin;
set local role service_role;
do $$
declare owner_user uuid; recipient uuid; mail text; w uuid; inv public.academyos_invitations; denied boolean; slug_value text:='invite-test-'||substr(replace(gen_random_uuid()::text,'-',''),1,20);
begin
 select id into owner_user from auth.users where email_confirmed_at is not null order by id limit 1;
 select id,email into recipient,mail from auth.users where email_confirmed_at is not null and id<>owner_user order by id limit 1;
 if recipient is null then raise exception 'Need two existing confirmed accounts'; end if;
 insert into public.academyos_workspaces(owner_id,slug,school_name,configuration) values(owner_user,slug_value,'Invitation rollback test',jsonb_build_object('version',1,'school',jsonb_build_object('slug',slug_value),'members','[]'::jsonb,'departments','[]'::jsonb)) returning id into w;
 denied:=false;begin perform public.academyos_prepare_invitation(recipient,w,1,'{}','[]');exception when others then denied:=true;end;if not denied then raise exception 'Wrong owner accepted';end if;
 select * into inv from public.academyos_prepare_invitation(owner_user,w,1,jsonb_build_object('id','test-member','email',mail,'name','Rollback test','role','Teacher','departmentId',''),'[]');
 denied:=false;begin perform public.academyos_accept_invitation(inv.id,owner_user);exception when others then denied:=true;end;if not denied then raise exception 'Wrong recipient accepted';end if;
 denied:=false;begin perform public.academyos_prepare_invitation(owner_user,w,2,jsonb_build_object('id','test-member','email',mail),'[]');exception when others then denied:=true;end;if not denied then raise exception 'Resend cooldown missing';end if;
 update public.academyos_invitations set expires_at=now()-interval '1 minute' where id=inv.id;
 denied:=false;begin perform public.academyos_accept_invitation(inv.id,recipient);exception when others then denied:=true;end;if not denied then raise exception 'Expired invitation accepted';end if;
 update public.academyos_invitations set expires_at=now()+interval '1 hour' where id=inv.id;
 update public.academyos_workspaces set configuration=jsonb_set(configuration,'{members,0,status}','"Revoked"') where id=w;
 denied:=false;begin perform public.academyos_accept_invitation(inv.id,recipient);exception when others then denied:=true;end;if not denied then raise exception 'Revoked roster accepted';end if;
 update public.academyos_workspaces set configuration=jsonb_set(configuration,'{members,0,status}','"Invited"') where id=w;
 perform public.academyos_accept_invitation(inv.id,recipient);
 perform public.academyos_accept_invitation(inv.id,recipient);
 if not exists(select 1 from public.academyos_workspaces where id=w and configuration#>>'{members,0,status}'='Active' and revision=3) then raise exception 'Acceptance not atomic/idempotent';end if;
 if has_table_privilege('authenticated','public.academyos_invitations','SELECT') or has_function_privilege('authenticated','public.academyos_accept_invitation(uuid,uuid)','EXECUTE') then raise exception 'Membership exposed';end if;
end $$;
rollback;`;
(async()=>{const ref=new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname.split('.')[0];const r=await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`,{method:'POST',headers:{Authorization:`Bearer ${process.env.SUPABASE_ACCESS_TOKEN}`,'Content-Type':'application/json'},body:JSON.stringify({query:sql})});if(!r.ok){console.error(await r.text());process.exit(1)}console.log('PASS: owner, recipient, cooldown, expiry, revocation, atomic acceptance, idempotency and restricted privileges. All test writes rolled back.');})();
