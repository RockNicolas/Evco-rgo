import { z } from "zod";

export const primeiroAdminSchema = z
  .object({
    nome: z.string().trim().min(2, "Informe o nome").max(120, "Máximo de 120 caracteres"),
    email: z.email("E-mail inválido").max(160),
    senha: z.string().min(8, "Mínimo de 8 caracteres").max(128, "Máximo de 128 caracteres"),
    confirmar: z.string().min(1, "Confirme a senha"),
  })
  .refine((d) => d.senha === d.confirmar, { path: ["confirmar"], message: "As senhas não conferem." });

export type PrimeiroAdminInput = z.infer<typeof primeiroAdminSchema>;
