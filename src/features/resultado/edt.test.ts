import { describe, expect, it } from "vitest";
import { normalizarEdt } from "./edt";

describe("normalizarEdt", () => {
  it("o mesmo item com e sem a máscara fica igual", () => {
    expect(normalizarEdt("01.002.003")).toBe("1.2.3");
    expect(normalizarEdt("1.002.003")).toBe("1.2.3");
    expect(normalizarEdt(" 10.020 ")).toBe("10.20");
  });
  it("zero sozinho e códigos sem número continuam como são", () => {
    expect(normalizarEdt("0.1")).toBe("0.1");
    expect(normalizarEdt("00.1")).toBe("0.1");
    expect(normalizarEdt("A.01")).toBe("A.1");
    expect(normalizarEdt("")).toBe("");
  });
});
