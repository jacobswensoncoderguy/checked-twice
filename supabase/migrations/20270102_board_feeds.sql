-- Feeds for the display board: sayings, news, facts and trivia, each with its own switch, all off to start.
-- Sayings: Ambrose Bierce and Mark Twain (public domain). Facts: Wikipedia "Did you know" (CC BY-SA 4.0).
-- News: BBC News RSS. Trivia: the-trivia-api.com (CC BY-NC 4.0, home use).
-- Remove with: select cron.unschedule('vestaboard-feeds'); drop function public.board_feeds(jsonb), private.board_feeds(jsonb);
--   drop table vestaboard.feed_items, vestaboard.feed_reqs, vestaboard.feed_cfg, vestaboard.feeds;
--   drop function vestaboard.feed_tick(), vestaboard.feed_take(), vestaboard.feed_ask(), vestaboard.feed_next(text), vestaboard.feed_draw(vestaboard.feed_items,boolean), vestaboard.wrap(text,int,int), vestaboard.board_text(text);
create table vestaboard.feeds(id text primary key, name text not null, note text not null, sort int not null,
  is_on boolean not null default false, last_at timestamptz, urls text[] not null default '{}', every interval, asked_at timestamptz, error text);
create table vestaboard.feed_items(id bigint generated always as identity primary key, feed text not null references vestaboard.feeds,
  head text not null default '', body text not null, credit text not null default '', answer text, born timestamptz not null default now(), shown_at timestamptz, unique(feed, body));
create table vestaboard.feed_reqs(id bigint primary key, feed text not null references vestaboard.feeds);
create table vestaboard.feed_cfg(one boolean primary key default true check(one), every int not null default 10 check(every between 5 and 120),
  answer_id bigint references vestaboard.feed_items on delete set null, answer_at timestamptz, asked_box bigint);
insert into vestaboard.feed_cfg default values;
insert into vestaboard.feeds(id,name,note,sort,urls,every) values
('sayings','Sayings','Ambrose Bierce and Mark Twain',1,'{}',null),
('news','News','BBC headlines',2,'{https://feeds.bbci.co.uk/news/world/us_and_canada/rss.xml,https://feeds.bbci.co.uk/news/world/rss.xml}','30 minutes'),
('facts','Facts','Wikipedia oddities',3,'{}',null),
('trivia','Trivia','Answer three minutes later',4,'{https://the-trivia-api.com/v2/questions?limit=50&difficulties=medium%2Chard}','1 hour');

