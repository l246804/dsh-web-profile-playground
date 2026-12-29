/** Error carrying the CLI exit code and the `--json` error code. */
export class PlaygroundError extends Error {
  readonly code: string;
  readonly exitCode: number;

  constructor(message: string, code: string, exitCode: number, options?: ErrorOptions) {
    super(message, options);
    this.name = "PlaygroundError";
    this.code = code;
    this.exitCode = exitCode;
  }
}

export class ConfigError extends PlaygroundError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, "CONFIG", 1, options);
    this.name = "ConfigError";
  }
}

export class ScenarioError extends PlaygroundError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, "CONFIG", 1, options);
    this.name = "ScenarioError";
  }
}

export class UsageError extends PlaygroundError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, "USAGE", 1, options);
    this.name = "UsageError";
  }
}

export class EnvironmentError extends PlaygroundError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, "ENVIRONMENT", 2, options);
    this.name = "EnvironmentError";
  }
}

export class StartFailedError extends PlaygroundError {
  constructor(message: string, options?: ErrorOptions) {
    super(message, "START_FAILED", 2, options);
    this.name = "StartFailedError";
  }
}
