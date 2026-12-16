import { Controller, Get, Header, ServiceUnavailableException } from '@nestjs/common';
import { HealthReadinessService } from './health-readiness.service';

@Controller('health')
export class HealthController {
    constructor(private readonly readiness: HealthReadinessService) {}

    @Get()
    checkHealth() {
        return {
            success: true,
            message: 'Slash Infotech CRM API is running',
            timestamp: new Date().toISOString(),
        };
    }

    @Get('ready')
    @Header('Cache-Control', 'no-store')
    async checkReadiness() {
        if (!await this.readiness.ready()) throw new ServiceUnavailableException('Service unavailable.');
        return { success: true, message: 'Service ready.' };
    }
}