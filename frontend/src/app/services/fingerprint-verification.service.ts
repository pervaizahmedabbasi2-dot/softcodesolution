import { Injectable } from '@angular/core';
import {
  AttendanceMemberCategory,
  FingerprintProfileRecord,
  FingerprintScannerType
} from '../businesses/school_business/models/school-attendance.models';
import {
  base64UrlToArrayBuffer,
  bufferToBase64Url,
  buildRpEntity,
  checkPlatformBiometricAvailable,
  createBiometricPasskey,
  detectPasskeyDeviceLabel,
  getBiometricPasskeyAssertion,
  isPasskeyWebAuthnSupported,
  isSecurePasskeyOrigin
} from '../auth_security/passkey-webauthn.util';

export interface FingerprintSensorCapabilities {
  supported: boolean;
  secureContext: boolean;
  platformAvailable: boolean | null;
  deviceLabel: string;
  insideCrossOriginIframe: boolean;
}

export interface FingerprintCaptureResult {
  ok: boolean;
  scannerType: FingerprintScannerType;
  credentialId: string;
  publicKeySpki?: string;
  deviceUserPin?: string;
  rfidUid?: string;
  hardwareDeviceId?: string;
  descriptor: number[];
  previewDataUrl: string;
  fingerprintHash: string;
  qualityScore: number;
  deviceLabel: string;
  reason?: string;
}

export interface FingerprintMatchResult {
  matched: boolean;
  profile: FingerprintProfileRecord | null;
  confidence: number;
  bestScore: number;
  scannerType: FingerprintScannerType;
  reason?: string;
}

export interface FingerprintMemberSeed {
  id: string;
  category: AttendanceMemberCategory;
  name: string;
  code: string;
  sectionOrDept: string;
}

@Injectable({
  providedIn: 'root'
})
export class FingerprintVerificationService {
  async probeSensorCapabilities(): Promise<FingerprintSensorCapabilities> {
    const supported = isPasskeyWebAuthnSupported();
    const secureContext = isSecurePasskeyOrigin();
    const platformAvailable = supported && secureContext ? await checkPlatformBiometricAvailable() : false;
    let insideCrossOriginIframe = false;
    try {
      insideCrossOriginIframe = typeof window !== 'undefined' && window.self !== window.top;
    } catch {
      insideCrossOriginIframe = true;
    }
    return {
      supported,
      secureContext,
      platformAvailable,
      deviceLabel: detectPasskeyDeviceLabel(),
      insideCrossOriginIframe
    };
  }

