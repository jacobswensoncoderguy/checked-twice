-- A calmer board: a new message every 20 minutes, and the hourly chime takes one of those turns instead of coming on top. Safe to run twice.
-- Trivia answers still follow their question within 3 minutes and don't count as a turn.
-- To undo: put feed_tick() back from 20270107 with the changes in 20270109, 20270110 and 20270113, and voice() from 20270114.
do $do$
declare s text; x record;
begin
  for x in select * from (values
    ('vestaboard.feed_tick()',
     'if chiming and mi >= 57 or chime > now() - make_interval(mins => least(c.every,10), secs => -20) then return; end if;',
     '-- the chime and anything sent by hand count as a turn; the 20 minutes before a chime belong to it'),
    ('vestaboard.feed_tick()',
     'c.every := least(c.every, vestaboard.rot_pace()); if (select',
     'c.every := least(c.every, vestaboard.rot_pace()); if chiming and mi > 60 - least(c.every, 20) or exists (select 1 from vestaboard.outbox where source is distinct from ''rotate'' and label is distinct from ''Trivia (answer)'''
     || ' and created_at > now() - make_interval(mins => least(c.every, 20), secs => -20)) then return; end if; if (select'),
    ('vestaboard.voice(jsonb)', 'mins not in (15,30,', 'mins not in (15,20,30,'),
    ('vestaboard.voice(jsonb)', 'every 15 minutes, 30 minutes,', 'every 15 minutes, 20 minutes, 30 minutes,')
  ) v(fn, a, b) loop
    s := pg_get_functiondef(x.fn::regprocedure);
    continue when strpos(s, x.b) > 0;
    if (length(s) - length(replace(s, x.a, ''))) / length(x.a) <> 1 then raise exception '% is not the version this was written for.', x.fn; end if;
    execute replace(s, x.a, x.b);
  end loop;
end $do$;
