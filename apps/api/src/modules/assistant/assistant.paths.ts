export const assistantPaths = {
  base: '/api/v1/assistant',
  queries: '/queries',
  // Memoria de preferencias del cliente (RN-43, #327).
  memories: '/memories',
  memorySettings: '/memories/settings',
  memory: '/memories/:memoryId',
} as const;
