import {
  IDENTITY_VERIFICATION_PAUSED_DETAIL,
  isIdentityVerificationPausedError,
  isIdentityVerificationPausedMessage,
} from './identity-verification-status';

describe('identity verification pause response', () => {
  it('recognizes the backend KYC pause response', () => {
    expect(isIdentityVerificationPausedError({
      status: 503,
      error: { detail: IDENTITY_VERIFICATION_PAUSED_DETAIL },
    })).toBeTrue();
  });

  it('does not classify a different 503, such as unavailable Textract, as a KYC pause', () => {
    expect(isIdentityVerificationPausedError({
      status: 503,
      error: { detail: 'AWS Textract no disponible en este momento.' },
    })).toBeFalse();
  });

  it('does not classify other HTTP statuses as a KYC pause', () => {
    expect(isIdentityVerificationPausedError({
      status: 403,
      error: { detail: IDENTITY_VERIFICATION_PAUSED_DETAIL },
    })).toBeFalse();
  });

  it('recognizes the UI pause message returned by the document validation service', () => {
    expect(isIdentityVerificationPausedMessage(
      'La verificación de identidad está pausada temporalmente. No vuelvas a capturar ni enviar documentos desde esta pantalla. Contacta a soporte si necesitas ayuda.'
    )).toBeTrue();
  });
});
