-- ═══════════════════════════════════════════════════════════════════
-- 062_pagamentos_juntos.sql — Juntar pagamentos (Variedades): vários pedidos pagos num boleto só.
-- O lançamento resultante guarda, em pedidos_juntos, o resumo de cada pedido original
-- (usado para exibir "N pedidos juntos" e para desfazer a junção).
-- ═══════════════════════════════════════════════════════════════════
alter table public.compras_financeiro add column if not exists pedidos_juntos jsonb;

notify pgrst, 'reload schema';
