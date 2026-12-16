import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  StreamableFile,
} from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { ApiResponse } from '../interfaces/api-response.interface';

@Injectable()
export class TransformInterceptor<T>
  implements NestInterceptor<T, ApiResponse<T> | StreamableFile>
{
  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<ApiResponse<T> | StreamableFile> {
    return next.handle().pipe(
      map((res) => {
        if (res instanceof StreamableFile) return res;
        // If already structured with standard response envelope
        if (
          res &&
          typeof res === 'object' &&
          'success' in res &&
          'message' in res
        ) {
          return res;
        }

        return {
          success: true,
          message: 'Operation completed successfully',
          data: res ?? null,
        };
      }),
    );
  }
}

