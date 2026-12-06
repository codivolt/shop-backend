import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SmsService } from './sms.service';
import { normalizePhone } from '../../common/utils/phone.util';

type FarapayamakResponse = {
  Value?: string;
  RetStatus?: number | string;
  StrRetStatus?: string;
};

const SEND_SMS_ENDPOINT = 'https://rest.payamak-panel.com/api/SendSMS/SendSMS';
const PATTERN_ENDPOINT =
  'https://rest.payamak-panel.com/api/SendSMS/BaseServiceNumber';
const REQUEST_TIMEOUT_MS = 15_000;

// Documented RetStatus codes of the REST send methods. Surfacing the meaning
// lets the operator fix the panel (IP allow-list, API key, line, credit)
// instead of guessing from a generic failure.
const STATUS_MESSAGES: Record<number, string> = {
  [-112]: 'دسترسی وب‌سرویس برای این حساب غیرفعال است',
  [-111]: 'IP درخواست‌کننده در پنل مجاز نیست؛ آن را در «IPهای مجاز» ثبت کنید',
  [-110]: 'باید به‌جای رمز عبور از کلید API استفاده کنید',
  [-109]: 'باید در پنل، IP مجاز برای استفاده از API ثبت شود',
  [-108]: 'IP شما به دلیل تلاش ناموفق استفاده از API مسدود شده است',
  [-100]: 'خطای داخلی یا پارامتر نامعتبر',
  0: 'نام کاربری یا کلید API صحیح نیست',
  2: 'اعتبار پنل کافی نیست',
  3: 'محدودیت ارسال روزانه تکمیل شده است',
  4: 'محدودیت حجم ارسال رعایت نشده است',
  5: 'شماره فرستنده معتبر نیست',
  6: 'ارسال از این خط مجاز نیست',
  7: 'متن حاوی کلمه فیلترشده است',
  9: 'ارسال از خطوط عمومی با وب‌سرویس ساده ممکن نیست؛ باید از الگوی تأییدشده (FARAPAYAMAK_BODY_ID) استفاده کنید',
  10: 'کاربر فعال نیست',
  11: 'ارسال انجام نشد',
  12: 'مدارک کاربر کامل نیست',
  14: 'متن حاوی لینک است',
  15: 'عبارت «لغو ۱۱» در انتهای متن وجود ندارد',
  16: 'شماره گیرنده‌ای یافت نشد',
  17: 'متن پیامک خالی است',
  18: 'شماره موبایل معتبر نیست',
  19: 'سقف ارسال روزانه API تکمیل شده است',
};

@Injectable()
export class FarapayamakSmsService extends SmsService {
  private readonly logger = new Logger(FarapayamakSmsService.name);

  constructor(private readonly config: ConfigService) {
    super();
  }

  async sendCode(phone: string, code: string): Promise<void> {
    const username = this.config.get<string>('FARAPAYAMAK_USERNAME')?.trim();
    const password = this.config.get<string>('FARAPAYAMAK_PASSWORD')?.trim();
    const from = this.config.get<string>('FARAPAYAMAK_FROM')?.trim();
    const bodyId = this.config.get<string>('FARAPAYAMAK_BODY_ID')?.trim();

    if (!username || !password) {
      this.logger.error(
        'FARAPAYAMAK_USERNAME/FARAPAYAMAK_PASSWORD تنظیم نشده است',
      );
      throw new ServiceUnavailableException(
        'سرویس پیامک تنظیم نشده است؛ لطفاً با پشتیبانی تماس بگیرید',
      );
    }

    if (!from && !bodyId) {
      this.logger.error(
        'هیچ‌کدام از FARAPAYAMAK_FROM یا FARAPAYAMAK_BODY_ID تنظیم نشده است',
      );
      throw new ServiceUnavailableException(
        'شماره فرستنده پیامک تنظیم نشده است؛ لطفاً با پشتیبانی تماس بگیرید',
      );
    }

    const to = normalizePhone(phone);
    const usePattern = Boolean(bodyId);

    const payload = usePattern
      ? {
          username,
          password,
          to,
          // The approved pattern template must contain one variable ({0}).
          text: code,
          bodyId: Number(bodyId),
        }
      : {
          username,
          password,
          to,
          from,
          text: `رولچی
لذت طعم خیابون
کد تایید : ${code}
این کد محرمانه هست لطفا در اختیار کسی قرار داده نشود`,
          isflash: false,
        };

    let response: Response;
    try {
      response = await fetch(
        usePattern ? PATTERN_ENDPOINT : SEND_SMS_ENDPOINT,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        },
      );
    } catch (error) {
      this.logger.error(
        `ارتباط با فراپیامک برقرار نشد: ${(error as Error).message}`,
      );
      throw new ServiceUnavailableException(
        'ارتباط با سرویس پیامک برقرار نشد؛ لطفاً دوباره تلاش کنید',
      );
    }

    const rawBody = await response.text();

    if (!response.ok) {
      this.logger.error(
        `فراپیامک HTTP ${response.status}: ${rawBody.slice(0, 300)}`,
      );
      throw new ServiceUnavailableException(
        'ارسال پیامک با خطا مواجه شد؛ لطفاً دوباره تلاش کنید',
      );
    }

    let data: FarapayamakResponse;
    try {
      data = JSON.parse(rawBody) as FarapayamakResponse;
    } catch {
      this.logger.error(`پاسخ نامعتبر فراپیامک: ${rawBody.slice(0, 300)}`);
      throw new ServiceUnavailableException(
        'پاسخ سرویس پیامک نامعتبر بود؛ لطفاً دوباره تلاش کنید',
      );
    }

    // `RetStatus` is the authoritative status code (sometimes sent as "1"),
    // while `Value` holds the record id on success and `-1` on failure.
    const status = Number(data.RetStatus);
    const value = (data.Value ?? '').trim();

    if (status !== 1 || value.startsWith('-')) {
      const reason = this.describeStatus(status, data.StrRetStatus, value);
      this.logger.error(
        `فراپیامک پیامک را نپذیرفت (RetStatus=${data.RetStatus}, Value=${value}): ${reason}`,
      );
      throw new ServiceUnavailableException(`ارسال پیامک انجام نشد: ${reason}`);
    }

    this.logger.log(`کد تایید پیامک شد به ${this.maskPhone(to)}`);
  }

  private describeStatus(
    status: number,
    strStatus?: string,
    value?: string,
  ): string {
    // The panel wraps security/business errors (for example -110 for "use the
    // API key instead of the password") in `Value`, while `RetStatus` is a
    // generic 35/InvalidData. Check both codes before falling back to text.
    const valueCode = value ? Number(value) : NaN;
    for (const code of [status, valueCode]) {
      const mapped = STATUS_MESSAGES[code];
      if (mapped) {
        return mapped;
      }
    }

    const detail = strStatus && strStatus !== 'Ok' ? strStatus : '';
    return detail || value || 'خطای نامشخص';
  }

  private maskPhone(phone: string): string {
    return phone.length >= 7
      ? `${phone.slice(0, 4)}***${phone.slice(-4)}`
      : '***';
  }
}
