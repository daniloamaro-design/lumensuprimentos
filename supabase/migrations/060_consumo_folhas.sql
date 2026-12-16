-- ═══════════════════════════════════════════════════════════════════
-- 060_consumo_folhas.sql — Folha semanal de Consumo Alimentar (espelho da folha de papel).
--  Uma linha por casa/semana (segunda-feira). `dias` guarda, para seg..dom:
--  { seg: { pessoas: 25, cereais: {"cereal__arroz": {cafe:6, almoco:0, ...}}, proteinas: {"proteina__carre": {almoco:5}} } }
--  O sistema calcula as médias a partir daqui e aplica ao plano da casa (consumo_planos).
-- ═══════════════════════════════════════════════════════════════════
create table if not exists consumo_folhas (
  id             text primary key default (gen_random_uuid()::text),
  house          text not null,
  semana_inicio  date not null,                    -- segunda-feira da semana
  dias           jsonb not null default '{}'::jsonb,
  atualizado_em  timestamptz not null default now(),
  atualizado_por text,
  unique (house, semana_inicio)
);
create index if not exists consumo_folhas_house_idx on consumo_folhas(house, semana_inicio);

alter table consumo_folhas enable row level security;
drop policy if exists consumo_folhas_all on consumo_folhas;
create policy consumo_folhas_all on consumo_folhas for all
  using (eh_gestao() or papel() = 'compras') with check (eh_gestao() or papel() = 'compras');

notify pgrst, 'reload schema';
