-- 069: pedidos sem "statement timeout". As regras de acesso chamavam papel()/eh_gestao()/perfil_mod()
-- uma vez POR LINHA. Dentro de "(select ...)" o banco calcula uma vez só por consulta.
-- Quem vê ou altera o quê continua igual. Pode rodar mais de uma vez.
do $$
declare p record; q text; c text;
begin
  for p in select * from pg_policies
           where schemaname = 'public' and tablename in ('orders', 'order_items', 'quotations')
  loop
    -- já ajustada: não mexe de novo
    continue when coalesce(p.qual, '') || coalesce(p.with_check, '') ~* 'select\s+(public\.|auth\.)?(eh_gestao|papel|perfil_mod|uid)\(';
    q := p.qual; c := p.with_check;
    q := regexp_replace(q, '(public\.)?\m(eh_gestao\(\)|papel\(\)|perfil_mod\(ARRAY\[[^]]*\], (true|false)\))', '(select public.\2)', 'g');
    c := regexp_replace(c, '(public\.)?\m(eh_gestao\(\)|papel\(\)|perfil_mod\(ARRAY\[[^]]*\], (true|false)\))', '(select public.\2)', 'g');
    q := replace(q, 'auth.uid()', '(select auth.uid())');
    c := replace(c, 'auth.uid()', '(select auth.uid())');
    continue when q is not distinct from p.qual and c is not distinct from p.with_check;
    execute format('alter policy %I on public.%I', p.policyname, p.tablename)
      || coalesce(' using (' || q || ')', '')
      || coalesce(' with check (' || c || ')', '');
  end loop;
end $$;

create index if not exists orders_created_idx on public.orders (created_at desc);
