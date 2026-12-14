import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

@Entity({ name: 'user_mfa' })
export class UserMfa {
  @PrimaryColumn({ name: 'user_id', type: 'int' }) userId!: number;
  @Column({ name: 'secret_encrypted', type: 'text', nullable: true }) secretEncrypted!: string | null;
  @Column({ type: 'boolean', default: false }) enabled!: boolean;
  @Column({ name: 'last_used_step', type: 'bigint', nullable: true }) lastUsedStep!: string | null;
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' }) createdAt!: Date;
  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' }) updatedAt!: Date;
}
