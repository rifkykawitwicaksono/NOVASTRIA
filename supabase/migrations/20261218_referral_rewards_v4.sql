-- DUKUN CHEAT referral rewards v4
-- Approved rules:
-- Reseller path: 15 unique direct referrals; active reseller membership and verified payment >= Rp50,000.
-- Customer path: 30 unique direct referrals; non-reseller with a linked paid/fulfilled sale >= Rp50,000.
-- Each completed batch pays Rp150,000 net. No reserve or deduction.

create table if not exists public.referral_bonus_batches (
  id uuid primary key default gen_random_uuid(),
  referrer_id uuid not null references auth.users(id) on delete restrict,
  referral_path text not null check (referral_path in ('reseller','customer')),
  batch_number integer not null check (batch_number > 0),
  qualified_referral_count integer not null check (qualified_referral_count > 0),
  qualified_user_ids uuid[] not null,
  bonus_amount bigint not null default 150000 check (bonus_amount = 150000),
  created_at timestamptz not null default now(),
  unique (referrer_id, referral_path, batch_number)
);
create index if not exists referral_bonus_batches_referrer_idx
  on public.referral_bonus_batches(referrer_id, referral_path, batch_number);
alter table public.referral_bonus_batches enable row level security;
revoke all on public.referral_bonus_batches from anon, authenticated;

create or replace function public.sync_referral_reward_batches()
returns void language plpgsql security definer set search_path = ''
as $$
begin
  with qualified as (
    select p.referred_by referrer_id,p.id referred_user_id,'reseller'::text referral_path,
           min(mp.verified_at) qualified_at
    from public.profiles p
    join public.memberships m on m.user_id=p.id and m.membership_type='reseller' and m.status='active'
    join public.membership_payments mp on mp.user_id=p.id and mp.membership_type='reseller'
      and mp.status='verified' and mp.amount>=50000
    where p.referred_by is not null and p.referred_by<>p.id
    group by p.referred_by,p.id
    union all
    select p.referred_by,p.id,'customer'::text,min(coalesce(ss.updated_at,ss.created_at))
    from public.profiles p
    join public.store_sales ss on ss.user_id=p.id and ss.status in ('paid','fulfilled')
      and (ss.unit_price::numeric*ss.quantity::numeric)>=50000
    where p.referred_by is not null and p.referred_by<>p.id
      and not exists(select 1 from public.memberships rm where rm.user_id=p.id
        and rm.membership_type='reseller' and rm.status='active')
    group by p.referred_by,p.id
  ),
  unbatched as (
    select q.* from qualified q
    where not exists(select 1 from public.referral_bonus_batches b
      where b.referrer_id=q.referrer_id and b.referral_path=q.referral_path
        and q.referred_user_id=any(b.qualified_user_ids))
  ),
  ranked as (
    select u.*,case when u.referral_path='reseller' then 15 else 30 end threshold,
      row_number() over(partition by u.referrer_id,u.referral_path
        order by u.qualified_at,u.referred_user_id) rn
    from unbatched u
  ),
  grouped as (
    select r.referrer_id,r.referral_path,r.threshold,
      floor((r.rn-1)::numeric/r.threshold)::integer+1 new_batch_index,
      count(*)::integer referral_count,array_agg(r.referred_user_id order by r.rn) qualified_user_ids,
      max(r.qualified_at) earned_at
    from ranked r
    group by r.referrer_id,r.referral_path,r.threshold,
      floor((r.rn-1)::numeric/r.threshold)::integer+1
    having count(*)=r.threshold
  ),
  numbered as (
    select g.*,
      coalesce((select max(b.batch_number) from public.referral_bonus_batches b
        where b.referrer_id=g.referrer_id and b.referral_path=g.referral_path),0)
        +g.new_batch_index batch_number
    from grouped g
  )
  insert into public.referral_bonus_batches
    (referrer_id,referral_path,batch_number,qualified_referral_count,qualified_user_ids,bonus_amount,created_at)
  select referrer_id,referral_path,batch_number,referral_count,qualified_user_ids,150000,earned_at
  from numbered on conflict(referrer_id,referral_path,batch_number) do nothing;
