import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

@Entity('discount_usages')
@Index('UQ_discount_usages_orderId', ['orderId'], { unique: true })
@Index('IDX_discount_usages_discount_user', ['discountId', 'userId'])
export class DiscountUsage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'char', length: 36 })
  discountId: string;

  @Column({ type: 'char', length: 36 })
  userId: string;

  @Column({ type: 'char', length: 36 })
  orderId: string;

  @CreateDateColumn()
  createdAt: Date;
}
