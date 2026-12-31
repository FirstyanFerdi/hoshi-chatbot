import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  isBlockedIpAddress,
  safeDownloadDataset,
  validatePublicDatasetUrl,
  type DnsLookupFn,
} from "@/lib/dataset-url-guard";
import {
  downloadDatasetTool,
  editFileTool,
  listFilesTool,
  readFileTool,
  writeFileTool,
} from "@/server/harness/tools";
import {
  ensureWorkspace,
  listRawDatasetSources,
  saveRawDataset,
  WorkspaceError,
} from "@/server/harness/workspace";

const PROJECT_ID = "11111111-2222-4333-8444-555555555555";
const tempDirs: string[] = [];

async function makeTempRoot(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "hoshi-ws-test-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    await rm(dir, { recursive: true, force: true });
  }
});

describe("Fase 9: guard anti-SSRF download_dataset", () => {
  it("memblokir IP privat, loopback, link-local, metadata, CGNAT, dan IPv6 internal", () => {
    const blocked = [
      "127.0.0.1",
      "127.255.255.1",
      "0.0.0.0",
      "10.0.0.1",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.1.1",
      "169.254.169.254",
      "100.64.0.1",
      "224.0.0.1",
      "::1",
      "::",
      "::ffff:127.0.0.1",
      "::ffff:169.254.169.254",
      "::ffff:7f00:1",
      "fc00::1",
      "fd12::34",
      "fe80::1",
    ];
    for (const ip of blocked) {
      expect(isBlockedIpAddress(ip), `seharusnya diblokir: ${ip}`).toBe(true);
    }

    expect(isBlockedIpAddress("93.184.216.34")).toBe(false);
    expect(isBlockedIpAddress("8.8.8.8")).toBe(false);
    expect(isBlockedIpAddress("2606:2800:220:1:248:1893:25c8:1946")).toBe(false);
  });

  it("menolak URL non-http, kredensial, localhost, dan domain yang resolve ke IP privat", async () => {
    const publicDns: DnsLookupFn = async () => [{ address: "93.184.216.34", family: 4 }];
    const privateDns: DnsLookupFn = async () => [{ address: "10.20.30.40", family: 4 }];

    await expect(validatePublicDatasetUrl("ftp://example.com/a.csv", publicDns)).rejects.toThrow(/http/i);
    await expect(validatePublicDatasetUrl("file:///etc/passwd", publicDns)).rejects.toThrow(/http/i);
    await expect(validatePublicDatasetUrl("https://user:pass@example.com/a.csv", publicDns)).rejects.toThrow(/kredensial/i);
    await expect(validatePublicDatasetUrl("http://localhost:5432/a.csv", publicDns)).rejects.toThrow(/lokal/i);
    await expect(validatePublicDatasetUrl("http://metadata.google.internal/computeMetadata/v1", publicDns)).rejects.toThrow(/lokal/i);
    await expect(validatePublicDatasetUrl("http://2130706433/a.csv", publicDns)).rejects.toThrow(/IP lokal/i);
    await expect(validatePublicDatasetUrl("https://evil.example/data.csv", privateDns)).rejects.toThrow(/IP internal/i);

    const ok = await validatePublicDatasetUrl("https://example.com/data.csv", publicDns);
    expect(ok.hostname).toBe("example.com");
  });

  it("menolak redirect ke jaringan internal dan respons yang melebihi batas ukuran", async () => {
    const mixedDns: DnsLookupFn = async (host) => {
      if (host === "public.example") return [{ address: "93.184.216.34", family: 4 }];
      return [{ address: "127.0.0.1", family: 4 }];
    };

    const redirectFetch: typeof fetch = async () =>
      new Response(null, {
        status: 302,
        headers: { Location: "http://internal.example/secret.csv" },
      });

    await expect(
      safeDownloadDataset("https://public.example/data.csv", {
        lookupFn: mixedDns,
        fetchFn: redirectFetch,
      }),
    ).rejects.toThrow(/IP internal/i);

    // Melebihi Content-Length
    const bigHeaderFetch: typeof fetch = async () =>
      new Response("abc", {
        status: 200,
        headers: { "Content-Length": "999999" },
      });

    await expect(
      safeDownloadDataset("https://public.example/big.csv", {
        lookupFn: mixedDns,
        fetchFn: bigHeaderFetch,
        maxBytes: 100,
      }),
    ).rejects.toThrow(/melebihi batas/i);

    // Melebihi batas lewat streaming tanpa Content-Length
    const streamFetch: typeof fetch = async () =>
      new Response(
        new ReadableStream({
          start(ctrl) {
            ctrl.enqueue(new Uint8Array(60));
            ctrl.enqueue(new Uint8Array(60));
            ctrl.close();
          },
        }),
        { status: 200 },
      );

    await expect(
      safeDownloadDataset("https://public.example/stream.csv", {
        lookupFn: mixedDns,
        fetchFn: streamFetch,
        maxBytes: 100,
      }),
    ).rejects.toThrow(/melebihi batas/i);
  });
});

