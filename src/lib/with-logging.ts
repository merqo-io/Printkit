import type { NextRequest, NextResponse } from "next/server";

type RouteHandler<C> = (
  request: NextRequest,
  context: C,
) => Promise<NextResponse>;

export function withLogging<C = unknown>(handler: RouteHandler<C>) {
  return async (
    request: NextRequest,
    ...rest: [context: C] | []
  ): Promise<NextResponse> => {
    const start = Date.now();
    const requestId = crypto.randomUUID();
    // Path only: query strings, headers and bodies can carry secrets.
    const log = (status: number) =>
      process.stdout.write(
        `${JSON.stringify({
          requestId,
          method: request.method,
          path: new URL(request.url).pathname,
          status,
          durationMs: Date.now() - start,
        })}\n`,
      );
    try {
      const response = await handler(request, ...(rest as [context: C]));
      log(response.status);
      return response;
    } catch (error) {
      log(500);
      throw error;
    }
  };
}
