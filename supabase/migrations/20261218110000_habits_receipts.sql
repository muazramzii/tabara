begin;
create table public.tabara_days(
 user_id uuid references auth.users on delete cascade, day date,
 no_spend boolean not null default false, primary key(user_id,day));
create table public.tabara_badges(
 user_id uuid references auth.users on delete cascade, badge text,
 earned_at timestamptz default now(), primary key(user_id,badge));
alter table public.tabara_days enable row level security;
alter table public.tabara_badges enable row level security;
revoke all on public.tabara_days, public.tabara_badges from anon,authenticated;
insert into public.tabara_days(user_id,day)
 select distinct user_id,(date at time zone 'Asia/Kuala_Lumpur')::date
 from public.transactions where date<=now();

create function public.tabara_day_added() returns trigger language plpgsql
security definer set search_path='' as $$
declare d date:=(new.date at time zone 'Asia/Kuala_Lumpur')::date;
begin
 if tg_op='INSERT' and d=(now() at time zone 'Asia/Kuala_Lumpur')::date then
   insert into public.tabara_days(user_id,day) values(new.user_id,d)
   on conflict(user_id,day) do nothing;
 end if;
 if new.type='expense' then
   update public.tabara_days set no_spend=false where user_id=new.user_id and day=d;
 end if;
 return new;
end $$;
revoke all on function public.tabara_day_added() from public;
create trigger tabara_day_added after insert or update of date,type on public.transactions
 for each row execute function public.tabara_day_added();

create function public.tabara_habits(check_in boolean default false, earned text[] default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid();
 d date:=(now() at time zone 'Asia/Kuala_Lumpur')::date;
 spent boolean;
begin
 if u is null then raise exception 'Login required'; end if;
 if check_in then
   insert into public.tabara_days(user_id,day,no_spend) values(u,d,true)
   on conflict(user_id,day) do update set no_spend=true;
 end if;
 select exists(select 1 from public.transactions where user_id=u and type='expense'
  and (date at time zone 'Asia/Kuala_Lumpur')::date=d) into spent;
 if spent and check_in then raise exception 'Expense recorded'; end if;
 -- Cosmetic badges only. Freeze balances are independent of these claims.
 insert into public.tabara_badges(user_id,badge)
 select u,b from unnest(earned) b where b in ('first-step','getting-going','week-warrior',
 'month-master','first-hundred','goal-setter','planner','explorer','note-taker')
 on conflict do nothing;
 return jsonb_build_object('today',d,'spent',spent,
 'days',array(select day from public.tabara_days where user_id=u),
 'noSpend',not spent and exists(select 1 from public.tabara_days where user_id=u and day=d and no_spend),
 'badges',array(select badge from public.tabara_badges where user_id=u));
end $$;
revoke all on function public.tabara_habits(boolean,text[]) from public,anon;
grant execute on function public.tabara_habits(boolean,text[]) to authenticated;

create table public.tabara_receipts as select id as transaction_id,user_id,''::text as jpeg
 from public.transactions with no data;
alter table public.tabara_receipts add primary key(transaction_id),
 add foreign key(transaction_id) references public.transactions(id) on delete cascade,
 alter column user_id set not null, alter column jpeg set not null,
 add check(length(jpeg) between 4 and 2800000 and left(jpeg,4)='/9j/');
alter table public.tabara_receipts enable row level security;
revoke all on public.tabara_receipts from anon,authenticated;
grant select,insert,update,delete on public.tabara_receipts to authenticated;
create policy own_receipt on public.tabara_receipts for all to authenticated
using(user_id=auth.uid() and exists(select 1 from public.transactions t
 where t.id=tabara_receipts.transaction_id and t.user_id=auth.uid()))
with check(user_id=auth.uid() and exists(select 1 from public.transactions t
 where t.id=tabara_receipts.transaction_id and t.user_id=auth.uid()));
grant update(amount,note,category) on public.transactions to authenticated;
create policy tabara_edit_own on public.transactions for update to authenticated
 using(user_id=auth.uid()) with check(user_id=auth.uid());
commit;
