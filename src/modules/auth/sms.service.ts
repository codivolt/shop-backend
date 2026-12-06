import { Injectable, ServiceUnavailableException } from '@nestjs/common';

export abstract class SmsService {
  abstract sendCode(phone: string, code: string): Promise<void>;
}

@Injectable()
export class MockSmsService extends SmsService {
  async sendCode(phone: string, code: string): Promise<void> {
    if (
      process.env.NODE_ENV === 'production' &&
      process.env.ALLOW_MOCK_SMS !== 'true'
    ) {
      // Never pretend the code was delivered: the user would wait forever.
      throw new ServiceUnavailableException(
        'سرویس پیامک تنظیم نشده است؛ لطفاً با پشتیبانی تماس بگیرید',
      );
    }

    if (process.env.NODE_ENV === 'production') {
      // Even when mock sending is explicitly allowed, production logs must
      // never contain live OTPs.
      console.log(`[SMS] mock message queued for ${phone}`);
      return;
    }

    console.log(`\n╔═══════════════════════════════════════════╗`);
    console.log(`║  SMS کد تایید برای ${phone}`);
    console.log(`║  کد: ${code}`);
    console.log(`╚═══════════════════════════════════════════╝\n`);
  }
}
