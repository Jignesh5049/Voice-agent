export enum MCPErrorCode {
  STORE_CLOSED = "STORE_CLOSED",
  ITEM_UNAVAILABLE = "ITEM_UNAVAILABLE",
  /** Item has a required choice (meat, sauce, flavour) the caller has not made yet. */
  CHOICE_REQUIRED = "CHOICE_REQUIRED",
  CART_EMPTY = "CART_EMPTY",
  PHONE_REQUIRED = "PHONE_REQUIRED",
  CUSTOMER_NOT_FOUND = "CUSTOMER_NOT_FOUND",
  ORDER_NOT_FOUND = "ORDER_NOT_FOUND",
  CHECKOUT_FAILED = "CHECKOUT_FAILED",
  VALIDATION_ERROR = "VALIDATION_ERROR",
  AUTH_FAILED = "AUTH_FAILED",
  BACKEND_ERROR = "BACKEND_ERROR",
  BACKEND_UNAVAILABLE = "BACKEND_UNAVAILABLE",
  INTERNAL_ERROR = "INTERNAL_ERROR",
}

export class MCPError extends Error {
  public readonly errorCode: MCPErrorCode;
  public readonly details?: any;

  constructor(errorCode: MCPErrorCode, message: string, details?: any) {
    super(message);
    this.name = "MCPError";
    this.errorCode = errorCode;
    this.details = details;
  }
}
