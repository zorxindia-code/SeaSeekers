import "server-only";
import pino, { type DestinationStream, type LoggerOptions } from "pino";

/** Keys whose values never reach the log, even when a whole object is logged by mistake */
export const REDACT = ["password", "current", "passwordHash", "token", "cookie", "authorization"];

/** The settings of the server log, kept apart so a test can make the same logger with a destination of its own */
export const logOptions = (level = process.env.LOG_LEVEL || "info"): LoggerOptions => ({
  level,
  base: undefined, // no process id and host name on every line
  timestamp: pino.stdTimeFunctions.isoTime,
  formatters: { level: (label) => ({ level: label }) },
  redact: { paths: [...REDACT, ...REDACT.map((k) => `*.${k}`)], censor: "[hidden]" },
});

/** A logger with the server's settings. `destination`: where the lines go (stdout when left out) */
export const createLogger = (destination?: DestinationStream, level?: string) =>
  destination ? pino(logOptions(level), destination) : pino(logOptions(level));

/**
 * Server log: one line of JSON per event on stdout, for `docker logs` or a log service. LOG_LEVEL: debug, info (the
 * default), warn, error or silent. Secrets never get in, even when a whole object is logged by mistake.
 */
export const log = createLogger();
