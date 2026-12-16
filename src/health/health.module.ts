import { Module } from '@nestjs/common';
import { HealthReadinessService } from './health-readiness.service';
import { HealthController } from './health.controller';

@Module({
    controllers: [HealthController],
    providers: [HealthReadinessService],
})
export class HealthModule { }