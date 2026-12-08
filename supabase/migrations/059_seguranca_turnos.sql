-- Segurança: escala por turnos (dia + posto + quantidade + horário + observação) e, na contratação,
-- fornecedor e valor por turno. Cada fornecedor vira um lançamento no Financeiro (partes_fornecedor).
-- Solicitações antigas não mudam (continuam com um fornecedor e um valor).
alter table seguranca_solicitacoes add column if not exists turnos jsonb;
alter table seguranca_solicitacoes add column if not exists partes_fornecedor jsonb;
notify pgrst, 'reload schema';
