import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  decryptSecret,
  encryptSecret,
  getSecretLast4,
  maskSecretValue,
} from "@/lib/crypto";

describe("crypto AES-256-GCM", () => {
  const key = randomBytes(32);
  const otherKey = randomBytes(32);

  it("melakukan enkripsi dan dekripsi bolak-balik dengan IV acak", () => {
    const secret = "dummy-test-key-abcdef1234";
    const enc1 = encryptSecret(secret, key);
    const enc2 = encryptSecret(secret, key);

    expect(enc1).not.toBe(secret);
    expect(enc1).not.toBe(enc2);
    expect(enc1.startsWith("v1:")).toBe(true);
    expect(decryptSecret(enc1, key)).toBe(secret);
    expect(decryptSecret(enc2, key)).toBe(secret);
  });

  it("menolak dekripsi jika kunci salah atau ciphertext dimodifikasi", () => {
    const enc = encryptSecret("dummy-secret-9999", key);
    expect(() => decryptSecret(enc, otherKey)).toThrow(/gagal mendekripsi/i);

    const parts = enc.split(":");
    const tampered = `${parts[0]}:${parts[1]}:${parts[2]}:AAAA${parts[3]}`;
    expect(() => decryptSecret(tampered, key)).toThrow();
    expect(() => decryptSecret("bukan-format-valid", key)).toThrow(/format/i);
  });

  it("mengambil 4 karakter terakhir dan menyamarkan secret di pesan error", () => {
    expect(getSecretLast4("dummy-key-9876")).toBe("9876");
    expect(getSecretLast4("ab")).toBe("ab");
    expect(
      maskSecretValue("error for dummy-secret-value-123", "dummy-secret-value-123"),
    ).toBe("error for [REDACTED]");
  });
});
