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
  update vestaboard.rotation set is_on=false where one; update vestaboard.story set playing=false where one; $$;
grant execute on all functions in schema public to authenticated;
revoke execute on function fresh() from public, authenticated;

-- Supabase refuses an UPDATE or DELETE without a WHERE when the app calls it. This finds one before the app does.
select ok(count(*) = 0, 'every update and delete names its row' || coalesce(': ' || string_agg(distinct proname, ', '), ''))
from pg_proc p, regexp_split_to_table(regexp_replace(prosrc, '--[^\n]*', '', 'g'), ';') s
where pronamespace in ('vestaboard'::regnamespace)
  and s ~* '\y(update\s+(vestaboard|private)\.\w+(\s+\w+)?\s+set|delete\s+from)\y' and s !~* '\ywhere\y';

-- who may use it is tested in wall.sql

select ok(vestaboard.board('state') ? 'running' and vestaboard.board_feeds() ? 'feeds' and vestaboard.board_plans() is not null and vestaboard.board_rotate() ? 'on', 'the owner gets in everywhere');

select fails('select vestaboard.board_read(''wrong'')', 'the email page needs its key');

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
select fresh(); update vestaboard.feeds set is_on=true where id='sayings'; update vestaboard.feed_cfg set every=20 where one;
insert into vestaboard.outbox(label, source, f, n, status, created_at) values ('Hourly chime','feed','X','X','sent', now() - interval '15 minutes'); select vestaboard.feed_tick();
select ok((box()).label = 'Hourly chime', 'the chime and messages sent by hand count as a turn');
update vestaboard.outbox set created_at = now() - interval '20 minutes' where true;
insert into vestaboard.outbox(label, source, f, n, status, created_at) values ('Trivia (answer)','feed','X','X','sent', now() - interval '17 minutes'); select vestaboard.feed_tick();
select ok((box()).label = 'Sayings', 'a trivia answer does not count as a turn');
select fresh(); update vestaboard.feeds set is_on=true where id='trivia';
insert into vestaboard.feed_items(feed, body, answer) values ('trivia','HOW MANY ROWS HAS THE BOARD?','SIX'); select vestaboard.feed_tick();
select ok(exists (select 1 from vestaboard.feed_cfg where answer_id is not null and answer_at <= now() + interval '3 minutes'), 'a trivia answer is due within 3 minutes');
update vestaboard.feed_cfg set answer_at=now() - interval '1 second' where one; select vestaboard.feed_tick();
select ok((box()).label = 'Trivia (answer)', 'the trivia answer follows its question');
select ok((box()).f like '%HAS THE BOARD?||SIX', 'the trivia question stays up with its answer');
select ok(vestaboard.feed_draw(i) is null and vestaboard.feed_draw(i, true) is null, 'trivia with no room for its answer is never asked')
  from (select (jsonb_populate_record(null::vestaboard.feed_items, jsonb_build_object('feed','trivia','answer','MIRROR','body',repeat('TWENTY TWO TILES A ROW ',5)||'FULL?'))).*) i;
select ok(vestaboard.feed_draw(i, true) like '%END?|MIRROR' and cardinality(string_to_array(vestaboard.feed_draw(i, true),'|')) = 6, 'a five line question keeps every word above its answer')
  from (select (jsonb_populate_record(null::vestaboard.feed_items, jsonb_build_object('feed','trivia','answer','MIRROR','body',repeat('TWENTY TWO TILES A ROW ',4)||'END?'))).*) i;
