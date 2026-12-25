-- Tighter news filter: betting lines, game previews, rumors, lists and show promos are left out too.
-- Whole headlines only, and still no deaths or violence.
create or replace function vestaboard.news_ok(t text) returns boolean language sql immutable set search_path='' as $$
  select t !~* '^(watch|listen|in pictures|photos?|why|how|what|who|when|where|is|are|can|could|should|the papers|your|inside|meet|a look|download|opinion|news wrap|here''?s|follow|live|ranking|best|top|the [0-9]+|[0-9]+ best|[0-9]+ (things|ways|best|teams|players))\y'
    and t !~ '^[''"‘“]' and t !~ '\?'
    and t !~* '\y(live updates|newsletter|podcast|power rankings?|rankings|bracketology|predict\w*|odds|best bets|mock draft|fantasy|grades|takeaways|transcript|full episode|horoscope|betting|playbook|lineup locks|projected scores|to watch|previews?|notebook|rumou?rs|wysh list|uniforms|this week on|a look at|new book|fight results)\y'
    and t !~* '\y(kill\w*|dead|deadly|death\w*|dies|died|dying|murder\w*|homicide\w*|manslaughter|slain|fatal\w*|shot|shoot\w*|gunm[ae]n|gunfire|stab\w*|rap(e|ed|es|ist|ists)|sex\w*|penis\w*|semen|suicid\w*|bomb\w*|missiles?|airstrikes?|massacre|abus\w*|assault\w*|attack\w*|behead\w*|tortur\w*|hang(ed|ing)|bodies|body|corpse\w*|drown\w*|overdos\w*|hostages?|execut(ed|ion|ions))\y' $$;
revoke all on function vestaboard.news_ok(text) from public, anon, authenticated;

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
        insert into vestaboard.feed_items(feed,head,body,born,fresh_until)
          select 'news', coalesce(r.name,'BBC NEWS'), t, d, d+coalesce(r.keep,interval '18 hours')
          from (select btrim((xpath('/item/title/text()',x))[1]::text) t0, ((xpath('/item/pubDate/text()',x))[1]::text)::timestamptz d
            from unnest(xpath('//item', regexp_replace(ltrim(r.content,E'\uFEFF \n\r\t'),'^<\?xml[^>]*\?>','')::xml)) x) y,
            lateral (select replace(replace(replace(replace(regexp_replace(y.t0,'^<!\[CDATA\[(.*)\]\]>$','\1'),'&lt;','<'),'&gt;','>'),'&quot;','"'),'&amp;','&') t) z
          where vestaboard.news_ok(t) and d > now()-coalesce(r.keep,interval '18 hours')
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

-- Clear out headlines already waiting that the tighter filter would refuse.
delete from vestaboard.feed_items where feed='news' and shown_at is null and not vestaboard.news_ok(body);
