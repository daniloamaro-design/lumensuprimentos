-- ═══════════════════════════════════════════════════════════════════
-- 066_perfis_personalizados.sql — Perfis de acesso com nome editável e perfis novos.
-- Perfil novo (personalizado) acessa somente o Patrimônio: as abas marcadas e,
-- se "pode alterar", também cadastra e edita. Aprovar ou recusar orçamento
-- continua só com a gestão.
-- Pode rodar mais de uma vez sem duplicar nada.
-- ═══════════════════════════════════════════════════════════════════

create table if not exists public.perfis (
  id            text primary key,
  nome          text not null,
  personalizado boolean not null default false,
  paginas       jsonb not null default '[]'::jsonb,
  pode_alterar  boolean not null default false,
  criado_em     timestamptz not null default now()
);
alter table public.perfis enable row level security;
drop policy if exists perfis_select on public.perfis;
create policy perfis_select on public.perfis for select using (public.papel() is not null);
drop policy if exists perfis_write on public.perfis;
create policy perfis_write on public.perfis for all
  using (public.eh_gestao()) with check (public.eh_gestao());
grant select, insert, update, delete on public.perfis to authenticated;

-- users.role passa a aceitar também os perfis criados na tela.
alter table public.users drop constraint if exists users_role_check;
create or replace function public.users_role_valido() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role not in ('admin','diretor','gerente','coordenador','financeiro','compras','estoque','escritorio','csl','coord_csl','usuario')
     and not exists (select 1 from public.perfis p where p.id = new.role and p.personalizado) then
    raise exception 'Perfil de acesso inválido: %', new.role;
  end if;
  return new;
end $$;
drop trigger if exists users_role_valido_trg on public.users;
create trigger users_role_valido_trg before insert or update of role on public.users
  for each row execute function public.users_role_valido();

create or replace function public.pat_pode_ver() returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_gestao() or exists (select 1 from public.perfis p
    where p.id = public.papel() and p.personalizado and jsonb_array_length(p.paginas) > 0)
$$;
create or replace function public.pat_pode_alterar() returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_gestao() or exists (select 1 from public.perfis p
    where p.id = public.papel() and p.personalizado and p.pode_alterar and jsonb_array_length(p.paginas) > 0)
$$;

do $$
declare t text;
begin
  foreach t in array array['patrimonio_tipos','patrimonio_itens','patrimonio_movimentos','patrimonio_orcamentos','patrimonio_setores'] loop
    execute format('drop policy if exists %I on public.%I', t || '_perfil_ver', t);
    execute format('create policy %I on public.%I for select using (public.pat_pode_ver())', t || '_perfil_ver', t);
    execute format('drop policy if exists %I on public.%I', t || '_perfil_incluir', t);
    execute format('create policy %I on public.%I for insert with check (public.pat_pode_alterar())', t || '_perfil_incluir', t);
    execute format('drop policy if exists %I on public.%I', t || '_perfil_alterar', t);
    execute format('create policy %I on public.%I for update using (public.pat_pode_alterar()) with check (public.pat_pode_alterar())', t || '_perfil_alterar', t);
  end loop;
end $$;

-- Recusar orçamento é decisão da gestão.
create or replace function public.patrimonio_orc_recusa() returns trigger language plpgsql as $$
begin
  if new.recusado_em is distinct from old.recusado_em and not public.eh_gestao() then
    raise exception 'Somente a coordenação ou a gerência pode recusar um orçamento.';
  end if;
  return new;
end $$;
drop trigger if exists patrimonio_orc_recusa_trg on public.patrimonio_orcamentos;
create trigger patrimonio_orc_recusa_trg before update on public.patrimonio_orcamentos
  for each row execute function public.patrimonio_orc_recusa();

-- Fotos e orçamentos anexados do patrimônio.
drop policy if exists patrimonio_arquivos_ver on storage.objects;
create policy patrimonio_arquivos_ver on storage.objects for select to authenticated
  using (bucket_id = 'pedidos' and name like 'patrimonio/%' and public.pat_pode_ver());
drop policy if exists patrimonio_arquivos_enviar on storage.objects;
create policy patrimonio_arquivos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'pedidos' and name like 'patrimonio/%' and public.pat_pode_alterar());

notify pgrst, 'reload schema';
