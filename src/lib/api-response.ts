import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { validateSameOrigin } from "./origin";

export function apiError(
  code: string,
  message: string,
  status: number,
) {
  return NextResponse.json({ error: { code, message } }, { status });
}

export function requireSameOrigin(request: NextRequest): NextResponse | null {
  if (!validateSameOrigin(request)) {
    return apiError(
      "FORBIDDEN_ORIGIN",
      "Permintaan lintas origin ditolak demi keamanan.",
      403,
    );
  }
  return null;
}
