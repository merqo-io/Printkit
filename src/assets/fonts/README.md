# fonts

## Purpose

Fonts bundled for server-side label and receipt rendering
(`src/lib/print-fonts.ts`). They are registered by path at runtime because
Vercel's Node runtime ships no usable system fonts: without this, every label
would render blank boxes.

## Contents

In fallback order. Each character comes from the first family that has it.

| Files                               | Covers                       | Source                                                                                       |
| ----------------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------- |
| `NotoSans-{Regular,Bold}.ttf`       | Latin, Greek, Cyrillic       | `https://github.com/notofonts/notofonts.github.io/raw/main/fonts/NotoSans/googlefonts/ttf/`  |
| `NotoSansSC-Regular.otf`            | Chinese, Japanese            | `https://github.com/notofonts/noto-cjk/raw/main/Sans/SubsetOTF/SC/`                          |
| `NotoSansTamil-{Regular,Bold}.ttf`  | Tamil                        | `https://github.com/notofonts/notofonts.github.io/raw/main/fonts/NotoSansTamil/hinted/ttf/`  |
| `NotoSansThai-{Regular,Bold}.ttf`   | Thai                         | `https://github.com/notofonts/notofonts.github.io/raw/main/fonts/NotoSansThai/hinted/ttf/`   |
| `NotoSansArabic-{Regular,Bold}.ttf` | Arabic                       | `https://github.com/notofonts/notofonts.github.io/raw/main/fonts/NotoSansArabic/hinted/ttf/` |
| `NotoSansKR-Regular.otf`            | Korean                       | `https://github.com/notofonts/noto-cjk/raw/main/Sans/SubsetOTF/KR/`                          |
| `NotoEmoji.ttf`                     | Emoji (monochrome, variable) | `https://github.com/google/fonts/raw/main/ofl/notoemoji/NotoEmoji%5Bwght%5D.ttf`             |

The SC face is the largest file in the repo (about 8 MB); it is the subset
OTF, not the full CJK collection. SC and KR ship without a bold face, so those
scripts print in the regular weight in bold text, which is acceptable at label
size and saves several MB. The emoji font is the monochrome one because colour
emoji turn into blobs on a 1-bit thermal head.

A character that none of these has prints as `?`.

## Connectivity

Registered once per process by `src/lib/print-fonts.ts`, which the label,
sticker design and receipt renderers share. `next.config.ts` traces this
folder into the deploy.

## Parent

See the repo root [README.md](../../../README.md) for the full layout.

## License notices

All fonts are SIL Open Font License 1.1. Retain the `OFL-*.txt` notices
alongside redistributed fonts. They come from the official
[Noto Sans](https://github.com/notofonts/latin-greek-cyrillic/blob/main/OFL.txt),
[Noto CJK](https://github.com/notofonts/noto-cjk/blob/main/Sans/LICENSE) (SC and
KR), [Tamil](https://github.com/notofonts/tamil/blob/main/OFL.txt),
[Thai](https://github.com/notofonts/thai/blob/main/OFL.txt),
[Arabic](https://github.com/notofonts/arabic/blob/main/OFL.txt) and
[Noto Emoji](https://github.com/google/fonts/blob/main/ofl/notoemoji/OFL.txt)
repositories.
