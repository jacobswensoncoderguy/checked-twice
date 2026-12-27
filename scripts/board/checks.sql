-- What the board must always do. Each line prints PASS or FAIL; any FAIL ends the run with an error.
\o /dev/null
create table t(n int generated always as identity, ok boolean, what text);
grant all on t to public;
create function ok(b boolean, w text) returns void language sql as $$ insert into t(ok, what) values (coalesce(b, false), w) $$;
create function fails(q text, w text) returns void language plpgsql as $$ begin begin execute q; exception when others then insert into t(ok, what) values (true, w); return; end; insert into t(ok, what) values (false, w); end $$;
create function app(a text, p jsonb default '{}') returns jsonb language sql as $$ select vestaboard.api(a, encode(convert_to(p::text,'UTF8'),'base64')) $$;
create function box() returns vestaboard.outbox language sql as $$ select * from vestaboard.outbox order by id desc limit 1 $$;
-- a clean slate, so checks do not depend on each other or on the time of day
create function fresh() returns void language sql as $$
  delete from vestaboard.outbox where true; delete from vestaboard.schedule where true; delete from vestaboard.plans where true; delete from net.sent where true;
  update vestaboard.config set running=false, hold_until=null, pause_until=null, later=null, quiet='[]', quiet_all=false, rows=6, cols=22 where one;
  update vestaboard.feeds set is_on=false, last_at=null where true; update vestaboard.feed_cfg set every=10, answer_id=null, answer_at=null, asked_box=null where one;
  update vestaboard.rotation set is_on=false where one; $$;
grant execute on all functions in schema public to authenticated;
revoke execute on function fresh() from public, authenticated;

-- Supabase refuses an UPDATE or DELETE without a WHERE when the app calls it. This finds one before the app does.
select ok(count(*) = 0, 'every update and delete names its row' || coalesce(': ' || string_agg(distinct proname, ', '), ''))
from pg_proc p, regexp_split_to_table(regexp_replace(prosrc, '--[^\n]*', '', 'g'), ';') s
where pronamespace in ('vestaboard'::regnamespace, 'private'::regnamespace)
  and s ~* '\y(update\s+(vestaboard|private)\.\w+(\s+\w+)?\s+set|delete\s+from)\y' and s !~* '\ywhere\y';

-- who may use it
set role authenticated;
select set_config('test.uid', '00000000-0000-0000-0000-000000000002', false);
select fails('select public.board(''state'')', 'someone else''s account is refused');
select fails('select public.board_feeds()', 'someone else''s account is refused by the feeds');
select fails('select public.board_plans()', 'someone else''s account is refused by scheduled messages');
select fails('select public.board_rotate()', 'someone else''s account is refused by the rotation');
reset role;
select set_config('test.uid', '00000000-0000-0000-0000-000000000001', false);
set role authenticated;
select ok(public.board('state') ? 'running' and public.board_feeds() ? 'feeds' and public.board_plans() is not null and public.board_rotate() ? 'on', 'the owner gets in everywhere');
reset role;
select ok(not has_function_privilege('anon', 'public.board(text,jsonb)', 'execute'), 'nobody signed out can call the board');
select fails('select public.board_read(''wrong'')', 'the email page needs its key');

-- sending and mute
select fresh();
select app('text', '{"label":"Hi","f":"HELLO","n":"HELLO"}');
select ok((box()).label = 'Hi' and (box()).source = 'remote' and exists (select 1 from net.sent where body->>'id' = (box()).id::text), 'a message from the app is sent');
select ok(hold_until between now() + interval '3 minutes' and now() + interval '5 minutes', 'a message from the app stays up for 4 minutes') from vestaboard.config;
select fresh();
select ok((app('pause', '{"minutes":30}')->>'paused')::timestamptz > now() + interval '29 minutes', 'mute for 30 minutes');
select ok((app('extend', '{"minutes":10}')->>'paused')::timestamptz > now() + interval '39 minutes', 'add 10 minutes to a mute');
select vestaboard.push('Auto', 'feed', 'NEWS', ''); 
select ok((box()).id is null, 'nothing automatic goes up during a mute');
select app('text', '{"label":"Hand","f":"HAND","n":"HAND"}');
select ok((box()).label = 'Hand', 'a message sent by hand still goes up during a mute');
select ok(app('resume')->>'paused' is null, 'resume ends the mute');
select ok((app('pause', '{"forever":true}')->>'paused') = 'infinity', 'mute with no end');
select fails('select app(''pause'', ''{"minutes":7}'')', 'an odd mute length is refused');

-- the lineup
select fresh();
insert into vestaboard.messages values ('tq','Q','trivia','QUESTION','Q',1), ('ta','Q (answer)','answer','ANSWER','A',2), ('tf','F','feature','FEATURE','F',3);
update vestaboard.config set running=true where one;
insert into vestaboard.schedule values (now() - interval '10 seconds', 'tf');
select vestaboard.tick();
select ok((box()).label = 'F' and (select status from vestaboard.schedule) = 'sent', 'a lineup message goes up on time');
select fresh(); update vestaboard.config set running=true, hold_until=now() + interval '4 minutes' where one;
insert into vestaboard.schedule values (now() - interval '10 seconds', 'tf'); select vestaboard.tick();
select ok((box()).id is null and (select status from vestaboard.schedule) = 'skipped', 'a lineup message waits its turn behind one sent by hand');
select fresh(); update vestaboard.config set running=true where one;
insert into vestaboard.schedule values (now() - interval '5 minutes', 'tq', 'skipped'), (now() - interval '10 seconds', 'ta', 'waiting'); select vestaboard.tick();
select ok((box()).id is null, 'an answer never shows without its question');
select fresh(); insert into vestaboard.schedule values (now() + interval '3 hours', 'tf');
select ok((app('pause', '{"lineup":true}')->>'paused')::timestamptz = (select min(at) - interval '1 minute' from vestaboard.schedule), 'a mute can end a minute before the lineup');

