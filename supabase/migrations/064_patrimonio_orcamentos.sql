-- ═══════════════════════════════════════════════════════════════════
-- 064_patrimonio_orcamentos.sql — Orçamentos de manutenção por item do patrimônio.
-- Aprovação em duas etapas (coordenação e gerência), conferida aqui no banco.
-- Depois da primeira aprovação, fornecedor e valor não podem mais ser alterados.
-- Pode rodar mais de uma vez sem duplicar nada.
-- ═══════════════════════════════════════════════════════════════════

create table if not exists public.patrimonio_orcamentos (
  id                text primary key default (gen_random_uuid()::text),
  item_id           text not null references public.patrimonio_itens(id) on delete cascade,
  fornecedor        text not null,
  descricao         text,
  valor             numeric(12,2) not null check (valor >= 0),
  data              date,
  prazo             text,
  arquivo_path      text,
  arquivo_nome      text,
  status            text not null default 'pendente' check (status in ('pendente','aprovado','recusado')),
  aprov_coord_por   text,
  aprov_coord_em    timestamptz,
  aprov_gerente_por text,
  aprov_gerente_em  timestamptz,
  recusado_por      text,
  recusado_em       timestamptz,
  motivo_recusa     text,
  concluido_em      date,
  criado_por        text,
  criado_em         timestamptz not null default now()
);
create index if not exists patrimonio_orc_item_idx on public.patrimonio_orcamentos(item_id);

create or replace function public.patrimonio_orc_regras() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.aprov_coord_por := null;  new.aprov_coord_em := null;
    new.aprov_gerente_por := null; new.aprov_gerente_em := null;
    new.recusado_por := null; new.recusado_em := null; new.concluido_em := null;
  else
    if new.aprov_coord_em is distinct from old.aprov_coord_em and public.papel() not in ('coordenador','admin') then
      raise exception 'Somente a coordenação pode dar a aprovação da coordenação.';
    end if;
    if new.aprov_gerente_em is distinct from old.aprov_gerente_em and public.papel() not in ('gerente','diretor','admin') then
      raise exception 'Somente a gerência ou a direção pode dar a aprovação da gerência.';
    end if;
    if (old.aprov_coord_em is not null or old.aprov_gerente_em is not null)
       and (new.valor is distinct from old.valor or new.fornecedor is distinct from old.fornecedor or new.item_id is distinct from old.item_id) then
      raise exception 'Orçamento já aprovado não pode ter fornecedor ou valor alterado.';
    end if;
    if old.status = 'recusado' and new.recusado_em is null then
      raise exception 'Orçamento recusado não pode ser reaberto. Lance um novo.';
    end if;
  end if;
  new.status := case
    when new.recusado_em is not null then 'recusado'
    when new.aprov_coord_em is not null and new.aprov_gerente_em is not null then 'aprovado'
    else 'pendente' end;
  return new;
end $$;

drop trigger if exists patrimonio_orc_regras_trg on public.patrimonio_orcamentos;
create trigger patrimonio_orc_regras_trg before insert or update on public.patrimonio_orcamentos
  for each row execute function public.patrimonio_orc_regras();

alter table public.patrimonio_orcamentos enable row level security;
drop policy if exists patrimonio_orc_all on public.patrimonio_orcamentos;
create policy patrimonio_orc_all on public.patrimonio_orcamentos for all
  using (public.eh_gestao()) with check (public.eh_gestao());
grant select, insert, update, delete on public.patrimonio_orcamentos to authenticated;

notify pgrst, 'reload schema';
