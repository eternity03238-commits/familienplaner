-- Rollback of 0007_child_device_server.sql (paired devices stay paired; new pairings need the server wrappers again).
drop function if exists public.srv_redeem_child_pairing(text, uuid, text);
drop function if exists public.srv_check_pairing_code(text);
