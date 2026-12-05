-- DEV-only: removes the perf-scratch-db workspace and everything that cascades from it.
-- Purchases first: store_purchases -> stores_items and purchase_events -> purchases are NO ACTION foreign keys,
-- so a plain workspace delete fails once a school has purchase requests (see docs/DB-PERFORMANCE.md).
delete from public.academyos_store_purchase_events where workspace_id='dbdbdbdb-0000-4000-8000-000000000001';
delete from public.academyos_store_purchases where workspace_id='dbdbdbdb-0000-4000-8000-000000000001';
delete from public.academyos_workspaces where id='dbdbdbdb-0000-4000-8000-000000000001' and slug='perf-scratch-db'
returning id;
