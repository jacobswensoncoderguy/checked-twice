-- Emails on the board. A new one puts up a "read it?" notice. Nothing plays until someone starts it, from the app or from the
-- reading page (board.html#read=<key>, the QR card). That page can only play these emails; its key is vestaboard.read_link, and a new key retires old cards.
-- Only mail from an address in vestaboard.mail_from is accepted. Addresses and email text live only in the database: this repo is public.
-- Undo: select cron.unschedule('vestaboard-reader') where exists (select 1 from cron.job where jobname='vestaboard-reader');
--   run private.board from 20261230_vestaboard.sql again; drop function public.board_read, vestaboard.mail_add, vestaboard.mail_do, vestaboard.mail_state,
--   vestaboard.mail_step, vestaboard.mail_job, vestaboard.mail_pages, vestaboard.mail_wrap, vestaboard.mail_clean; drop table vestaboard.reader, vestaboard.mail, vestaboard.mail_from, vestaboard.read_link;
create table vestaboard.mail_from(address text primary key check(address=lower(address)), name text not null);
-- pages is [{t: board text, s: true where a new part of the email starts}]
create table vestaboard.mail(id text primary key, name text not null, subject text not null, at timestamptz not null, body text not null, pages jsonb not null);
create table vestaboard.reader(one boolean primary key default true check(one), mail text references vestaboard.mail on delete set null,
  page int not null default 0, playing boolean not null default false, since bigint not null default 0,
  secs int not null default 20 check(secs in (20,30,60)));
insert into vestaboard.reader default values;
create table vestaboard.read_link(one boolean primary key default true check(one), key text not null default encode(extensions.gen_random_bytes(16),'hex'));
insert into vestaboard.read_link default values;

-- The board has capitals, digits, some punctuation and color tiles (lowercase letters). Hearts become the
-- board's own heart, suns and squares become tiles, a degree sign becomes DEG; other emoji are dropped,
-- and one that stood in for a full stop leaves a full stop behind.
create function vestaboard.mail_clean(t text) returns text language sql immutable as $$
  select regexp_replace(regexp_replace(translate(
    upper(regexp_replace(normalize(translate(regexp_replace(regexp_replace(regexp_replace(translate(t, '❤💖💕💗💓💞💘💝🧡💛💚💙💜🤍🖤🤎🩷🩵', '♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥♥'),
      '° ?(?=[CFcf]\M)', '', 'g'), ' ?°', ' DEG', 'g'), '([[:alnum:])])[\u200d\u2190-\u2664\u2666-\u2bff\ufe0f\U0001F000-\U0001FAFF]+ +(?=[A-Z])', '\1. ', 'g'), '’‘“”–—•*' || chr(160), '''''""--- '), nfkd), '[\u0300-\u036f]', '', 'g')),
    '🟥🟧☀🟨🟩🟦🟪⬜', 'royygbvw'), '[^♥A-Zroygbvw0-9 \n!@#$()+&=;:''"%,./?-]', '', 'g'), '[ \t]+', ' ', 'g');
$$;

create function vestaboard.mail_wrap(t text) returns text[] language plpgsql immutable as $$
declare o text[] := '{}'; l text; w text; p text;
begin
  foreach p in array string_to_array(t, E'\n') loop
    l := '';
    foreach w in array regexp_split_to_array(btrim(p), ' +') loop
      while length(w) > 22 loop
        if l <> '' then o := o || l; l := ''; end if;
        o := o || left(w, 22); w := substr(w, 23);
      end loop;
      if length(btrim(l || ' ' || w)) > 22 then o := o || l; l := w; else l := btrim(l || ' ' || w); end if;
    end loop;
    if l <> '' then o := o || l; end if;
  end loop;
  return o;
end $$;

-- Pages break at a part, then a sentence, then a word. Links and quoted replies are left out.
create function vestaboard.mail_pages(body text) returns jsonb language plpgsql immutable as $$
declare o jsonb := '[]'; block text; ln text; raw text; prev text; para text; s text; cur text; add text; ls text[]; fresh boolean; first boolean; n int;
begin
  body := regexp_replace(replace(body, chr(13), ''), '\n(>|On [^\n]{5,200}(\n[^\n]{0,120})?wrote:).*$', '');
  foreach block in array regexp_split_to_array(body, '\n[ \t]*\n\s*') loop
    para := null; prev := '';
    foreach raw in array string_to_array(block, E'\n') loop
      ln := btrim(raw);
      -- email programs fold long lines at about 75 characters; only those are joined back together
      para := case when para is null then ln when length(prev) + 1 + length(split_part(ln, ' ', 1)) > 70 then para || ' ' || ln else para || E'\n' || ln end;
      prev := ln;
    end loop;
    if para ~* 'https?://' then
      para := btrim(regexp_replace(para, 'https?://\S+', '', 'gi'), E' \n');
      if length(para) < 40 then continue; end if;
    end if;
    cur := ''; fresh := true;
    foreach ln in array string_to_array(vestaboard.mail_clean(para), E'\n') loop
      first := true;
      foreach s in array regexp_split_to_array(btrim(ln), '(?<=[.!?]) +') loop
        if s !~ '[♥A-Zroygbvw0-9]' then continue; end if;
        add := case when cur = '' then s when first then cur || E'\n' || s else cur || ' ' || s end;
        first := false;
        if cardinality(vestaboard.mail_wrap(add)) > 6 then
          if cur <> '' then o := o || jsonb_build_object('t', array_to_string(vestaboard.mail_wrap(cur), '|'), 's', fresh); fresh := false; end if;
          ls := vestaboard.mail_wrap(s);
          -- a sentence too long for one page is split evenly, so no page is left with a single word
          while cardinality(ls) > 6 loop
            n := ceil(cardinality(ls) / ceil(cardinality(ls) / 6.0));
            o := o || jsonb_build_object('t', array_to_string(ls[1:n], '|'), 's', fresh); fresh := false; ls := ls[n+1:];
          end loop;
          cur := array_to_string(ls, ' ');
        else cur := add; end if;
      end loop;
    end loop;
    if cur <> '' then o := o || jsonb_build_object('t', array_to_string(vestaboard.mail_wrap(cur), '|'), 's', fresh); end if;
  end loop;
  return o;
end $$;

-- Shows the next page. While reading, the job below calls this every reader.secs; it stops itself at the end or when a page fails.
-- Vestaboard's help page describes one change a minute, so one minute is among the speeds and is never cut short by the job.
create function vestaboard.mail_step(p_job boolean default false) returns void language plpgsql as $$
declare r vestaboard.reader; m vestaboard.mail; x vestaboard.outbox; pg text;
begin
  select * into r from vestaboard.reader for update;
  select * into x from vestaboard.outbox where id > r.since order by id desc limit 1;
  if r.playing and x.status in ('pending','sending') and x.created_at > now() - interval '90 seconds' then return; end if;
  if p_job and r.playing and x.created_at > now() - make_interval(secs => r.secs - 5) then return; end if;
  select * into m from vestaboard.mail where id = r.mail;
  pg := m.pages->r.page->>'t';
  if not r.playing or pg is null or x.status in ('failed','pending','sending') then
    update vestaboard.reader set playing = false;
    perform cron.unschedule(jobname) from cron.job where jobname = 'vestaboard-reader';
    return;
  end if;
  update vestaboard.reader set page = r.page + 1;
  update vestaboard.config set hold_until = greatest(hold_until, now() + interval '3 minutes');
  perform vestaboard.push(left(m.name || ': ' || m.subject, 60), 'mail', pg, '');
end $$;

create function vestaboard.mail_job() returns void language sql as $$
  select cron.schedule('vestaboard-reader', case secs when 60 then '* * * * *' else secs || ' seconds' end, 'select vestaboard.mail_step(true)') from vestaboard.reader;
$$;

create function vestaboard.mail_do(p_do text, p jsonb) returns void language plpgsql as $$
declare r vestaboard.reader; pages jsonb; to_page int;
begin
  select * into r from vestaboard.reader for update;
  if p_do = 'mail_speed' then
    update vestaboard.reader set secs = (p->>'secs')::int;
    if r.playing then perform vestaboard.mail_job(); end if;
    return;
  elsif p_do = 'mail_play' then
    if not exists (select 1 from vestaboard.mail where id = p->>'id') then raise exception 'That email is not here any more.'; end if;
    r.mail := p->>'id'; to_page := 0;
  elsif p_do = 'mail_pause' then
    update vestaboard.reader set playing = false; return;
  else
    select m.pages into pages from vestaboard.mail m where id = r.mail;
    if pages is null then return; end if;
    to_page := case p_do when 'mail_resume' then r.page when 'mail_back' then greatest(r.page - 2, 0)
      when 'mail_skip' then (select min(i)::int - 1 from jsonb_array_elements(pages) with ordinality e(v, i) where i > r.page and (v->>'s')::boolean) end;
    if to_page is null or to_page >= jsonb_array_length(pages) then return; end if;
  end if;
  update vestaboard.reader set mail = r.mail, page = to_page, playing = true, since = coalesce((select max(id) from vestaboard.outbox where status not in ('pending','sending') or created_at < now() - interval '90 seconds'), 0);
  perform vestaboard.mail_job();
  perform vestaboard.mail_step();
end $$;

create function vestaboard.mail_state() returns jsonb language sql stable as $$
  select jsonb_build_object('secs', (select secs from vestaboard.reader),
    'list', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'title', name || ': ' || subject, 'at', at, 'pages', jsonb_array_length(pages)) order by at desc), '[]')
             from (select * from vestaboard.mail order by at desc limit 20) x),
    'now', (select jsonb_build_object('id', m.id, 'title', m.name || ': ' || m.subject, 'page', r.page, 'pages', jsonb_array_length(m.pages), 'playing', r.playing,
              'text', m.pages->greatest(r.page - 1, 0)->>'t')
            from vestaboard.reader r join vestaboard.mail m on m.id = r.mail
            where r.playing or (r.page < jsonb_array_length(m.pages) and (select max(o.created_at) from vestaboard.outbox o where o.source = 'mail') > now() - interval '30 minutes')),
    'trouble', (select case when o.status = 'failed' and o.source = 'mail' then o.detail end from vestaboard.outbox o order by o.id desc limit 1));
$$;

-- Takes in one email. p_show false files it without touching the board. Returns what happened.
create function vestaboard.mail_add(p_id text, p_sender text, p_subject text, p_at timestamptz, p_body text, p_show boolean default true) returns text language plpgsql as $$
declare who text; pg jsonb;
begin
  select name into who from vestaboard.mail_from where address = lower(btrim(p_sender));
  if who is null then return 'refused: sender is not on the list'; end if;
  pg := vestaboard.mail_pages(p_body);
  if jsonb_array_length(pg) = 0 then return 'nothing to show'; end if;
  insert into vestaboard.mail values (p_id, who, p_subject, p_at, p_body, pg) on conflict do nothing;
  if not found then return 'already here'; end if;
  if not p_show then return 'filed'; end if;
  update vestaboard.config set hold_until = greatest(hold_until, now() + interval '4 minutes');
  update vestaboard.reader set playing = false;
  perform vestaboard.push(left(who || ': new email', 60), 'mail', concat_ws('|', repeat('y', 22), 'NEW EMAIL FROM',
    left(upper(who), 16) || case when (p_at at time zone 'America/Boise')::date = (now() at time zone 'America/Boise')::date then ' TODAY' else '' end,
    'READ IT?', 'SCAN THE CARD', repeat('y', 22)), '');
  return 'announced';
end $$;

-- Same lock as before, plus the reader. Sending anything else from the app pauses the email.
create or replace function private.board(p_do text, p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not exists (select 1 from private.app_admins where user_id = (select auth.uid())) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  if p_do = 'lib' then
    return (select jsonb_agg(jsonb_build_object('id',id,'title',title,'kind',kind,'f',f,'n',n) order by sort) from vestaboard.messages);
  end if;
  if p_do in ('send','text') then perform vestaboard.mail_do('mail_pause', '{}'); end if;
  if p_do in ('mail_play','mail_pause','mail_resume','mail_back','mail_skip','mail_speed') then perform vestaboard.mail_do(p_do, coalesce(p,'{}')); end if;
  return vestaboard.api(p_do, encode(convert_to(coalesce(p,'{}')::text,'UTF8'),'base64')) || jsonb_build_object('mail', vestaboard.mail_state());
end $$;

-- The reading page. Anyone holding the key can play, pause and move through the emails, and nothing else.
create function public.board_read(p_key text, p_do text default 'state', p_id text default null) returns jsonb language plpgsql security definer set search_path='' as $$
begin
  if not exists (select 1 from vestaboard.read_link where key = p_key) then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_do in ('mail_play','mail_pause','mail_resume','mail_back','mail_skip') then perform vestaboard.mail_do(p_do, jsonb_build_object('id', p_id)); end if;
  return vestaboard.mail_state();
end $$;
revoke all on function public.board_read(text,text,text) from public;
grant execute on function public.board_read(text,text,text) to anon, authenticated;

revoke all on all tables in schema vestaboard from public, anon, authenticated;
revoke all on all functions in schema vestaboard from public, anon, authenticated;
