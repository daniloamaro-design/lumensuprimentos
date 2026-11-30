-- 057_estoque_saldos.sql — o banco soma o estoque (entradas/saídas por casa e produto).
-- Antes, a tela Estoque Atual baixava TODAS as linhas de movements/movement_items (mais de 11 mil)
-- e somava no navegador; com o crescimento, as páginas finais estouravam o tempo (erro 500).
-- Agora a tela chama estoque_saldos() e recebe só o total por casa/produto (algumas centenas de linhas).
-- Mesma regra de leitura de hoje: gestão, compras, estoque, csl e coord_csl.
-- É seguro rodar mais de uma vez.

create or replace function public.estoque_saldos()
returns table (
  house     text,
  cat_key   text,
  prod_id   text,
  prod_nome text,
  unidade   text,
  entradas  numeric,
  saidas    numeric
)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
begin
  if not (eh_gestao() or papel() in ('compras', 'estoque', 'csl', 'coord_csl')) then
    raise exception 'Sem permissão para ver o estoque.';
  end if;
  return query
    select m.house,
           mi.cat_key,
           mi.prod_id,
           max(mi.prod_nome),
           max(mi.unidade),
           coalesce(sum(mi.qty) filter (where m.type = 'entrada'), 0),
           coalesce(sum(mi.qty) filter (where m.type <> 'entrada'), 0)
      from movements m
      join movement_items mi on mi.movement_id = m.id
     group by m.house, mi.cat_key, mi.prod_id
     order by m.house, mi.cat_key, mi.prod_id;
end $$;

revoke all on function public.estoque_saldos() from public, anon;
grant execute on function public.estoque_saldos() to authenticated;

notify pgrst, 'reload schema';
