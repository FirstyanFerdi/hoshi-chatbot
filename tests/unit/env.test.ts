import { describe, expect, it } from "vitest";
import {
  getDatabaseUrl,
  getEncryptionKeyBytes,
  getEncryptionKeyHex,
  getTavilyApiKey,
  validateRuntimeEnv,
} from "@/lib/env";

const VALID_KEY = "a".repeat(64);
const VALID_DB = "postgresql://hoshi:secret@localhost:5432/hoshi";

describe("env validation", () => {
  it("menerima konfigurasi environment yang valid", () => {
    const result = validateRuntimeEnv({
      NODE_ENV: "test",
      DATABASE_URL: VALID_DB,
      APP_ENCRYPTION_KEY: VALID_KEY,
      TAVILY_API_KEY: "tvly-example",
    });

    expect(result.DATABASE_URL).toBe(VALID_DB);
    expect(result.APP_ENCRYPTION_KEY).toBe(VALID_KEY);
    expect(getEncryptionKeyBytes({ NODE_ENV: "test", APP_ENCRYPTION_KEY: VALID_KEY })).toHaveLength(32);
    expect(getTavilyApiKey({ NODE_ENV: "test", TAVILY_API_KEY: "  " })).toBeUndefined();
  });

  it("menolak DATABASE_URL kosong atau protokol non-postgres", () => {
    expect(() => getDatabaseUrl({ NODE_ENV: "test" })).toThrow(/DATABASE_URL/i);
    expect(() =>
      getDatabaseUrl({ NODE_ENV: "test", DATABASE_URL: "mysql://user:pass@localhost/db" }),
    ).toThrow(/postgres/i);
  });

  it("menolak APP_ENCRYPTION_KEY yang tidak 64 hex dan tidak membocorkan nilainya", () => {
    const badKey = "rahasia-panjang-tapi-bukan-hex";
    expect(() =>
      getEncryptionKeyHex({ NODE_ENV: "test", APP_ENCRYPTION_KEY: badKey }),
    ).toThrow(/64 karakter hex/i);

    try {
      validateRuntimeEnv({
        NODE_ENV: "test",
        DATABASE_URL: VALID_DB,
        APP_ENCRYPTION_KEY: badKey,
      });
      throw new Error("Seharusnya gagal validasi");
    } catch (error) {
      expect(error).toBeInstanceOf(Error);
      const message = (error as Error).message;
      expect(message).toContain("APP_ENCRYPTION_KEY");
      expect(message).not.toContain(badKey);
    }
  });
});
