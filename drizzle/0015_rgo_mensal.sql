CREATE TABLE "rgo_mensal" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"empresa_id" text NOT NULL,
	"obra_id" uuid NOT NULL,
	"mes" date NOT NULL,
	"foto" jsonb NOT NULL,
	"comentario" text,
	"fechado_em" timestamp with time zone DEFAULT now() NOT NULL,
	"fechado_por" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rgo_mensal_mes_dia_1" CHECK (extract(day from "rgo_mensal"."mes") = 1)
);
--> statement-breakpoint
ALTER TABLE "rgo_mensal" ADD CONSTRAINT "rgo_mensal_obra_empresa_fk" FOREIGN KEY ("obra_id","empresa_id") REFERENCES "public"."obra"("id","empresa_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "rgo_mensal_obra_mes_uidx" ON "rgo_mensal" USING btree ("obra_id","mes");