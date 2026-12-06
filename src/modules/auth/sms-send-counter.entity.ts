import { Column, Entity, PrimaryColumn } from 'typeorm';

/** Per-phone SMS send budget, kept even after a code is consumed or expires. */
@Entity('sms_send_counters')
export class SmsSendCounter {
  @PrimaryColumn({ type: 'varchar', length: 20 })
  phone: string;

  @Column({ type: 'int', default: 0 })
  count: number;

  @Column({ type: 'timestamp' })
  windowStartedAt: Date;
}
