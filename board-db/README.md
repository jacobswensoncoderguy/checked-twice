# The family board's database

The board moved out of this project's database. It lives in a schema of its own, `vestaboard`, in a database it shares with another app whose users must never reach it.

- `install.sql` is the whole board: tables, functions, one timer, pictures and facts. `build.sh` made it from `supabase/migrations` and tests it on a throwaway copy.
- `wall.sql` tries every table and function with an ordinary login's rights. Run it on the live database after any change.
- `function/` is the edge function `board`, the only way in. It needs the secrets `VESTABOARD_TOKEN` and `BOARD_PASSWORD`.
- A later change is a new SQL file here, tested with `sh board-db/build.sh new.sql`. The old migrations and functions stay as they were for the old database.
