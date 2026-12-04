import { ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MockSmsService } from './sms.service';
import { FarapayamakSmsService } from './farapayamak.sms.service';
import { normalizePhone } from '../../common/utils/phone.util';

function configWith(values: Record<string, string>): ConfigService {
  return {
    get: (key: string) => values[key],
  } as unknown as ConfigService;
}

function jsonResponse(body: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

describe('normalizePhone', () => {
  it.each([
    ['09121234567', '09121234567'],
    ['+989121234567', '09121234567'],
    ['00989121234567', '09121234567'],
    ['989121234567', '09121234567'],
    ['9121234567', '09121234567'],
    ['۰۹۱۲۱۲۳۴۵۶۷', '09121234567'],
    ['۰۹۱۲ ۱۲۳ ۴۵۶۷', '09121234567'],
    ['0912-123-4567', '09121234567'],
  ])('normalizes %s to %s', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });
});

describe('FarapayamakSmsService', () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('sends the code to the normalized number', async () => {
    const fetchMock = jest.fn().mockResolvedValue(
      jsonResponse({ RetStatus: '1', Value: '12345' }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const service = new FarapayamakSmsService(
      configWith({
        FARAPAYAMAK_USERNAME: 'user',
        FARAPAYAMAK_PASSWORD: 'pass',
        FARAPAYAMAK_FROM: '30001234',
      }),
    );

    await service.sendCode('+989121234567', '654321');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://rest.payamak-panel.com/api/SendSMS/SendSMS');
    expect(JSON.parse(init.body as string)).toMatchObject({
      username: 'user',
      password: 'pass',
      to: '09121234567',
      from: '30001234',
      isflash: false,
    });
    expect(JSON.parse(init.body as string).text).toContain('654321');
  });

  it('fails loudly when the panel rejects the message', async () => {
    globalThis.fetch = jest
      .fn()
      .mockResolvedValue(
        jsonResponse({ RetStatus: 0, StrRetStatus: 'اعتبار کافی نیست' }),
      ) as unknown as typeof fetch;

    const service = new FarapayamakSmsService(
      configWith({
        FARAPAYAMAK_USERNAME: 'user',
        FARAPAYAMAK_PASSWORD: 'pass',
        FARAPAYAMAK_FROM: '30001234',
      }),
    );

    await expect(service.sendCode('09121234567', '654321')).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('treats an HTTP 200 with an error status as a failure', async () => {
    globalThis.fetch = jest
      .fn()
      .mockResolvedValue(
        jsonResponse({
          Value: '-110',
          RetStatus: 35,
          StrRetStatus: 'InvalidData',
        }),
      ) as unknown as typeof fetch;

    const service = new FarapayamakSmsService(
      configWith({
        FARAPAYAMAK_USERNAME: 'user',
        FARAPAYAMAK_PASSWORD: 'pass',
        FARAPAYAMAK_FROM: '30001234',
      }),
    );

    // -110 must surface even though RetStatus is the generic 35/InvalidData.
    await expect(service.sendCode('09121234567', '654321')).rejects.toThrow(
      /کلید API/,
    );
  });

  it('explains that public lines need an approved pattern', async () => {
    globalThis.fetch = jest
      .fn()
      .mockResolvedValue(
        jsonResponse({ RetStatus: 9, Value: '-1', StrRetStatus: 'Failed' }),
      ) as unknown as typeof fetch;

    const service = new FarapayamakSmsService(
      configWith({
        FARAPAYAMAK_USERNAME: 'user',
        FARAPAYAMAK_PASSWORD: 'pass',
        FARAPAYAMAK_FROM: '50002002452631',
      }),
    );

    await expect(service.sendCode('09121234567', '654321')).rejects.toThrow(
      /الگو/,
    );
  });

  it('fails when credentials are missing instead of pretending to send', async () => {
    const service = new FarapayamakSmsService(configWith({}));

    await expect(service.sendCode('09121234567', '654321')).rejects.toThrow(
      ServiceUnavailableException,
    );
  });

  it('uses the approved pattern endpoint when a body id is configured', async () => {
    const fetchMock = jest
      .fn()
      .mockResolvedValue(jsonResponse({ RetStatus: 1, Value: '999' }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const service = new FarapayamakSmsService(
      configWith({
        FARAPAYAMAK_USERNAME: 'user',
        FARAPAYAMAK_PASSWORD: 'pass',
        FARAPAYAMAK_BODY_ID: '12345',
      }),
    );

    await service.sendCode('09121234567', '654321');

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      'https://rest.payamak-panel.com/api/SendSMS/BaseServiceNumber',
    );
    expect(JSON.parse(init.body as string)).toMatchObject({
      to: '09121234567',
      text: '654321',
      bodyId: 12345,
    });
  });
});

describe('MockSmsService', () => {
  it('sendCode resolves without throwing outside production', async () => {
    const service = new MockSmsService();
    await expect(
      service.sendCode('09120000000', '123456'),
    ).resolves.toBeUndefined();
  });
});
