/**
 * logger.ts
 * Logger centralizzato. In sviluppo stampa su console, in produzione
 * invia a Sentry (o altro servizio) invece di inghiottire silenziosamente.
 *
 * Uso: invece di  .catch(() => {})
 *       scrivi    .catch(logger.warn('initPresence'))
 */

const IS_DEV = __DEV__;

function formatTag(tag: string) {
  return `[OutCircle/${tag}]`;
}

export const logger = {
  /** Errore grave — da loggare sempre */
  error(tag: string, error: unknown, extra?: Record<string, unknown>) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error(formatTag(tag), msg, extra ?? '');
    // TODO: Sentry.captureException(error, { tags: { tag }, extra });
  },

  /** Warning — operazione fallita ma non bloccante */
  warn(tag: string) {
    return (error: unknown) => {
      if (IS_DEV) {
        const msg = error instanceof Error ? error.message : String(error);
        console.warn(formatTag(tag), msg);
      }
      // In produzione potresti fare Sentry.captureMessage(...)
    };
  },

  /** Info — solo in sviluppo */
  info(tag: string, ...args: unknown[]) {
    if (IS_DEV) console.log(formatTag(tag), ...args);
  },
};
