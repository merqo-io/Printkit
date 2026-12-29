import { NextResponse } from "next/server";
import { z } from "zod";
import { createServerClient, createServiceClient } from "@/lib/supabase/server";
import { readBoundedJson, RequestBodyError } from "@/lib/bounded-json";
import { rateLimit, RATE_WINDOW_SECONDS } from "@/lib/rate-limit";
import { withQueueFallback } from "@/lib/render-sticker-label";
import { renderStickerTemplate } from "@/lib/render-sticker-template";
import { loadStickerLogos, parseStickerTemplate } from "@/lib/sticker-logos";

const MAX_BODY_BYTES = 32 * 1024;

export async function POST(request: Request) {
  const supabase = await createServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user)
    return NextResponse.json(
      { error: "Sign in to preview a sticker." },
      { status: 401 },
    );
  const allowed = await rateLimit(
    await createServiceClient(),
    `sticker-preview:${user.id}`,
    30,
    RATE_WINDOW_SECONDS,
  );
  if (!allowed)
    return NextResponse.json(
      { error: "Too many previews. Wait a moment and try again." },
      { status: 429 },
    );
  let body: unknown;
  try {
    body = await readBoundedJson(request, MAX_BODY_BYTES);
  } catch (error) {
    const status = error instanceof RequestBodyError ? error.status : 400;
    return NextResponse.json({ error: "Invalid design." }, { status });
  }
  // Same folder rule as saveStickerDesign: the vendor's folder for the booth being designed.
  const location = z
    .uuid()
    .safeParse(new URL(request.url).searchParams.get("location"));
  const template = parseStickerTemplate(body);
  const logos =
    template && location.success
      ? await loadStickerLogos(
          template,
          { vendorId: user.id, locationId: location.data },
          undefined,
          "preview",
        )
      : undefined;
  const values = {
    order_number: `#${"001"}`,
    customer_name: "Alex",
    item_name: "Kopi",
    item_options: "O (black)\nHot\nNormal sugar",
    unit_position: "1 / 3",
    queue_position: "Queue #4",
    booth_name: "Kopitiam Cart",
  };
  let result = renderStickerTemplate(body, values, 203, { logos });
  // A real order adds a queue line to a design that has no slot for it. The
  // design is checked without that line first, so the line never fails a preview.
  if (result.ok && template) {
    const printed = withQueueFallback(template, 4);
    if (printed !== template)
      result = renderStickerTemplate(printed, values, 203, {
        logos,
        overflow: "fit",
      });
  }
  if (!result.ok)
    return NextResponse.json(
      { error: result.error, elementId: result.elementId },
      { status: 422 },
    );
  return new Response(new Uint8Array(result.png), {
    headers: { "Content-Type": "image/png", "Cache-Control": "no-store" },
  });
}