select ok(vestaboard.news_ok('Koalas flourish in Brisbane park again') and not vestaboard.news_ok('Major tsunami is inevitable, scientists warn'), 'news is good news only');
select ok(vestaboard.odd_ok('A judge was slapped by a goose and stole its hat') and not vestaboard.odd_ok('A man was murdered and stolen from his coffin') and not vestaboard.odd_ok('The bridge opened in 1931'), 'strange stories are odd, never cruel or dull');
select vestaboard.odd_take(E'* ... that \'\'\'[[Ann Example|Ann]]\'\'\'{{`s}} [[parrot]] \'\'(pictured)\'\' was once \'\'stolen\'\' twice?\n* ... that \'\'\'[[A dull bridge]]\'\'\' opened?\n* ... that {{odd|markup}} was stolen?');
select ok((select count(*) = 1 and bool_and(body = 'Ann''s parrot was once stolen twice.') from vestaboard.feed_items where feed='odd' and (src in ('Ann Example','A dull bridge') or body ~ 'markup')), 'a new strange story is taken from the column, cleaned up');
select ok(count(*) = 0, 'every strange story fits the board') from vestaboard.feed_items i where feed='odd' and vestaboard.feed_draw(i) is null;
select fresh(); update vestaboard.feeds set is_on=true where id='odd'; select vestaboard.feed_tick();
select ok((box()).label = 'Strange but true' and (box()).f <> '', 'strange stories go up');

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
 select vestaboard.board('mail_play', '{"id":"m1"}');
select ok((box()).f like '%HELLO THERE%', 'an email plays when someone starts it');

-- borders
select fresh();

select vestaboard.board_rotate(jsonb_build_object('do','start','border_every',10,'pic_every',30,'hours',1,'borders',jsonb_build_array('T1'),'pics','[]'::jsonb,'designs',
  jsonb_build_array(jsonb_build_object('code','T1','title','Test','art',concat_ws('|', repeat('g',22), repeat('.',22), repeat('.',22), repeat('.',22), repeat('.',22), repeat('r',22)),'rooms','[[1,4,0,21]]'::jsonb))));

update vestaboard.feeds set is_on=true where id='sayings';
select vestaboard.push('Words', 'feed', 'HELLO', '');
select ok((box()).f like repeat('g',22) || '%HELLO%' || repeat('r',22), 'an automatic message wears the border that is on');

