import { beforeEach, describe, expect, it, vi } from "vitest";

const queryMock = vi.fn();

vi.mock("@/server/db/client", () => ({
  getPool: () => ({
    query: queryMock,
  }),
}));

import { GET } from "@/app/api/health/route";

describe("GET /api/health", () => {
  beforeEach(() => {
    queryMock.mockReset();
  });

  it("mengembalikan 200 dengan pgvector true saat database sehat", async () => {
    queryMock
      .mockResolvedValueOnce({ rows: [{ "?column?": 1 }] })
      .mockResolvedValueOnce({ rows: [{ extname: "vector" }] });

    const res = await GET();
    const body = (await res.json()) as {
      status: string;
      db: string;
      pgvector: boolean;
      timestamp: string;
    };

    expect(res.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.db).toBe("up");
    expect(body.pgvector).toBe(true);
    expect(typeof body.timestamp).toBe("string");
  });

  it("mengembalikan 503 dengan format error standar tanpa membocorkan detail koneksi", async () => {
    queryMock.mockRejectedValueOnce(new Error("connect ECONNREFUSED postgresql://user:pass@db"));

    const res = await GET();
    const body = (await res.json()) as {
      error: { code: string; message: string };
    };

    expect(res.status).toBe(503);
    expect(body.error.code).toBe("DB_UNAVAILABLE");
    expect(body.error.message).not.toContain("pass");
    expect(body.error.message).not.toContain("postgresql://");
  });
});