-- quiet hours
select fresh();
select app('quiet', jsonb_build_object('blocks', jsonb_build_array(jsonb_build_object('from', to_char(now() at time zone 'America/Boise' - interval '1 hour','HH24:MI'), 'to', to_char(now() at time zone 'America/Boise' + interval '1 hour','HH24:MI')))));
select ok(vestaboard.quiet_until() is not null, 'a quiet block that covers now is quiet');
update vestaboard.feeds set is_on=true where id='sayings'; select vestaboard.feed_tick();
select ok((box()).id is null, 'feeds are silent in quiet hours');
select fails('select app(''quiet'', ''{"blocks":[{"from":"00:00","to":"12:00"},{"from":"12:00","to":"00:00"}]}'')', 'quiet hours cannot cover the whole day');
select ok(vestaboard.quiet_until() is not null, 'refused quiet hours leave the old ones in place');

-- feeds
select fresh(); update vestaboard.feeds set is_on=true where id='sayings'; select vestaboard.feed_tick();
select ok((box()).source = 'feed' and (box()).f <> '', 'a feed that is on puts something up');
select vestaboard.feed_tick();
select ok((select count(*) from vestaboard.outbox) = 1, 'feeds keep to their pace');
select fresh(); update vestaboard.feeds set is_on=true where id='trivia';
insert into vestaboard.feed_items(feed, body, answer) values ('trivia','HOW MANY ROWS HAS THE BOARD?','SIX'); select vestaboard.feed_tick();
select ok(exists (select 1 from vestaboard.feed_cfg where answer_id is not null and answer_at <= now() + interval '3 minutes'), 'a trivia answer is due within 3 minutes');
update vestaboard.feed_cfg set answer_at=now() - interval '1 second' where one; select vestaboard.feed_tick();
select ok((box()).label = 'Trivia (answer)', 'the trivia answer follows its question');
select ok(vestaboard.news_ok('Koalas flourish in Brisbane park again') and not vestaboard.news_ok('Major tsunami is inevitable, scientists warn'), 'news is good news only');

-- scheduled messages
select fresh();
insert into vestaboard.plans(label, f, n, repeat, day, at, next_at) values ('Once', 'ONCE', 'ONCE', 'once', current_date, '12:00', now() - interval '1 minute');
select vestaboard.plan_tick(); select vestaboard.plan_tick();
select ok((select count(*) from vestaboard.outbox where source = 'plan') = 1 and not (select is_on from vestaboard.plans), 'a one-time message goes up once');
with recursive p as (select (null::vestaboard.plans) x), q as (select jsonb_populate_record(x, '{"repeat":"week","days":[4],"at":"19:00","pickup":true}') x from p),
  d(i, t) as (select 1, vestaboard.plan_next(x, '2026-12-21 12:00-07') from q union all select i + 1, vestaboard.plan_next(q.x, t) from d, q where i < 3)
select ok(string_agg(to_char(t at time zone 'America/Boise', 'MM-DD HH24'), ', ' order by i) = '12-25 19, 01-01 19, 01-07 19', 'the evening-before reminder moves in holiday weeks') from d;

-- emails
select fresh(); insert into vestaboard.mail_from values ('sender@example.com', 'Sender');
select ok(vestaboard.mail_add('m1', 'other@example.com', 'Hi', now(), 'Hello there.') like 'refused%' and (box()).id is null, 'email from anyone else is refused');
select ok(vestaboard.mail_add('m1', 'Sender@example.com', 'Hi', now(), 'Hello there. All is well.') = 'announced' and (box()).label = 'Sender: new email', 'a new email only puts up a notice');
update vestaboard.outbox set status='sent', created_at=now() - interval '1 minute' where true;
set role authenticated; select public.board('mail_play', '{"id":"m1"}'); reset role;
select ok((box()).f like '%HELLO THERE%', 'an email plays when someone starts it');

-- borders
select fresh();
set role authenticated;
select public.board_rotate(jsonb_build_object('do','start','border_every',10,'pic_every',30,'hours',1,'borders',jsonb_build_array('T1'),'pics','[]'::jsonb,'designs',
  jsonb_build_array(jsonb_build_object('code','T1','title','Test','art',concat_ws('|', repeat('g',22), repeat('.',22), repeat('.',22), repeat('.',22), repeat('.',22), repeat('r',22)),'rooms','[[1,4,0,21]]'::jsonb))));
reset role;
update vestaboard.feeds set is_on=true where id='sayings';
select vestaboard.push('Words', 'feed', 'HELLO', '');
select ok((box()).f like repeat('g',22) || '%HELLO%' || repeat('r',22), 'an automatic message wears the border that is on');

\o
select case when ok then 'PASS ' else 'FAIL ' end || what from t order by n;
select 'All ' || count(*) || ' checks passed.' from t having bool_and(ok);
do $$ begin if exists (select 1 from t where not ok) then raise exception 'Some checks failed.'; end if; end $$;
