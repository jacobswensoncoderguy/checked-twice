-- Find best price failed with "permission denied for function price_take": the public wrapper runs as the caller,
-- so the server role also needs the private function (ai_take already had this grant). Applied Dec 9 with Jake's yes.
grant execute on function private.price_take(text, int, int) to service_role;
