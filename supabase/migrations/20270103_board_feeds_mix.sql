-- Feeds, second pass: sayings from many voices, news from six sources, and no voice or source twice in a row.
-- Safe to run twice. Keeps what is on, what is off, and how often. The first bank is in 20270102_board_feeds.sql.
-- Sayings are word for word from public domain books on Project Gutenberg: Twain (Following the Equator, Pudd'nhead Wilson), Wilde's plays
-- and Dorian Gray, Franklin (Way to Wealth), The Lincoln Year-Book, Rogers (Illiterate Digest, Peace Conference), Carroll, Austen, Thoreau
-- (Walden), Emerson (Essays), Shaw (Maxims for Revolutionists), Chesterton Calendar, La Rochefoucauld, Bartlett's Familiar Quotations,
-- Kelly's Proverbs of All Nations, Marcus Aurelius, Confucius, Bierce. Only capitals, end stops and old spellings like to-day are changed.
begin;
create table if not exists vestaboard.feed_sources(url text primary key, name text not null, keep interval not null, error text);
insert into vestaboard.feed_sources values
('https://feeds.bbci.co.uk/news/world/us_and_canada/rss.xml','BBC NEWS','18 hours'),
('https://feeds.bbci.co.uk/news/world/rss.xml','BBC NEWS','18 hours'),
('https://www.cbsnews.com/latest/rss/main','CBS NEWS','18 hours'),
('https://www.pbs.org/newshour/feeds/rss/headlines','PBS NEWS','18 hours'),
('https://www.espn.com/espn/rss/news','ESPN','18 hours'),
('https://idahocapitalsun.com/feed/','IDAHO CAPITAL SUN','3 days'),
('https://www.sciencedaily.com/rss/top/science.xml','SCIENCE DAILY','4 days')
on conflict (url) do update set name=excluded.name, keep=excluded.keep;
revoke all on vestaboard.feed_sources from public, anon, authenticated;
alter table vestaboard.feed_reqs add column if not exists url text;
alter table vestaboard.feed_items add column if not exists fresh_until timestamptz;
-- Everything loaded before this change came from the BBC.
update vestaboard.feed_items set head='BBC NEWS', fresh_until=born+interval '18 hours' where feed='news' and head='';
update vestaboard.feeds set note='BBC, CBS, PBS, ESPN, Idaho, science', asked_at=null, error=null,
  urls=(select array_agg(url) from vestaboard.feed_sources) where id='news';
update vestaboard.feeds set note='Twain, Lincoln, Wilde, old proverbs' where id='sayings';

-- One item as board text: heading on top, who said it at the bottom.
create or replace function vestaboard.feed_draw(i vestaboard.feed_items, p_answer boolean default false) returns text language plpgsql immutable set search_path='' as $$
declare h text := case when p_answer then 'ANSWER' when i.feed='trivia' then 'TRIVIA' else vestaboard.board_text(i.head) end;
  a text[]; n int; must boolean := i.feed='news' or (i.feed='sayings' and coalesce(i.head,'') <> '');
begin
  a := vestaboard.wrap(vestaboard.board_text(case when p_answer then i.answer else i.body end), 22, case when p_answer or i.feed='news' then 4 when must then 5 else 6 end);
  if a is null then return null; end if;
  n := cardinality(a);
  if h <> '' and n <= 4 then a := array[h,'']||a; n := n+2; elsif must then a := h||a; n := n+1; end if;
  if i.credit <> '' and n <= 4 then a := a||array['','- '||i.credit]; elsif i.credit <> '' and n = 5 then a := a||('- '||i.credit); end if;
  return array_to_string(a,'|');
end $$;

-- Whose words an item is: the source of a headline, the author of a saying.
create or replace function vestaboard.feed_voice(i vestaboard.feed_items) returns text language sql immutable set search_path='' as $$
  select case i.feed when 'news' then i.head when 'sayings' then i.credit else '' end $$;

-- Two headlines about the same story: they share three or more long words.
create or replace function vestaboard.same_story(a text, b text) returns boolean language sql immutable set search_path='' as $$
  select count(*) >= 3 from (select m[1] from regexp_matches(lower(a),'([a-z0-9]{5,})','g') m intersect select m[1] from regexp_matches(lower(b),'([a-z0-9]{5,})','g') m) x $$;

-- What a feed would show next. The voice heard longest ago goes first, so none comes up twice in a row while another has something to say.
create or replace function vestaboard.feed_next(p_feed text) returns vestaboard.feed_items language sql stable set search_path='' as $$
  select i from vestaboard.feed_items i
    left join (select vestaboard.feed_voice(x) voice, max(x.shown_at) heard from vestaboard.feed_items x where x.feed=p_feed group by 1) v on v.voice=vestaboard.feed_voice(i)
  where i.feed=p_feed
    and (i.shown_at is null or (p_feed in ('sayings','facts') and i.shown_at < now()-interval '5 days'))
    and (p_feed<>'news' or (i.fresh_until > now() and not exists (select 1 from vestaboard.feed_items s
      where s.feed='news' and s.shown_at > now()-interval '2 days' and vestaboard.same_story(s.body,i.body))))
  order by v.heard nulls first, i.shown_at nulls first, case when p_feed='news' then i.born end desc, md5(i.id::text) limit 1 $$;

-- Ask the outside services for more. Runs only for feeds that are on, or once so there is something to preview.
create or replace function vestaboard.feed_ask() returns void language plpgsql set search_path='' as $$
declare s record; u text;
begin
  for s in select * from vestaboard.feeds x where cardinality(x.urls) > 0 and coalesce(x.asked_at < now()-x.every, true)
      and (x.is_on or x.asked_at is null) and (x.id<>'trivia' or (select count(*) from vestaboard.feed_items where feed='trivia' and shown_at is null) < 15) loop
    foreach u in array s.urls loop insert into vestaboard.feed_reqs(id,feed,url) values (net.http_get(url:=u, timeout_milliseconds:=20000), s.id, u); end loop;
    update vestaboard.feeds set asked_at=now() where id=s.id;
  end loop;
end $$;

-- Take in the answers. A bad reply is noted on its source and never stops the others.
create or replace function vestaboard.feed_take() returns void language plpgsql set search_path='' as $$
declare r record;
begin
  for r in select q.feed, q.id, q.url, c.name, c.keep, h.status_code, h.content from vestaboard.feed_reqs q join net._http_response h on h.id=q.id
      left join vestaboard.feed_sources c on c.url=q.url loop
    delete from vestaboard.feed_reqs where id=r.id;
    begin
      if r.status_code is distinct from 200 then raise exception 'answered %', coalesce(r.status_code::text,'nothing'); end if;
      if r.feed='news' then
        -- Whole headlines only: features, explainers, rankings, video and picture links, and deaths and violence are left out.
        insert into vestaboard.feed_items(feed,head,body,born,fresh_until)
          select 'news', coalesce(r.name,'BBC NEWS'), t, d, d+coalesce(r.keep,interval '18 hours')
          from (select btrim((xpath('/item/title/text()',x))[1]::text) t0, ((xpath('/item/pubDate/text()',x))[1]::text)::timestamptz d
            from unnest(xpath('//item', regexp_replace(ltrim(r.content,E'\uFEFF \n\r\t'),'^<\?xml[^>]*\?>','')::xml)) x) y,
            lateral (select replace(replace(replace(replace(regexp_replace(y.t0,'^<!\[CDATA\[(.*)\]\]>$','\1'),'&lt;','<'),'&gt;','>'),'&quot;','"'),'&amp;','&') t) z
          where t !~* '^(watch|listen|in pictures|photos?|why|how|what|who|when|where|is|are|can|could|should|the papers|your|inside|meet|a look|download|opinion|news wrap|here''?s|follow|live|ranking|best|top|[0-9]+ (things|ways|best|teams|players))\y'
            and t !~ '^[''"‘“]' and t !~ '\?' and d > now()-coalesce(r.keep,interval '18 hours')
            and t !~* '\y(live updates|newsletter|podcast|power rankings?|rankings|bracketology|predict\w*|odds|best bets|mock draft|fantasy|grades|takeaways|transcript|full episode|horoscope)\y'
            and t !~* '\y(kill\w*|dead|deadly|death\w*|dies|died|dying|murder\w*|homicide\w*|manslaughter|slain|fatal\w*|shot|shoot\w*|gunm[ae]n|gunfire|stab\w*|rap(e|ed|es|ist|ists)|sex\w*|penis\w*|semen|suicid\w*|bomb\w*|missiles?|airstrikes?|massacre|abus\w*|assault\w*|attack\w*|behead\w*|tortur\w*|hang(ed|ing)|bodies|body|corpse\w*|drown\w*|overdos\w*|hostages?|execut(ed|ion|ions))\y'
          on conflict do nothing;
      else
        insert into vestaboard.feed_items(feed,body,answer)
          select 'trivia', e->'question'->>'text', e->>'correctAnswer' from jsonb_array_elements(r.content::jsonb) e
          where e->'question'->>'text' !~* '\y(of these|the following|which of|what does .* look like)\y' and coalesce(e->>'isNiche','false')='false'
          on conflict do nothing;
      end if;
      delete from vestaboard.feed_items i where i.feed=r.feed and i.shown_at is null
        and (vestaboard.feed_draw(i) is null or (i.feed='trivia' and vestaboard.feed_draw(i,true) is null));
      update vestaboard.feed_sources set error=null where url=r.url;
      update vestaboard.feeds set error=null where id=r.feed;
    exception when others then
      update vestaboard.feed_sources set error=left(sqlerrm,200) where url=r.url;
      -- The app only hears about it when nothing in the feed is answering.
      update vestaboard.feeds f set error=left(sqlerrm,200) where id=r.feed
        and not exists (select 1 from vestaboard.feed_sources c where c.url=any(f.urls) and c.error is null);
    end;
  end loop;
  delete from vestaboard.feed_items where feed='news' and fresh_until < now()-interval '2 days';
end $$;

-- The app's switchboard, for the admin only. Previews deal one item from each voice before any voice repeats.
create or replace function private.board_feeds(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not exists (select 1 from private.app_admins where user_id = (select auth.uid())) then raise exception 'not allowed' using errcode='42501'; end if;
  if p ? 'id' then update vestaboard.feeds set is_on=(p->>'on')::boolean where id=p->>'id'; end if;
  if p ? 'every' then update vestaboard.feed_cfg set every=(p->>'every')::int; end if;
  -- Opening the app refreshes the headlines to preview, even while News is off.
  update vestaboard.feeds set asked_at=null where id='news' and not is_on and asked_at < now()-interval '1 hour';
  return jsonb_build_object('every',(select every from vestaboard.feed_cfg),
    'feeds',(select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'note',s.note,'on',s.is_on,'error',s.error,
      'next',(select jsonb_agg(jsonb_build_object('f',vestaboard.feed_draw(z.i),'a',case when (z.i).answer is not null then vestaboard.feed_draw(z.i,true) end) order by turn, mix)
        from (select x i, random() mix, row_number() over (partition by vestaboard.feed_voice(x) order by random()) turn from vestaboard.feed_items x
          where x.feed=s.id and (x.feed<>'news' or x.fresh_until > now()) and (x.feed<>'trivia' or x.shown_at is null) order by turn, mix limit 12) z)) order by s.sort) from vestaboard.feeds s));
