import { Global, Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { UserSession } from "./user-session.entity";
import { SessionService } from "./session.service";

@Global()
@Module({ imports: [TypeOrmModule.forFeature([UserSession])], providers: [SessionService], exports: [SessionService] })
export class SessionModule {}
