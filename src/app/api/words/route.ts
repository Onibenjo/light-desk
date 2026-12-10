import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { brotliCompressSync, constants, gzipSync } from "node:zlib";
import words from "@/data/words.json";
import aliases from "@/data/wordAliases.json";
import english from "@/data/wordEnglish.json";
import { gate } from "@/lib/sessionGate";

export const runtime = "nodejs";

/** The words are part of the build and never change at runtime, so the body and
 *  its ETag are made once per process, and each encoding once on first use. */
let raw: Buffer | null = null;
let etag = "";
const compressed = new Map<string, Buffer>();

function body(encoding: string): Buffer {
  if (!raw) {
    raw = Buffer.from(JSON.stringify({ words, aliases, english }));
    etag = `W/"${createHash("sha1").update(raw).digest("base64url")}"`;
  }
  if (encoding === "identity") return raw;
  let out = compressed.get(encoding);
  if (!out) {
    out =
      encoding === "br"
        ? brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 9 } })
        : gzipSync(raw);
    compressed.set(encoding, out);
  }
  return out;
}

/**
 * GET /api/words — every Greek and Hebrew word with its aliases and the search
 * keys that are English words (which list, never copy), in one
 * compressed response, so a word is looked up on the device instead of over the
 * venue's wifi. The ETag turns every later load into a 304.
 */
export async function GET(req: Request) {
  const s = await gate();
  if (s instanceof NextResponse) return s;

  const accepts = req.headers.get("accept-encoding") ?? "";
  const encoding = accepts.includes("br") ? "br" : accepts.includes("gzip") ? "gzip" : "identity";
  const payload = body(encoding);

  const headers: Record<string, string> = { ETag: etag, "Cache-Control": "private, max-age=0, must-revalidate", Vary: "Accept-Encoding" };
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });

  if (encoding !== "identity") headers["Content-Encoding"] = encoding;
  return new NextResponse(new Uint8Array(payload), { headers: { ...headers, "Content-Type": "application/json" } });
}
