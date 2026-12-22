CREATE TYPE "public"."custo_natureza" AS ENUM('direto', 'indireto', 'despesa');--> statement-breakpoint
CREATE TABLE "baixa_sem_pagamento" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" text NOT NULL,
	"obra_id" uuid NOT NULL,
	"integracao_id" uuid NOT NULL,
	"tipo" "lancamento_tipo" NOT NULL,
	"titulo" text NOT NULL,
	"parcela" text NOT NULL,
	"tipo_baixa" text NOT NULL,
	"data_baixa" date,
	"valor_centavos" bigint NOT NULL,
	"contraparte" text,
	"documento" text,
	"id_origem" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "obra" ADD COLUMN "receita_contratada_centavos" bigint;--> statement-breakpoint
ALTER TABLE "obra" ADD COLUMN "erp_lido_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "categoria" ADD COLUMN "natureza" "custo_natureza" DEFAULT 'direto' NOT NULL;--> statement-breakpoint
ALTER TABLE "etapa" ADD COLUMN "natureza" "custo_natureza" DEFAULT 'direto' NOT NULL;--> statement-breakpoint
ALTER TABLE "baixa_sem_pagamento" ADD CONSTRAINT "baixa_obra_empresa_fk" FOREIGN KEY ("obra_id","empresa_id") REFERENCES "public"."obra"("id","empresa_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "baixa_sem_pagamento" ADD CONSTRAINT "baixa_integracao_fk" FOREIGN KEY ("integracao_id","empresa_id") REFERENCES "public"."integracao"("id","empresa_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "baixa_origem_uidx" ON "baixa_sem_pagamento" USING btree ("integracao_id","id_origem");--> statement-breakpoint
CREATE INDEX "baixa_obra_data_idx" ON "baixa_sem_pagamento" USING btree ("obra_id","tipo","data_baixa");--> statement-breakpoint
CREATE INDEX "baixa_titulo_idx" ON "baixa_sem_pagamento" USING btree ("integracao_id","tipo","titulo","parcela");--> statement-breakpoint
ALTER TABLE "obra" ADD CONSTRAINT "obra_receita_nao_negativa" CHECK ("obra"."receita_contratada_centavos" >= 0);