-- Keep existing school files private. Setup file routes sign individual uploads and downloads.
begin;
insert into storage.buckets(id,name,public,file_size_limit)
values ('staff-task-submissions','staff-task-submissions',false,10485760)
on conflict(id) do update set public=false,file_size_limit=10485760;

drop policy if exists "school_owner_task_file_insert" on storage.objects;
drop policy if exists "school_owner_task_file_read" on storage.objects;
commit;