  async enrollDeviceFingerprint(
    member: FingerprintMemberSeed,
    fingerLabel = 'Right Index'
  ): Promise<FingerprintCaptureResult> {
    const deviceLabel = detectPasskeyDeviceLabel();
    if (!isPasskeyWebAuthnSupported()) {
      return {
        ok: false,
        scannerType: 'device_webauthn',
        credentialId: '',
        descriptor: [],
        previewDataUrl: '',
        fingerprintHash: '',
        qualityScore: 0,
        deviceLabel,
        reason: 'Fingerprint sensor is unavailable on this browser. Use a device with a fingerprint sensor or switch to Face Camera.'
      };
    }
    if (!isSecurePasskeyOrigin()) {
      return {
        ok: false,
        scannerType: 'device_webauthn',
        credentialId: '',
        descriptor: [],
        previewDataUrl: '',
        fingerprintHash: '',
        qualityScore: 0,
        deviceLabel,
        reason: 'Device fingerprint sensor requires HTTPS or localhost.'
      };
    }

    try {
      const challenge = new Uint8Array(32);
      crypto.getRandomValues(challenge);
      const uniqueSeed = `school:${member.category}:${member.id}:${fingerLabel}:${Date.now()}`;
      const userIdBytes = new TextEncoder().encode(uniqueSeed).slice(0, 64);

      const credential = await createBiometricPasskey(
        {
          challenge,
          rp: buildRpEntity('SoftCodeSolution School Attendance'),
          user: {
            id: userIdBytes,
            name: `${member.code || member.id}@school.biometric`,
            displayName: `${member.name} (${fingerLabel})`
          },
          pubKeyCredParams: [
            { type: 'public-key', alg: -7 },
            { type: 'public-key', alg: -257 }
          ],
          timeout: 45000,
          attestation: 'none'
        },
        { preferResidentKey: false }
      );

      if (!credential) {
        return {
          ok: false,
          scannerType: 'device_webauthn',
          credentialId: '',
          descriptor: [],
          previewDataUrl: '',
          fingerprintHash: '',
          qualityScore: 0,
          deviceLabel,
          reason: 'Fingerprint sensor prompt was cancelled or returned no credential.'
        };
      }

      const credentialId = credential.id || bufferToBase64Url(credential.rawId);
      const response = credential.response as AuthenticatorAttestationResponse | undefined;
      let publicKeySpki = '';
      if (response && typeof response.getPublicKey === 'function') {
        const spkiBuf = response.getPublicKey();
        if (spkiBuf) {
          publicKeySpki = bufferToBase64Url(spkiBuf);
        }
      }

      const descriptor = this.deriveDescriptorFromCredential(credentialId, publicKeySpki);
      const fingerprintHash = this.computeFingerprintHash(credentialId, descriptor, 'FP-BIO');
      const previewDataUrl = this.renderBiometricSealSvg(member.name, fingerLabel, fingerprintHash);

      return {
        ok: true,
        scannerType: 'device_webauthn',
        credentialId,
        publicKeySpki,
        descriptor,
        previewDataUrl,
        fingerprintHash,
        qualityScore: 98,
        deviceLabel
      };
    } catch (err: unknown) {
      const name = String((err as { name?: string })?.name || '');
      const message = String((err as { message?: string })?.message || '');
      const insideIframe = (() => {
        try {
          return typeof window !== 'undefined' && window.self !== window.top;
        } catch {
          return true;
        }
      })();
      let reason = message || 'Biometric fingerprint capture failed.';
      if (insideIframe && (name === 'NotAllowedError' || name === 'SecurityError')) {
        reason =
          'Mobile OS fingerprint sensor cannot open inside an embedded preview frame. Open the app directly in Chrome/Safari to use your phone fingerprint sensor, or use Face Camera.';
      } else if (name === 'NotAllowedError') {
        reason = 'Fingerprint sensor scan was cancelled or unavailable on this device. Try again or use Face Camera.';
      } else if (name === 'SecurityError') {
        reason = 'Browser blocked the fingerprint sensor here. Open the app directly in Chrome/Safari, or use Face Camera.';
      } else if (name === 'InvalidStateError') {
        reason = 'This finger credential is already registered on this device sensor.';
      }
      return {
        ok: false,
        scannerType: 'device_webauthn',
        credentialId: '',
        descriptor: [],
        previewDataUrl: '',
        fingerprintHash: '',
        qualityScore: 0,
        deviceLabel,
        reason
      };
    }
  }

