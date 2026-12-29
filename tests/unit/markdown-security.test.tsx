// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MarkdownRenderer } from "@/components/chat/MarkdownRenderer";

describe("MarkdownRenderer", () => {
  it("merender tabel GFM, rumus KaTeX, blok kode dengan tombol salin", () => {
    const md = [
      "| Kolom A | Kolom B |",
      "|---|---|",
      "| Satu | Dua |",
      "",
      "Rumus: $E = mc^2$",
      "",
      "```ts",
      "const greet = 'hoshi';",
      "```",
    ].join("\n");

    const { container } = render(<MarkdownRenderer content={md} />);
    expect(container.querySelector("table")).not.toBeNull();
    expect(screen.getByText("Satu")).toBeTruthy();
    expect(container.querySelector(".katex")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Salin kode" })).toBeTruthy();
    expect(container.querySelector("code.language-ts")).not.toBeNull();
  });

  it("menolak HTML mentah dan tautan javascript:", () => {
    const malicious =
      'Teks aman <script>alert(1)</script> <img src=x onerror="alert(2)"> [Klik](javascript:alert(3))';
    const { container } = render(<MarkdownRenderer content={malicious} />);

    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    const link = container.querySelector("a");
    if (link) {
      expect(link.getAttribute("href") ?? "").not.toMatch(/^javascript:/i);
    }
  });
});
