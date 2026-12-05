-- Trips by service day. The department dashboard counts today's trips per campus and the family transport card
-- looks up today's trips for a child's campus; trips were only indexed by route and id, so both read every trip
-- the campus ever ran (two per route per school day) to find today's.
create index if not exists academyos_transport_trips_service_day
 on public.academyos_transport_trips (workspace_id, campus_id, service_on);
