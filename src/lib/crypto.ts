import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { getEncryptionKeyBytes } from "./env";

const ALGORITHM = "aes-256-gcm";
const VERSION = "v1";
const IV_LENGTH_BYTES = 12;
const AUTH_TAG_LENGTH_BYTES = 16;

export function encryptSecret(
  plaintext: string,
  keyOverride?: Buffer,
): string {
  if (!plaintext) {
    throw new Error("Teks rahasia tidak boleh kosong saat enkripsi.");
  }

  const key = keyOverride ?? getEncryptionKeyBytes();
  if (key.length !== 32) {
    throw new Error("Kunci enkripsi harus berukuran 32 byte.");
  }

  const iv = randomBytes(IV_LENGTH_BYTES);
  const cipher = createCipheriv(ALGORITHM, key, iv, {
    authTagLength: AUTH_TAG_LENGTH_BYTES,
  });

  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return [
    VERSION,
    iv.toString("base64"),
    authTag.toString("base64"),
    encrypted.toString("base64"),
  ].join(":");
}

export function decryptSecret(
  payload: string,
  keyOverride?: Buffer,
): string {
  const parts = payload.split(":");
  if (parts.length !== 4 || parts[0] !== VERSION) {
    throw new Error("Format data terenkripsi tidak valid.");
  }

  const [, ivB64, authTagB64, ciphertextB64] = parts;
  if (!ivB64 || !authTagB64 || !ciphertextB64) {
    throw new Error("Komponen data terenkripsi tidak lengkap.");
  }

  const key = keyOverride ?? getEncryptionKeyBytes();
  if (key.length !== 32) {
    throw new Error("Kunci enkripsi harus berukuran 32 byte.");
  }

  const iv = Buffer.from(ivB64, "base64");
  const authTag = Buffer.from(authTagB64, "base64");
  const ciphertext = Buffer.from(ciphertextB64, "base64");

  if (iv.length !== IV_LENGTH_BYTES || authTag.length !== AUTH_TAG_LENGTH_BYTES) {
    throw new Error("Panjang IV atau auth tag tidak valid.");
  }

  try {
    const decipher = createDecipheriv(ALGORITHM, key, iv, {
      authTagLength: AUTH_TAG_LENGTH_BYTES,
    });
    decipher.setAuthTag(authTag);

    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    throw new Error(
      "Gagal mendekripsi API key. Pastikan APP_ENCRYPTION_KEY belum diganti.",
    );
  }
}

export function getSecretLast4(secret: string): string {
  const trimmed = secret.trim();
  if (trimmed.length <= 4) {
    return trimmed;
  }
  return trimmed.slice(-4);
}

export function maskSecretValue(text: string, secret?: string | null): string {
  if (!secret || secret.length < 6) {
    return text;
  }
  return text.split(secret).join("[REDACTED]");
}
