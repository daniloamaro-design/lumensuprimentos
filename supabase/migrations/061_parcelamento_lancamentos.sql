-- ═══════════════════════════════════════════════════════════════════
-- 061_parcelamento_lancamentos.sql — Parcelamento de pagamento (Variedades).
-- Um pedido parcelado vira N lançamentos em compras_financeiro (pedido_ref "…-P1", "…-P2"…),
-- cada um com o próprio valor e vencimento; estas colunas ligam as parcelas entre si.
-- ═══════════════════════════════════════════════════════════════════
alter table public.compras_financeiro add column if not exists parcela_num          integer;
alter table public.compras_financeiro add column if not exists parcela_total        integer;
alter table public.compras_financeiro add column if not exists valor_total_pedido   numeric;
alter table public.compras_financeiro add column if not exists pedido_ref_base      text;   -- código do pedido sem o "-Pn"
alter table public.compras_financeiro add column if not exists parcela_venc_original text;  -- vencimento antes de parcelar (para desfazer)

notify pgrst, 'reload schema';
