/** Error options: the underlying cause plus optional `--json` payload data. */
export interface PlaygroundErrorOptions extends ErrorOptions {
  data?: unknown;
}

/** Error carrying the CLI exit code and the `--json` error code. */
export class PlaygroundError extends Error {
  readonly code: string;
  readonly exitCode: number;
  readonly data?: unknown;

  constructor(message: string, code: string, exitCode: number, options?: PlaygroundErrorOptions) {
    super(message, { cause: options?.cause });
    this.name = "PlaygroundError";
    this.code = code;
    this.exitCode = exitCode;
    this.data = options?.data;
  }
}

export class ConfigError extends PlaygroundError {
  constructor(message: string, options?: PlaygroundErrorOptions) {
    super(message, "CONFIG", 1, options);
    this.name = "ConfigError";
  }
}

export class ScenarioError extends PlaygroundError {
  constructor(message: string, options?: PlaygroundErrorOptions) {
    super(message, "CONFIG", 1, options);
    this.name = "ScenarioError";
  }
}

export class UsageError extends PlaygroundError {
  constructor(message: string, options?: PlaygroundErrorOptions) {
    super(message, "USAGE", 1, options);
    this.name = "UsageError";
  }
}

export class EnvironmentError extends PlaygroundError {
  constructor(message: string, options?: PlaygroundErrorOptions) {
    super(message, "ENVIRONMENT", 2, options);
    this.name = "EnvironmentError";
  }
}

export class StartFailedError extends PlaygroundError {
  constructor(message: string, options?: PlaygroundErrorOptions) {
    super(message, "START_FAILED", 2, options);
    this.name = "StartFailedError";
  }
}
