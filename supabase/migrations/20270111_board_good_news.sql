-- News becomes good news only, from around the world. Safe to run twice, and it leaves every switch as it is.
-- Two locks: the sources publish nothing but good news, and a headline also has to say something good and nothing gloomy or political.
insert into vestaboard.feed_sources(url,name,keep) values
('https://www.goodnewsnetwork.org/category/news/world/feed/','GOOD NEWS NETWORK','60 days'),
('https://www.goodnewsnetwork.org/category/news/animals/feed/','GOOD NEWS NETWORK','60 days'),
('https://www.goodnewsnetwork.org/category/news/earth/feed/','GOOD NEWS NETWORK','60 days'),
('https://www.goodnewsnetwork.org/feed/','GOOD NEWS NETWORK','60 days'),
('https://squirrel-news.net/feed/','SQUIRREL NEWS','60 days'),
('https://www.positive.news/feed/','POSITIVE NEWS','60 days'),
('https://news.mongabay.com/feed/?post_type=post&feedtype=bulletpoints&topic=happy-upbeat-environmental','MONGABAY','90 days'),
('https://www.sunnyskyz.com/rss_tebow.php','SUNNY SKYZ','45 days')
on conflict (url) do update set name=excluded.name, keep=excluded.keep;
delete from vestaboard.feed_sources where name not in ('GOOD NEWS NETWORK','SQUIRREL NEWS','POSITIVE NEWS','MONGABAY','SUNNY SKYZ');
delete from vestaboard.feed_reqs where feed='news';
update vestaboard.feeds set note='Good news only, from around the world', asked_at=null, error=null, every='3 hours',
  urls=(select array_agg(url) from vestaboard.feed_sources) where id='news';

create or replace function vestaboard.news_ok(t text) returns boolean language sql immutable set search_path='' as $$
  select length(t) >= 20 and t ~ '\S+ \S+ \S+'
    -- something good has to happen in it
    and t ~* '\y(return(s|ed|ing)?|rescu\w*|sav(e|es|ed|ing)|restor\w*|rebuil\w*|reviv\w*|recover\w*|thriv\w*|flourish\w*|protect\w*|preserv\w*|sanctuar\w*|refuge|boost\w*|grow\w*|grew|bloom\w*|win|wins|won|award\w*|honou?r\w*|celebrat\w*|gift\w*|giv(es|en|ing)|gave|donat\w*|rais(es|ed|ing)|free|reunit\w*|united?|hope\w*|help\w*|hero\w*|joy\w*|kindness|smil\w*|hugs?|love\w*|adopt\w*|reopen\w*|opens?|comeback|bounceback|doubl\w*|triples?|miracle|discover\w*|unearth\w*|record|first|best|better|improv\w*|encouraging|success\w*|eliminat\w*|defeat\w*|triumph\w*|saved|cleared|clears|cleaner|cure[ds]?|breakthrough|solar|wind farm|welcom\w*|born|chicks|cubs|hatchlings|new home|teach\w*|graduat\w*|sing(s|ing)|volunteer\w*|surpris\w*|feeds?|inspir\w*|rises|halted|reclaim\w*|legally recognises|rewild\w*|conserv\w*|increas\w*|(malaria|emissions|hunger|poverty|pollution|deforestation|illiteracy)( \w+){0,4} (drops?|falls?|fell|down|low|lowest)|(drops?|falls?|fell|cuts?)( \w+){0,4} (malaria|emissions|hunger|poverty|pollution|deforestation|illiteracy))\y'
    -- whole stories only: no features, lists, teasers, quotes or questions
    and t !~* '^(watch|listen|in pictures|photos?|why|how|what|who|when|where|is|are|can|could|should|the papers|your|inside|meet|a look|download|opinion|news wrap|here''?s|follow|live|ranking|top|the [0-9]+|[0-9]+ (things|ways|best|teams|players|smart|feel-good|books))\y'
    and t !~ '^[''"‘“]' and t !~ '\?'
    and t !~* '\y(live|newsletter|podcast|webcam|commentary|horoscope|astrology|good news|annual report|we.?re reading|transcript|full episode|movies|recipes|what happens next|did next|changed (her|his|their|everything)|scientists confirm|concerns?|urges?|despite)\y'
    -- nothing gloomy
    and t !~* '\y(kill\w*|dead|deadly|death\w*|dies|died|dying|murder\w*|homicide\w*|manslaughter|slain|fatal\w*|mortality|shot|shoot\w*|gun\w*|stab\w*|rap(e|ed|es|ist|ists)|sex\w*|strip.club\w*|penis\w*|semen|pee|poop|suicid\w*|bomb\w*|explosi\w*|missiles?|airstrikes?|massacre|genocide|abus\w*|assault\w*|attack\w*|tortur\w*|hang(ed|ing)|bodies|body|corpse\w*|tombs?|jawbone|drown\w*|overdos\w*|drugs?|hostages?|execut(ed|ion|ions)|cancer\w*|tumou?rs?|disease\w*|dementia|alzheimer\w*|illness\w*|sick|paraly[sz]ed|amput\w*|injur\w*|wound\w*|orphan\w*|widow\w*|grief|griev\w*|mourn\w*|funeral|losing|loses|victims?|tragi\w*|traum\w*|disaster\w*|tsunami\w*|earthquake\w*|hurricane\w*|tornado\w*|flood\w*|burn(ing|ed|s)?|fires?|wildfires?|fireball|famine|drought\w*|crisis|crises|collaps\w*|crash\w*|accident\w*|inevitable|warn\w*|threat|threats|threatens|fear\w*|terror\w*|isis|war|wars|wartime|war-torn|truce|ceasefire|troops|military|weapons?|racial|racis\w*|crime\w*|criminal\w*|theft|thie(f|ves)|steal\w*|stole|stolen|prison\w*|inmates?|jail\w*|arrest\w*|wrongful\w*|convict\w*|court|lawsuit\w*|poach\w*|vandal\w*|coyotes|buried|trapped|stranded|covid\S*|pandemic|whaling|surveillance|gloom|slums?|extinct)\y'
    -- and no politics
    and t !~* '\y(trump\S*|biden\S*|harris|vance|congress\w*|senat\w*|republicans?|democrats?|gop|maga|elections?|president\w*|white house|supreme court|immigra\w*|migrants?|deport\w*|abortion\w*|gaza\w*|israel\w*|palestin\w*|hamas|ukrain\w*|russia\w*|putin\S*|iran\w*|tax(es)?|ban(s|ned)?|climate|cop[0-9]+|tobacco|cannabis|marijuana|dead.?nam\w*)\y' $$;
