-- Rollback for 20270101_board_calendar.sql. Also remove the edge function board-calendar and the secret CALENDAR_URL by hand.
select cron.schedule('vestaboard-tick','* * * * *','select vestaboard.tick()');
drop function vestaboard.cal_tick(), vestaboard.cal_store(jsonb);
drop table vestaboard.cal_shown, vestaboard.cal_event, vestaboard.cal;