end;
$$;

create or replace function public.admin_list_referral_reward_progress()
returns table(referrer_id uuid,referral_path text,email text,full_name text,
  qualified_total bigint,threshold integer,current_progress integer,next_batch_remaining integer,
  batch_count bigint,bonus_total bigint,available_balance bigint,is_blocked boolean)
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not public.is_novastria_admin() then raise exception 'Akses admin diperlukan'; end if;
  perform public.sync_referral_reward_batches();
  return query
  with qualified as (
    select p.referred_by referrer_id,p.id referred_user_id,'reseller'::text referral_path
    from public.profiles p
    join public.memberships m on m.user_id=p.id and m.membership_type='reseller' and m.status='active'
    join public.membership_payments mp on mp.user_id=p.id and mp.membership_type='reseller'
      and mp.status='verified' and mp.amount>=50000
    where p.referred_by is not null and p.referred_by<>p.id group by p.referred_by,p.id
    union
    select p.referred_by,p.id,'customer'::text
    from public.profiles p
    join public.store_sales ss on ss.user_id=p.id and ss.status in ('paid','fulfilled')
      and (ss.unit_price::numeric*ss.quantity::numeric)>=50000
    where p.referred_by is not null and p.referred_by<>p.id
      and not exists(select 1 from public.memberships rm where rm.user_id=p.id
        and rm.membership_type='reseller' and rm.status='active')
    group by p.referred_by,p.id
  ),
  all_qualified as (
    select * from qualified
    union
    select b.referrer_id,unnest(b.qualified_user_ids),b.referral_path from public.referral_bonus_batches b
  ),
  totals as (
    select referrer_id,referral_path,count(distinct referred_user_id)::bigint total
    from all_qualified group by referrer_id,referral_path
  ),
  batches as (
    select referrer_id,referral_path,count(*)::bigint batch_count,
      coalesce(sum(bonus_amount),0)::bigint bonus_total
    from public.referral_bonus_batches group by referrer_id,referral_path
  ),
  paid as (
    select user_id,coalesce(sum(amount),0)::bigint paid
    from public.commission_payouts where status='paid' group by user_id
  ),
  pending as (
    select user_id,coalesce(sum(amount),0)::bigint reserved
    from public.commission_payout_requests where status in ('pending','approved') group by user_id
  ),
  paths as (
    select t.*,case when t.referral_path='reseller' then 15 else 30 end threshold,
      coalesce(b.batch_count,0)::bigint batch_count,coalesce(b.bonus_total,0)::bigint bonus_total
    from totals t left join batches b using(referrer_id,referral_path)
  )
  select x.referrer_id,x.referral_path,u.email::text,p.full_name,x.total,x.threshold,
    (x.total%x.threshold)::integer,(x.threshold-(x.total%x.threshold))::integer,
    x.batch_count,x.bonus_total,
    greatest((select coalesce(sum(bb.bonus_amount),0) from public.referral_bonus_batches bb
      where bb.referrer_id=x.referrer_id)-coalesce(pa.paid,0)-coalesce(pe.reserved,0),0)::bigint,
    exists(select 1 from public.member_account_restrictions ar
      where ar.user_id=x.referrer_id and ar.is_blocked=true)
  from paths x join auth.users u on u.id=x.referrer_id
  left join public.profiles p on p.id=x.referrer_id
  left join paid pa on pa.user_id=x.referrer_id
  left join pending pe on pe.user_id=x.referrer_id
  order by u.email,x.referral_path;
end;
$$;

create or replace function public.admin_list_referral_bonus_batches()
returns table(referrer_id uuid,email text,full_name text,referral_path text,batch_number integer,
  referral_count integer,bonus_amount bigint,created_at timestamptz)
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not public.is_novastria_admin() then raise exception 'Akses admin diperlukan'; end if;
  perform public.sync_referral_reward_batches();
  return query select b.referrer_id,u.email::text,p.full_name,b.referral_path,b.batch_number,
    b.qualified_referral_count,b.bonus_amount,b.created_at
  from public.referral_bonus_batches b join auth.users u on u.id=b.referrer_id
  left join public.profiles p on p.id=b.referrer_id
  order by b.created_at desc,b.referral_path,b.batch_number desc;
