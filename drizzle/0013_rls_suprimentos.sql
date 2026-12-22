-- Isolamento por obra das tabelas de Suprimentos: a pessoa vê os pedidos e contratos das obras dela.
SELECT rgo_enable_rls('compromisso', 'obra');--> statement-breakpoint
SELECT rgo_enable_rls('compromisso_apropriacao', 'obra');--> statement-breakpoint
SELECT rgo_enable_rls('medicao', 'obra');--> statement-breakpoint
SELECT rgo_enable_rls('solicitacao_compra', 'obra');
