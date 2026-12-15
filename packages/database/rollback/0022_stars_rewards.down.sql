-- Rollback of 0022_stars_rewards.sql (removes all stars and goals).
drop function if exists public.close_reward(uuid, boolean);
drop function if exists public.redeem_reward(uuid);
drop function if exists public.decide_reward(uuid, boolean, text, integer);
drop function if exists public.propose_reward(text);
drop function if exists public.create_reward_goal(uuid, text, text, integer);
drop function if exists public.star_summary(uuid);
drop function if exists public.my_reward_goals();
drop function if exists app_private.goal_progress(public.reward_goals);
drop function if exists app_private.takt_days_since(uuid, timestamptz);
drop table if exists public.reward_goals;
drop trigger if exists tasks_award_stars on public.tasks;
drop function if exists app_private.award_stars();
drop table if exists public.star_ledger;
drop function if exists app_private.child_family(uuid);
drop function if exists app_private.adult_family(uuid);
