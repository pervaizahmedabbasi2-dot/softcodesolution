/**
 * Shared registry for transient hardware scanner streams (Face AI attendance,
 * optical fingerprint capture, Gate QR, Document QR, Library barcode, Asset scanner).
 *
 * Intentionally isolated from WebRTC Live Classroom streams managed by
 * `SchoolLiveRoomService` so leaving Attendance or switching tabs kills every
 * scanner camera LED immediately without disrupting an active live class call.
 */

export const SCS_STOP_ALL_CAMERAS_EVENT = 'scs-stop-all-cameras';

const activeScannerStreams = new Set<MediaStream>();

export function registerScannerStream(stream: MediaStream | null | undefined): void {
  if (!stream) return;
  activeScannerStreams.add(stream);
  try {
    stream.getTracks().forEach((track) => {
      track.addEventListener(
        'ended',
        () => {
          if (stream.getTracks().every((t) => t.readyState === 'ended')) {
            activeScannerStreams.delete(stream);
          }
        },
        { once: true }
      );
    });
  } catch {
    // Ignore read-only track hosts
  }
}

export function releaseMediaStream(
  stream: MediaStream | null | undefined,
  ...videoElements: Array<HTMLVideoElement | null | undefined>
): void {
  if (stream) {
    activeScannerStreams.delete(stream);
    try {
      stream.getTracks().forEach((track) => {
        try {
          track.onended = null;
          track.stop();
        } catch {
          // Best-effort hardware release
        }
      });
    } catch {
      // Best-effort hardware release
    }
  }

  for (const video of videoElements) {
    if (!video) continue;
    try {
      const attached = video.srcObject as MediaStream | null;
      if (attached && attached !== stream) {
        activeScannerStreams.delete(attached);
        attached.getTracks().forEach((track) => {
          try {
            track.onended = null;
            track.stop();
          } catch {
            // Best-effort hardware release
          }
        });
      }
      video.pause();
      video.srcObject = null;
    } catch {
      // Ignore detached DOM nodes
    }
  }
}

export function stopAllScannerStreams(dispatchEvent = true): void {
  const snapshot = Array.from(activeScannerStreams);
  activeScannerStreams.clear();
  for (const stream of snapshot) {
    try {
      stream.getTracks().forEach((track) => {
        try {
          track.onended = null;
          track.stop();
        } catch {
          // Best-effort hardware release
        }
      });
    } catch {
      // Best-effort hardware release
    }
  }

  if (dispatchEvent && typeof window !== 'undefined') {
    try {
      window.dispatchEvent(new CustomEvent(SCS_STOP_ALL_CAMERAS_EVENT));
    } catch {
      // Ignore non-browser environments
    }
  }
}
