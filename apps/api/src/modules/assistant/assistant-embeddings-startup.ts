type StartupLogger = {
  info(fields: Record<string, unknown>, message: string): void;
  warn(fields: Record<string, unknown>, message: string): void;
};

type EmbeddingsStartupOptions = {
  /** `EMBEDDINGS_PRELOAD`: con `false` no se hace nada y el modelo se carga en el primer uso. */
  enabled: boolean;
  preload: () => Promise<void>;
  reconcile: () => Promise<unknown>;
  logger: StartupLogger;
  now?: () => number;
};

/**
 * Calienta el modelo de embeddings y después completa los pendientes. Pensado para lanzarse sin
 * `await` tras `listen`: nunca rechaza, así que un fallo se registra y no tumba el proceso, y el
 * primer uso vuelve a intentar la carga (#266). Si la carga falla no se reconcilia.
 */
export async function runEmbeddingsStartup({
  enabled,
  preload,
  reconcile,
  logger,
  now = Date.now,
}: EmbeddingsStartupOptions): Promise<void> {
  if (!enabled) return;

  const startedAt = now();
  try {
    await preload();
    logger.info(
      { event: 'assistant.embeddings_preloaded', durationMs: now() - startedAt },
      'Modelo de embeddings cargado',
    );
    await reconcile();
  } catch (error) {
    logger.warn(
      {
        event: 'assistant.embeddings_preload_failed',
        errorName: error instanceof Error ? error.name : 'UnknownError',
      },
      'Falló la precarga de embeddings o la reconciliación',
    );
  }
}
