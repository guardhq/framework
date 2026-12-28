export interface RunLogger {
  debug(...values: unknown[]): unknown;
  log(...values: unknown[]): unknown;
  error(...values: unknown[]): unknown;
  /** Called before the process exits, for loggers that write in the background */
  flush?(): unknown;
}

export const DEFAULT_SHUTDOWN_TIMEOUT_MS = 10_000;

export function manageProcess(logger: RunLogger, shutdown: (reason: string) => unknown, timeoutMs: number) {
  let exitCode = 0;
  let stopping: Promise<void> | undefined;

  const exit = async (reason: string) => {
    const force = setTimeout(() => process.exit(exitCode || 1), timeoutMs).unref();
    try {
      await shutdown(reason);
    } catch (error) {
      logger.error('Failed to shut down cleanly.', error);
      exitCode ||= 1;
    }
    await Promise.resolve().then(() => logger.flush?.()).catch(() => null);
    clearTimeout(force);
    process.exit(exitCode);
  };

  const stop = (reason: string, code = 0): Promise<void> => {
    exitCode ||= code;
    return (stopping ??= exit(reason));
  };

  process.once('SIGINT', () => void stop('SIGINT'));
  process.once('SIGTERM', () => void stop('SIGTERM'));
  process.on('unhandledRejection', (reason) => logger.error('Unhandled rejection:', reason));
  process.on('uncaughtException', (error) => {
    logger.error('Uncaught exception:', error);
    void stop('uncaught exception', 1);
  });

  return { stop, isStopping: () => stopping !== undefined };
}
