-- ═══════════════════════════════════════════════════════════════════
-- 067_perfis_todos_modulos.sql — Perfis criados na tela passam a acessar qualquer módulo.
-- perfis.modulos = {"frete":"ver", "patrimonio":"alterar", ...}
-- Só ACRESCENTA regras para perfis personalizados; os perfis do sistema não mudam.
-- "ver" lê; "alterar" também inclui e edita. Excluir continua só com os perfis do sistema
-- (a exceção são as linhas de itens, que o sistema regrava ao salvar).
-- Usuários e permissões nunca são liberados para perfis personalizados.
-- Rode depois da 066. Pode rodar mais de uma vez.
-- ═══════════════════════════════════════════════════════════════════

alter table public.perfis add column if not exists modulos jsonb not null default '{}'::jsonb;

-- O perfil do usuário logado tem algum destes módulos? (alterar = precisa poder alterar)
create or replace function public.perfil_mod(mods text[], alterar boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.perfis p,
      jsonb_each_text(case
        when p.modulos <> '{}'::jsonb then p.modulos
        when jsonb_array_length(p.paginas) > 0 then jsonb_build_object('patrimonio', case when p.pode_alterar then 'alterar' else 'ver' end)
        else '{}'::jsonb end) m
    where p.id = public.papel() and p.personalizado
      and m.key = any(mods) and (not alterar or m.value = 'alterar'))
$$;

create or replace function public.pat_pode_ver() returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_gestao() or public.perfil_mod(array['patrimonio'], false)
$$;
create or replace function public.pat_pode_alterar() returns boolean
language sql stable security definer set search_path = public as $$
  select public.eh_gestao() or public.perfil_mod(array['patrimonio'], true)
$$;

