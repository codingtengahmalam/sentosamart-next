/**
 * A missing record, or one outside the acting user's Location Scope or role.
 * Both are answered the same way, so callers cannot tell them apart (spec #1).
 */
export class NotFoundError extends Error {
  constructor(message = "Not found") {
    super(message);
    this.name = "NotFoundError";
  }
}

/** Input the caller can correct, with a message in the UI's language. */
export class ValidationError extends Error {
  constructor(
    message: string,
    /** The form field the message belongs to, if any. */
    readonly field?: string,
  ) {
    super(message);
    this.name = "ValidationError";
  }
}
