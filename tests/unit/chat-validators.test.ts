import { describe, expect, it } from "vitest";
import { chatRequestSchema } from "@/lib/validators/chat";

const UUID_1 = "11111111-1111-4111-8111-111111111111";
const UUID_2 = "22222222-2222-4222-8222-222222222222";
const UUID_3 = "33333333-3333-4333-8333-333333333333";

describe("chatRequestSchema", () => {
  it("menerima chat baru tanpa conversationId", () => {
    const parsed = chatRequestSchema.safeParse({
      content: "Halo HOSHI",
      providerId: UUID_1,
      model: "mock-model",
    });
    expect(parsed.success).toBe(true);
  });

  it("mengizinkan regenerateMessageId tanpa content selama ada conversationId", () => {
    const parsed = chatRequestSchema.safeParse({
      conversationId: UUID_2,
      providerId: UUID_1,
      model: "mock-model",
      regenerateMessageId: UUID_3,
    });
    expect(parsed.success).toBe(true);
  });

  it("menolak content kosong pada pesan biasa dan menolak edit+regenerate bersamaan", () => {
    expect(
      chatRequestSchema.safeParse({
        content: "   ",
        providerId: UUID_1,
        model: "mock-model",
      }).success,
    ).toBe(false);

    expect(
      chatRequestSchema.safeParse({
        conversationId: UUID_2,
        content: "ubah",
        providerId: UUID_1,
        model: "mock-model",
        editMessageId: UUID_3,
        regenerateMessageId: UUID_3,
      }).success,
    ).toBe(false);

    expect(
      chatRequestSchema.safeParse({
        content: "ubah",
        providerId: UUID_1,
        model: "mock-model",
        editMessageId: UUID_3,
      }).success,
    ).toBe(false);
  });
});