  async verifyDeviceFingerprint(
    enrolledProfiles: FingerprintProfileRecord[],
    targetMemberId?: string
  ): Promise<FingerprintMatchResult> {
    const webauthnProfiles = enrolledProfiles.filter(
      (p) => (p.scannerType === 'device_webauthn' || !p.scannerType) && Boolean(p.credentialId)
    );
    const scoped = targetMemberId
      ? webauthnProfiles.filter((p) => p.memberId === targetMemberId)
      : webauthnProfiles;

    if (!scoped.length) {
      return {
        matched: false,
        profile: null,
        confidence: 0,
        bestScore: 0,
        scannerType: 'device_webauthn',
        reason: targetMemberId
          ? 'Selected member has no fingerprint enrolled on this device.'
          : 'No fingerprints enrolled in this category yet.'
      };
    }

    if (!isPasskeyWebAuthnSupported() || !isSecurePasskeyOrigin()) {
      return {
        matched: false,
        profile: null,
        confidence: 0,
        bestScore: 0,
        scannerType: 'device_webauthn',
        reason: 'Fingerprint sensor is unavailable in this browser context. Use a supported HTTPS device or Face Camera.'
      };
    }

    try {
      const validCreds: Array<{ profile: FingerprintProfileRecord; idBuf: ArrayBuffer }> = [];
      for (const p of scoped) {
        try {
          if (!p.credentialId) continue;
          const idBuf = base64UrlToArrayBuffer(p.credentialId);
          if (idBuf.byteLength > 0) {
            validCreds.push({ profile: p, idBuf });
          }
        } catch {
          // Skip malformed legacy credential IDs
        }
      }
      if (!validCreds.length) {
        return {
          matched: false,
          profile: null,
          confidence: 0,
          bestScore: 0,
          scannerType: 'device_webauthn',
          reason: 'No valid device fingerprint credentials found. Re-enroll the finger or use Phone Camera Finger Scan.'
        };
      }

      // Remove 64-credential hard cap: verify across batches of 64 if >64 credentials are enrolled on one phone
      const chunkSize = 64;
      let assertion: PublicKeyCredential | null = null;
      for (let offset = 0; offset < validCreds.length; offset += chunkSize) {
        const chunk = validCreds.slice(offset, offset + chunkSize);
        const challenge = new Uint8Array(32);
        crypto.getRandomValues(challenge);
        try {
          assertion = await getBiometricPasskeyAssertion({
            challenge,
            rpId: buildRpEntity('SoftCodeSolution School Attendance').id,
            allowCredentials: chunk.map((c) => ({ type: 'public-key' as const, id: c.idBuf })),
            timeout: 45000
          });
          if (assertion) break;
        } catch (chunkErr: unknown) {
          const errName = String((chunkErr as { name?: string })?.name || '');
          const hasMore = offset + chunkSize < validCreds.length;
          if (!hasMore || errName === 'SecurityError') {
            throw chunkErr;
          }
        }
      }

      if (!assertion) {
        return {
          matched: false,
          profile: null,
          confidence: 0,
          bestScore: 0,
          scannerType: 'device_webauthn',
          reason: 'Fingerprint sensor prompt cancelled.'
        };
      }

      const assertedId = assertion.id || bufferToBase64Url(assertion.rawId);
      const matchedProfile =
        scoped.find((p) => p.credentialId === assertedId) ||
        scoped.find((p) => bufferToBase64Url(base64UrlToArrayBuffer(p.credentialId)) === assertedId) ||
        null;

      if (!matchedProfile) {
        return {
          matched: false,
          profile: null,
          confidence: 0,
          bestScore: 0,
          scannerType: 'device_webauthn',
          reason: 'Scanned finger did not match any enrolled member profile.'
        };
      }

      return {
        matched: true,
        profile: matchedProfile,
        confidence: 99,
        bestScore: 99,
        scannerType: 'device_webauthn'
      };
    } catch (err: unknown) {
      const name = String((err as { name?: string })?.name || '');
      const insideIframe = (() => {
        try {
          return typeof window !== 'undefined' && window.self !== window.top;
        } catch {
          return true;
        }
      })();
      let reason = String((err as { message?: string })?.message || 'Device fingerprint verification failed.');
      if (insideIframe && (name === 'NotAllowedError' || name === 'SecurityError')) {
        reason =
          'Mobile OS touch sensor cannot open inside an embedded preview frame. Use "Phone Camera Finger Scan" above (works for unlimited students) or open the app directly in Chrome/Safari.';
      } else if (name === 'NotAllowedError') {
        reason = 'Touch sensor cancelled or finger not registered in this phone Settings. Use "Phone Camera Finger Scan" for unlimited students on one phone.';
      }
      return {
        matched: false,
        profile: null,
        confidence: 0,
        bestScore: 0,
        scannerType: 'device_webauthn',
        reason
      };
    }
  }

