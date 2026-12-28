-- 068: todos os perfis podem receber módulos e abas, e podem ser retirados da lista.
-- Nos perfis antigos, só o que for ACRESCENTADO na tela (coluna extras) ganha acesso no banco.
-- Rode depois da 067. Pode rodar mais de uma vez.
alter table public.perfis add column if not exists oculto boolean not null default false;
alter table public.perfis add column if not exists extras jsonb not null default '{}'::jsonb;

create or replace function public.perfil_mod(mods text[], alterar boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.perfis p,
      jsonb_each_text(case
        when not p.personalizado then p.extras
        when p.modulos <> '{}'::jsonb then p.modulos
        when jsonb_array_length(p.paginas) > 0 then jsonb_build_object('patrimonio', case when p.pode_alterar then 'alterar' else 'ver' end)
        else '{}'::jsonb end) m
    where p.id = public.papel()
      and m.key = any(mods) and (not alterar or m.value = 'alterar'))
$$;

-- Perfis que já existiam no sistema: só o admin muda. Perfis criados na tela: a gestão.
drop policy if exists perfis_write on public.perfis;
create policy perfis_write on public.perfis for all
  using (public.papel() = 'admin' or (personalizado and public.eh_gestao()))
  with check (public.papel() = 'admin' or (personalizado and public.eh_gestao()));

notify pgrst, 'reload schema';
