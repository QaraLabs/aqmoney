// The errors a plugin throws by their global names, shaped as ZenPlugins' src/errors.js shapes
// them: `fatal` sends the user back to the settings.
export class ZPAPIError {
  constructor(message, fatal) {
    this.message = message;
    this.fatal = Boolean(fatal);
  }
}

export class InvalidPreferencesError extends ZPAPIError {
  constructor(message) {
    super(message, true);
  }
}

export class TemporaryError extends ZPAPIError {
  constructor(message) {
    super(message, false);
  }
}
