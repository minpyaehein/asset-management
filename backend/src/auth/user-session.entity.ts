import { Column, CreateDateColumn, Entity, PrimaryColumn } from "typeorm";

@Entity({ name: "user_sessions" })
export class UserSession {
  @PrimaryColumn({ name: "user_id", type: "int" }) userId!: number;
  @Column({ name: "session_id", type: "uuid" }) sessionId!: string;
  @CreateDateColumn({ name: "created_at", type: "timestamptz" }) createdAt!: Date;
  @Column({ name: "last_activity_at", type: "timestamptz", default: () => "CURRENT_TIMESTAMP" }) lastActivityAt!: Date;
  @Column({ name: "expires_at", type: "timestamptz" }) expiresAt!: Date;
}