describe("Fase 9: workspace isolation, imutabilitas data/raw, dan tools file", () => {
  it("memblokir path traversal, absolute path, null byte, dan projectId non-UUID", async () => {
    const baseRoot = await makeTempRoot();
    const ctx = { projectId: PROJECT_ID, baseRoot, signal: new AbortController().signal, approved: true };

    await expect(readFileTool.execute({ path: "../../etc/passwd" }, ctx)).rejects.toThrow(/traversal/i);
    await expect(readFileTool.execute({ path: "/etc/passwd" }, ctx)).rejects.toThrow(/absolut/i);
    await expect(readFileTool.execute({ path: "scripts\\a.py" }, ctx)).rejects.toThrow(/POSIX/i);
    await expect(writeFileTool.execute({ path: "a\0.txt", content: "x" }, ctx)).rejects.toThrow(/tidak valid/i);
    await expect(
      listFilesTool.execute({}, { ...ctx, projectId: "../escape" }),
    ).rejects.toThrow(/ID project/i);
  });

  it("memblokir symlink escape keluar workspace", async () => {
    const baseRoot = await makeTempRoot();
    const outsideFile = path.join(baseRoot, "rahasia.txt");
    await writeFile(outsideFile, "SECRET", "utf-8");

    const wsDir = await ensureWorkspace(PROJECT_ID, baseRoot);
    const linkPath = path.join(wsDir, "scripts", "escape.txt");
    try {
      await symlink(outsideFile, linkPath);
    } catch {
      // Di Windows tanpa Developer Mode / admin, symlink bisa ditolak OS -> lewati aman.
      return;
    }

    const ctx = { projectId: PROJECT_ID, baseRoot, signal: new AbortController().signal, approved: true };
    await expect(readFileTool.execute({ path: "scripts/escape.txt" }, ctx)).rejects.toThrow(/symlink/i);
  });

  it("menjaga imutabilitas data/raw/, validasi dataset, dan mencatat SOURCES.json", async () => {
    const baseRoot = await makeTempRoot();
    const csvBuf = Buffer.from("id,target\n1,0\n2,1\n", "utf-8");

    const saved = await saveRawDataset({
      projectId: PROJECT_ID,
      filename: "contoh.csv",
      buffer: csvBuf,
      source: "https://example.com/contoh.csv",
      license: "CC BY 4.0",
      baseRoot,
    });
    expect(saved.path).toBe("data/raw/contoh.csv");
    expect(saved.sha256).toHaveLength(64);

    const sources = await listRawDatasetSources(PROJECT_ID, baseRoot);
    expect(sources).toHaveLength(1);
    expect(sources[0]?.license).toBe("CC BY 4.0");

    // Tolak menimpa file raw dengan nama yang sama
    await expect(
      saveRawDataset({
        projectId: PROJECT_ID,
        filename: "contoh.csv",
        buffer: csvBuf,
        source: "https://example.com/lain.csv",
        license: "MIT",
        baseRoot,
      }),
    ).rejects.toThrow(/tidak boleh ditimpa/i);

    // Tolak format palsu/tidak didukung
    await expect(
      saveRawDataset({
        projectId: PROJECT_ID,
        filename: "palsu.xlsx",
        buffer: Buffer.from("bukan zip xlsx"),
        source: "lokal",
        license: "-",
        baseRoot,
      }),
    ).rejects.toThrow(/XLSX/i);
    await expect(
      saveRawDataset({
        projectId: PROJECT_ID,
        filename: "rusak.json",
        buffer: Buffer.from("{rusak"),
        source: "lokal",
        license: "-",
        baseRoot,
      }),
    ).rejects.toThrow(/JSON/i);
    await expect(
      saveRawDataset({
        projectId: PROJECT_ID,
        filename: "jahat.py",
        buffer: Buffer.from("print(1)"),
        source: "lokal",
        license: "-",
        baseRoot,
      }),
    ).rejects.toThrow(/tidak didukung/i);

    // write_file & edit_file selalu diblokir pada dataset di data/raw/ walau approved=true
    const approvedCtx = { projectId: PROJECT_ID, baseRoot, signal: new AbortController().signal, approved: true };
    await expect(
      writeFileTool.execute({ path: "data/raw/contoh.csv", content: "hacked" }, approvedCtx),
    ).rejects.toBeInstanceOf(WorkspaceError);
    await expect(
      editFileTool.execute(
        { path: "data/raw/contoh.csv", target: "1,0", replacement: "9,9" },
        approvedCtx,
      ),
    ).rejects.toThrow(/tidak boleh diubah/i);
  });

  it("mewajibkan approval sebelum overwrite, edit_file, dan download_dataset", async () => {
    const baseRoot = await makeTempRoot();
    const unapprovedCtx = { projectId: PROJECT_ID, baseRoot, signal: new AbortController().signal, approved: false };
    const approvedCtx = { ...unapprovedCtx, approved: true };

    // File baru: tidak perlu approval
    expect(
      await writeFileTool.checkApproval(
        { path: "scripts/01_inspect.py", content: "print('v1')\n" },
        unapprovedCtx,
      ),
    ).toBeNull();
    await writeFileTool.execute(
      { path: "scripts/01_inspect.py", content: "print('v1')\n" },
      unapprovedCtx,
    );

    // File sudah ada: checkApproval wajib mengembalikan payload diff & execute menolak bila belum disetujui
    const overwriteReq = await writeFileTool.checkApproval(
      { path: "scripts/01_inspect.py", content: "print('v2')\n" },
      unapprovedCtx,
    );
    expect(overwriteReq).not.toBeNull();
    expect(String(overwriteReq?.payload.diffPreview)).toContain("- L1: print('v1')");
    expect(String(overwriteReq?.payload.diffPreview)).toContain("+ L1: print('v2')");

    await expect(
      writeFileTool.execute(
        { path: "scripts/01_inspect.py", content: "print('v2')\n" },
        unapprovedCtx,
      ),
    ).rejects.toThrow(/persetujuan/i);

    await writeFileTool.execute(
      { path: "scripts/01_inspect.py", content: "print('v2')\n" },
      approvedCtx,
    );

    // edit_file wajib approval & mengembalikan diff
    const editReq = await editFileTool.checkApproval(
      { path: "scripts/01_inspect.py", target: "v2", replacement: "v3" },
      unapprovedCtx,
    );
    expect(editReq).not.toBeNull();
    await editFileTool.execute(
      { path: "scripts/01_inspect.py", target: "v2", replacement: "v3" },
      approvedCtx,
    );
    const readBack = await readFileTool.execute(
      { path: "scripts/01_inspect.py" },
      unapprovedCtx,
    );
    expect(readBack.data.content).toBe("print('v3')\n");

    // download_dataset selalu butuh approval
    const dlReq = await downloadDatasetTool.checkApproval(
      {
        url: "https://example.com/a.csv",
        filename: "a.csv",
        source: "example",
        license: "MIT",
      },
      unapprovedCtx,
    );
    expect(dlReq).not.toBeNull();
    await expect(
      downloadDatasetTool.execute(
        {
          url: "https://example.com/a.csv",
          filename: "a.csv",
          source: "example",
          license: "MIT",
        },
        unapprovedCtx,
      ),
    ).rejects.toThrow(/persetujuan/i);
  });
});