revoke all on function vestaboard.news_ok(text) from public, anon, authenticated;

-- Same as in 20270103_board_feeds_mix.sql, but a headline may use five lines, because good news runs longer.
create or replace function vestaboard.feed_draw(i vestaboard.feed_items, p_answer boolean default false) returns text language plpgsql immutable set search_path='' as $$
declare h text := case when p_answer then 'ANSWER' when i.feed='trivia' then 'TRIVIA' else vestaboard.board_text(i.head) end;
  a text[]; n int; must boolean := i.feed='news' or (i.feed='sayings' and coalesce(i.head,'') <> '');
begin
  a := vestaboard.wrap(vestaboard.board_text(case when p_answer then i.answer else i.body end), 22, case when p_answer then 4 when must then 5 else 6 end);
  if a is null then return null; end if;
  n := cardinality(a);
  if h <> '' and n <= 4 then a := array[h,'']||a; n := n+2; elsif must then a := h||a; n := n+1; end if;
  if i.credit <> '' and n <= 4 then a := a||array['','- '||i.credit]; elsif i.credit <> '' and n = 5 then a := a||('- '||i.credit); end if;
  return array_to_string(a,'|');
end $$;

-- Same as before, but good news may come around again after five days, like the sayings and facts.
create or replace function vestaboard.feed_next(p_feed text) returns vestaboard.feed_items language sql stable set search_path='' as $$
  select i from vestaboard.feed_items i
    left join (select vestaboard.feed_voice(x) voice, max(x.shown_at) heard from vestaboard.feed_items x where x.feed=p_feed group by 1) v on v.voice=vestaboard.feed_voice(i)
  where i.feed=p_feed
    and (i.shown_at is null or (p_feed in ('sayings','facts','news') and i.shown_at < now()-interval '5 days'))
    and (p_feed<>'news' or (i.fresh_until > now() and not exists (select 1 from vestaboard.feed_items s
      where s.feed='news' and s.shown_at > now()-interval '2 days' and vestaboard.same_story(s.body,i.body))))
  order by v.heard nulls first, i.shown_at nulls first, case when p_feed='news' then i.born end desc, md5(i.id::text) limit 1 $$;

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
        -- Entities and tags like (LOOK) are cleaned up. A Squirrel News title holds three stories with commas between them, so each becomes its own.
        insert into vestaboard.feed_items(feed,head,body,born,fresh_until)
          select 'news', r.name, h, d, d+r.keep
          from (select btrim((xpath('/item/title/text()',x))[1]::text) t0, ((xpath('/item/pubDate/text()',x))[1]::text)::timestamptz d
            from unnest(xpath('//item', regexp_replace(ltrim(r.content,E'\uFEFF \n\r\t'),'^<\?xml[^>]*\?>','')::xml)) x) y,
            lateral (select regexp_replace(replace(replace(replace(replace(regexp_replace(regexp_replace(y.t0,'^<!\[CDATA\[(.*)\]\]>$','\1'),'(&amp;|&|and)#0?39;','''','g'),'&lt;','<'),'&gt;','>'),'&quot;','"'),'&amp;','&'),'\s*[–—]\s*',' - ','g') t1) a,
            lateral (select regexp_replace(regexp_replace(t1,'^(what went right this week|best of [a-z]+):\s*','','i'),'(,? plus more|\s*\((look|watch|listen|photos|video)\))$','','i') t2) b,
            lateral (select btrim(p) h from unnest(case when r.name='SQUIRREL NEWS' then string_to_array(t2,', ') else array[t2] end) p) c
          where r.name is not null and vestaboard.news_ok(h) and d > now()-r.keep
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

-- Every headline from the old sources goes, so none of them can come up in the morning, and so does anything the new filter refuses.
delete from vestaboard.feed_items i where feed='news' and (not vestaboard.news_ok(body) or not exists (select 1 from vestaboard.feed_sources c where c.name=i.head));
