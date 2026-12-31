-- Tries the wall with an ordinary login's rights and with none. Prints one line; any way in is an error. Safe on the live database: it changes nothing.
do $$
declare r text; o record; q text; tried int := 0;
begin
  foreach r in array array['authenticated', 'anon', 'service_role'] loop
    for o in select format('select 1 from vestaboard.%I limit 1', relname) q from pg_class where relnamespace = 'vestaboard'::regnamespace and relkind = 'r'
      union all select format('insert into vestaboard.%I default values', relname) from pg_class where relnamespace = 'vestaboard'::regnamespace and relkind = 'r'
      union all select format('delete from vestaboard.%I where false', relname) from pg_class where relnamespace = 'vestaboard'::regnamespace and relkind = 'r'
      union all select case prokind when 'p' then 'call ' else 'select ' end || format('vestaboard.%I(%s)', proname, (select string_agg('null::' || format_type(t, null), ',' order by i) from unnest(proargtypes::oid[]) with ordinality x(t, i)))
        from pg_proc where pronamespace = 'vestaboard'::regnamespace loop
      begin
        execute format('set local role %I', r); execute o.q;
        reset role; raise exception using errcode = 'ZZ001', message = r || ' got in: ' || o.q;
      exception when insufficient_privilege then reset role; tried := tried + 1;
      end;
    end loop;
  end loop;
  raise notice 'wall holds: % ways tried, all refused', tried;
end $$;
