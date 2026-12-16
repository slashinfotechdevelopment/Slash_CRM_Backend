import { RequestMethod, type ExecutionContext } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';

// Use registered route templates only. Request parameters, paths and query values cannot create policies.
export function operationRateLimit(context: ExecutionContext): number | undefined {
  const controller = context.getClass();
  const handler = context.getHandler();
  const method = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod;
  const paths = [controller, handler].flatMap(target => {
    const metadata: string | string[] | undefined = Reflect.getMetadata(PATH_METADATA, target);
    return metadata ?? [];
  });
  const parts = paths.flatMap(path => path.split('/'));
  if (parts.some(part => /^(exports?|pdf|render)$/.test(part))) return 8;
  if (parts.some(part => /^(bulk(?:-.+)?|imports?)$/.test(part))) return 8;
  if (parts.some(part => /^(lookups?|search|options)$/.test(part))) return 90;
  if (parts.includes('reports')) return 30;
  if (method !== RequestMethod.GET && method !== RequestMethod.HEAD &&
      parts.some(part => /^(billing|payments|payments-ops)$/.test(part))) return 30;
}
