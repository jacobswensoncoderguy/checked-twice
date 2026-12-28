-- Spoken commands: pause, resume, add time, status, feeds, borders, weather, email. Alexa and Siri both call this.
-- It answers with the sentence to speak, or null while a forecast is still on its way. Nothing here deletes anything.
create or replace function vestaboard.voice(p jsonb) returns text language plpgsql set search_path to '' as $$
declare what text := p->>'do'; mins int := round((p->>'minutes')::numeric); c vestaboard.config; f vestaboard.feeds; i vestaboard.feed_items; w vestaboard.weather;
  till timestamptz; slot timestamptz; early boolean := false; d jsonb; s text; was bigint;
  quiet timestamptz := vestaboard.quiet_until();
begin
  select * into c from vestaboard.config;
  if c.pause_until <= now() then c.pause_until := null; end if;

  if what = 'pause' then
    if p ? 'minutes' then
      if mins not between 1 and 1440 then return 'I can pause for up to a day. For longer, say pause until I say resume.'; end if;
      till := now() + make_interval(mins => mins);
    elsif p ? 'until' then
      -- the next time any clock it could mean comes round, so "until eight" said at noon is this evening
      select min(z.t + case when z.t <= now() + interval '1 minute' then interval '1 day' else interval '0' end) into till
        from (select ((now() at time zone 'America/Boise')::date + u::time) at time zone 'America/Boise' t from jsonb_array_elements_text(p->'until') u) z;
    else till := 'infinity'; end if;
    -- as in the app, a pause never runs over the start of a lineup: it ends a minute before
    if c.running then
      select min(at) into slot from vestaboard.schedule where status = 'waiting' and at > now();
      if slot > now() + interval '2 minutes' and till > slot - interval '1 minute' and not exists (select 1 from vestaboard.schedule where at >= slot - interval '2 hours' and at < slot) then
        till := slot - interval '1 minute'; early := true;
      end if;
    end if;
    perform vestaboard.mail_do('mail_pause', '{}');
    update vestaboard.config set pause_until = till, hold_until = till where one;
    return case when till = 'infinity' then 'Paused until you say resume.' else 'Paused until ' || vestaboard.say_time(till) || case when early then ', when the lineup starts.' else '.' end end;

  elsif what = 'extend' then
    if c.pause_until is null then return 'The board isn''t paused. Say pause for 30 minutes.'; end if;
    if c.pause_until = 'infinity' then return 'It''s already paused until you say resume.'; end if;
    if mins not between 1 and 1440 then return 'I can add up to a day.'; end if;
    till := c.pause_until + make_interval(mins => mins);
    update vestaboard.config set pause_until = till, hold_until = greatest(hold_until, till) where one;
    return 'Now paused until ' || vestaboard.say_time(till) || '.';

  elsif what = 'resume' then
    s := case when quiet is not null then ' Quiet hours last until ' || vestaboard.say_time(quiet) || '.' else '' end;
    if c.pause_until is null then return 'The board isn''t paused.' || s; end if;
    perform vestaboard.api('resume');
    return 'The board is back on.' || s;

  elsif what = 'status' then
    if c.pause_until = 'infinity' then return 'The board is paused until you say resume.'; end if;
    if c.pause_until is not null then return 'The board is paused until ' || vestaboard.say_time(c.pause_until) || '.'; end if;
    if quiet is not null then return 'It''s quiet hours until ' || vestaboard.say_time(quiet) || '.'; end if;
    select string_agg(lower(name), ', ' order by sort) into s from vestaboard.feeds where is_on;
    return 'The board is on.' || coalesce(' These take turns: ' || s || '.', ' No feeds are on.');

  elsif what = 'read' then
    -- lowercase letters and signs are colored tiles, not words
    select btrim(regexp_replace(regexp_replace(o.f, '[a-z♥_+]|\.{2,}|\|', ' ', 'g'), '\s+', ' ', 'g')) into s from vestaboard.outbox o where o.status = 'sent' order by o.id desc limit 1;
    return case when s is null then 'I haven''t put anything up yet.' when s !~ '[A-Z0-9]' then 'It''s showing a picture.' else 'It says: ' || lower(s) end;

  elsif what = 'feed' then
    update vestaboard.feeds set is_on = (p->>'on')::boolean where id = p->>'id' returning * into f;
    if not found then return 'The board doesn''t have that.'; end if;
    return f.name || case when f.is_on then ' is on.' else ' is off.' end || case when f.is_on and c.pause_until is not null then ' The board is still paused.' else '' end;

  elsif what = 'pace' then
    if mins not in (15,30,45,60,75,90,105,120) then return 'I can change it every 15 minutes, 30 minutes, 45 minutes, or up to every 2 hours.'; end if;
    update vestaboard.feed_cfg set every = mins where one;
    return 'A new message every ' || case mins when 60 then 'hour.' when 120 then '2 hours.' else mins || ' minutes.' end;

  elsif what = 'borders' then
    if (p->>'on')::boolean then
      update vestaboard.rotation set is_on = true, until = now() + make_interval(hours => hours), cur = 0, border_at = null, pic = 0, pic_at = now()
        where one and cardinality(borders) > 0 returning until into till;
      if not found then return 'Pick some borders in the app first.'; end if;
      return 'The borders are on until ' || vestaboard.say_time(till) || '.' || case when c.pause_until is not null then ' The board is still paused.' else '' end;
    end if;
    update vestaboard.rotation set is_on = false, pic_until = case when pic_until is not null then now() end where one;
    return 'The borders are off.';

  elsif what = 'next' then
    if p->>'id' = 'trivia' then
      if c.pause_until is not null then return 'The board is paused, so the answer couldn''t follow. Say resume first.'; end if;
      if quiet is not null then return 'It''s quiet hours, so the answer couldn''t follow.'; end if;
      if not (select is_on from vestaboard.feeds where id = 'trivia') then return 'Trivia is off. Say turn on trivia first.'; end if;
    end if;
    was := coalesce((select max(id) from vestaboard.outbox), 0);
    for f in select * from vestaboard.feeds where case when p ? 'id' then id = p->>'id' else is_on and id <> 'chime' and (id <> 'trivia' or (c.pause_until is null and quiet is null)) end order by last_at nulls first, sort loop
      for n in 1..5 loop
        i := vestaboard.feed_next(f.id);
        exit when i.id is null;
        update vestaboard.feed_items set shown_at = now() where id = i.id;
        s := vestaboard.feed_draw(i);
        exit when s is not null;
      end loop;
      continue when i.id is null or s is null;
      perform vestaboard.mail_do('mail_pause', '{}');
      update vestaboard.feeds set last_at = now() where id = f.id;
      -- asked for by hand, so it goes up during a pause too
      perform vestaboard.push(f.name, case when c.pause_until is null then 'feed' else 'remote' end, s, coalesce(array_to_string(vestaboard.wrap(vestaboard.board_text(i.body), 15, 3), '|'), ' '));
      if f.id = 'trivia' then
        update vestaboard.feed_cfg set answer_id = i.id, answer_at = now() + interval '170 seconds', asked_box = (select max(id) from vestaboard.outbox where id > was) where one;
        return 'A trivia question is going up. The answer follows in 3 minutes.';
      end if;
      return 'It''s going on the board.';
    end loop;
    return case when p ? 'id' then 'There''s nothing new for that right now.' else 'There''s nothing to show. Say turn on the news.' end;

  elsif what = 'weather' then
    perform vestaboard.weather_step(true);
    select * into w from vestaboard.weather;
    if coalesce(w.at < now() - interval '1 hour', true) then
      if w.req is not null then return null; end if;
      return 'The forecast isn''t answering. Try again in a few minutes.';
    end if;
    d := vestaboard.weather_draw();
    if d is null then return 'The forecast isn''t answering. Try again in a few minutes.'; end if;
    perform vestaboard.mail_do('mail_pause', '{}');
    perform vestaboard.api('text', encode(convert_to(jsonb_build_object('label', 'Weather', 'f', d->>'f', 'n', d->>'n')::text, 'UTF8'), 'base64'));
    return initcap(split_part(d->>'f', '|', 1)) || ': ' || lower(replace(replace(split_part(d->>'f', '||', 2), ' LOW ', ', LOW '), '|', ', ')) || '.';

  elsif what = 'email' then
    select id into s from vestaboard.mail order by at desc limit 1;
    if s is null then return 'There are no emails.'; end if;
    perform vestaboard.mail_do('mail_play', jsonb_build_object('id', s));
    return 'Playing the latest email.';
  elsif what = 'email_stop' then
    if not coalesce((select playing from vestaboard.reader), false) then return 'No email is playing.'; end if;
    perform vestaboard.mail_do('mail_pause', '{}');
    return 'Stopped.';
  elsif what = 'email_next' then
    if not coalesce((select playing from vestaboard.reader), false) then return 'No email is playing.'; end if;
    perform vestaboard.mail_do('mail_resume', '{}');
    return 'Next page.';

  elsif what = 'unclear' then return 'For how long? Say pause for 90 minutes, or pause until eight.';
  elsif what = 'help' then return 'Say pause for 90 minutes, resume, show the weather, show trivia, turn off the news, or what''s on the board. Or say a message, or ask a question.';
  end if;
  return null;
end $$;

-- "8:30 PM", "8 PM", and the day when it isn't today
create or replace function vestaboard.say_time(t timestamptz) returns text language sql stable set search_path to '' as $$
  select replace(to_char(t at time zone 'America/Boise', 'FMHH12:MI AM'), ':00', '') || case (t at time zone 'America/Boise')::date - (now() at time zone 'America/Boise')::date when 0 then '' when 1 then ' tomorrow' else ' ' || to_char(t at time zone 'America/Boise', 'FMDay') end $$;
revoke all on function vestaboard.voice(jsonb), vestaboard.say_time(timestamptz) from public, anon, authenticated;
