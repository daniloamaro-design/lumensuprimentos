-- ═══════════════════════════════════════════════════════════════════
-- 065_patrimonio_locais.sql — Locais do patrimônio: setores, locais extras e conferência.
-- Em patrimonio_setores, uma linha com nome vazio representa um local criado só para o
-- patrimônio (que não está no cadastro de casas).
-- Pode rodar mais de uma vez sem duplicar nada.
-- ═══════════════════════════════════════════════════════════════════

create table if not exists public.patrimonio_setores (
  id        text primary key default (gen_random_uuid()::text),
  local     text not null,
  nome      text not null default '',
  criado_em timestamptz not null default now(),
  unique (local, nome)
);

alter table public.patrimonio_itens add column if not exists conferido_em  date;
alter table public.patrimonio_itens add column if not exists conferido_por text;

alter table public.patrimonio_setores enable row level security;
drop policy if exists patrimonio_setores_all on public.patrimonio_setores;
create policy patrimonio_setores_all on public.patrimonio_setores for all
  using (public.eh_gestao()) with check (public.eh_gestao());
grant select, insert, update, delete on public.patrimonio_setores to authenticated;

notify pgrst, 'reload schema';
