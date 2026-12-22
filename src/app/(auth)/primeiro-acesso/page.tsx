import { redirect } from "next/navigation";
import { existeAdministrador } from "@/features/auth/primeiro-admin";
import { Canteiro } from "../login/canteiro";
import { PrimeiroAcessoForm } from "./primeiro-acesso-form";

export const metadata = { title: "Primeiro acesso — EVCO" };

export default async function PrimeiroAcessoPage() {
  if (await existeAdministrador()) redirect("/login");

  return (
    <Canteiro>
      <PrimeiroAcessoForm />
    </Canteiro>
  );
}
