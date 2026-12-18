export class LookupError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "LookupError";
    this.status = status;
  }
}
