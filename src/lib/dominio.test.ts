import { describe, expect, it } from "vitest";
import { slugDoHost, slugReservado, urlDaEmpresa } from "./dominio";

describe("urlDaEmpresa", () => {
  it("põe o slug na frente do domínio do sistema", () => {
    expect(urlDaEmpresa("construtora-aurora", "http://localhost:3100")).toBe("http://construtora-aurora.localhost:3100");
    expect(urlDaEmpresa("aurora", "https://evco.com.br")).toBe("https://aurora.evco.com.br");
  });
});

describe("slugDoHost", () => {
  it("no domínio do sistema não há empresa", () => {
    expect(slugDoHost("localhost:3100", "http://localhost:3100")).toBeNull();
    expect(slugDoHost("evco.com.br", "https://evco.com.br")).toBeNull();
    expect(slugDoHost("www.evco.com.br", "https://evco.com.br")).toBeNull();
  });

  it("lê o slug do subdomínio", () => {
    expect(slugDoHost("aurora.localhost:3100", "http://localhost:3100")).toBe("aurora");
    expect(slugDoHost("Construtora-Aurora.evco.com.br", "https://evco.com.br")).toBe("construtora-aurora");
  });

  it("recusa slug reservado, outro domínio e subdomínio demais", () => {
    expect(slugDoHost("www.localhost:3100", "http://localhost:3100")).toBeNull();
    expect(slugDoHost("aurora.outro.com", "https://evco.com.br")).toBeNull();
    expect(slugDoHost("a.b.evco.com.br", "https://evco.com.br")).toBeNull();
    expect(slugReservado("admin")).toBe(true);
  });
});
