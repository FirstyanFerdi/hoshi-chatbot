import { describe, expect, it } from "vitest";
import { validateSameOrigin } from "@/lib/origin";

describe("validateSameOrigin", () => {
  it("mengizinkan origin yang cocok atau loopback dengan port sama", () => {
    const same = new Request("http://127.0.0.1:3000/api/providers", {
      method: "POST",
      headers: {
        host: "127.0.0.1:3000",
        origin: "http://127.0.0.1:3000",
      },
    });
    expect(validateSameOrigin(same)).toBe(true);

    const loopback = new Request("http://127.0.0.1:3000/api/providers", {
      method: "POST",
      headers: {
        host: "127.0.0.1:3000",
        origin: "http://localhost:3000",
      },
    });
    expect(validateSameOrigin(loopback)).toBe(true);
  });

  it("menolak origin eksternal dan sec-fetch-site cross-site", () => {
    const cross = new Request("http://localhost:3000/api/providers", {
      method: "POST",
      headers: {
        host: "localhost:3000",
        origin: "https://evil.example",
      },
    });
    expect(validateSameOrigin(cross)).toBe(false);

    const crossFetch = new Request("http://localhost:3000/api/providers", {
      method: "POST",
      headers: {
        "sec-fetch-site": "cross-site",
      },
    });
    expect(validateSameOrigin(crossFetch)).toBe(false);
  });
});
