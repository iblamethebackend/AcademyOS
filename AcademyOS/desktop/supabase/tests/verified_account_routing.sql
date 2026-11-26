-- Run against an isolated database after applying the application migrations.
begin;
do $test$
declare
 w uuid:=gen_random_uuid(); owner_id uuid:=gen_random_uuid(); receiver uuid:=gen_random_uuid();
 unauthenticated_user uuid:=gen_random_uuid(); mismatched uuid:=gen_random_uuid();
 teacher_mail text:='verified-routing-teacher@example.test';
 invite public.academyos_invitations; response jsonb; revision int;
 family_id uuid:=gen_random_uuid();family_user uuid:=gen_random_uuid();attempt int;code_4 text:=repeat('4',64);
 member jsonb; code_1 text:=repeat('1',64); code_2 text:=repeat('2',64); code_3 text:=repeat('3',64);
begin
 insert into auth.users(id,email,email_confirmed_at) values
  (owner_id,'verified-routing-owner@example.test',now()),
  (receiver,teacher_mail,now()),
  (unauthenticated_user,'verified-routing-unconfirmed@example.test',null),
  (mismatched,'verified-routing-other@example.test',now());
 insert into public.academyos_workspaces(id,owner_id,slug,school_name,configuration)
 values(w,owner_id,'verified-account-routing-test','Verified routing test',
 '{"version":1,"school":{"slug":"verified-account-routing-test"},"members":[],"departments":[],"students":[]}');
 member:=jsonb_build_object('id','teacher','email',teacher_mail,'name','Teacher','role','Teacher');
 invite:=public.academyos_issue_staff_code(owner_id,w,1,member,'[]',null,null,code_1);
 if not public.academyos_invite_admission(code_1,null) then raise exception 'A fresh invite should admit signup';end if;
 if (select count(*) from public.academyos_open_invites(teacher_mail,null))<>1 then raise exception 'Matching verified email cannot find its pending invite';end if;
 response:=public.academyos_redeem_invite(unauthenticated_user,code_1,null,false);
 if response->>'status'<>'unverified' then raise exception 'Unverified account can redeem an invite';end if;
 response:=public.academyos_redeem_invite(mismatched,null,invite.id,false);
 if response->>'status'<>'invalid' then raise exception 'Matching invitation accepted for the wrong email';end if;
 update public.academyos_invite_codes set expires_at=now()-interval '1 second' where id=invite.id;
 if public.academyos_invite_admission(code_1,null) then raise exception 'Expired code admitted signup';end if;
 response:=public.academyos_redeem_invite(receiver,code_1,null,false);
 if response->>'status'<>'invalid' then raise exception 'Expired code was redeemed';end if;

 update public.academyos_invitations set sent_at=now()-interval '2 minutes' where id=invite.id;
 select w1.revision into revision from public.academyos_workspaces w1 where w1.id=w;
 invite:=public.academyos_issue_staff_code(owner_id,w,revision,member,'[]',null,null,code_2);
 if public.academyos_invite_admission(code_1,null) or not public.academyos_invite_admission(code_2,null) then
  raise exception 'Resend did not rotate the code';
 end if;
 response:=public.academyos_redeem_invite(mismatched,code_2,null,false);
 if response->>'status'<>'pending-approval' then raise exception 'Wrong email did not enter the approval queue';end if;
 if exists(select 1 from public.academyos_invitations where id=invite.id and (user_id is not null or status<>'pending')) then
  raise exception 'Wrong email gained access';
 end if;
 if not exists(select 1 from public.academyos_invite_review_requests where invite_id=invite.id and account_id=mismatched) then
  raise exception 'Approval request was not stored';
 end if;
 response:=public.academyos_redeem_invite(receiver,code_2,null,false);
 if response->>'status'<>'invalid' then raise exception 'Code can be reused after submission to the approval queue';end if;

 update public.academyos_invitations set sent_at=now()-interval '2 minutes' where id=invite.id;
 select w1.revision into revision from public.academyos_workspaces w1 where w1.id=w;
 invite:=public.academyos_issue_staff_code(owner_id,w,revision,member,'[]',null,null,code_3);
 update public.academyos_workspaces set configuration=jsonb_set(configuration,'{members,0,status}','"Revoked"') where id=w;
 if public.academyos_invite_admission(code_3,null) then raise exception 'Revoked roster still admits signup';end if;
 response:=public.academyos_redeem_invite(receiver,code_3,null,false);
 if response->>'status'<>'invalid' then raise exception 'Revoked code was redeemed';end if;
 update public.academyos_workspaces set configuration=jsonb_set(configuration,'{members,0,status}','"Invited"') where id=w;
 response:=public.academyos_redeem_invite(receiver,repeat('a',64),null,false);
 if response->>'status'<>'invalid' then raise exception 'Fourth invalid attempt was not counted';end if;
 response:=public.academyos_redeem_invite(receiver,repeat('b',64),null,false);
 if response->>'status'<>'locked' then raise exception 'Fifth invalid attempt did not lock';end if;
 response:=public.academyos_redeem_invite(receiver,code_3,null,false);
 if response->>'status'<>'locked' then raise exception 'Valid code bypassed lockout';end if;
 update public.academyos_invite_attempts set reset_at=now()-interval '1 second' where bucket='user:'||receiver::text;
 response:=public.academyos_redeem_invite(receiver,code_3,null,false);
 if response->>'status'<>'accepted' or response->>'role'<>'Teacher' then raise exception 'Verified teacher could not redeem';end if;
 response:=public.academyos_redeem_invite(receiver,code_3,null,false);
 if response->>'status'<>'invalid' then raise exception 'Used code could be reused';end if;
 insert into auth.users(id,email,email_confirmed_at) values(family_user,'verified-routing-guardian@example.test',now());
 update public.academyos_workspaces set configuration=configuration||
  '{"students":[{"id":"student-1","grade":"Grade 6"}],"brand":{"parentPortal":true}}'::jsonb where id=w;
 select w1.revision into revision from public.academyos_workspaces w1 where w1.id=w;
 perform public.academyos_issue_family_code(owner_id,w,revision,family_id,'student-1','guardian','verified-routing-guardian@example.test',code_4);
 response:=public.academyos_redeem_invite(family_user,code_4,null,false);
 if response->>'status'<>'confirm-family' or not public.academyos_invite_admission(code_4,null) then
  raise exception 'Family code was redeemed without consent';
 end if;
 response:=public.academyos_redeem_invite(family_user,code_4,null,false,true);
 if response->>'status'<>'accepted' or response->>'kind'<>'family' or public.academyos_invite_admission(code_4,null) then
  raise exception 'Consented family code was not single-use';
 end if;
 for attempt in 1..5 loop
  if not public.academyos_invite_gate('some-ip-bucket') then raise exception 'Gate locked before five tries';end if;
 end loop;
 if public.academyos_invite_gate('some-ip-bucket') then raise exception 'Unauthenticated admission gate is not rate-limited';end if;
 if has_function_privilege('anon','public.academyos_open_invites(text,uuid)','execute') or
    has_table_privilege('authenticated','public.academyos_invite_codes','select') then
  raise exception 'Private invite details exposed';
 end if;
end;
$test$;

-- Exercise the production role, which has column-level access to auth.users.
set local role service_role;
do $as_service$
declare
 confirmed_user uuid;
 result jsonb;
begin
 select id into strict confirmed_user from auth.users where email='verified-routing-teacher@example.test';
 result := public.academyos_redeem_invite(confirmed_user,repeat('c',64),null,false);
 if result->>'status'<>'invalid' then
  raise exception 'Server role could not execute invitation redemption';
 end if;
end;
$as_service$;
reset role;
rollback;
