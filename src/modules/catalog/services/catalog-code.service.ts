import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../../generated/prisma/client';

@Injectable()
export class CatalogCodeService {
  async nextDevelopmentCode(tx: Prisma.TransactionClient): Promise<string> {
    return this.nextCode(tx, 'DEV');
  }

  async nextCode(
    tx: Prisma.TransactionClient,
    prefix: 'DEV' | 'CRS' | 'INT' | 'PLN' | 'CLT' | 'DL',
  ): Promise<string> {
    await tx.$executeRaw`
      INSERT INTO business_code_sequences (prefix, last_number)
      VALUES (${prefix}, 1)
      ON DUPLICATE KEY UPDATE last_number = last_number + 1
    `;
    const sequence = await tx.businessCodeSequence.findUniqueOrThrow({
      where: { prefix },
    });
    return prefix + String(sequence.lastNumber).padStart(3, '0');
  }
}
