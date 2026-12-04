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

    console.log(`\n╔═══════════════════════════════════════════╗`);
    console.log(`║  SMS کد تایید برای ${phone}`);
    console.log(`║  کد: ${code}`);
    console.log(`╚═══════════════════════════════════════════╝\n`);
  }
}