end;
$$;

create or replace function public.member_get_referral_reward_summary()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid:=auth.uid(); v_reseller_total bigint:=0; v_customer_total bigint:=0;
  v_reseller_batches bigint:=0; v_customer_batches bigint:=0;
  v_bonus bigint:=0; v_paid bigint:=0; v_reserved bigint:=0;
begin
  if v_user is null then raise exception 'Silakan login terlebih dahulu'; end if;
  perform public.sync_referral_reward_batches();
  with qualified as (
    select p.id,'reseller'::text path from public.profiles p
    join public.memberships m on m.user_id=p.id and m.membership_type='reseller' and m.status='active'
    join public.membership_payments mp on mp.user_id=p.id and mp.membership_type='reseller'
      and mp.status='verified' and mp.amount>=50000
    where p.referred_by=v_user group by p.id
    union
    select p.id,'customer'::text from public.profiles p
    join public.store_sales ss on ss.user_id=p.id and ss.status in ('paid','fulfilled')
      and (ss.unit_price::numeric*ss.quantity::numeric)>=50000
    where p.referred_by=v_user
      and not exists(select 1 from public.memberships rm where rm.user_id=p.id
        and rm.membership_type='reseller' and rm.status='active') group by p.id
    union
    select unnest(b.qualified_user_ids),b.referral_path from public.referral_bonus_batches b
    where b.referrer_id=v_user
  )
  select count(*) filter(where path='reseller'),count(*) filter(where path='customer')
    into v_reseller_total,v_customer_total from qualified;
  select count(*) into v_reseller_batches from public.referral_bonus_batches
    where referrer_id=v_user and referral_path='reseller';
  select count(*) into v_customer_batches from public.referral_bonus_batches
    where referrer_id=v_user and referral_path='customer';
  select coalesce(sum(bonus_amount),0) into v_bonus from public.referral_bonus_batches where referrer_id=v_user;
  select coalesce(sum(amount),0) into v_paid from public.commission_payouts where user_id=v_user and status='paid';
  select coalesce(sum(amount),0) into v_reserved from public.commission_payout_requests
    where user_id=v_user and status in ('pending','approved');
  return jsonb_build_object(
    'reseller',jsonb_build_object('qualified_total',v_reseller_total,'threshold',15,
      'current_progress',mod(v_reseller_total,15),'next_batch_remaining',15-mod(v_reseller_total,15),
      'batch_count',v_reseller_batches,'bonus_total',v_reseller_batches*150000),
    'customer',jsonb_build_object('qualified_total',v_customer_total,'threshold',30,
      'current_progress',mod(v_customer_total,30),'next_batch_remaining',30-mod(v_customer_total,30),
      'batch_count',v_customer_batches,'bonus_total',v_customer_batches*150000),
    'available_balance',greatest(v_bonus-v_paid-v_reserved,0));
end;
$$;

