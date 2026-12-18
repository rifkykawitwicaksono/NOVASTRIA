-- DUKUN CHEAT: inventory and one-time automatic delivery of cheat keys.
-- Applied to Supabase project elnogtjicbnnvmtdkvyl.

create table if not exists public.store_cheat_keys (
  id uuid primary key default gen_random_uuid(),
  product text not null,
  variant text not null,
  key_value text not null unique,
  status text not null default 'available' check (status in ('available','used','inactive')),
  assigned_order_id uuid references public.store_orders(id) on delete restrict,
  created_at timestamptz not null default now(),
  used_at timestamptz,
  constraint store_cheat_keys_used_assignment_check
    check ((status = 'used' and assigned_order_id is not null and used_at is not null)
        or (status <> 'used' and assigned_order_id is null and used_at is null))
);
create index if not exists store_cheat_keys_product_variant_status_idx
  on public.store_cheat_keys(product, variant, status, created_at);
alter table public.store_cheat_keys enable row level security;
revoke all on public.store_cheat_keys from anon, authenticated;

create or replace function public.admin_list_cheat_keys()
returns table(id uuid, product text, variant text, key_value text, status text, assigned_order_id uuid, created_at timestamptz, used_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_novastria_admin() then raise exception 'Akses admin diperlukan'; end if;
  return query select k.id,k.product,k.variant,k.key_value,k.status,k.assigned_order_id,k.created_at,k.used_at
    from public.store_cheat_keys k order by k.created_at desc;
end;
$$;

create or replace function public.admin_add_cheat_keys(p_product text, p_variant text, p_keys text[])
returns integer language plpgsql security definer set search_path = ''
as $$
declare v_inserted integer;
begin
  if not public.is_novastria_admin() then raise exception 'Akses admin diperlukan'; end if;
  if length(trim(coalesce(p_product,''))) < 2 or length(trim(coalesce(p_variant,''))) < 1 then
    raise exception 'Produk dan varian wajib dipilih';
  end if;
  if coalesce(cardinality(p_keys),0) < 1 or cardinality(p_keys) > 1000 then
    raise exception 'Masukkan 1 sampai 1000 key dalam sekali simpan';
  end if;
  insert into public.store_cheat_keys(product,variant,key_value)
  select trim(p_product),trim(p_variant),trim(x)
  from unnest(p_keys) as x
  where length(trim(x)) between 3 and 500
  on conflict (key_value) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted > 0 then
    perform public.novastria_admin_log('cheat_keys_added','store_cheat_keys',trim(p_product)||' / '||trim(p_variant),
      jsonb_build_object('inserted',v_inserted));
  end if;
  return v_inserted;
end;
$$;

create or replace function public.admin_delete_cheat_key(p_key_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_novastria_admin() then raise exception 'Akses admin diperlukan'; end if;
  delete from public.store_cheat_keys where id=p_key_id and status <> 'used';
  if not found then raise exception 'Key tidak ditemukan atau sudah pernah digunakan'; end if;
  perform public.novastria_admin_log('cheat_key_deleted','store_cheat_keys',p_key_id::text,'{}'::jsonb);
end;
$$;

create or replace function public.admin_complete_store_order_from_keys(p_order_id uuid, p_admin_note text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_order public.store_orders%rowtype;
  v_key_ids uuid[];
  v_delivery text;
begin
  if not public.is_novastria_admin() then raise exception 'Akses admin diperlukan'; end if;
  select * into v_order from public.store_orders where id=p_order_id for update;
  if not found then raise exception 'Pesanan tidak ditemukan'; end if;
  if v_order.status <> 'processing' then
    raise exception 'Pesanan harus berstatus Diproses setelah pembayaran diverifikasi';
  end if;
  select array_agg(s.id order by s.created_at,s.id) into v_key_ids
  from (
    select k.id,k.created_at from public.store_cheat_keys k
    where k.product=v_order.product and k.variant=v_order.variant and k.status='available'
    order by k.created_at,k.id for update skip locked limit v_order.quantity
  ) s;
  if coalesce(cardinality(v_key_ids),0) < v_order.quantity then
    raise exception 'Stok key tidak cukup. Dibutuhkan %, tersedia %. Pesanan belum diselesaikan.',
      v_order.quantity,coalesce(cardinality(v_key_ids),0);
  end if;
  update public.store_cheat_keys set status='used',assigned_order_id=v_order.id,used_at=now()
    where id=any(v_key_ids);
  select string_agg(k.key_value,E'\n' order by k.created_at,k.id) into v_delivery
    from public.store_cheat_keys k where k.id=any(v_key_ids);
  update public.store_orders set delivery_code=v_delivery,status='completed',
    admin_note=nullif(trim(coalesce(p_admin_note,'')),''),
    updated_at=now() where id=v_order.id;
  perform public.novastria_admin_log('store_order_completed_with_auto_key','store_order',v_order.id::text,
    jsonb_build_object('status','completed','key_count',cardinality(v_key_ids)));
end;
$$;

revoke all on function public.admin_list_cheat_keys() from public, anon;
revoke all on function public.admin_add_cheat_keys(text,text,text[]) from public, anon;
revoke all on function public.admin_delete_cheat_key(uuid) from public, anon;
revoke all on function public.admin_complete_store_order_from_keys(uuid,text) from public, anon;
grant execute on function public.admin_list_cheat_keys() to authenticated;
grant execute on function public.admin_add_cheat_keys(text,text,text[]) to authenticated;
grant execute on function public.admin_delete_cheat_key(uuid) to authenticated;
grant execute on function public.admin_complete_store_order_from_keys(uuid,text) to authenticated;
notify pgrst,'reload schema';

-- Support orders containing multiple keys (up to 20 items, max 500 chars each).
alter table public.store_orders drop constraint if exists store_orders_delivery_code_length_check;
alter table public.store_orders add constraint store_orders_delivery_code_length_check
  check (delivery_code is null or length(trim(delivery_code)) between 1 and 12000);
alter table public.store_cheat_keys add constraint store_cheat_keys_key_length_check
  check (length(trim(key_value)) between 3 and 500);

-- Require the manual payment verification stage before changing an order to processing.
create or replace function public.admin_update_store_order(
  p_order_id uuid,
  p_status text,
  p_admin_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  o public.store_orders%rowtype;
begin
  if not public.is_novastria_admin() then raise exception 'Akses admin diperlukan'; end if;
  if p_status not in ('pending_payment','pending_verification','processing','completed','cancelled') then
    raise exception 'Status pesanan tidak valid';
  end if;
  if p_status = 'completed' then
    raise exception 'Pesanan hanya dapat diselesaikan setelah key dialokasikan atau kode voucher dimasukkan';
  end if;
  select * into o from public.store_orders where id=p_order_id for update;
  if not found then raise exception 'Pesanan tidak ditemukan'; end if;
  if o.status in ('completed','cancelled') and o.status<>p_status then
    raise exception 'Pesanan selesai/dibatalkan tidak dapat diubah lagi';
  end if;
  if p_status='processing' and o.status<>'pending_verification' then
    raise exception 'Pesanan harus berstatus Menunggu verifikasi sebelum diproses';
  end if;
  if p_status='cancelled' and o.payment_method='Saldo reseller' then
    insert into public.wallet_transactions(user_id,direction,transaction_type,amount,description,store_order_id,created_by)
    select wt.user_id,'credit','refund',wt.amount,'Pengembalian saldo pesanan '||o.order_code,o.id,auth.uid()
    from public.wallet_transactions wt
    where wt.store_order_id=o.id and wt.transaction_type='purchase'
    on conflict (store_order_id,transaction_type) where store_order_id is not null do nothing;
  end if;
  update public.store_orders set status=p_status,admin_note=nullif(trim(coalesce(p_admin_note,'')),''),updated_at=now() where id=o.id;
  perform public.novastria_admin_log('store_order_'||p_status,'store_order',o.id::text,jsonb_build_object('status',p_status));
end;
$function$;
revoke all on function public.admin_update_store_order(uuid,text,text) from public, anon;
grant execute on function public.admin_update_store_order(uuid,text,text) to authenticated;
notify pgrst,'reload schema';