end $$;
revoke all on function vestaboard.feed_voice(vestaboard.feed_items), vestaboard.same_story(text,text) from public, anon, authenticated;

create temp table new_sayings(head text, body text, credit text) on commit drop;
insert into new_sayings values
('','Truth is the most valuable thing we have. Let us economize it.','MARK TWAIN'),
('','The man with a new idea is a Crank until the idea succeeds.','MARK TWAIN'),
('','Man is the Only Animal that Blushes. Or needs to.','MARK TWAIN'),
('','Let us be thankful for the fools. But for them the rest of us could not succeed.','MARK TWAIN'),
('','There are several good protections against temptations, but the surest is cowardice.','MARK TWAIN'),
('','Wrinkles should merely indicate where smiles have been.','MARK TWAIN'),
('','Few things are harder to put up with than the annoyance of a good example.','MARK TWAIN'),
('','Nothing so needs reforming as other people''s habits.','MARK TWAIN'),
('','When angry, count four; when very angry, swear.','MARK TWAIN'),
('','The truth is rarely pure and never simple.','OSCAR WILDE'),
('','I never travel without my diary. One should always have something sensational to read in the train.','OSCAR WILDE'),
('','The only way to get rid of a temptation is to yield to it.','OSCAR WILDE'),
('','Nowadays people know the price of everything and the value of nothing.','OSCAR WILDE'),
('','A man cannot be too careful in the choice of his enemies.','OSCAR WILDE'),
('','I like men who have a future and women who have a past.','OSCAR WILDE'),
('','To love oneself is the beginning of a lifelong romance.','OSCAR WILDE'),
('','I always pass on good advice. It is the only thing to do with it.','OSCAR WILDE'),
('','When the gods wish to punish us they answer our prayers.','OSCAR WILDE'),
('','Moderation is a fatal thing.','OSCAR WILDE'),
('','After a good dinner one can forgive anybody, even one''s own relations.','OSCAR WILDE'),
('','The Income Tax has made more Liars out of the American people than Golf has.','WILL ROGERS'),
('','You will have to look to the Washington dispatches from Congress for your humor.','WILL ROGERS'),
('','Creditors have better memories than debtors.','BEN FRANKLIN'),
('','Laziness travels so slowly, that Poverty soon overtakes him.','BEN FRANKLIN'),
('','A small leak will sink a great ship.','BEN FRANKLIN'),
('','God helps them that help themselves.','BEN FRANKLIN'),
('','Three removes are as bad as a fire.','BEN FRANKLIN'),
('','Experience keeps a dear school, but fools will learn in no other.','BEN FRANKLIN'),
('','There never was a good war or a bad peace.','BEN FRANKLIN'),
('','Everything''s got a moral, if only you can find it.','LEWIS CARROLL'),
('','Sometimes I''ve believed as many as six impossible things before breakfast.','LEWIS CARROLL'),
('','It''s a poor sort of memory that only works backwards.','LEWIS CARROLL'),
('','It takes all the running you can do, to keep in the same place.','LEWIS CARROLL'),
('','For what do we live, but to make sport for our neighbours, and laugh at them in our turn?','JANE AUSTEN'),
('','I could easily forgive his pride, if he had not mortified mine.','JANE AUSTEN'),
('','Beware of all enterprises that require new clothes.','HENRY DAVID THOREAU'),
('','Our life is frittered away by detail.','HENRY DAVID THOREAU'),
('','I would rather sit on a pumpkin and have it all to myself, than be crowded on a velvet cushion.','HENRY DAVID THOREAU'),
('','Time is but the stream I go a-fishing in.','HENRY DAVID THOREAU'),
('','A foolish consistency is the hobgoblin of little minds.','RALPH WALDO EMERSON'),
('','To be great is to be misunderstood.','RALPH WALDO EMERSON'),
('','The only way to have a friend is to be one.','RALPH WALDO EMERSON'),
('','In skating over thin ice, our safety is in our speed.','RALPH WALDO EMERSON'),
('','The Christian ideal has not been tried and found wanting. It has been found difficult; and left untried.','G.K. CHESTERTON'),
('','Do not do unto others as you would that they should do unto you. Their tastes may not be the same.','GEORGE BERNARD SHAW'),
('','He who can, does. He who cannot, teaches.','GEORGE BERNARD SHAW'),
('','Beware of the man who does not return your blow.','GEORGE BERNARD SHAW'),
('','Liberty means responsibility. That is why most men dread it.','GEORGE BERNARD SHAW'),
('','Though this be madness, yet there is method in ''t.','WILLIAM SHAKESPEARE'),
('','Lord, what fools these mortals be!','WILLIAM SHAKESPEARE'),
('','Misery acquaints a man with strange bedfellows.','WILLIAM SHAKESPEARE'),
('','There was never yet philosopher That could endure the toothache patiently.','WILLIAM SHAKESPEARE'),
('','Being in a ship is being in a jail, with the chance of being drowned.','SAMUEL JOHNSON'),
('','No man but a blockhead ever wrote except for money.','SAMUEL JOHNSON'),
('','Let us have faith that right makes might.','ABRAHAM LINCOLN'),
('','Hypocrisy is the homage vice pays to virtue.','LA ROCHEFOUCAULD'),
('','Everyone blames his memory, no one blames his judgment.','LA ROCHEFOUCAULD'),
('','The best kind of revenge is, not to become like unto them.','MARCUS AURELIUS'),
('','Rotten wood cannot be carved.','CONFUCIUS'),
('','In this world nothing is certain but death and taxes.','BEN FRANKLIN'),
('','When you have an elephant on hand, and he wants to run away, better let him run.','ABRAHAM LINCOLN'),
('','If I was less thin-skinned I should get along much better.','ABRAHAM LINCOLN'),
('','Give us a little more light, and a little less noise.','ABRAHAM LINCOLN'),
('','When I hear a man preach, I like to see him act as if he were fighting bees.','ABRAHAM LINCOLN'),
('','I don''t know anything about money. I never had enough of my own to fret me.','ABRAHAM LINCOLN'),
('','I have more pegs than holes to put them in.','ABRAHAM LINCOLN'),
('','I say "try," for if we never try, we never succeed.','ABRAHAM LINCOLN'),
('','It is not best to swap horses while crossing a stream.','ABRAHAM LINCOLN'),
('','Better give your path to a dog than to be bitten by him in contesting for the right.','ABRAHAM LINCOLN'),
('','The Lord prefers common-looking people. That is why he made so many of them.','ABRAHAM LINCOLN'),
('','We have all sufficient strength to support the misfortunes of others.','LA ROCHEFOUCAULD'),
('','We may forgive those who bore us, we cannot forgive those whom we bore.','LA ROCHEFOUCAULD'),
('','Nothing is given so profusely as advice.','LA ROCHEFOUCAULD'),
('','Grammar and I get along like a Russian and a bathtub.','WILL ROGERS'),
('','A man may have no bad habits and have worse.','MARK TWAIN'),
('','When in doubt, tell the truth.','MARK TWAIN'),
('','It is easier to stay out than get out.','MARK TWAIN'),
('','"Classic." A book which people praise and don''t read.','MARK TWAIN'),
('','In the first place God made idiots. This was for practice. Then He made School Boards.','MARK TWAIN'),
('','Cauliflower is nothing but cabbage with a college education.','MARK TWAIN'),
('','As to the adjective: when in doubt, strike it out.','MARK TWAIN'),
('','As if you could kill time without injuring eternity.','HENRY DAVID THOREAU'),
('','Every fish that escapes appears greater than it is.','TURKISH PROVERB'),
('','He who builds according to every man''s advice will have a crooked house.','DANISH PROVERB'),
('','A guest and a fish stink on the third day.','SPANISH PROVERB'),
('','The day you marry you kill or cure yourself.','SPANISH PROVERB'),
('','By the street of By-and-by one arrives at the house of Never.','SPANISH PROVERB'),
('','If you want to flog your dog say he ate the poker.','SPANISH PROVERB'),
('','A hungry man discovers more than a hundred lawyers.','SPANISH PROVERB'),
('','Muddy though it be, say not, ''Of this water I will not drink''.','SPANISH PROVERB'),
('','Ask the host if he has good wine.','ITALIAN PROVERB'),
('','No good lawyer ever goes to law.','ITALIAN PROVERB'),
('','A lean agreement is better than a fat lawsuit.','ITALIAN PROVERB'),
('','Every ten years one man has need of another.','ITALIAN PROVERB'),
('','He that cannot is always willing.','ITALIAN PROVERB'),
('','Silence was never written down.','ITALIAN PROVERB'),
('','Many are brave when the enemy flees.','ITALIAN PROVERB'),
('','It is easy to frighten a bull from the window.','ITALIAN PROVERB'),
('','Sit down and dangle your legs, and you will see your revenge.','ITALIAN PROVERB'),
('','Of judgment every one has a stock for sale.','ITALIAN PROVERB'),
('','New nets don''t catch old birds.','ITALIAN PROVERB'),
('','Late fruit keeps well.','GERMAN PROVERB'),
('','One ass nicknames another Longears.','GERMAN PROVERB'),
('','The sweetest grapes hang highest.','GERMAN PROVERB'),
('','Hunger is the best cook.','GERMAN PROVERB'),
('','Love your neighbour, but do not pull down the hedge.','GERMAN PROVERB'),
('','He is a bad shot who cannot find an excuse.','GERMAN PROVERB'),
('','''Every beginning is hard,'' as the thief said when he began by stealing an anvil.','GERMAN PROVERB'),
('','Never give advice unasked.','GERMAN PROVERB'),
('','Take-it-easy and Live-long are brothers.','GERMAN PROVERB'),
('','Unlaid eggs are uncertain chickens.','GERMAN PROVERB'),
('','Today must borrow nothing of tomorrow.','GERMAN PROVERB'),
('','It takes a good many shovelfuls of earth to bury the truth.','GERMAN PROVERB'),
('','An ass does not stumble twice over the same stone.','FRENCH PROVERB'),
('','He that has a good head does not want for hats.','FRENCH PROVERB'),
('','If youth knew! if age could!','FRENCH PROVERB'),
('','The absent are always in the wrong.','FRENCH PROVERB'),
('','Great thieves hang petty thieves.','FRENCH PROVERB'),
('','He that excuses himself accuses himself.','FRENCH PROVERB'),
('','Nothing is so burdensome as a secret.','FRENCH PROVERB'),
('','Between the hand and the mouth the soup is often spilt.','FRENCH PROVERB'),
('','Some threaten who are afraid.','FRENCH PROVERB'),
('','It is not the hen which cackles most that lays most eggs.','DUTCH PROVERB'),
('','Creaking carts last longest.','DUTCH PROVERB'),
('','Were fools silent they would pass for wise.','DUTCH PROVERB'),
('','Cry no herring till you have it in the net.','DUTCH PROVERB'),
('','When the cook and the butler fall out we shall know what is become of the butter.','DUTCH PROVERB'),
('','He that is at sea must either sail or sink.','DANISH PROVERB'),
('','Take help of many, counsel of few.','DANISH PROVERB'),
('','An honest man is not the worse because a dog barks at him.','DANISH PROVERB'),
('','There''s no catching trouts with dry breeches.','PORTUGUESE PROVERB'),
('','Marry, marry, and what about the housekeeping?','PORTUGUESE PROVERB'),
('','Give me the ass that carries me, rather than the horse that throws me.','PORTUGUESE PROVERB'),
('','The master bids the man, and the man bids the cat, and the cat bids its tail.','PORTUGUESE PROVERB'),
('','The morning is wiser than the evening.','RUSSIAN PROVERB'),
('','The burden is light on the shoulders of another.','RUSSIAN PROVERB'),
('','Make thyself a sheep, and the wolf is ready.','RUSSIAN PROVERB'),
('','With time a mulberry leaf becomes satin.','CHINESE PROVERB'),
('','Who is the greatest liar? He that talks most of himself.','CHINESE PROVERB'),
('','Every one rakes the embers to his own cake.','ARABIC PROVERB'),
('','If the sailors become too numerous the ship sinks.','ARABIC PROVERB'),
('','The remedy for hard times is to have patience.','ARABIC PROVERB'),
('','If my beard is burnt, others try to light their pipes at it.','TURKISH PROVERB'),
('BORE','A person who talks when you wish him to listen.','AMBROSE BIERCE'),
('BRAIN','An apparatus with which we think what we think.','AMBROSE BIERCE'),
('DAY','A period of twenty-four hours, mostly misspent.','AMBROSE BIERCE'),
('POSITIVE','Mistaken at the top of one''s voice.','AMBROSE BIERCE'),
('YEAR','A period of three hundred and sixty-five disappointments.','AMBROSE BIERCE');
delete from vestaboard.feed_items i where feed='sayings' and not exists (select 1 from new_sayings n where n.body=i.body and n.credit=i.credit);
insert into vestaboard.feed_items(feed,head,body,credit) select 'sayings',head,body,credit from new_sayings on conflict (feed,body) do nothing;
commit;
