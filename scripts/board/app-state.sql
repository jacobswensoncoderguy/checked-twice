-- What the real functions answer the app, so the app is tested against the database code as it is now.
select set_config('test.uid', '00000000-0000-0000-0000-000000000001', false) \gset x_
insert into vestaboard.messages values ('hello','Welcome','feature','WELCOME HOME','WELCOME',9) on conflict do nothing;
update vestaboard.config set running = true, rows = 6, cols = 22, live = jsonb_build_object('f', 'HELLO', 'at', now()) where one;
insert into vestaboard.schedule values (now() + interval '2 hours', 'hello');
insert into vestaboard.outbox(label, source, f, n, status, sent_at) values ('Welcome', 'remote', 'WELCOME HOME', 'WELCOME', 'sent', now() - interval '1 minute');
select jsonb_build_object('board', public.board('state'), 'lib', public.board('lib'), 'board_feeds', public.board_feeds(), 'board_plans', public.board_plans(), 'board_rotate', public.board_rotate(), 'board_sun', public.board_sun(), 'board_art', public.board_art());
