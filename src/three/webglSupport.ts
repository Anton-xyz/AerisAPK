let cachedWebGLAvailable: boolean | null = null;

export function isWebGLAvailable(): boolean {
  if (cachedWebGLAvailable !== null) {
    return cachedWebGLAvailable;
  }
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    const ctx =
      canvas.getContext('webgl2') ??
      canvas.getContext('webgl') ??
      canvas.getContext('experimental-webgl');
    cachedWebGLAvailable = Boolean(ctx);
    if (ctx && 'getExtension' in ctx && typeof ctx.getExtension === 'function') {
      const loseExt = ctx.getExtension('WEBGL_lose_context') as {
        loseContext?: () => void;
      } | null;
      loseExt?.loseContext?.();
    }
    return cachedWebGLAvailable;
  } catch {
    cachedWebGLAvailable = false;
    return false;
  }
}
