export class HttpError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

export function isMissingColumnError(error) {
  return error?.code === "42703" ||
    (error?.code === "PGRST204" && /column/i.test(error.message || "")) ||
    (/column .* does not exist/i.test(error?.message || ""));
}

export async function parseJsonBody(request) {
  try {
    return await request.json();
  } catch {
    throw new HttpError("Request body must be valid JSON.");
  }
}

export function errorResponse(error, fallback = "The request could not be completed.") {
  const expected = error instanceof HttpError;
  return {
    status: expected ? error.status : 500,
    body: {
      error: expected ? error.message : fallback,
    },
  };
}
