let cachedIsSoftwareGl: boolean | null = null;

/**
 * Detects software WebGL renderers (SwiftShader, llvmpipe, WARP) once per session
 * so multiple 3D canvases don't spawn extra throwaway WebGL probe contexts.
 */
export function isSoftwareGlRenderer(): boolean {
  if (cachedIsSoftwareGl !== null) return cachedIsSoftwareGl;
  if (typeof document === 'undefined') {
    cachedIsSoftwareGl = false;
    return false;
  }

  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) {
      cachedIsSoftwareGl = true;
      return true;
    }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    cachedIsSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    cachedIsSoftwareGl = false;
  }
  return cachedIsSoftwareGl;
}

/**
 * Caps pixel ratio slightly below 2.0 on real GPUs to cut fill-rate load
 * significantly on HiDPI screens while staying crisp.
 */
export function getRecommendedPixelRatio(isSoftwareGl: boolean): number {
  if (isSoftwareGl) return 1;
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  return Math.min(dpr, 1.5);
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Pauses 3D animation loops whenever the canvas scrolls off-screen
 * or the browser tab is hidden, then resumes cleanly when visible again.
 */
export function observeElementActivity(
  element: Element,
  onChange: (active: boolean) => void,
  options?: { rootMargin?: string; threshold?: number }
): () => void {
  let isIntersecting = true;
  let isTabVisible = typeof document === 'undefined' ? true : !document.hidden;

  const emit = () => onChange(isIntersecting && isTabVisible);

  const observer =
    typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(
          (entries) => {
            const entry = entries[0];
            if (!entry) return;
            isIntersecting = entry.isIntersecting;
            emit();
          },
          {
            rootMargin: options?.rootMargin ?? '120px 0px',
            threshold: options?.threshold ?? 0.01,
          }
        )
      : null;

  observer?.observe(element);

  const handleVisibility = () => {
    isTabVisible = !document.hidden;
    emit();
  };
  document.addEventListener('visibilitychange', handleVisibility);

  return () => {
    observer?.disconnect();
    document.removeEventListener('visibilitychange', handleVisibility);
  };
}
