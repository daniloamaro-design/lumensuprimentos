-- 058_quotations_valor_cotado.sql — guarda o total originalmente cotado pelo fornecedor.
-- Em "Aprovar por produto", ao salvar a seleção o campo valor passa a ser só a parte escolhida
-- (para relatórios e comparativos); valor_cotado preserva o total que o fornecedor cotou.
-- É seguro rodar mais de uma vez.

alter table quotations add column if not exists valor_cotado numeric;

notify pgrst, 'reload schema';
