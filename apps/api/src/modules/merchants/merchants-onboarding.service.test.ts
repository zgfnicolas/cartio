import { describe, expect, it, vi } from 'vitest';
import {
  ONBOARDING_REQUEST_ACCEPTED_MESSAGE,
  type MerchantOnboardingRequest,
} from '@cartio/shared';
import {
  MerchantOnboardingError,
  createMerchantOnboardingService,
} from './merchants-onboarding.service.ts';

const validInput: MerchantOnboardingRequest = {
  merchantName: 'Café <b>Andén</b>',
  typeSlug: 'cafe',
  address: 'Junín 1420 & Salta',
  ownerName: 'Lucía <Gómez>',
  ownerEmail: 'lucia@example.test',
  phone: '+54 379 4401122',
  notes: 'Abrimos de lunes a sábado',
};

describe('createMerchantOnboardingService (#291)', () => {
  it('rechaza con onboarding_unavailable si falta ADMIN_CONTACT_EMAIL', () => {
    const sendInBackground = vi.fn();
    const logger = { info: vi.fn() };
    const service = createMerchantOnboardingService({
      mailer: { sendInBackground },
      webOrigin: 'https://cartio.example.test',
      adminContactEmail: undefined,
      logger,
    });

    expect(() => service.submit(validInput)).toThrow(MerchantOnboardingError);
    expect(sendInBackground).not.toHaveBeenCalled();
    expect(logger.info).not.toHaveBeenCalled();
  });

  it('rnf09 envía el mail escapado en segundo plano y loguea sin datos personales', () => {
    const sendInBackground = vi.fn();
    const logger = { info: vi.fn() };
    const service = createMerchantOnboardingService({
      mailer: { sendInBackground },
      webOrigin: 'https://cartio.example.test',
      adminContactEmail: 'altas@cartio.example.test',
      logger,
    });

    const response = service.submit(validInput);

    expect(response).toEqual({ message: ONBOARDING_REQUEST_ACCEPTED_MESSAGE });
    expect(sendInBackground).toHaveBeenCalledOnce();
    const sentMail = sendInBackground.mock.calls[0]?.[0] as {
      kind: string;
      to: string;
      html: string;
      text: string;
    };
    expect(sentMail.kind).toBe('merchant_onboarding_request');
    expect(sentMail.to).toBe('altas@cartio.example.test');
    expect(sentMail.html).toContain('Café &lt;b&gt;Andén&lt;/b&gt;');
    expect(sentMail.html).toContain('Lucía &lt;Gómez&gt;');
    expect(sentMail.html).toContain('https://cartio.example.test/admin/comercios/nuevo');

    expect(logger.info).toHaveBeenCalledExactlyOnceWith(
      { event: 'merchant.onboarding_requested', typeSlug: 'cafe' },
      'Se recibió una solicitud para sumar un comercio',
    );
    const serializedLog = JSON.stringify(logger.info.mock.calls);
    for (const personalValue of [
      validInput.ownerEmail,
      validInput.ownerName,
      validInput.phone ?? '',
      validInput.address,
      validInput.notes ?? '',
      validInput.merchantName,
    ]) {
      expect(serializedLog).not.toContain(personalValue);
    }
  });
});
