/**
 * `source_kit` of the sample labels a vendor sends from the dashboard. No row
 * in kit_api_keys carries this slug, so a test job can never reach a kit.
 */
export const TEST_PRINT_SOURCE_KIT = "printkit-test";

/**
 * `source_kit` of the admin's bench booths and their print jobs, which vendor
 * routing and vendor or hub figures leave out.
 */
export const BENCH_SOURCE_KIT = "printkit-bench";

export function isTestPrint(sourceKit: string): boolean {
  return sourceKit === TEST_PRINT_SOURCE_KIT;
}
