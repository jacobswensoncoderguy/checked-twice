-- What the real functions answer the app, so the app is tested against the database code as it is now.
insert into vestaboard.messages values ('hello','Welcome','feature','WELCOME HOME','WELCOME',9) on conflict do nothing;
update vestaboard.config set running = true, rows = 6, cols = 22, live = jsonb_build_object('f', 'HELLO', 'at', now()) where one;
insert into vestaboard.schedule values (now() + interval '2 hours', 'hello');
insert into vestaboard.outbox(label, source, f, n, status, sent_at) values ('Welcome', 'remote', 'WELCOME HOME', 'WELCOME', 'sent', now() - interval '1 minute');
select jsonb_build_object('board', vestaboard.board('state'), 'lib', vestaboard.board('lib'), 'board_feeds', vestaboard.board_feeds(), 'board_plans', vestaboard.board_plans(), 'board_rotate', vestaboard.board_rotate(), 'board_sun', vestaboard.board_sun(), 'board_art', vestaboard.board_art());
