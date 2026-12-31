export const IDENTITY_VERIFICATION_PAUSED_DETAIL =
  'Identity verification is temporarily unavailable';

export const IDENTITY_VERIFICATION_PAUSED_MESSAGE =
  'La verificación de identidad está pausada temporalmente. No vuelvas a capturar ni enviar documentos desde esta pantalla. Contacta a soporte si necesitas ayuda.';

/** Recognizes the backend's explicit KYC pause without classifying every 503 as a pause. */
export function isIdentityVerificationPausedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;

  const candidate = error as {
    status?: unknown;
    error?: { detail?: unknown; code?: unknown; message?: unknown } | string;
  };
  if (candidate.status !== 503) return false;

  const payload = candidate.error;
  const details = typeof payload === 'string'
    ? payload
    : payload && typeof payload === 'object'
      ? [payload.detail, payload.code, payload.message].filter(value => typeof value === 'string').join(' ')
      : '';

  const normalized = details.toLowerCase();
  return normalized.includes(IDENTITY_VERIFICATION_PAUSED_DETAIL.toLowerCase())
    || normalized.includes('identity_verification_paused')
    || normalized.includes('kyc_paused');
}

export function isIdentityVerificationPausedMessage(message: string | null | undefined): boolean {
  return (message ?? '').toLowerCase().includes(IDENTITY_VERIFICATION_PAUSED_DETAIL.toLowerCase())
    || (message ?? '').toLowerCase().includes(IDENTITY_VERIFICATION_PAUSED_MESSAGE.toLowerCase());
}
