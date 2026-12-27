-- One line per board function. Run it on the live database too: the same lines mean the live code is the tested code. Comments and line endings don't count.
select l from (select pronamespace::regnamespace||'.'||proname||'('||pg_get_function_identity_arguments(oid)||') '||md5(regexp_replace(replace(prosrc,chr(13),''),'\s*--[^\n]*','','g')) l
  from pg_proc where pronamespace='vestaboard'::regnamespace or (pronamespace in ('private'::regnamespace,'public'::regnamespace) and proname like 'board%')) x order by l collate "C";