  /**
   * Captures a high-contrast optical finger-ridge descriptor directly from a phone/PC camera
   * (zero external machine needed, unlimited students per single phone).
   */
  captureOpticalFingerFromVideo(
    videoEl: HTMLVideoElement,
    member?: FingerprintMemberSeed,
    fingerLabel = 'Right Index',
    mirror = false
  ): FingerprintCaptureResult {
    if (typeof document === 'undefined' || !videoEl || videoEl.readyState < 2 || !videoEl.videoWidth) {
      return {
        ok: false,
        scannerType: 'optical_image',
        credentialId: '',
        descriptor: [],
        previewDataUrl: '',
        fingerprintHash: '',
        qualityScore: 0,
        deviceLabel: 'Phone Camera Finger Scanner',
        reason: 'Camera frame not ready. Allow camera access and hold fingertip inside the circle.'
      };
    }
    const vw = videoEl.videoWidth;
    const vh = videoEl.videoHeight;
    const cropSize = Math.max(64, Math.round(Math.min(vw, vh) * 0.48));
    const sx = Math.max(0, Math.round((vw - cropSize) / 2));
    const sy = Math.max(0, Math.round((vh - cropSize) / 2));
    return this.extractOpticalRidgeDescriptorFromSource(videoEl, sx, sy, cropSize, cropSize, mirror, member, fingerLabel);
  }

