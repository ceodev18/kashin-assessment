export class AppError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function validation(message: string, details?: unknown): AppError {
  return new AppError(400, "validation_error", message, details);
}

export function notFound(message: string): AppError {
  return new AppError(404, "not_found", message);
}

export function conflict(code: string, message: string, details?: unknown): AppError {
  return new AppError(409, code, message, details);
}

export function databaseBusy(): AppError {
  return new AppError(503, "database_busy", "The database is busy. Retry the request.");
}
