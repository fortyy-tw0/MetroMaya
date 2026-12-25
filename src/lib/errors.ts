/** An error whose message is safe to show to the visitor, with the HTTP status the API answers with. */
export class AppError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** A booking rule is broken. */
export class BookingError extends AppError {
  constructor(message: string) { super(message, 400); }
}

/** A value the visitor sent isn't acceptable. */
export class InvalidInput extends AppError {
  constructor(message: string) { super(message, 400); }
}

/** A service, office or appointment does not exist. */
export class NotFound extends AppError {
  constructor(message: string) { super(message, 404); }
}

/** A staff member isn't signed in, or their role or office doesn't allow this. */
export class AccessDenied extends AppError {
  constructor(status: number, message: string) { super(message, status); }
}

/** One visitor is asking for too much, too fast. */
export class TooManyRequests extends AppError {
  constructor(message: string) { super(message, 429); }
}

/** The database or an outside service could not be reached. */
export class Unavailable extends AppError {
  constructor(message: string) { super(message, 503); }
}
