import { describe, expect, it } from "vitest";
import {
  createProjectSchema,
  updateProjectSchema,
} from "@/lib/validators/project";

describe("project validators", () => {
  it("menerima input project valid dengan default status in_progress", () => {
    const parsed = createProjectSchema.safeParse({
      name: "Riset Aviation",
      description: "Eksplorasi sistem pesawat.",
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.status).toBe("in_progress");
    }
  });

  it("menolak nama kosong dan PATCH kosong", () => {
    expect(createProjectSchema.safeParse({ name: "  " }).success).toBe(false);
    expect(updateProjectSchema.safeParse({}).success).toBe(false);
    expect(
      updateProjectSchema.safeParse({ status: "completed" }).success,
    ).toBe(true);
  });
});
