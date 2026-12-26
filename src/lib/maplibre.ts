import { setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

let workerConfigured = false;

export function ensureMapLibreWorker(): void {
  if (workerConfigured) return;
  workerConfigured = true;
  try {
    setWorkerUrl(workerUrl);
  } catch {
    // Allow MapLibre default fallback if worker URL configuration fails
  }
}

export function isWebGLAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl')),
    );
  } catch {
    return false;
  }
}
