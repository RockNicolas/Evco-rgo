-- Meses fechados do RGO: cada pessoa vê os das obras dela; só o administrador fecha e reabre.
SELECT rgo_enable_rls('rgo_mensal', 'obra');--> statement-breakpoint

-- Mês fechado não muda: nem o administrador altera os números, só o comentário.
REVOKE UPDATE ON rgo_mensal FROM rgo_app;--> statement-breakpoint
GRANT UPDATE (comentario, updated_at) ON rgo_mensal TO rgo_app;
