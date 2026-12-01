import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SmsService } from './sms.service';

@Injectable()
export class KavenegarSmsService extends SmsService {
  private readonly logger = new Logger(KavenegarSmsService.name);

  constructor(private readonly config: ConfigService) {
    super();
  }

  async sendCode(phone: string, code: string): Promise<void> {
    const apiKey = this.config.get<string>('KAVENEGAR_API_KEY');
    if (!apiKey) {
      this.logger.warn('KAVENEGAR_API_KEY تنظیم نشده است؛ پیامک ارسال نشد');
      return;
    }

    const template = this.config.get<string>('KAVENEGAR_TEMPLATE');
    const url = `https://api.kavenegar.com/v1/${encodeURIComponent(apiKey)}/verify/lookup.json`;

    const body = new URLSearchParams({ receptor: phone, token: code });
    if (template) body.set('template', template);

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });

    if (!response.ok) {
      throw new Error(`کاوه‌نگار پاسخ ناموفق داد (HTTP ${response.status})`);
    }

    const data = (await response.json()) as {
      return?: { status?: number; message?: string };
    };

    if (!data.return || data.return.status !== 200) {
      throw new Error(`خطای کاوه‌نگار: ${data.return?.message ?? 'نامشخص'}`);
    }
  }
}