-- Text the board can show, or null when a character has no tile.
create function vestaboard.board_text(t text) returns text language sql immutable set search_path='' as $$
  select case when s ~ '[^A-Z0-9 !@#$()+&=;:''"%,./?-]' then null else s end from (select upper(btrim(regexp_replace(
    translate(replace(replace(replace(t,'…','...'),'—',' - '),'–','-'),
      '’‘“”éèêëáàâäãåíìîïóòôöõúùûüñçếÉÈÁÀÖÜÓÍÇÑōūô','''''""eeeeaaaaaaiiiiooooouuuunceEEAAOUOICNouo'),'\s+',' ','g'))) s) x $$;

-- Lines no wider than p_cols, evened out; null when they need more than p_max rows.
create function vestaboard.wrap(t text, p_cols int, p_max int) returns text[] language plpgsql immutable set search_path='' as $$
declare w text; l text; a text[]; best text[]; c int := p_cols;
begin
  if t is null or t = '' then return null; end if;
  loop
    a := '{}'; l := '';
    foreach w in array string_to_array(t,' ') loop
      if length(w) > c then return best; end if;
      if l = '' then l := w; elsif length(l)+1+length(w) <= c then l := l||' '||w; else a := a||l; l := w; end if;
    end loop;
    a := a||l;
    if cardinality(a) > p_max or (best is not null and cardinality(a) > cardinality(best)) then return best; end if;
    best := a; c := c-1;
  end loop;
end $$;

-- One item as board text: heading on top, credit at the bottom, each only when there is room.
create function vestaboard.feed_draw(i vestaboard.feed_items, p_answer boolean default false) returns text language plpgsql immutable set search_path='' as $$
declare h text := case when p_answer then 'ANSWER' when i.feed='news' then 'BBC NEWS' when i.feed='trivia' then 'TRIVIA' else vestaboard.board_text(i.head) end;
  a text[]; n int; must boolean := i.feed in ('news','sayings') and coalesce(i.head,'')||i.feed <> 'sayings';
begin
  a := vestaboard.wrap(vestaboard.board_text(case when p_answer then i.answer else i.body end), 22, case when p_answer or i.feed='news' then 4 when must then 5 else 6 end);
  if a is null then return null; end if;
  n := cardinality(a);
  if h <> '' and n <= 4 then a := array[h,'']||a; n := n+2; elsif must then a := h||a; n := n+1; end if;
  if i.credit <> '' and n <= 4 then a := a||array['','- '||i.credit]; end if;
  return array_to_string(a,'|');
end $$;

-- What a feed would show next: something never shown, or for sayings and facts the one shown longest ago.
create function vestaboard.feed_next(p_feed text) returns vestaboard.feed_items language sql stable set search_path='' as $$
  select i from vestaboard.feed_items i where i.feed=p_feed
    and (i.shown_at is null or (p_feed in ('sayings','facts') and i.shown_at < now()-interval '5 days'))
    and (p_feed<>'news' or i.born > now()-interval '18 hours')
  order by i.shown_at nulls first, case when p_feed='news' then i.born end desc, md5(i.id::text) limit 1 $$;

-- Ask the outside services for more. Runs only for feeds that are on, or once so there is something to preview.
create function vestaboard.feed_ask() returns void language plpgsql set search_path='' as $$
declare s record; u text;
begin
  for s in select * from vestaboard.feeds x where cardinality(x.urls) > 0 and coalesce(x.asked_at < now()-x.every, true)
      and (x.is_on or x.asked_at is null) and (x.id<>'trivia' or (select count(*) from vestaboard.feed_items where feed='trivia' and shown_at is null) < 15) loop
    foreach u in array s.urls loop insert into vestaboard.feed_reqs values (net.http_get(url:=u, timeout_milliseconds:=20000), s.id); end loop;
    update vestaboard.feeds set asked_at=now() where id=s.id;
  end loop;
end $$;

-- Take in the answers. A bad reply is noted on the feed and never stops the others.
create function vestaboard.feed_take() returns void language plpgsql set search_path='' as $$
declare r record;
begin
  for r in select q.feed, q.id, h.status_code, h.content from vestaboard.feed_reqs q join net._http_response h on h.id=q.id loop
    delete from vestaboard.feed_reqs where id=r.id;
    begin
      if r.status_code is distinct from 200 then raise exception 'answered %', coalesce(r.status_code::text,'nothing'); end if;
      if r.feed='news' then
        -- Whole headlines only: features, explainers, video and picture links, and deaths and violence are left out.
        insert into vestaboard.feed_items(feed,body,born)
          select 'news', t, d from (select btrim((xpath('/item/title/text()',x))[1]::text) t0, ((xpath('/item/pubDate/text()',x))[1]::text)::timestamptz d
            from unnest(xpath('//item', r.content::xml)) x) y,
            lateral (select replace(replace(replace(replace(regexp_replace(y.t0,'^<!\[CDATA\[(.*)\]\]>$','\1'),'&lt;','<'),'&gt;','>'),'&quot;','"'),'&amp;','&') t) z
          where t !~* '^(watch|listen|in pictures|why|how|what|who|when|where|is|are|can|could|should|the papers|your|inside|meet|a look|download)\y'
            and t !~ '^[''"‘“]' and t !~ '\?' and d > now()-interval '18 hours'
            and t !~* '\y(kill\w*|dead|death\w*|dies|died|murder\w*|shot|shoot\w*|stab\w*|rape\w*|sex\w*|suicide|bomb\w*|massacre|abus\w*|behead\w*|tortur\w*|hang(ed|ing)|bodies|body|corpse\w*)\y'
          on conflict do nothing;
      else
        insert into vestaboard.feed_items(feed,body,answer)
          select 'trivia', e->'question'->>'text', e->>'correctAnswer' from jsonb_array_elements(r.content::jsonb) e
          where e->'question'->>'text' !~* '\y(of these|the following|which of|what does .* look like)\y' and coalesce(e->>'isNiche','false')='false'
          on conflict do nothing;
      end if;
      delete from vestaboard.feed_items i where i.feed=r.feed and i.shown_at is null
        and (vestaboard.feed_draw(i) is null or (i.feed='trivia' and vestaboard.feed_draw(i,true) is null));
      update vestaboard.feeds set error=null where id=r.feed;
    exception when others then update vestaboard.feeds set error=left(sqlerrm,200) where id=r.feed;
    end;
  end loop;
  delete from vestaboard.feed_items where feed='news' and born < now()-interval '3 days';
end $$;

-- Every minute. Feeds are the lowest priority on the board: they wait for the lineup, for anything sent by hand, and for mail and reminders.
create function vestaboard.feed_tick() returns void language plpgsql set search_path='' as $$
declare c vestaboard.feed_cfg; g vestaboard.config; last vestaboard.outbox; s record; i vestaboard.feed_items; hr int := extract(hour from now() at time zone 'America/Boise');
begin
  perform vestaboard.feed_take();
  perform vestaboard.feed_ask();
  select * into c from vestaboard.feed_cfg; select * into g from vestaboard.config;
  select * into last from vestaboard.outbox order by id desc limit 1;
  if c.answer_id is not null and (last.id is distinct from c.asked_box or last.status in ('failed') or hr >= 22 or hr < 7
      or not (select is_on from vestaboard.feeds where id='trivia')) then
    update vestaboard.feed_cfg set answer_id=null, answer_at=null, asked_box=null; c.answer_id := null;
  end if;
  if hr >= 22 or hr < 7 or coalesce(g.hold_until > now(), false) then return; end if;
  if g.running and exists(select 1 from vestaboard.schedule where status='waiting' and at < now()+interval '60 minutes') then return; end if;
  if c.answer_id is not null then
    if c.answer_at > now() then return; end if;
    select * into i from vestaboard.feed_items where id=c.answer_id;
    update vestaboard.feed_cfg set answer_id=null, answer_at=null, asked_box=null;
    perform vestaboard.push('Trivia (answer)','feed',vestaboard.feed_draw(i,true),coalesce(array_to_string(vestaboard.wrap(vestaboard.board_text(i.answer),15,3),'|'),' '));
    return;
  end if;
  -- After a message from anywhere else, leave it up: 10 minutes, or 30 for mail and reminders. After a failure, wait 30.
  if last.id is not null and last.created_at > now() - (case when last.status='failed' then interval '30 minutes' when last.source='feed' then interval '2 minutes'
      when last.source in ('remote','schedule') then interval '10 minutes' else interval '30 minutes' end) then return; end if;
  if (select max(last_at) from vestaboard.feeds) > now() - make_interval(mins => c.every, secs => -20) then return; end if;
  for s in select * from vestaboard.feeds where is_on order by last_at nulls first, sort loop
    i := vestaboard.feed_next(s.id);
    continue when i.id is null;
    update vestaboard.feed_items set shown_at=now() where id=i.id;
    update vestaboard.feeds set last_at=now() where id=s.id;
    perform vestaboard.push(s.name,'feed',vestaboard.feed_draw(i),coalesce(array_to_string(vestaboard.wrap(vestaboard.board_text(i.body),15,3),'|'),' '));
    if s.id='trivia' then
      update vestaboard.feed_cfg set answer_id=i.id, answer_at=now()+interval '170 seconds', asked_box=(select max(id) from vestaboard.outbox);
    end if;
    return;
  end loop;
end $$;

-- The app's switchboard, for the admin only, the same check as private.board().
create function private.board_feeds(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not exists (select 1 from private.app_admins where user_id = (select auth.uid())) then raise exception 'not allowed' using errcode='42501'; end if;
  if p ? 'id' then update vestaboard.feeds set is_on=(p->>'on')::boolean where id=p->>'id'; end if;
  if p ? 'every' then update vestaboard.feed_cfg set every=(p->>'every')::int; end if;
  return jsonb_build_object('every',(select every from vestaboard.feed_cfg),
    'feeds',(select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'note',s.note,'on',s.is_on,'error',s.error,
      'next',(select jsonb_agg(jsonb_build_object('f',vestaboard.feed_draw(i),'a',case when i.answer is not null then vestaboard.feed_draw(i,true) end))
        from (select * from vestaboard.feed_items x where x.feed=s.id and (x.feed<>'news' or x.born > now()-interval '18 hours') and (x.feed<>'trivia' or x.shown_at is null) order by random() limit 12) i)) order by s.sort) from vestaboard.feeds s));
end $$;
create function public.board_feeds(p jsonb default '{}') returns jsonb language sql set search_path='' as $$ select private.board_feeds(p); $$;
revoke all on function private.board_feeds(jsonb), public.board_feeds(jsonb) from public, anon;
grant execute on function private.board_feeds(jsonb), public.board_feeds(jsonb) to authenticated;
revoke all on vestaboard.feeds, vestaboard.feed_items, vestaboard.feed_reqs, vestaboard.feed_cfg from public, anon, authenticated;
revoke all on all functions in schema vestaboard from public, anon, authenticated;
select cron.schedule('vestaboard-feeds','* * * * *','select pg_sleep(5); select vestaboard.feed_tick()'); -- a few seconds after vestaboard-tick, so a reminder that just went up is seen

insert into vestaboard.feed_items(feed,head,body,credit) select * from (values
('sayings','ABSURDITY','A statement or belief manifestly inconsistent with one''s own opinion.','AMBROSE BIERCE'),
('sayings','ACCIDENT','An inevitable occurrence due to the action of immutable natural laws.','AMBROSE BIERCE'),
('sayings','ACCORDION','An instrument in harmony with the sentiments of an assassin.','AMBROSE BIERCE'),
('sayings','ACHIEVEMENT','The death of endeavor and the birth of disgust.','AMBROSE BIERCE'),
('sayings','ACQUAINTANCE','A person whom we know well enough to borrow from, but not well enough to lend to.','AMBROSE BIERCE'),
('sayings','ACTUALLY','Perhaps; possibly.','AMBROSE BIERCE'),
('sayings','ADMIRATION','Our polite recognition of another''s resemblance to ourselves.','AMBROSE BIERCE'),
('sayings','ADORE','To venerate expectantly.','AMBROSE BIERCE'),
('sayings','AMBIDEXTROUS','Able to pick with equal skill a right-hand pocket or a left.','AMBROSE BIERCE'),
('sayings','APHORISM','Predigested wisdom.','AMBROSE BIERCE'),
('sayings','APPLAUSE','The echo of a platitude.','AMBROSE BIERCE'),
('sayings','ARCHITECT','One who drafts a plan of your house, and plans a draft of your money.','AMBROSE BIERCE'),
('sayings','AUCTIONEER','The man who proclaims with a hammer that he has picked a pocket with his tongue.','AMBROSE BIERCE'),
('sayings','BACKBITE','To speak of a man as you find him when he can''t find you.','AMBROSE BIERCE'),
('sayings','BAROMETER','An ingenious instrument which indicates what kind of weather we are having.','AMBROSE BIERCE'),
('sayings','BORE','A person who talks when you wish him to listen.','AMBROSE BIERCE'),
('sayings','BRAIN','An apparatus with which we think what we think.','AMBROSE BIERCE'),
('sayings','CABBAGE','A familiar kitchen-garden vegetable about as large and wise as a man''s head.','AMBROSE BIERCE'),
('sayings','CALLOUS','Gifted with great fortitude to bear the evils afflicting another.','AMBROSE BIERCE'),
('sayings','CLARIONET','An instrument of torture operated by a person with cotton in his ears.','AMBROSE BIERCE'),
('sayings','COMMENDATION','The tribute that we pay to achievements that resembles, but do not equal, our own.','AMBROSE BIERCE'),
('sayings','COMPULSION','The eloquence of power.','AMBROSE BIERCE'),
('sayings','CONGRATULATION','The civility of envy.','AMBROSE BIERCE'),
('sayings','CONGRESS','A body of men who meet to repeal laws.','AMBROSE BIERCE'),
('sayings','CONNOISSEUR','A specialist who knows everything about something and nothing about anything else.','AMBROSE BIERCE'),
('sayings','CONSULT','To seek another''s disapproval of a course already decided on.','AMBROSE BIERCE'),
('sayings','CRITIC','A person who boasts himself hard to please because nobody tries to please him.','AMBROSE BIERCE'),
('sayings','CYNIC','A blackguard whose faulty vision sees things as they are, not as they ought to be.','AMBROSE BIERCE'),
('sayings','DAWN','The time when men of reason go to bed.','AMBROSE BIERCE'),
('sayings','DAY','A period of twenty-four hours, mostly misspent.','AMBROSE BIERCE'),
('sayings','DEBT','An ingenious substitute for the chain and whip of the slave-driver.','AMBROSE BIERCE'),
('sayings','DELIBERATION','The act of examining one''s bread to determine which side it is buttered on.','AMBROSE BIERCE'),
('sayings','DIAGNOSIS','A physician''s forecast of the disease by the patient''s pulse and purse.','AMBROSE BIERCE'),
('sayings','DIPLOMACY','The patriotic art of lying for one''s country.','AMBROSE BIERCE'),
('sayings','DISCUSSION','A method of confirming others in their errors.','AMBROSE BIERCE'),
('sayings','DISTANCE','The only thing that the rich are willing for the poor to call theirs, and keep.','AMBROSE BIERCE'),
('sayings','DISTRESS','A disease incurred by exposure to the prosperity of a friend.','AMBROSE BIERCE'),
('sayings','DULLARD','A member of the reigning dynasty in letters and life.','AMBROSE BIERCE'),
('sayings','EAVESDROP','Secretly to overhear a catalogue of the crimes and vices of another or yourself.','AMBROSE BIERCE'),
('sayings','EGOTIST','A person of low taste, more interested in himself than in me.','AMBROSE BIERCE'),
('sayings','ENVY','Emulation adapted to the meanest capacity.','AMBROSE BIERCE'),
('sayings','ERUDITION','Dust shaken out of a book into an empty skull.','AMBROSE BIERCE'),
('sayings','FAMOUS','Conspicuously miserable.','AMBROSE BIERCE'),
('sayings','FASHION','A despot whom the wise ridicule and obey.','AMBROSE BIERCE'),
('sayings','FIB','A lie that has not cut its teeth.','AMBROSE BIERCE'),
('sayings','FIDELITY','A virtue peculiar to those who are about to be betrayed.','AMBROSE BIERCE'),
('sayings','FORK','An instrument used chiefly for the purpose of putting dead animals into the mouth.','AMBROSE BIERCE'),
('sayings','FRIENDLESS','Having no favors to bestow.','AMBROSE BIERCE'),
('sayings','FRIENDSHIP','A ship big enough to carry two in fair weather, but only one in foul.','AMBROSE BIERCE'),
('sayings','GLUTTON','A person who escapes the evils of moderation by committing dyspepsia.','AMBROSE BIERCE'),
('sayings','GOUT','A physician''s name for the rheumatism of a rich patient.','AMBROSE BIERCE'),
('sayings','HABIT','A shackle for the free.','AMBROSE BIERCE'),
('sayings','HAPPINESS','An agreeable sensation arising from contemplating the misery of another.','AMBROSE BIERCE'),
('sayings','HASH','There is no definition for this word - nobody knows what hash is.','AMBROSE BIERCE'),
('sayings','HATRED','A sentiment appropriate to the occasion of another''s superiority.','AMBROSE BIERCE'),
('sayings','HISTORIAN','A broad-gauge gossip.','AMBROSE BIERCE'),
('sayings','HOPE','Desire and expectation rolled into one.','AMBROSE BIERCE'),
('sayings','HURRY','The dispatch of bunglers.','AMBROSE BIERCE'),
('sayings','IMAGINATION','A warehouse of facts, with poet and liar in joint ownership.','AMBROSE BIERCE'),
('sayings','IMMIGRANT','An unenlightened person who thinks one country better than another.','AMBROSE BIERCE'),
('sayings','INADMISSIBLE','Not competent to be considered.','AMBROSE BIERCE'),
('sayings','INCUMBENT','A person of the liveliest interest to the outcumbents.','AMBROSE BIERCE'),
('sayings','KINDNESS','A brief preface to ten volumes of exaction.','AMBROSE BIERCE'),
('sayings','LAWYER','One skilled in circumvention of the law.','AMBROSE BIERCE'),
('sayings','LEARNING','The kind of ignorance distinguishing the studious.','AMBROSE BIERCE'),
('sayings','LITIGATION','A machine which you go into as a pig and come out of as a sausage.','AMBROSE BIERCE'),
('sayings','LONGEVITY','Uncommon extension of the fear of death.','AMBROSE BIERCE'),
('sayings','MAGNET','Something acted upon by magnetism.','AMBROSE BIERCE'),
('sayings','MAGNETISM','Something acting upon a magnet.','AMBROSE BIERCE'),
('sayings','MAUSOLEUM','The final and funniest folly of the rich.','AMBROSE BIERCE'),
('sayings','MAYONNAISE','One of the sauces which serve the French in place of a state religion.','AMBROSE BIERCE'),
('sayings','MISFORTUNE','The kind of fortune that never misses.','AMBROSE BIERCE'),
('sayings','MONDAY','In Christian countries, the day after the baseball game.','AMBROSE BIERCE'),
('sayings','MONEY','A blessing that is of no advantage to us excepting when we part with it.','AMBROSE BIERCE'),
('sayings','MORE','The comparative degree of too much.','AMBROSE BIERCE'),
('sayings','NOISE','A stench in the ear.','AMBROSE BIERCE'),
('sayings','NONSENSE','The objections that are urged against this excellent dictionary.','AMBROSE BIERCE'),
('sayings','NOTORIETY','The fame of one''s competitor for public honors.','AMBROSE BIERCE'),
('sayings','NOVEL','A short story padded.','AMBROSE BIERCE'),
('sayings','OBSOLETE','No longer used by the timid.','AMBROSE BIERCE'),
('sayings','OMEN','A sign that something will happen if nothing happens.','AMBROSE BIERCE'),
('sayings','OPPORTUNITY','A favorable occasion for grasping a disappointment.','AMBROSE BIERCE'),
('sayings','OPTIMIST','A proponent of the doctrine that black is white.','AMBROSE BIERCE'),
('sayings','OUTDO','To make an enemy.','AMBROSE BIERCE'),
('sayings','OVERWORK','A dangerous disorder affecting high public functionaries who want to go fishing.','AMBROSE BIERCE'),
('sayings','OWE','To have (and to hold) a debt.','AMBROSE BIERCE'),
('sayings','PATIENCE','A minor form of despair, disguised as a virtue.','AMBROSE BIERCE'),
('sayings','PHILOSOPHY','A route of many roads leading from nowhere to nothing.','AMBROSE BIERCE'),
('sayings','PHOTOGRAPH','A picture painted by the sun without instruction in art.','AMBROSE BIERCE'),
('sayings','PIANO','A parlor utensil for subduing the impenitent visitor.','AMBROSE BIERCE'),
('sayings','PIE','An advance agent of the reaper whose name is Indigestion.','AMBROSE BIERCE'),
('sayings','PLAN','To bother about the best method of accomplishing an accidental result.','AMBROSE BIERCE'),
('sayings','PLATITUDE','The fundamental element and special glory of popular literature.','AMBROSE BIERCE'),
('sayings','POLITENESS','The most acceptable hypocrisy.','AMBROSE BIERCE'),
('sayings','POSITIVE','Mistaken at the top of one''s voice.','AMBROSE BIERCE'),
('sayings','PREHISTORIC','Belonging to an early period and a museum.','AMBROSE BIERCE'),
('sayings','PREJUDICE','A vagrant opinion without visible means of support.','AMBROSE BIERCE'),
('sayings','PRICE','Value, plus a reasonable sum for the wear and tear of conscience in demanding it.','AMBROSE BIERCE'),
('sayings','QUOTATION','The act of repeating erroneously the words of another.','AMBROSE BIERCE'),
('sayings','RASH','Insensible to the value of our advice.','AMBROSE BIERCE'),
('sayings','REALITY','The dream of a mad philosopher.','AMBROSE BIERCE'),
('sayings','RECOLLECT','To recall with additions something not previously known.','AMBROSE BIERCE'),
('sayings','RECONSIDER','To seek a justification for a decision already made.','AMBROSE BIERCE'),
('sayings','REPARTEE','Prudent insult in retort.','AMBROSE BIERCE'),
('sayings','RESIDENT','Unable to leave.','AMBROSE BIERCE'),
('sayings','RESOLUTE','Obstinate in a course that we approve.','AMBROSE BIERCE'),
('sayings','RIOT','A popular entertainment given to the military by innocent bystanders.','AMBROSE BIERCE'),
('sayings','SAINT','A dead sinner revised and edited.','AMBROSE BIERCE'),
('sayings','SCRIBBLER','A professional writer whose views are antagonistic to one''s own.','AMBROSE BIERCE'),
('sayings','SELF-ESTEEM','An erroneous appraisement.','AMBROSE BIERCE'),
('sayings','SELF-EVIDENT','Evident to one''s self and to nobody else.','AMBROSE BIERCE'),
('sayings','SELFISH','Devoid of consideration for the selfishness of others.','AMBROSE BIERCE'),
('sayings','TALK','To commit an indiscretion without temptation, from an impulse without purpose.','AMBROSE BIERCE'),
('sayings','TEETOTALER','One who abstains from strong drink, sometimes totally, sometimes tolerably totally.','AMBROSE BIERCE'),
('sayings','TRUTHFUL','Dumb and illiterate.','AMBROSE BIERCE'),
('sayings','VIRTUES','Certain abstentions.','AMBROSE BIERCE'),
('sayings','YANKEE','In Europe, an American.','AMBROSE BIERCE'),
('sayings','YEAR','A period of three hundred and sixty-five disappointments.','AMBROSE BIERCE'),
('sayings','','Few things are harder to put up with than the annoyance of a good example.','MARK TWAIN'),
('sayings','','Nothing so needs reforming as other people''s habits.','MARK TWAIN'),
('sayings','','When angry, count four; when very angry, swear.','MARK TWAIN'),
('sayings','','As to the adjective: when in doubt, strike it out.','MARK TWAIN'),
('sayings','','Tell the truth or trump - but get the trick.','MARK TWAIN'),
('sayings','','It was wonderful to find America, but it would have been more wonderful to miss it.','MARK TWAIN'),
('sayings','','It is better to be a young June bug than an old bird of paradise.','MARK TWAIN'),
('sayings','','One of the most striking differences between a cat and a lie is that a cat has only nine lives.','MARK TWAIN'),
('sayings','','Cauliflower is nothing but cabbage with a college education.','MARK TWAIN'),
('sayings','','Adam and Eve had many advantages, but the principal one was, that they escaped teething.','MARK TWAIN'),
('facts','','Sanford Katz was cited for contempt of court for being too sarcastic.',''),
('facts','','A Japanese newspaper once distributed newspapers made of kelp.',''),
('facts','','A newly sold Manhattan warehouse needed seven months to thaw out before it could be used.',''),
('facts','','Roast turkey probably became associated with Thanksgiving only around 1800.',''),
('facts','','Certain species of African ants farm other insects for direct consumption.',''),
('facts','','Geoffrey of Sergines ruled Acre as the lieutenant of the regent of the regent of the king of Jerusalem.',''),
('facts','','Philosophers have discussed whether a hole in a cheese is an entity.',''),
('facts','','The Morgantown Mall domain name was registered in Brazil until the mall complained.',''),
('facts','','Bill Meier spoke for 43 hours almost without pause to fight a bill.',''),
('facts','','Recipes for scripture cakes include steps like "add 6 Jeremiah 17:11"',''),
('facts','','Hungary has an EU-funded forest canopy walkway around which the forest was cut down.',''),
('facts','','The highest scoring game in NFL history, where 113 points were scored, was "a great defensive battle"',''),
('facts','','Yamaji Aizan dropped out of his school to teach there.',''),
('facts','','A well-performing racehorse inspired an Australian slang term for "slow-witted"',''),
('facts','','The flag of Tuvalu was changed three times in under two years.',''),
('facts','','Captain Cook brought carrot jam on his voyages in hopes that it would prevent scurvy.',''),
('facts','','Joséphine Pencalet won an election 19 years before women were allowed to vote in France.',''),
('facts','','The city of Busan appointed a shark as an honorary ambassador.',''),
('facts','','Tillie Voss allegedly responded to a toothache by running head first into a wall of cinder blocks.',''),
('facts','','The Singaporean government launched a dating service for civil servants.',''),
('facts','','Frank Lloyd Wright decided to continue building a house on a fault line despite warnings from a geologist neighbor.',''),
('facts','','The Canadian Space Agency developed Canasnack, an oatmeal cookie made solely out of Canadian ingredients.',''),
('facts','','The Apollo 11 astronauts were added to the Hollywood Walk of Fame for their contributions to the television industry.',''),
('facts','','Mexico City''s annual Day of the Dead Parade was inspired by a fictional Day of the Dead parade in the 2015 film Spectre.',''),
('facts','','Some people in Britain once paid sin-eaters to eat funeral food.',''),
('facts','','A South Korean civil servant made his city''s YouTube channel go viral by ignoring instructions from his superiors.',''),
('facts','','A man spent four years trying to make his song "Ode to Massachusetts" the official state ode.',''),
('facts','','Qi Zai is the world''s only brown-and-white giant panda living in captivity.',''),
('facts','','Automobiles were banned from 1900 to 1925 in the Swiss canton of Grisons.',''),
('facts','','The supposed lake associated with El Dorado appeared on European maps of Guiana even though no European had seen it.',''),
('facts','','Homebuilding company CEO Sheryl Palmer resigned from her role for just one day before returning.',''),
('facts','','In the 1980s, a baby grand piano was assembled at the top of a mountain in the Mount Bonaparte Lookout.',''),
('facts','','Cheetahs were once commonly tamed as hunting companions.',''),
('facts','','The London Life Building included four bowling alleys for employees.',''),
('facts','','James Buchanan wrote his own presidential memoir despite paying a friend $7,000 to write a biography of him.',''),
('facts','','There is a Korean Peninsula within the Korean Peninsula.',''),
('facts','','A New York City mansion once had a tunnel to the Hudson River.',''),
('facts','','The next series of euro banknotes will feature either people or birds, but not both.',''),
('facts','','Subscribers chipped in $1 per week to buy a New York City suburb.',''),
('facts','','Boston City Hall has been compared to Lenin''s Mausoleum, an inverted Lincoln Memorial, and a packing crate.',''),
('facts','','Ko Arimatsu witnessed an asteroid impact on Jupiter using a telescope that he built out of boredom.',''),
('facts','','A Creamoata promotion involved dropping silver spoons with parachutes over towns from an aeroplane.',''),
('facts','','Antiques dealer Obadiah Sypher used an ax to destroy forgeries on the street.',''),
('facts','','Workers digging a utility tunnel in New York City accidentally created geysers.',''),
('facts','','The development of the Washington, D.C., suburb of Reston was led in part by an alleged Soviet spy.',''),
('facts','','In 2021, live yeast was retrieved from beer lost in a shipwreck 126 years before.',''),
('facts','','The steel frame of a Manhattan skyscraper was completed in 22 workdays.',''),
('facts','','The steam locomotive Rocket went through a window of the Franklin Institute in Philadelphia.',''),
('facts','','The designer of the Baranof totem pole did not mean to depict a naked Russian man.',''),
('facts','','John M. Klineberg commuted to NASA in a Corvette Stingray every day until his retirement.',''),
('facts','','Glass-fronted buildings with angled walls and sloped projecting roofs are uniquely associated with ice cream stands.',''),
('facts','','Raymond of Poitiers did not want to win a siege, so he played dice in his tent instead.',''),
('facts','','Erskine Caldwell once wrote that he had been denied lodging at Hotel Mark Twain because he was a writer.',''),
('facts','','The Hotel Marcel has been called both Connecticut''s ugliest building and one of New England''s best hotels.',''),
('facts','','A French soldier''s room has not been touched since World War I.',''),
('facts','','A replica of an Olmec head crushed a Tesla.',''),
('facts','','Detective Barbie could say 50,000 different player names in 1998.',''),
('facts','','Chernobyl and Pripyat have not lost their city status even though they are abandoned.',''),
('facts','','Vietnamese cattle herder Sô Y Tiết won a Latin Grammy Award.',''),
('facts','','Only five words are known from the extinct Tabancale language of Peru and Ecuador.',''),
('facts','','When Chris Williams showed Elizabeth II his church''s narwhal tusk, she reportedly said that she had a longer one.',''),
('facts','','Three companies settled U.S. government claims that they manipulated the Wall Street of Eggs.',''),
('facts','','A church in San Francisco begins weekly services by sounding a conch shell.',''),
('facts','','The United States Supreme Court is not the Highest Court in the Land.',''),
('facts','','The Green Bay Packers'' second stadium was built using wood from its first stadium.',''),
('facts','','A prosecutor can get a grand jury to indict a sandwich, but not a sandwich thrower.',''),
('facts','','A petition to restrict the sale of fireworks in New Zealand included 80,000 pawprints.',''),
('facts','','A Japanese ministry promotes eating salmon on Christmas.',''),
('facts','','A website has ranked a giant Santa statue as the world''s most "unintentionally creepy Christmas ornament"',''),
('facts','','A restaurant hired Frank Deig to eat its food.',''),
('facts','','Gynecologist James Findley Nolan delivered babies and, on one occasion, an atomic bomb.',''),
('facts','','YouTuber Laura Kampf got millions of views on a video in which she built a project that did not work.',''),
('facts','','A New York railroad once operated a special train to a former train station so that people could see model trains.',''),
('facts','','An American government database was named after a rock band.',''),
('facts','','Paul Revere''s daughter had a portrait of him revised, as it depicted him dressed informally.',''),
('facts','','Bob Comfort, an atheist, made up a religion when ordered to pick one while serving in the United States military.',''),
('facts','','More than 30 women claimed to have gone into labor within 24 hours of eating a Labor Inducer.',''),
('facts','','HMAS Emu once rescued a cigarette-smoking chimpanzee and his magician owner.',''),
('facts','','Harvard''s first modern feeder school cost twice as much as Harvard itself.',''),
('facts','','An Arizona TV station put a satellite dish in a vacant swimming pool.',''),
('facts','','A 1924 derailment at Stoughton station was caused by two boys who wanted to "see a real train wreck"',''),
('facts','','In 1959 many Americans refused to have cranberry sauce with their Thanksgiving dinner.',''),
('facts','','Pope Donus II never existed, despite being praised for his honorable conduct by later historians.',''),
('facts','','Topsy was the longest-surviving member of the United States Camel Corps.',''),
('facts','','Pope Leo XIV was the editor-in-chief of his high school yearbook.',''),
('facts','','Greg Jensen went from world cow dung throwing champion to playing in the NFL.',''),
('facts','','A stray dog named Argo visited the ruins of Pompeii daily for 15 years and was considered its "guardian"',''),
('facts','','One night on the planet Venus lasts just over 58 full days on Earth.',''),
('facts','','The Meitetsu Okoshi Line was closed because there were too many users.',''),
('facts','','Playwright Jason Grote was involved in releasing 10,000 crickets in New York City.',''),
('facts','','The two women athletes Liechtenstein sent to the 1976 Summer Olympics were twins.',''),
('facts','','Costa Rica''s most famous bull killed two men and loved mangos.',''),
('facts','','A public toilet in Paris is a French national heritage site.',''),
('facts','','The Oregon Garden obtained the Gordon House because of a misunderstanding.',''),
('facts','','Herbert Jacobs and his wife paid off the architect''s fee for their house by charging visitors admission.',''),
('facts','','Thelma Adams protested milk quotas in the United Kingdom by sitting in a bathtub of milk, while dressed as Cleopatra.',''),
('facts','','A Japanese governor wore a pregnancy simulation suit to encourage men to help out their wives at home.',''),
('facts','','Hannah Fry used mathematics to compare Elizabeth II''s Christmas messages with the lyrics of Snoop Dogg.',''),
('facts','','In one year, 166,000 people visited a three-bedroom house with a garage that stood amid New York City''s skyscrapers.',''),
('facts','','Many people from Madagascar change their names multiple times during their lives.',''),
('facts','','Ancient Greek playwrights could use a rolling platform to bring scenery or corpses onto the stage.',''),
('facts','','Swiss painter Alois Lichtsteiner signs his works as "OHMSTAL" because he finds it "a beautiful word"',''),
('facts','','Wile E. Coyote was inspired by Japanese paintings.',''),
('facts','','Some commuters rowed boats to get to a train station in New York City in the early 20th century.',''),
('facts','','The Great Pumpkin Mystery has never been solved.',''),
('facts','','Junior archaeologists used to ask John Papadimitriou to walk over their sites for good luck.',''),
('facts','','Actor Pierce Wallace was inducted into ESPN''s Fan Hall of Fame for attending college football games dressed as the Joker.','')
) v(feed,head,body,credit) on conflict do nothing;
