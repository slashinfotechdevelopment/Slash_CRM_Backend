import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../../../database/prisma.service';

@Injectable()
export class QuotationTransactionsService {
  constructor(readonly db: PrismaService) {}

  write<T>(operation: (tx: Prisma.TransactionClient) => Promise<T>) {
    return this.transaction(operation);
  }

  private async transaction<T>(operation: (tx: Prisma.TransactionClient) => Promise<T>) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await this.db.$transaction(operation, { isolationLevel: 'ReadCommitted', timeout: 20000 });
      } catch (error) {
        if (!(error instanceof Prisma.PrismaClientKnownRequestError)) throw error;
        if (error.code === 'P2002') throw new ConflictException('A quotation record already uses this unique value.');
        if (error.code !== 'P2034' && !(error.code === 'P2010' && ['1205', '1213'].includes(String(error.meta?.code)))) throw error;
      }
    }
    throw new ConflictException('The quotation changed concurrently. Retry after reloading.');
  }
}
