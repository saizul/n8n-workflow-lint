/** A problem with the command line, the config file or the input paths. The CLI exits with code 2. */
export class UsageError extends Error {
  override name = 'UsageError';
}

/** An invalid `.n8nlintrc.json`. */
export class ConfigError extends UsageError {
  override name = 'ConfigError';
}