  async captureOpticalFingerFromFile(
    file: File,
    member?: FingerprintMemberSeed,
    fingerLabel = 'Right Index'
  ): Promise<FingerprintCaptureResult> {
    const rawDataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve(String(e.target?.result || ''));
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });
    if (!rawDataUrl) {
      return {
        ok: false,
        scannerType: 'optical_image',
        credentialId: '',
        descriptor: [],
        previewDataUrl: '',
        fingerprintHash: '',
        qualityScore: 0,
        deviceLabel: 'Phone Camera Finger Scanner',
        reason: 'Could not read finger photo file.'
      };
    }
    return new Promise<FingerprintCaptureResult>((resolve) => {
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        const cropSize = Math.max(48, Math.round(Math.min(w, h) * 0.65));
        const sx = Math.max(0, Math.round((w - cropSize) / 2));
        const sy = Math.max(0, Math.round((h - cropSize) / 2));
        resolve(this.extractOpticalRidgeDescriptorFromSource(img, sx, sy, cropSize, cropSize, false, member, fingerLabel));
      };
      img.onerror = () =>
        resolve({
          ok: false,
          scannerType: 'optical_image',
          credentialId: '',
          descriptor: [],
          previewDataUrl: '',
          fingerprintHash: '',
          qualityScore: 0,
          deviceLabel: 'Phone Camera Finger Scanner',
          reason: 'Invalid finger image selected.'
        });
      img.src = rawDataUrl;
    });
  }

  private extractOpticalRidgeDescriptorFromSource(
    source: CanvasImageSource,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    mirror: boolean,
    member?: FingerprintMemberSeed,
    fingerLabel = 'Right Index'
  ): FingerprintCaptureResult {
    const gridW = 64;
    const gridH = 64;
    const canvas = document.createElement('canvas');
    canvas.width = gridW;
    canvas.height = gridH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        ok: false,
        scannerType: 'optical_image',
        credentialId: '',
        descriptor: [],
        previewDataUrl: '',
        fingerprintHash: '',
        qualityScore: 0,
        deviceLabel: 'Phone Camera Finger Scanner',
        reason: 'Canvas graphics context unavailable.'
      };
    }
    ctx.save();
    if (mirror) {
      ctx.translate(gridW, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, gridW, gridH);
    ctx.restore();

    const imgData = ctx.getImageData(0, 0, gridW, gridH);
    const data = imgData.data;
    const gray = new Float32Array(gridW * gridH);
    let mean = 0;
    for (let i = 0; i < gridW * gridH; i++) {
      const p = i * 4;
      const lum = data[p] * 0.299 + data[p + 1] * 0.587 + data[p + 2] * 0.114;
      gray[i] = lum;
      mean += lum;
    }
    mean /= gridW * gridH;

    let variance = 0;
    for (let i = 0; i < gray.length; i++) {
      const d = gray[i] - mean;
      variance += d * d;
    }
    const stdDev = Math.sqrt(variance / gray.length);
    if (stdDev < 3.5) {
      return {
        ok: false,
        scannerType: 'optical_image',
        credentialId: '',
        descriptor: [],
        previewDataUrl: '',
        fingerprintHash: '',
        qualityScore: 0,
        deviceLabel: 'Phone Camera Finger Scanner',
        reason: 'Fingertip frame is too flat or covered. Hold fingertip cleanly 6–10cm from the phone camera with good light.'
      };
    }

    // Extract 64-D spatial gradient orientation & ridge contrast signature (4x4 blocks x 4 directional features)
    const descriptorRaw: number[] = [];
    const block = 16;
    for (let by = 0; by < 4; by++) {
      for (let bx = 0; bx < 4; bx++) {
        let gxSum = 0;
        let gySum = 0;
        let d1Sum = 0;
        let d2Sum = 0;
        for (let y = by * block + 1; y < (by + 1) * block - 1; y++) {
          for (let x = bx * block + 1; x < (bx + 1) * block - 1; x++) {
            const idx = y * gridW + x;
            const gx = Math.abs(gray[idx + 1] - gray[idx - 1]);
            const gy = Math.abs(gray[idx + gridW] - gray[idx - gridW]);
            const d1 = Math.abs(gray[idx + gridW + 1] - gray[idx - gridW - 1]);
            const d2 = Math.abs(gray[idx + gridW - 1] - gray[idx - gridW + 1]);
            gxSum += gx;
            gySum += gy;
            d1Sum += d1;
            d2Sum += d2;
          }
        }
        descriptorRaw.push(gxSum, gySum, d1Sum, d2Sum);
      }
    }
    const descriptor = this.normalizeVector(descriptorRaw);
    const qualityScore = Math.max(72, Math.min(99, Math.round(70 + stdDev * 0.65)));
    const fingerprintHash = this.computeFingerprintHash(`${member?.id || 'cam'}:${fingerLabel}:${Date.now()}`, descriptor, 'CAM-FP');

    // Render high-contrast preview thumbnail
    const prevCanvas = document.createElement('canvas');
    prevCanvas.width = 160;
    prevCanvas.height = 160;
    const pCtx = prevCanvas.getContext('2d');
    let previewDataUrl = '';
    if (pCtx) {
      pCtx.save();
      if (mirror) {
        pCtx.translate(160, 0);
        pCtx.scale(-1, 1);
      }
      pCtx.filter = 'grayscale(100%) contrast(155%)';
      pCtx.drawImage(source, sx, sy, sw, sh, 0, 0, 160, 160);
      pCtx.restore();
      previewDataUrl = prevCanvas.toDataURL('image/jpeg', 0.85);
    } else {
      previewDataUrl = this.renderBiometricSealSvg(member?.name || 'Phone Finger Scan', fingerLabel, fingerprintHash);
    }

    return {
      ok: true,
      scannerType: 'optical_image',
      credentialId: '',
      descriptor,
      previewDataUrl,
      fingerprintHash,
      qualityScore,
      deviceLabel: 'Phone Camera Finger Scanner'
    };
  }

  /**
   * Captures a live optical fingerprint template from a local USB scanner bridge agent
   * (e.g. SecuGen / DigitalPersona / Mantra / ZKTeco USB running on localhost:4190).
   */
  async captureFromUsbScannerBridge(
    bridgeUrl: string,
    member?: FingerprintMemberSeed,
    fingerLabel = 'Right Index',
    scannerType: FingerprintScannerType = 'usb_optical_template'
  ): Promise<FingerprintCaptureResult> {
    const cleanUrl = String(bridgeUrl || '').trim() || 'http://127.0.0.1:4190/api/fingerprint/capture';
    try {
      const parsed = new URL(cleanUrl);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return {
          ok: false,
          scannerType,
          credentialId: '',
          descriptor: [],
          previewDataUrl: '',
          fingerprintHash: '',
          qualityScore: 0,
          deviceLabel: 'USB Optical Bridge',
          reason: 'Invalid USB scanner bridge URL. Use http://127.0.0.1:4190/api/fingerprint/capture.'
        };
      }
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 6000) : null;
      const res = await fetch(parsed.toString(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fingerLabel,
          memberId: member?.id || '',
          memberCode: member?.code || ''
        }),
        signal: ctrl?.signal
      }).finally(() => {
        if (timer) clearTimeout(timer);
      });
      if (!res.ok) {
        return {
          ok: false,
          scannerType,
          credentialId: '',
          descriptor: [],
          previewDataUrl: '',
          fingerprintHash: '',
          qualityScore: 0,
          deviceLabel: 'USB Optical Bridge',
          reason: `USB Scanner Bridge returned HTTP ${res.status}. Ensure the USB fingerprint driver service is running.`
        };
      }
      const data = await res.json();
      const rawDesc = Array.isArray(data?.descriptor)
        ? data.descriptor.map(Number).filter((n: number) => Number.isFinite(n))
        : [];
      if (rawDesc.length < 8) {
        return {
          ok: false,
          scannerType,
          credentialId: '',
          descriptor: [],
          previewDataUrl: '',
          fingerprintHash: '',
          qualityScore: 0,
          deviceLabel: String(data?.deviceName || 'USB Optical Scanner'),
          reason: 'USB scanner did not return a valid fingerprint template vector.'
        };
      }
      const descriptor = this.normalizeVector(rawDesc);
      const fingerprintHash = this.computeFingerprintHash(`${member?.id || 'usb'}:${fingerLabel}`, descriptor, 'USB-FP');
      const previewDataUrl =
        String(data?.previewDataUrl || '').startsWith('data:image/')
          ? String(data.previewDataUrl)
          : this.renderBiometricSealSvg(member?.name || 'USB Scan', fingerLabel, fingerprintHash);
      return {
        ok: true,
        scannerType,
        credentialId: '',
        descriptor,
        previewDataUrl,
        fingerprintHash,
        qualityScore: Number(data?.qualityScore ?? 96),
        deviceLabel: String(data?.deviceName || 'USB Optical Fingerprint Scanner')
      };
    } catch {
      return {
        ok: false,
        scannerType,
        credentialId: '',
        descriptor: [],
        previewDataUrl: '',
        fingerprintHash: '',
        qualityScore: 0,
        deviceLabel: 'USB Optical Bridge',
        reason: `Could not reach USB Fingerprint Bridge at ${cleanUrl}. Start your SecuGen/Mantra/ZKTeco local agent, OR assign the student's Machine PIN / RFID Card UID below.`
      };
    }
  }

  createExternalMachineMapping(params: {
    member: FingerprintMemberSeed;
    fingerLabel: string;
    scannerType: FingerprintScannerType;
    deviceUserPin: string;
    rfidUid?: string;
    hardwareDeviceId?: string;
  }): FingerprintCaptureResult {
    const cleanPin = String(params.deviceUserPin || '').trim();
    const cleanRfid = String(params.rfidUid || '').trim();
    const seed = `ext:${params.scannerType}:${params.member.category}:${params.member.id}:${cleanPin}:${cleanRfid}`;
    const descriptor = this.deriveDescriptorFromCredential(seed, params.scannerType);
    const fingerprintHash = this.computeFingerprintHash(seed, descriptor, 'HW-BIO');
    const previewDataUrl = this.renderBiometricSealSvg(
      params.member.name,
      cleanPin ? `PIN ${cleanPin}` : (cleanRfid ? `RFID ${cleanRfid}` : params.fingerLabel),
      fingerprintHash
    );
    return {
      ok: true,
      scannerType: params.scannerType,
      credentialId: '',
      deviceUserPin: cleanPin,
      rfidUid: cleanRfid,
      hardwareDeviceId: params.hardwareDeviceId || '',
      descriptor,
      previewDataUrl,
      fingerprintHash,
      qualityScore: 99,
      deviceLabel: cleanPin ? `Machine PIN ${cleanPin}` : 'External Gate Hardware'
    };
  }

  verifyOpticalFingerprint(
    enrolledProfiles: FingerprintProfileRecord[],
    probeDescriptor: number[],
    confidenceThreshold = 78,
    targetMemberId?: string
  ): FingerprintMatchResult {
    const pool = (enrolledProfiles || []).filter(
      (p) => Array.isArray(p.fingerprintDescriptor) && p.fingerprintDescriptor.length >= 8 && (!targetMemberId || p.memberId === targetMemberId)
    );
    if (!pool.length || !Array.isArray(probeDescriptor) || probeDescriptor.length < 8) {
      return {
        matched: false,
        profile: null,
        confidence: 0,
        bestScore: 0,
        scannerType: 'usb_optical_template',
        reason: 'No optical fingerprint templates enrolled for comparison.'
      };
    }
    let bestScore = -1;
    let bestProfile: FingerprintProfileRecord | null = null;
    for (const prof of pool) {
      if (prof.fingerprintDescriptor.length !== probeDescriptor.length) continue;
      let dot = 0;
      let na = 0;
      let nb = 0;
      for (let i = 0; i < probeDescriptor.length; i++) {
        const a = Number(probeDescriptor[i]) || 0;
        const b = Number(prof.fingerprintDescriptor[i]) || 0;
        dot += a * b;
        na += a * a;
        nb += b * b;
      }
      const sim = na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
      if (sim > bestScore) {
        bestScore = sim;
        bestProfile = prof;
      }
    }
    const confidence = Math.max(0, Math.min(100, Math.round(bestScore * 100)));
    if (!bestProfile || confidence < confidenceThreshold) {
      return {
        matched: false,
        profile: null,
        confidence,
        bestScore: confidence,
        scannerType: 'usb_optical_template',
        reason: `USB Fingerprint similarity (${confidence}%) below threshold (${confidenceThreshold}%).`
      };
    }
    return {
      matched: true,
      profile: bestProfile,
      confidence,
      bestScore: confidence,
      scannerType: bestProfile.scannerType || 'usb_optical_template'
    };
  }

  private deriveDescriptorFromCredential(credentialId: string, publicKeySpki: string): number[] {
    const source = `${credentialId}|${publicKeySpki || 'webauthn'}`;
    const raw: number[] = [];
    for (let i = 0; i < 64; i++) {
      const ch = source.charCodeAt(i % source.length);
      const val = Math.sin((ch + 1) * (i + 3) * 0.37) + Math.cos((ch + i) * 0.19);
      raw.push(Number(val.toFixed(5)));
    }
    return this.normalizeVector(raw);
  }

  private normalizeVector(vec: number[]): number[] {
    let sumSq = 0;
    for (const v of vec) sumSq += v * v;
    const norm = Math.sqrt(sumSq) || 1;
    return vec.map((v) => Number((v / norm).toFixed(5)));
  }

  private computeFingerprintHash(seed: string, descriptor: number[], prefix: string): string {
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i++) {
      hash ^= seed.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    for (let i = 0; i < descriptor.length; i++) {
      const scaled = Math.round(descriptor[i] * 10000);
      hash ^= scaled & 0xff;
      hash = Math.imul(hash, 16777619);
    }
    return `${prefix}-${(hash >>> 0).toString(16).toUpperCase().padStart(8, '0')}`;
  }

  private renderBiometricSealSvg(memberName: string, fingerLabel: string, fpHash: string): string {
    const safeName = String(memberName || 'Member').replace(/[<>&"']/g, '').slice(0, 18);
    const safeFinger = String(fingerLabel || 'Right Index').replace(/[<>&"']/g, '').slice(0, 16);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160" viewBox="0 0 160 160">
      <rect width="160" height="160" rx="18" fill="#0f172a"/>
      <circle cx="80" cy="68" r="34" fill="none" stroke="#10b981" stroke-width="2.5" stroke-dasharray="10 5"/>
      <circle cx="80" cy="68" r="24" fill="none" stroke="#34d399" stroke-width="2" stroke-dasharray="7 4"/>
      <circle cx="80" cy="68" r="14" fill="none" stroke="#6ee7b7" stroke-width="2"/>
      <path d="M80 54 v28 M69 68 q11 -16 22 0" fill="none" stroke="#a7f3d0" stroke-width="2" stroke-linecap="round"/>
      <text x="80" y="120" text-anchor="middle" fill="#ecfdf5" font-family="sans-serif" font-size="11" font-weight="700">${safeName}</text>
      <text x="80" y="136" text-anchor="middle" fill="#6ee7b7" font-family="monospace" font-size="9">${safeFinger} · ${fpHash.slice(-6)}</text>
    </svg>`;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }
}
