import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SmsService } from './sms.service';

@Injectable()
export class FarapayamakSmsService extends SmsService {
  private readonly logger = new Logger(FarapayamakSmsService.name);
  private readonly endpoint =
    'https://rest.payamak-panel.com/api/SendSMS/SendSMS';

  constructor(private readonly config: ConfigService) {
    super();
  }

  async sendCode(phone: string, code: string): Promise<void> {
    const username = this.config.get<string>('FARAPAYAMAK_USERNAME');
    const password = this.config.get<string>('FARAPAYAMAK_PASSWORD');
    const from = this.config.get<string>('FARAPAYAMAK_FROM');

    if (!username || !password) {
      this.logger.warn(
        'FARAPAYAMAK_USERNAME/PASSWORD تنظیم نشده است؛ پیامک ارسال نشد',
      );
      return;
    }

    const response = await fetch(this.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({
        username,
        password,
        to: phone,
        from: from ?? '',
        text: `کد تایید شما: ${code}`,
        isflash: false,
      }),
    });

    if (!response.ok) {
      throw new Error(`فراپیامک پاسخ ناموفق داد (HTTP ${response.status})`);
    }

    const data = (await response.json()) as {
      Value?: string;
      RetStatus?: number;
      StrRetStatus?: string;
    };

    if (data.RetStatus !== 1) {
      throw new Error(
        `خطای فراپیامک: ${data.StrRetStatus ?? data.Value ?? 'نامشخص'}`,
      );
    }
  }
}