do $$
declare r record; mods text;
begin
  for r in select * from (values
    -- tabela,                      módulos que leem,                                                  módulos que alteram
    ('orders',                     'suprimentos,financeiro,fornecedores,diretoria,coord',             'suprimentos,financeiro'),
    ('order_items',                'suprimentos,financeiro,fornecedores,diretoria,coord',             'suprimentos,financeiro'),
    ('quotations',                 'suprimentos,financeiro,fornecedores,diretoria,coord',             'suprimentos,fornecedores'),
    ('movements',                  'suprimentos,diretoria,coord',                                     'suprimentos,coord'),
    ('movement_items',             'suprimentos,diretoria,coord',                                     'suprimentos,coord'),
    ('transferencias',             'suprimentos,diretoria',                                           'suprimentos'),
    ('transferencia_items',        'suprimentos,diretoria',                                           'suprimentos'),
    ('transferencias_financeiras', 'suprimentos,financeiro,diretoria',                                'suprimentos,financeiro'),
    ('orcamentos_financeiros',     'suprimentos,financeiro,diretoria',                                'suprimentos,financeiro'),
    ('compras_financeiro',         'suprimentos,financeiro,variedades,passagens,frete,seguranca,diretoria,coord', 'suprimentos,financeiro,variedades,passagens,frete,seguranca'),
    ('suppliers',                  'suprimentos,financeiro,variedades,passagens,frete,seguranca,fornecedores,diretoria,coord', 'suprimentos,fornecedores'),
    ('suppliers_contatos',         'suprimentos,financeiro,fornecedores',                             'suprimentos,fornecedores'),
    ('prices',                     'suprimentos,fornecedores',                                        'suprimentos'),
    ('prices_historico',           'suprimentos,fornecedores',                                        'suprimentos'),
    ('produtos',                   'suprimentos',                                                     'suprimentos'),
    ('categorias',                 'suprimentos',                                                     'suprimentos'),
    ('config',                     'suprimentos,coord',                                               'suprimentos'),
    ('centros_custo',              'suprimentos,coord',                                               'coord'),
    ('centro_custo_categorias',    'suprimentos,coord',                                               'coord'),
    ('houses',                     'suprimentos',                                                     'suprimentos'),
    ('cidades',                    'suprimentos',                                                     'suprimentos'),
    ('casas_tipo_compra',          'suprimentos',                                                     'suprimentos'),
    ('percapitas',                 'suprimentos,coord,diretoria',                                     'suprimentos,coord'),
    ('metas',                      'suprimentos,financeiro,diretoria,coord',                          'suprimentos'),
    ('metas_historico',            'suprimentos,diretoria',                                           'suprimentos'),
    ('inventarios',                'suprimentos,coord',                                               'suprimentos,coord'),
    ('ajustes',                    'suprimentos,coord',                                               'suprimentos,coord'),
    ('consumo_planos',             'suprimentos,coord',                                               'suprimentos,coord'),
    ('consumo_folhas',             'suprimentos,coord',                                               'suprimentos,coord'),
    ('consumo_baixas',             'suprimentos,coord',                                               'suprimentos,coord'),
    ('consumo_auditorias',         'suprimentos,coord',                                               'suprimentos,coord'),
    ('cardapio_planos',            'suprimentos',                                                     'suprimentos'),
    ('kanban_tasks',               'suprimentos',                                                     'suprimentos'),
    ('var_solicitacoes',           'variedades,financeiro,suprimentos',                               'variedades'),
    ('var_orcamentos',             'variedades,financeiro,suprimentos',                               'variedades'),
    ('var_propostas',              'variedades',                                                      'variedades'),
    ('var_proposta_itens',         'variedades',                                                      'variedades'),
    ('var_setores',                'variedades,coord',                                                'coord'),
    ('passagens_solicitacoes',     'passagens,financeiro,diretoria,coord',                            'passagens'),
    ('passagens_metas',            'passagens,diretoria,coord',                                       'passagens'),
    ('pessoas_passagens',          'passagens',                                                       'passagens'),
    ('fretes',                     'frete,financeiro,diretoria,coord',                                'frete'),
    ('fretes_metas',               'frete,diretoria,coord',                                           'frete'),
    ('seguranca_solicitacoes',     'seguranca,financeiro',                                            'seguranca'),
    ('plano_acao',                 'diretoria',                                                       'diretoria'),
    ('coord_ferias_pessoas',       'coord',                                                           'coord'),
    ('coord_ferias_periodos',      'coord',                                                           'coord'),
    ('coord_rotina_itens',         'coord',                                                           'coord'),
    ('coord_rotina_modelo',        'coord',                                                           'coord'),
    ('coord_rotina_pedidos',       'coord',                                                           'coord'),
    ('coord_rotina_sugestoes',     'coord',                                                           'coord')
  ) as x(tabela, ler, escrever)
  loop
    continue when to_regclass('public.' || r.tabela) is null;
    mods := format('public.perfil_mod(%L::text[], false)', string_to_array(r.ler, ','));
    execute format('drop policy if exists perfil_ver on public.%I', r.tabela);
    execute format('create policy perfil_ver on public.%I for select using (%s)', r.tabela, mods);
    mods := format('public.perfil_mod(%L::text[], true)', string_to_array(r.escrever, ','));
    execute format('drop policy if exists perfil_incluir on public.%I', r.tabela);
    execute format('create policy perfil_incluir on public.%I for insert with check (%s)', r.tabela, mods);
    execute format('drop policy if exists perfil_alterar on public.%I', r.tabela);
    execute format('create policy perfil_alterar on public.%I for update using (%s) with check (%s)', r.tabela, mods, mods);
    if r.tabela in ('order_items','movement_items','transferencia_items','var_proposta_itens','centro_custo_categorias') then
      execute format('drop policy if exists perfil_regravar on public.%I', r.tabela);
      execute format('create policy perfil_regravar on public.%I for delete using (%s)', r.tabela, mods);
    end if;
  end loop;
end $$;

-- Anexos (boletos, notas, orçamentos) dos demais módulos.
drop policy if exists perfil_arquivos_ver on storage.objects;
create policy perfil_arquivos_ver on storage.objects for select to authenticated
  using (bucket_id = 'pedidos' and name not like 'patrimonio/%'
    and public.perfil_mod(array['suprimentos','financeiro','variedades','passagens','frete','seguranca','fornecedores','diretoria'], false));
drop policy if exists perfil_arquivos_enviar on storage.objects;
create policy perfil_arquivos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'pedidos' and name not like 'patrimonio/%'
    and public.perfil_mod(array['suprimentos','financeiro','variedades','passagens','frete','seguranca','fornecedores'], true));

-- Estoque Atual também para perfis personalizados com Suprimentos.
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
  if not (eh_gestao() or papel() in ('compras', 'estoque', 'csl', 'coord_csl') or public.perfil_mod(array['suprimentos'], false)) then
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
