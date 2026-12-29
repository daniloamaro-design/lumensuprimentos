-- 070: o mesmo ajuste da 069 em todas as tabelas (movimentações também estouravam o tempo).
-- Quem vê ou altera o quê continua igual. Pode rodar mais de uma vez.
do $$
declare p record; q text; c text;
begin
  for p in select * from pg_policies
           where schemaname = 'public'
  loop
    -- já ajustada: não mexe de novo
    continue when coalesce(p.qual, '') || coalesce(p.with_check, '') ~* 'select\s+(public\.|auth\.)?(eh_gestao|papel|perfil_mod|pat_pode_ver|pat_pode_alterar|uid)\(';
    q := p.qual; c := p.with_check;
    q := regexp_replace(q, '(public\.)?\m(eh_gestao\(\)|papel\(\)|pat_pode_ver\(\)|pat_pode_alterar\(\)|perfil_mod\(ARRAY\[[^]]*\], (true|false)\))', '(select public.\2)', 'g');
    c := regexp_replace(c, '(public\.)?\m(eh_gestao\(\)|papel\(\)|pat_pode_ver\(\)|pat_pode_alterar\(\)|perfil_mod\(ARRAY\[[^]]*\], (true|false)\))', '(select public.\2)', 'g');
    q := replace(q, 'auth.uid()', '(select auth.uid())');
    c := replace(c, 'auth.uid()', '(select auth.uid())');
    continue when q is not distinct from p.qual and c is not distinct from p.with_check;
    execute format('alter policy %I on public.%I', p.policyname, p.tablename)
      || coalesce(' using (' || q || ')', '')
      || coalesce(' with check (' || c || ')', '');
  end loop;
end $$;
