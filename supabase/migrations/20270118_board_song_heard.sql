-- The timings the phone heard on the last song run: numbers only, never sound. Undo: alter table vestaboard.song drop column heard;
alter table vestaboard.song add column if not exists heard jsonb;
