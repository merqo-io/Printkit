# Label printer research: China-sold printers (2026-12-30)

Which label printers sold in China are worth buying to test with, or supporting
later, in PrintKit. This is desk research: nothing was tested on hardware for
it, and no driver is approved by it. Of the printers PrintKit supports, only the
NIIMBOT B1 is hardware verified
([printer catalog](../../src/lib/printer-catalog.ts)).

## The short answer

1. **精臣 NIIMBOT B1** (exactly B1, not B21 or B1 Pro) with genuine 50x30 mm
   rolls. It is the only model proven with PrintKit. It is Bluetooth, so it needs
   the bridge: an Android phone, a laptop or a Raspberry Pi, not an iPad.
2. **WiFi: 飞鹅 Feie FP-N20W** (W, not H; the H is the 4G model). PrintKit
   already has a driver for it, so buying one tests real code. Ask the seller
   before paying:
   - 可以在飞鹅亚太站 (developer.jp.feieyun.com) 添加使用吗?
     (Can it be added and used on Feie's Asia-Pacific station?)
   - 未绑定, 提供SN和KEY吗?
     (Is it unbound, and do you provide the SN and KEY?)
3. **Only if an Xpyun driver is wanted: 芯烨 Xprinter XP-T271U**, the
   "USB+蓝牙+WIFI" cloud version. Ask:
   - 是云打印版吗? (Is it the cloud printing version?)
   - 可以切换到新加坡节点 (sg.open.xpyun.net) 吗?
     (Can it be switched to the Singapore node?)

Skip the Deli Q5, HPRT M1 and T26, M&G, and the small Bluetooth Xprinters. The
Supvan T50 Pro is worth it only as an optional second Bluetooth brand, and
building its driver can wait until a vendor asks.

## What PrintKit needs from a WiFi printer

A WiFi printer only fits if PrintKit's servers can reach it, in one of two ways:

- **Maker cloud API:** PrintKit sends the job to the maker's cloud, which sends
  it to the printer (the `vendor_cloud` connector, used by the Feie driver).
- **Printer polling PrintKit:** the printer asks for its jobs (the `cloud_poll`
  connector, used by the Star CloudPRNT driver).

A network port or WiFi radio alone is not enough.

## WiFi and maker-cloud printers

| Printer                                            | What was found                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | PrintKit support and verdict                       |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Xprinter XP-T271U (Xpyun)                          | Cloud variants "USB+蓝牙+WIFI" or "USB+蓝牙+4G" ([product page](https://www.xprinter.net/product/453.html)). Paper 20-60 mm, print width up to 56 mm, 203 dpi, roll up to 80 mm, DC 12V/2.6A; mains plug and voltage not stated. A [non-cloud XP-T271U](https://www.xprinter.net/product/500.html) (USB, USB+BT or USB+Ethernet) also exists, so the variant matters. US$43-49 on Made-in-China (listing says "optional network", variant unclear); AED 1,077.60 at neotech.ae. | No driver. Best new WiFi find, untested.           |
| Feie 飞鹅 FP-N20W                                  | WiFi+USB, paper 25-56 mm, factory default 40x30, 100-240V input, 12V/3A ([product page](https://feieyun.com/product_detail-N20W.html)). The N20H is the 4G version. No price found.                                                                                                                                                                                                                                                                                             | Driver exists, not hardware verified. Buy to test. |
| Star mC-Label2                                     | 300 dpi, polls PrintKit. Not a China marketplace product.                                                                                                                                                                                                                                                                                                                                                                                                                       | Driver exists, not hardware verified.              |
| Yilianyun 易联云 B1                                | Taobao listings show a WiFi/Ethernet label and waybill printer. [API docs](https://doc2.10ss.net) cover text, image and waybill printing; the menu shows no label-specific API. No overseas host found.                                                                                                                                                                                                                                                                         | No driver. Skip.                                   |
| Kuaimai 快麦 E31W                                  | A WiFi cloud label printer, ¥509 in one video title. Its API pages did not load.                                                                                                                                                                                                                                                                                                                                                                                                | No driver. Unverified, skip.                       |
| Gprinter 佳博云 (poscom.cn), Sunmi 商米, Kuaidi100 | No label API could be confirmed (expired certificates, JavaScript-only pages, or waybill focus).                                                                                                                                                                                                                                                                                                                                                                                | No driver. Not ruled out, skip for now.            |

Whether a mainland Feie unit can be added on the Asia-Pacific station is
**unconfirmed**: no page found says so. Feie runs China,
[Europe](https://developer.de.feieyun.com) and
[Asia-Pacific](https://developer.jp.feieyun.com) stations (Asia-Pacific sign-up
is open). PrintKit's [Feie driver](../../src/lib/connectors/vendor-cloud/feie.ts)
defaults to `api.jp.feieyun.com`, and registering a printer needs its SN and KEY.

## The Bluetooth list

| Printer                                | What was found                                                                                                                                                                                                                                                                                                                                                                                                     | Verdict                                                                |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| Supvan 硕方 T50 Pro                    | 20-50 mm, 203 dpi, Bluetooth 5.0 and BLE, RFID roll detection; about ¥54-95 ([specs](https://wap.zol.com.cn/2030/2029973/param.html)). Two MIT projects: [supvan-cups](https://github.com/heeen/supvan-cups) names the T50 Pro (USB and Bluetooth RFCOMM); the [web UI](https://github.com/khromov/supvan-katasymbol-printer-web-ui) printed on a real T50M Pro, a different model, and does not list the T50 Pro. | Best second Bluetooth brand. Needs a new bridge driver; untested here. |
| Deli 得力 Q5                           | About 50 mm, 203 dpi, 2000 mAh, about ¥100 ([listing](https://wap.zol.com.cn/2117/2116091)); one review says Deli paper only. No Q5 protocol or repository found. Other Deli models have published work ([q1a](https://github.com/cuicui-V5/deli-q1a-printer), [x1](https://github.com/laishouchao/deli-xiangyinbao-x1-reverse)).                                                                                  | Skip.                                                                  |
| HPRT 汉印 M1                           | Thermal, 203 dpi, 25/30/40/50 mm, Bluetooth, Type-C, 192 g ([product page](https://hprt.com.cn/ChanPin/397.html)). JD bundle ¥239 with 10 rolls, about ¥69 for the printer alone. No open protocol.                                                                                                                                                                                                                | Skip.                                                                  |
| HPRT T26                               | **No such model found.** Near matches: T260L / T260LR (Bluetooth, JD ¥89-149) and T20 (25-50 mm, 203 dpi).                                                                                                                                                                                                                                                                                                         | Skip until the exact model is known.                                   |
| "Guifan lab"                           | **Could not identify** (tried 硅范, 规范, 归凡, 鬼范, 贵凡, 轨范, 桂帆 and others).                                                                                                                                                                                                                                                                                                                                | Needs a listing link or photo.                                         |
| Xprinter "XP" (small Bluetooth models) | "XP" covers many models; no open project names the small ones. The XP-420B, a larger shipping-label printer, has an Alibaba listing (1600698919805) claiming TSPL/ZPL/EPL/DPL and an SDK (unconfirmed).                                                                                                                                                                                                            | Skip; the WiFi XP-T271U is the interesting one.                        |
| M&G 晨光                               | AEQ96779: Bluetooth and USB, 203 dpi, 80 mm. AEQN8979: 30-120 mm, USB and 2.4 GHz network ([listing](https://detail.zol.com.cn/2005/2004588)). No protocol or cloud API found, and the network radio is not evidence of one.                                                                                                                                                                                       | Skip.                                                                  |

## Xpyun API notes for a future driver

**PrintKit has no Xpyun driver, and none is approved.** It would be a second
`vendor_cloud` driver beside the Feie one, with similar signing and tags. None
of the following has been run against the API.

- **Docs:** [open platform](https://www.xpyun.net/open/index.html). Its item 6
  links the English overseas API PDF, v1.9.2.
- **Hosts:** Singapore `https://sg.open.xpyun.net`, Germany
  `https://gm.open.xpyun.net`. The English PDF uses the Singapore host for every
  endpoint, including `addPrinters` and `printLabel`, and says to register there.
- **Label endpoint:** `POST /api/openapi/xprinter/printLabel`, JSON body. The
  docs limit it to label machines, "XP-T271U、XP-320B".
- **Signing:** `sign = SHA1(user + UserKEY + timestamp)`.
- **Adding a printer:** the English PDF says "SN and KEY must be added"; the
  Chinese `addPrinters` example shows only `sn` and `name`. Unresolved.
- **Tags:** `<PAGE>`, `<SIZE>w,h</SIZE>`, `<TEXT x y font w h r>`, `<BC128>`,
  `<QRC>`, `<IMG>` (pre-uploaded logo only, at most 100 wide). 8 dots per mm.
  No per-job bitmap was found, so layouts would be text, as with Feie.
- **Limits and features:** content up to 12K (GBK); offline queueing (`mode=1`),
  `expiresIn`, an idempotency key, order and printer status queries, a callback.
- **Label widths (vendor FAQ):** T271U 20-60 mm, 320B 20-80 mm, 420B 20-110 mm
  (the 420B is not in the `printLabel` list).
- **Registration without a Chinese ID:** FAQ item 17 says to ask customer
  service for a form, and they create the account.
- **China-bought units:** the site offers 打印机国外节点切换工具, a tool that
  switches a printer to the overseas node. That implies a mainland unit can be
  switched, but no page states it for the T271U and the tool was **not tested**
  or downloaded.

## Open questions

- Can a mainland Feie FP-N20W be added on the Asia-Pacific station?
- Can a China-bought XP-T271U be switched to the Singapore node?
- Does Xpyun need a KEY, as well as the SN, to add a printer?
- Which HPRT model is "T26"?
- What is "Guifan lab"?

## Limits of this research

- Pinduoduo requires a login even to search, and Baidu showed a CAPTCHA, so no
  Pinduoduo prices or listings were seen. Prices above come from other sources
  and may not match.
- Nothing was tested on hardware. Specs and API behaviour are as the sources
  state them.
