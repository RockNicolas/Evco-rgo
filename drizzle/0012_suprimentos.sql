CREATE TYPE "public"."compra_situacao" AS ENUM('autorizado', 'a_autorizar', 'reprovado', 'em_inclusao');--> statement-breakpoint
CREATE TYPE "public"."compromisso_tipo" AS ENUM('pedido', 'contrato');--> statement-breakpoint
CREATE TABLE "compromisso" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" text NOT NULL,
	"obra_id" uuid NOT NULL,
	"integracao_id" uuid NOT NULL,
	"obra_origem" text NOT NULL,
	"tipo" "compromisso_tipo" NOT NULL,
	"id_origem" text NOT NULL,
	"numero" text NOT NULL,
	"fornecedor_origem" text,
	"fornecedor" text,
	"descricao" text,
	"data" date,
	"prazo" date,
	"situacao" "compra_situacao" NOT NULL,
	"iniciado" boolean DEFAULT false NOT NULL,
	"atrasado" boolean DEFAULT false NOT NULL,
	"valor_centavos" bigint NOT NULL,
	"saldo_centavos" bigint NOT NULL,
	"a_liberar_centavos" bigint DEFAULT 0 NOT NULL,
	"titulo_previsao" text,
	"contrato" text,
	"aditivos" integer DEFAULT 0 NOT NULL,
	"aditivos_centavos" bigint DEFAULT 0 NOT NULL,
	"previsto_centavos" bigint DEFAULT 0 NOT NULL,
	"duvida_centavos" bigint DEFAULT 0 NOT NULL,
	"adiantado_centavos" bigint DEFAULT 0 NOT NULL,
	"no_contrato_centavos" bigint DEFAULT 0 NOT NULL,
	"conta_centavos" bigint DEFAULT 0 NOT NULL,
	"saldo_conhecido" boolean DEFAULT true NOT NULL,
	"detalhado" boolean DEFAULT false NOT NULL,
	"assinatura" text DEFAULT '' NOT NULL,
	"lido_em" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "compromisso_id_obra_empresa_uq" UNIQUE("id","obra_id","empresa_id")
);
--> statement-breakpoint
CREATE TABLE "compromisso_apropriacao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" text NOT NULL,
	"obra_id" uuid NOT NULL,
	"compromisso_id" uuid NOT NULL,
	"unidade_codigo" text DEFAULT '' NOT NULL,
	"unidade_nome" text,
	"item_codigo" text DEFAULT '' NOT NULL,
	"saldo_centavos" bigint NOT NULL,
	"conta_centavos" bigint DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "medicao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" text NOT NULL,
	"obra_id" uuid NOT NULL,
	"compromisso_id" uuid NOT NULL,
	"numero" integer NOT NULL,
	"data" date,
	"vencimento" date,
	"valor_centavos" bigint NOT NULL,
	"a_liberar_centavos" bigint DEFAULT 0 NOT NULL,
	"situacao" "compra_situacao" NOT NULL,
	"finalizada" boolean DEFAULT false NOT NULL,
	"titulos" text[],
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "solicitacao_compra" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" text NOT NULL,
	"obra_id" uuid NOT NULL,
	"integracao_id" uuid NOT NULL,
	"obra_origem" text NOT NULL,
	"id_origem" text NOT NULL,
	"numero" text NOT NULL,
	"item" integer NOT NULL,
	"descricao" text NOT NULL,
	"quantidade" double precision,
	"unidade_medida" text,
	"estimado_centavos" bigint,
	"situacao" "compra_situacao" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "obra" ADD COLUMN "suprimentos_lido_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "integracao_obra" ADD COLUMN "suprimentos_lido_em" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "baixa_sem_pagamento" ADD COLUMN "credor_origem" text;--> statement-breakpoint
ALTER TABLE "lancamento" ADD COLUMN "credor_origem" text;--> statement-breakpoint
ALTER TABLE "lancamento" ADD COLUMN "modulo_origem" text;--> statement-breakpoint
ALTER TABLE "compromisso" ADD CONSTRAINT "compromisso_obra_empresa_fk" FOREIGN KEY ("obra_id","empresa_id") REFERENCES "public"."obra"("id","empresa_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compromisso" ADD CONSTRAINT "compromisso_integracao_fk" FOREIGN KEY ("integracao_id","empresa_id") REFERENCES "public"."integracao"("id","empresa_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compromisso_apropriacao" ADD CONSTRAINT "compromisso_apropriacao_fk" FOREIGN KEY ("compromisso_id","obra_id","empresa_id") REFERENCES "public"."compromisso"("id","obra_id","empresa_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "medicao" ADD CONSTRAINT "medicao_compromisso_fk" FOREIGN KEY ("compromisso_id","obra_id","empresa_id") REFERENCES "public"."compromisso"("id","obra_id","empresa_id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "solicitacao_compra" ADD CONSTRAINT "solicitacao_obra_empresa_fk" FOREIGN KEY ("obra_id","empresa_id") REFERENCES "public"."obra"("id","empresa_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "solicitacao_compra" ADD CONSTRAINT "solicitacao_integracao_fk" FOREIGN KEY ("integracao_id","empresa_id") REFERENCES "public"."integracao"("id","empresa_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "compromisso_origem_uidx" ON "compromisso" USING btree ("integracao_id","id_origem");--> statement-breakpoint
CREATE INDEX "compromisso_obra_idx" ON "compromisso" USING btree ("obra_id","tipo");--> statement-breakpoint
CREATE UNIQUE INDEX "compromisso_apropriacao_uidx" ON "compromisso_apropriacao" USING btree ("compromisso_id","unidade_codigo","item_codigo");--> statement-breakpoint
CREATE INDEX "compromisso_apropriacao_obra_idx" ON "compromisso_apropriacao" USING btree ("obra_id");--> statement-breakpoint
CREATE UNIQUE INDEX "medicao_numero_uidx" ON "medicao" USING btree ("compromisso_id","numero");--> statement-breakpoint
CREATE INDEX "medicao_obra_idx" ON "medicao" USING btree ("obra_id");--> statement-breakpoint
CREATE UNIQUE INDEX "solicitacao_origem_uidx" ON "solicitacao_compra" USING btree ("integracao_id","id_origem");--> statement-breakpoint
CREATE INDEX "solicitacao_obra_idx" ON "solicitacao_compra" USING btree ("obra_id");