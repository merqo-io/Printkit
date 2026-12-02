import { fitTemplateToSize } from "@/lib/sticker-fit";
import {
  defaultStickerTemplate,
  landscape50x30StickerTemplate,
  stickerTemplateSchema,
  type StickerTemplate,
} from "@/lib/sticker-template";

export type StartPrinter = {
  connector: string;
  labelWidthMm: number;
  labelHeightMm: number;
};

/**
 * Layout a booth with no saved design starts from. Feie prints its own fixed
 * receipt format, so only the generic default applies there.
 */
export function startTemplateFor(printer?: StartPrinter): StickerTemplate {
  if (!printer || printer.connector === "vendor_cloud")
    return defaultStickerTemplate;
  const { labelWidthMm: width, labelHeightMm: height } = printer;
  const usable =
    Number.isFinite(width) &&
    Number.isFinite(height) &&
    width > 0 &&
    height > 0;
  if (!usable) return defaultStickerTemplate;
  const candidate =
    width === 50 && height === 30
      ? landscape50x30StickerTemplate
      : fitTemplateToSize(defaultStickerTemplate, width, height);
  const parsed = stickerTemplateSchema.safeParse(candidate);
  return parsed.success ? parsed.data : defaultStickerTemplate;
}