-- spoken commands
create function voice(p jsonb) returns text language sql as $$ select vestaboard.voice(p) $$;
select fresh();
select voice('{"do":"pause","minutes":90}') r \gset
select ok(:'r' like 'Paused until %' and (select pause_until = hold_until and pause_until between now() + interval '89 minutes' and now() + interval '91 minutes' from vestaboard.config), 'voice: pause for 90 minutes');
select vestaboard.push('Auto', 'feed', 'NEWS', '');
select ok((box()).id is null, 'voice: nothing automatic goes up during the pause');
select ok(voice('{"do":"status"}') like 'The board is paused until %M%', 'voice: status says when the pause ends');
select voice('{"do":"extend","minutes":25}') r \gset
select ok(:'r' like 'Now paused until %' and (select pause_until > now() + interval '114 minutes' from vestaboard.config), 'voice: add time');
select ok(voice('{"do":"next","id":"trivia"}') like '%Say resume first.' and (box()).id is null, 'voice: no trivia in a pause, because its answer could not follow');
select voice('{"do":"resume"}') r \gset
select ok(:'r' = 'The board is back on.' and (select pause_until is null from vestaboard.config), 'voice: resume');
select ok(voice('{"do":"resume"}') = 'The board isn''t paused.' and voice('{"do":"extend","minutes":5}') like 'The board isn''t paused%', 'voice: resume and add time when not paused change nothing');
select ok(voice('{"do":"pause"}') = 'Paused until you say resume.' and voice('{"do":"extend","minutes":5}') like 'It''s already%', 'voice: pause with no end');
select ok(voice('{"do":"pause","minutes":5000}') like 'I can pause for up to a day%', 'voice: a pause that is too long is refused');
select voice(jsonb_build_object('do', 'pause', 'until', jsonb_build_array(to_char(now() at time zone 'America/Boise' + interval '2 hours', 'HH24:MI'), to_char(now() at time zone 'America/Boise' + interval '14 hours', 'HH24:MI'))));
select ok(pause_until between now() + interval '118 minutes' and now() + interval '121 minutes', 'voice: until a clock time means the next one') from vestaboard.config;
select fresh(); update vestaboard.config set running=true where one; insert into vestaboard.schedule values (now() + interval '1 hour', 'tf');
select voice('{"do":"pause","minutes":90}') r \gset
select ok(:'r' like '%when the lineup starts.' and (select pause_until = (select min(at) - interval '1 minute' from vestaboard.schedule) from vestaboard.config), 'voice: a pause ends before the lineup starts');
select fresh(); select voice('{"do":"feed","id":"news","on":true}');
select ok((select is_on from vestaboard.feeds where id='news') and voice('{"do":"feed","id":"news","on":false}') = 'News is off.', 'voice: a feed goes on');
select ok(not (select is_on from vestaboard.feeds where id='news'), 'voice: and off');
select ok(voice('{"do":"next","id":"sayings"}') = 'It''s going on the board.' and (box()).source = 'feed', 'voice: show a saying now');
select fresh(); update vestaboard.feeds set is_on=true where id='trivia'; insert into vestaboard.feed_items(feed, body, answer) values ('trivia','HOW MANY TILES IN A ROW?','TWENTY TWO');
select voice('{"do":"next","id":"trivia"}') r \gset
select ok(:'r' like '%answer follows%' and exists (select 1 from vestaboard.feed_cfg where asked_box = (box()).id), 'voice: trivia goes up with its answer due');
update vestaboard.feed_cfg set answer_at=now() - interval '1 second' where one; select vestaboard.feed_tick();
select ok((box()).label = 'Trivia (answer)' and (box()).f like '%IN A ROW?||TWENTY TWO', 'voice: the trivia answer follows, under its question');
update vestaboard.outbox set status='sent', f='gggg|HELLO THERE|r..r♥' where true;
select ok(voice('{"do":"read"}') = 'It says: hello there', 'voice: reads the board without the colors');
select fresh(); insert into vestaboard.weather(url, place) select 'https://example.com', 'Boise' where not exists (select 1 from vestaboard.weather); update vestaboard.weather set at=null, asked_at=null, req=null where one;
select ok(voice('{"do":"weather"}') is null and (box()).id is null, 'voice: the weather waits for a forecast');
insert into net._http_response(id, status_code, content) select req, 200, jsonb_build_object('properties', jsonb_build_object('periods', jsonb_build_array(
  jsonb_build_object('isDaytime', true, 'startTime', now() - interval '1 hour', 'endTime', now() + interval '5 hours', 'temperature', 41, 'shortForecast', 'Partly Sunny', 'probabilityOfPrecipitation', jsonb_build_object('value', 10)))))::text from vestaboard.weather;
select ok(voice('{"do":"weather"}') like '%high 41, partly sunny.' and (box()).label = 'Weather', 'voice: the weather goes up once it arrives');
select fresh(); select ok(voice('{"do":"borders","on":false}') = 'The borders are off.' and voice('{"do":"pace","minutes":7}') like 'I can change it%' and voice('{"do":"pace","minutes":20}') = 'A new message every 20 minutes.' and voice('{"do":"help"}') like 'Say pause%', 'voice: borders, pace and help');
select fresh();
select ok(voice('{"do":"email"}') = 'Playing the latest email.', 'voice: play the latest email');
select ok((box()).f like '%HELLO THERE%' and voice('{"do":"email_stop"}') = 'Stopped.', 'voice: the email is on the board, then stops');
select ok(not has_function_privilege('authenticated', 'vestaboard.voice(jsonb)', 'execute'), 'voice: the app and the public cannot call it directly');

