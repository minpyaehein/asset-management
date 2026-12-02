import { ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);

  /*
   * Internal backend route:
   * http://127.0.0.1:3001/api/auth/login
   *
   * Public route through Nginx:
   * http://VM_IP/asset-management-system/api/auth/login
   */
  app.setGlobalPrefix("api");

  const frontendUrl = config.get<string>("FRONTEND_URL");

  const allowedOrigins = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://192.168.0.34:3000",
    frontendUrl,
  ].filter(
    (origin): origin is string =>
      typeof origin === "string" && origin.length > 0,
  );

  app.enableCors({
    origin: allowedOrigins,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "Accept",
      "Content-Type",
      "Authorization",
      "X-User-Id",
    ],
    exposedHeaders: ["Content-Disposition"],
    credentials: true,
    optionsSuccessStatus: 204,
  });

  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  const port = Number(config.get<string>("PORT") ?? 3001);
  const host = config.get<string>("HOST") ?? "127.0.0.1";

  await app.listen(port, host);

  console.log(`Backend running at http://${host}:${port}/api`);
}

void bootstrap();