create or replace function public.member_request_commission_payout(
  p_amount bigint,p_method text,p_account text,p_notes text default null
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_available bigint; v_reserved bigint; v_id uuid;
begin
  if auth.uid() is null then raise exception 'Silakan login terlebih dahulu'; end if;
  if p_amount is null or p_amount<=0 then raise exception 'Nominal harus lebih dari nol'; end if;
  if length(trim(coalesce(p_method,'')))=0 or length(trim(coalesce(p_account,'')))<4 then
    raise exception 'Metode dan detail rekening wajib diisi'; end if;
  if exists(select 1 from public.member_account_restrictions where user_id=auth.uid() and is_blocked=true) then
    raise exception 'Pengajuan pencairan ditahan karena akun dibatasi administrator'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text,0));
  perform public.sync_referral_reward_batches();
  select coalesce(sum(bonus_amount),0) into v_available from public.referral_bonus_batches where referrer_id=auth.uid();
  select coalesce(sum(amount),0) into v_reserved from public.commission_payouts where user_id=auth.uid() and status='paid';
  v_available:=v_available-v_reserved;
  select v_available-coalesce(sum(amount),0) into v_available from public.commission_payout_requests
    where user_id=auth.uid() and status in ('pending','approved');
  if p_amount>greatest(v_available,0) then
    raise exception 'Saldo bonus referral tidak mencukupi. Tersedia: %',greatest(v_available,0); end if;
  insert into public.commission_payout_requests(user_id,amount,payout_method,payout_account,notes)
    values(auth.uid(),p_amount,trim(p_method),trim(p_account),nullif(trim(coalesce(p_notes,'')),''))
    returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.admin_record_payout(
  p_user_id uuid,p_amount bigint,p_reference text,p_notes text default null
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_available bigint; v_id uuid;
begin
  if not public.is_novastria_admin() then raise exception 'Akses admin diperlukan'; end if;
  if p_amount is null or p_amount<=0 then raise exception 'Nominal pencairan harus lebih dari nol'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text,0));
  perform public.sync_referral_reward_batches();
  select coalesce((select sum(bonus_amount) from public.referral_bonus_batches where referrer_id=p_user_id),0)
    -coalesce((select sum(amount) from public.commission_payouts where user_id=p_user_id and status='paid'),0)
    -coalesce((select sum(amount) from public.commission_payout_requests where user_id=p_user_id and status in ('pending','approved')),0)
    into v_available;
  if p_amount>greatest(v_available,0) then
    raise exception 'Saldo bonus referral tidak mencukupi setelah pengajuan lain. Tersedia: %',greatest(v_available,0); end if;
  insert into public.commission_payouts(user_id,amount,payment_reference,notes,paid_by)
    values(p_user_id,p_amount,nullif(p_reference,''),nullif(p_notes,''),auth.uid()) returning id into v_id;
  perform public.novastria_admin_log('commission_payout','commission_payout',v_id::text,
    jsonb_build_object('user_id',p_user_id,'amount',p_amount,'source','referral_bonus_batches'));
  return v_id;
end;
$$;

create or replace function public.admin_review_payment(p_payment_id uuid,p_decision text,p_notes text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare p public.membership_payments%rowtype;
begin
  if not public.is_novastria_admin() then raise exception 'Akses admin diperlukan'; end if;
  if p_decision not in ('verified','rejected') then raise exception 'Keputusan tidak valid'; end if;
  select * into p from public.membership_payments where id=p_payment_id for update;
  if not found then raise exception 'Pembayaran tidak ditemukan'; end if;
  if p.status<>'pending' then raise exception 'Pembayaran sudah diproses'; end if;
  update public.membership_payments set status=p_decision,
    notes=coalesce(nullif(p_notes,''),notes),
    verified_at=case when p_decision='verified' then now() else null end,
    verified_by=case when p_decision='verified' then auth.uid() else null end
  where id=p_payment_id;
  if p_decision='verified' then
    update public.memberships set status='active',updated_at=now()
      where user_id=p.user_id and membership_type=p.membership_type;
    if not found then insert into public.memberships(user_id,membership_type,status)
      values(p.user_id,p.membership_type,'active'); end if;
  end if;
  perform public.novastria_admin_log('payment_'||p_decision,'membership_payment',p.id::text,
    jsonb_build_object('user_id',p.user_id,'type',p.membership_type,'amount',p.amount,
      'referral_reward_logic','threshold_batch_v4'));
end;
$$;

revoke all on function public.admin_list_referral_reward_progress() from public,anon;
revoke all on function public.admin_list_referral_bonus_batches() from public,anon;
revoke all on function public.member_get_referral_reward_summary() from public,anon;
grant execute on function public.admin_list_referral_reward_progress() to authenticated;
grant execute on function public.admin_list_referral_bonus_batches() to authenticated;
grant execute on function public.member_get_referral_reward_summary() to authenticated;
grant execute on function public.member_request_commission_payout(bigint,text,text,text) to authenticated;
grant execute on function public.admin_record_payout(uuid,bigint,text,text) to authenticated;
grant execute on function public.admin_review_payment(uuid,text,text) to authenticated;
notify pgrst,'reload schema';