select vestaboard.song_tick(); select ok((select restore_at is null from vestaboard.song), 'song: nothing to put back');
update vestaboard.song set restore_at = now() + interval '1 minute' where one; select vestaboard.song_tick(); select ok((select restore_at is not null from vestaboard.song), 'song: a run in progress keeps its setting');
update vestaboard.song set restore_at = now() - interval '1 second' where one; select vestaboard.song_tick(); select ok((select restore_at is null from vestaboard.song), 'song: a run that was cut off gets the usual flips back');
select ok(not has_function_privilege('authenticated', 'vestaboard.song_tick()', 'execute'), 'song: the app cannot call it directly');

-- the mountain that follows the sun. The expected times come from another program (Python's astral).
select ok(bool_and(greatest(abs(extract(epoch from t.sunrise - a)), abs(extract(epoch from t.noon - b)), abs(extract(epoch from t.sunset - c)), abs(extract(epoch from t.dark - e))) < 180), 'sun: sunrise, noon, sunset and dark are right to 3 minutes all year')
from (values (date '2026-12-30','2026-12-30 15:18:18+00'::timestamptz,'2026-12-30 19:47:04+00'::timestamptz,'2026-12-31 00:16:44+00'::timestamptz,'2026-12-31 01:26:05+00'::timestamptz), (date '2027-03-20','2027-03-20 13:48:20+00'::timestamptz,'2027-03-20 19:52:27+00'::timestamptz,'2027-03-21 01:56:50+00'::timestamptz,'2027-03-21 02:59:27+00'::timestamptz), (date '2027-06-21','2027-06-21 12:03:45+00'::timestamptz,'2027-06-21 19:46:28+00'::timestamptz,'2027-06-22 03:29:32+00'::timestamptz,'2027-06-22 04:53:10+00'::timestamptz), (date '2027-09-01','2027-09-01 13:08:43+00'::timestamptz,'2027-09-01 19:45:03+00'::timestamptz,'2027-09-02 02:20:05+00'::timestamptz,'2027-09-02 03:25:16+00'::timestamptz), (date '2027-11-05','2027-11-05 14:25:53+00'::timestamptz,'2027-11-05 19:28:19+00'::timestamptz,'2027-11-06 00:30:16+00'::timestamptz,'2027-11-06 01:34:53+00'::timestamptz), (date '2028-02-29','2028-02-29 14:22:03+00'::timestamptz,'2028-02-29 19:57:18+00'::timestamptz,'2028-03-01 01:32:55+00'::timestamptz,'2028-03-01 02:35:19+00'::timestamptz)) x(d, a, b, c, e), lateral vestaboard.sun_times(x.d) t;
select ok(bool_and(closes - opens >= interval '1 hour' and f ~ '^([a-z .+]{22}[|]){5}[a-z .+]{22}$'), 'sun: every view has an hour to go up and fills the board') from vestaboard.sun_views(date '2027-01-15');
select fresh(); update vestaboard.sun set is_on=false, shown=null where one;
select sunrise + interval '10 minutes' as dawn, date_trunc('hour', noon) + interval '25 minutes' as noon, sunset + interval '10 minutes' as dusk from vestaboard.sun_times(date '2027-01-15') \gset
select vestaboard.sun_tick(:'dawn'); select ok((box()).id is null, 'sun: nothing goes up while it is off');
update vestaboard.sun set is_on=true where one; update vestaboard.config set quiet='[{"from":"22:00","to":"11:00"}]' where one;
select vestaboard.sun_tick(:'dawn'); select ok((box()).id is null, 'sun: quiet hours win');
update vestaboard.config set quiet='[]', pause_until='infinity' where one; select vestaboard.sun_tick(:'dawn'); select ok((box()).id is null, 'sun: a mute wins');
update vestaboard.config set pause_until=null, hold_until=:'dawn'::timestamptz + interval '3 minutes' where one; select vestaboard.sun_tick(:'dawn'); select ok((box()).id is null, 'sun: a song or a message sent by hand keeps the board');
update vestaboard.config set hold_until=null where one; insert into vestaboard.outbox(label,source,f,n,status,created_at) values ('X','feed','X','X','sent',:'dawn'::timestamptz - interval '10 minutes');
select vestaboard.sun_tick(:'dawn'); select ok((box()).label = 'X', 'sun: it waits 20 minutes after the last message');
delete from vestaboard.outbox where true; update vestaboard.rotation set is_on=true, borders='{b}', pics='[]' where one;
select vestaboard.sun_tick(:'dawn'); select ok((box()).label = 'Mountain at dawn' and (box()).f = (select f from vestaboard.sun_views(date '2027-01-15') where id='dawn'), 'sun: dawn goes up after sunrise, with no border');
update vestaboard.outbox set status='sent', created_at=now() - interval '30 minutes' where true; update vestaboard.rotation set border_at=null, cur=0 where one; select vestaboard.rot_tick(); select ok((box()).source = 'sun', 'sun: a rotating border leaves the view alone');
delete from vestaboard.outbox where true; update vestaboard.rotation set is_on=false where one; select vestaboard.sun_tick(:'dawn'); select ok((box()).id is null, 'sun: a view goes up once a day');
update vestaboard.outbox set created_at='2027-01-01' where true; update vestaboard.feeds set is_on=true where id='chime';
select vestaboard.sun_tick(date_trunc('hour', :'noon'::timestamptz) + interval '45 minutes'); select ok((box()).id is null, 'sun: the 20 minutes before a chime belong to the chime');
select vestaboard.sun_tick(:'noon'); select ok((box()).label = 'Mountain at noon', 'sun: noon goes up when the sun is highest');
delete from vestaboard.outbox where true; update vestaboard.feeds set is_on=false where true; select vestaboard.sun_tick(:'dusk'); select ok((box()).label = 'Mountain at dusk', 'sun: dusk goes up at sunset');
 
select ok((vestaboard.board_sun('{"on":false}')->>'on') = 'false' and vestaboard.board_sun()->'next' ? 'at', 'sun: the owner can switch it, and sees what is next');
select fresh();

-- picture stories: boards in order, a minute apart
select fresh(); update vestaboard.song set restore_at=null where one;
create function story(p text) returns jsonb language sql as $$ select vestaboard.board_story(p::jsonb) $$;
create function later(secs int) returns void language sql as $$ update vestaboard.outbox set status='sent', sent_at=now() - make_interval(secs => secs) where true; select vestaboard.story_step() $$;
select '"' || rtrim(repeat(repeat('b',22)||'|',6),'|') || '"' as a, '"' || rtrim(repeat(repeat('w',22)||'|',6),'|') || '"' as b \gset
select format('{"title":"Dominoes","frames":[{"f":%s},{"f":%s,"sweep":true}]}', :'a', :'b') as two, format('{"title":"Hat","frames":[{"f":%s},{"f":%s},{"f":%s}]}', :'a', :'b', :'a') as three \gset

select fails('select story(''{"title":"X","frames":[{"f":"HI"},{"f":"HO"}]}'')', 'story: a board that is not whole is refused');
select story(:'three'); select ok((box()).label='Hat 1 of 3' and (box()).source='remote' and exists (select 1 from cron.job where jobname='vestaboard-story'), 'story: the first board goes up at once');
select vestaboard.story_step(); select ok((box()).label='Hat 1 of 3', 'story: it waits for a board to arrive');
select later(50); select ok((box()).label='Hat 1 of 3', 'story: a board stays up for a minute');
select later(61); select ok((box()).label='Hat 2 of 3' and (select hold_until > now() + interval '3 minutes' from vestaboard.config), 'story: the next board follows, and the others wait');
select later(61); select later(1); select ok((box()).label='Hat 3 of 3' and not (select playing from vestaboard.story) and not exists (select 1 from cron.job where jobname='vestaboard-story'), 'story: it ends after the last board');
select story(:'three'); select app('text', '{"label":"Hand","f":"HAND","n":"HAND"}'); select later(61); select ok((box()).label='Hand' and not (select playing from vestaboard.story), 'story: a message sent by hand ends it');
select story(:'three'); update vestaboard.config set pause_until='infinity' where one; select later(61); select ok((box()).label='Hat 1 of 3', 'story: a mute ends it'); update vestaboard.config set pause_until=null where one;
select story(:'two'); select later(20); select ok((select restore_at is null from vestaboard.song), 'story: the sweep waits for the last board to finish');
select later(40); select ok((select body = '{"flips":true}' and (select flips->>'transition' = 'wave' from vestaboard.song) from net.sent order by id desc limit 1) and (box()).label='Dominoes 1 of 2', 'story: the sweep is set before its board');
select later(50); select ok((box()).label='Dominoes 1 of 2', 'story: and set once'); select later(61); select ok((box()).label='Dominoes 2 of 2', 'story: the swept board goes up');
select later(5); select ok((select restore_at < now() + interval '31 seconds' from vestaboard.song), 'story: the usual flips come back');
update vestaboard.song set restore_at=null where one;
insert into vestaboard.schedule values (now() + interval '4 minutes', 'tf'); update vestaboard.config set running=true where one; select fails(format('select story(%L)', :'two'), 'story: it does not start just before the lineup');
select fresh();

-- pictures that take turns with the feeds
create function turn(kind text) returns void language sql as $$ update vestaboard.art set is_on = shelf = kind, round = 0, shown_at = null where true; select vestaboard.feed_tick() $$;
create function ago(mins numeric) returns void language sql as $$ update vestaboard.outbox set status='sent', created_at=created_at - mins * interval '1 minute', sent_at=coalesce(sent_at, now()) - mins * interval '1 minute' where true;
  update vestaboard.feeds set last_at=last_at - mins * interval '1 minute' where last_at is not null $$;
select ok(count(distinct shelf || title) = 48 and bool_and(e->>'f' ~ '^([^|]{22}[|]){5}[^|]{22}$'), 'art: every board is whole') from vestaboard.art, jsonb_array_elements(frames) e;
select ok(bool_and(jsonb_array_length(frames) = any(case shelf when 'Tile art' then '{1}'::int[] when 'Puzzle' then '{2}' else '{2,3,4}' end)), 'art: pictures have one board and puzzles an answer') from vestaboard.art;
select fresh(); update vestaboard.feed_cfg set every=20 where one; update vestaboard.feeds set is_on=true where id='art'; select turn('Tile art');
select ok((box()).source='art' and (box()).label in (select title from vestaboard.art where shelf='Tile art'), 'art: a picture takes a turn');
select ago(19); select vestaboard.feed_tick(); select ok(count(*)=1, 'art: nothing new for 20 minutes') from vestaboard.outbox;
do $$ begin for i in 1..7 loop perform ago(20); perform vestaboard.feed_tick(); end loop; end $$;
select ok(count(*)=8 and count(distinct label)=8, 'art: every one shows once before any repeats') from vestaboard.outbox;
select ago(20); select vestaboard.feed_tick(); select ok(count(*)=9 and count(distinct label)=8, 'art: then the next round starts') from vestaboard.outbox;
select fresh(); update vestaboard.feed_cfg set every=20 where one; update vestaboard.feed_items set shown_at=null where true; update vestaboard.feeds set is_on=true where id in ('art','odd','facts'); select turn('Tile art');
do $$ begin for i in 1..5 loop perform ago(20); perform vestaboard.feed_tick(); end loop; end $$;
select ok(string_agg(case when source='art' then 'a' else 'f' end, '' order by id) in ('afafaf','fafafa') and count(distinct label) filter (where source='feed')=2, 'art: pictures and feeds take turns') from vestaboard.outbox;
select fresh(); update vestaboard.feed_cfg set every=20 where one; update vestaboard.feeds set is_on=true where id='art'; select turn('Arcade');
select ok((box()).label ~ ' 1 of [2-8]$' and (box()).source='art' and (select hold_until is null from vestaboard.config), 'art: a story starts, and holds nothing back');
select later(50); select ok(count(*)=1, 'art: a story board stays a minute') from vestaboard.outbox; select later(61); select later(61);
select ok(count(*)=3 and bool_and(source='art'), 'art: the boards follow a minute apart') from vestaboard.outbox; select later(61); select ok(not playing, 'art: and the story ends') from vestaboard.story;
update vestaboard.art set is_on=true where shelf='Tile art'; update vestaboard.outbox set created_at=now() - interval '18 minutes' where true; update vestaboard.feeds set last_at=now() - interval '20 minutes' where id='art'; update vestaboard.outbox set created_at=now() - interval '20 minutes' where label ~ ' 1 of ';
select vestaboard.feed_tick(); select ok((box()).label in (select title from vestaboard.art where shelf='Tile art'), 'art: a story is one turn, and no story follows a story');
select fresh(); update vestaboard.feeds set is_on=true where id='art'; select turn('Story'); select vestaboard.push('Reminder','calendar','HI','HI'); select later(61); select ok((box()).label='Reminder' and not (select playing from vestaboard.story), 'art: a reminder ends a story');
select fresh(); update vestaboard.feeds set is_on=true where id='art'; update vestaboard.config set quiet=jsonb_build_array(jsonb_build_object('from', to_char(now() at time zone 'America/Boise' + interval '3 minutes','HH24:MI'), 'to', to_char(now() at time zone 'America/Boise' + interval '4 hours','HH24:MI'))) where one;
select turn('Story'); select ok((box()).id is null, 'art: no story starts just before quiet hours'); select turn('Puzzle'); select ok((box()).id is null, 'art: nor a puzzle'); select turn('Tile art'); select ok((box()).source='art', 'art: a picture still fits');
select fresh(); update vestaboard.feeds set is_on=true where id='art'; update vestaboard.config set pause_until='infinity', hold_until='infinity' where one; select turn('Tile art'); select ok((box()).id is null, 'art: a mute wins');
select fresh(); update vestaboard.feed_cfg set every=20 where one; update vestaboard.feeds set is_on=true where id='art'; update vestaboard.rotation set is_on=true, until=null, border_every=30, cur=0 where one; select turn('Puzzle');
select ok((box()).label in (select title from vestaboard.art where shelf='Puzzle') and (box()).f = (select frames->0->>'f' from vestaboard.art where title=(box()).label), 'art: a puzzle goes up without a border'); update vestaboard.rotation set is_on=false where one;
select later(900); select ok(count(*)=1, 'art: a puzzle gets its time') from vestaboard.outbox; select later(1021); select ok((box()).label ~ '\(answer\)$' and count(*)=2, 'art: then the answer') from vestaboard.outbox;
update vestaboard.outbox set created_at=now() - interval '3 minutes' where true; update vestaboard.outbox set created_at=now() - interval '20 minutes' where label !~ 'answer'; update vestaboard.feeds set last_at=now() - interval '20 minutes' where id='art'; select vestaboard.story_step(); select later(181);
select vestaboard.feed_tick(); select ok(count(*)=3, 'art: and the next turn starts on time') from vestaboard.outbox;
select fresh(); update vestaboard.feeds set is_on=true where id='art'; update vestaboard.art set is_on=title='Dominoes', round=0, shown_at=null where true; select vestaboard.feed_tick(); select later(40); select ok((select swept from vestaboard.story), 'art: the dominoes still sweep');
update vestaboard.song set restore_at=now() + interval '14 minutes' where one; select vestaboard.push('Song','remote','X','X'); select vestaboard.story_step(); select ok(restore_at > now() + interval '13 minutes', 'art: a song that starts keeps its own flip style') from vestaboard.song; update vestaboard.song set restore_at=null where one;
select fresh(); update vestaboard.feeds set is_on=true where id='art'; update vestaboard.art set is_on=false where true; select vestaboard.feed_tick(); select ok((box()).id is null and (select last_at is null from vestaboard.feeds where id='art'), 'art: with all of them off it takes no turn'); update vestaboard.art set is_on=true, round=0, shown_at=null where true;
 
select vestaboard.board_art('{"shelf":"Arcade","title":"Big air","on":false}');
select ok(count(*)=1 and min(title)='Big air', 'art: one picture can be switched off') from vestaboard.art where not is_on; update vestaboard.art set is_on=true where true;
select fresh();


-- the door: wrong passwords and signed-in phones
select ok((select count(*) filter (where vestaboard.door_knock('one')) = 5 from generate_series(1,8)), 'door: five tries from one place in 15 minutes');
select ok(vestaboard.door_knock('two'), 'door: another place still gets its tries');
select ok((select count(*) filter (where vestaboard.door_knock('p' || i)) = 14 from generate_series(1,30) i), 'door: 20 tries from anywhere in 15 minutes');
update vestaboard.door_try set at = now() - interval '16 minutes' where true; select ok(vestaboard.door_knock('one'), 'door: it opens again after 15 minutes');
do $$ begin for i in 1..5 loop perform vestaboard.door_knock('q' || g) from generate_series(1,20) g; update vestaboard.door_try set at = now() - interval '20 minutes' where at > now() - interval '15 minutes'; end loop; end $$;
select ok((select count(*) = 60 from vestaboard.door_try), 'door: 60 tries in a day'); delete from vestaboard.door_try where true;
insert into vestaboard.door values ('new', now()), ('old', now() - interval '181 days');
select ok(vestaboard.door_open('new') and not vestaboard.door_open('old') and not vestaboard.door_open('none') and not coalesce(vestaboard.door_open(null), false), 'door: a phone stays signed in while it is used'); delete from vestaboard.door where true;

-- the one timer
select fresh(); update vestaboard.feeds set is_on=true where id='art'; update vestaboard.art set is_on = shelf = 'Tile art' where true;
insert into vestaboard.plans(kind,label,f,n,repeat,at,next_at) values ('text','Trash','TRASH','TRASH','day','19:00',now() - interval '1 second');
update vestaboard.config set quiet='[]' where one;
call vestaboard.minute();
select ok((select count(*) = 1 from cron.job where jobname like 'vestaboard%' and schedule = '* * * * *'), 'timer: there is one');
select ok(count(*) = 1 and bool_and(source='art'), 'timer: a feed and a plan never go up in the same minute') from vestaboard.outbox;
update vestaboard.outbox set status='sent', sent_at=now(), created_at=created_at - interval '1 minute' where true; call vestaboard.minute();
select ok((box()).label = 'Trash', 'timer: a due plan goes up a minute later');
create function vestaboard.tick_was() returns void language sql as 'select'; alter function vestaboard.tick() rename to tick_kept; create function vestaboard.tick() returns void language plpgsql as 'begin raise exception ''broken''; end';
select fresh(); update vestaboard.feeds set is_on=true where id='art'; set client_min_messages=error; call vestaboard.minute(); set client_min_messages=warning;
select ok((box()).source = 'art', 'timer: a part that fails does not stop the rest'); drop function vestaboard.tick(), vestaboard.tick_was(); alter function vestaboard.tick_kept() rename to tick;
select fresh();

\o
select case when ok then 'PASS ' else 'FAIL ' end || what from t order by n;
select 'All ' || count(*) || ' checks passed.' from t having bool_and(ok);
do $$ begin if exists (select 1 from t where not ok) then raise exception 'Some checks failed.'; end if; end $$;
