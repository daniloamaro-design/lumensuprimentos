-- ═══════════════════════════════════════════════════════════════════
-- 063_patrimonio_doacoes.sql — Módulo Patrimônio e Doações (fase 1).
-- Cada equipamento é uma ficha com código próprio (ex.: GEL-0001). O histórico
-- (entrada, destinação, retorno, mudança de estado, baixa) fica em patrimonio_movimentos.
-- origem 'levantamento' e a coluna setor já ficam prontas para o levantamento patrimonial.
-- Acesso: somente admin, direção, gerência e coordenação.
-- Pode rodar mais de uma vez sem duplicar nada.
-- ═══════════════════════════════════════════════════════════════════

create table if not exists public.patrimonio_tipos (
  id         text primary key default (gen_random_uuid()::text),
  nome       text not null unique,
  prefixo    text not null unique,
  categoria  text,
  criado_em  timestamptz not null default now()
);

create table if not exists public.patrimonio_itens (
  id            text primary key default (gen_random_uuid()::text),
  codigo        text not null unique,
  tipo_id       text,
  tipo_nome     text not null,
  descricao     text,
  estado        text not null default 'bom'     check (estado in ('bom','reparo','sem_conserto')),
  situacao      text not null default 'estoque' check (situacao in ('estoque','destinado','baixado')),
  local         text,
  setor         text,
  origem        text not null default 'doacao'  check (origem in ('doacao','levantamento')),
  doador        text,
  data_entrada  date,
  obs           text,
  foto_path     text,
  criado_por    text,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table if not exists public.patrimonio_movimentos (
  id          text primary key default (gen_random_uuid()::text),
  item_id     text not null references public.patrimonio_itens(id) on delete cascade,
  tipo        text not null,
  de_local    text,
  para_local  text,
  data        date,
  responsavel text,
  obs         text,
  criado_por  text,
  criado_em   timestamptz not null default now()
);
create index if not exists patrimonio_mov_item_idx on public.patrimonio_movimentos(item_id);

alter table public.patrimonio_tipos      enable row level security;
alter table public.patrimonio_itens      enable row level security;
alter table public.patrimonio_movimentos enable row level security;

drop policy if exists patrimonio_tipos_all on public.patrimonio_tipos;
create policy patrimonio_tipos_all on public.patrimonio_tipos for all
  using (public.eh_gestao()) with check (public.eh_gestao());
drop policy if exists patrimonio_itens_all on public.patrimonio_itens;
create policy patrimonio_itens_all on public.patrimonio_itens for all
  using (public.eh_gestao()) with check (public.eh_gestao());
drop policy if exists patrimonio_mov_all on public.patrimonio_movimentos;
create policy patrimonio_mov_all on public.patrimonio_movimentos for all
  using (public.eh_gestao()) with check (public.eh_gestao());

grant select, insert, update, delete on public.patrimonio_tipos, public.patrimonio_itens, public.patrimonio_movimentos to authenticated;

insert into public.patrimonio_tipos (nome, prefixo, categoria) values
  ('Geladeira','GEL','Eletrodomésticos'), ('Fogão','FOG','Eletrodomésticos'), ('Freezer','FRE','Eletrodomésticos'),
  ('Máquina de lavar','MAQ','Eletrodomésticos'), ('Micro-ondas','MIC','Eletrodomésticos'), ('Liquidificador','LIQ','Eletrodomésticos'),
  ('Ventilador','VEN','Eletrodomésticos'), ('Ar-condicionado','ARC','Eletrodomésticos'), ('Bebedouro','BEB','Eletrodomésticos'),
  ('Televisor','TV','Eletrônicos e informática'), ('Computador','PC','Eletrônicos e informática'),
  ('Notebook','NOT','Eletrônicos e informática'), ('Impressora','IMP','Eletrônicos e informática'),
  ('Mesa','MES','Móveis'), ('Cadeira','CAD','Móveis'), ('Armário','ARM','Móveis'), ('Sofá','SOF','Móveis'),
  ('Cama','CAM','Móveis'), ('Beliche','BEL','Móveis'), ('Colchão','COL','Colchões e enxoval')
on conflict do nothing;

notify pgrst, 'reload schema';
