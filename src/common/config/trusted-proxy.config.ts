import { isIP } from 'node:net';

export function trustedProxyAddresses(value: string | undefined): string[] | false {
  if (value === undefined || value.trim() === '') return false;
  return value.split(',').map((input, index) => {
    const address = input.trim();
    const [ip, prefix, extra] = address.split('/');
    const family = ip.includes('%') ? 0 : isIP(ip);
    const canonical = family === 6 ? new URL('http://[' + ip + ']').hostname : '';
    // Reject ranges whose leading zero groups could include all mapped IPv4 clients.
    const minimum = family === 4 ? 8 : canonical.startsWith('[::ffff:') ? 104 :
      /^\[[1-9a-f][0-9a-f]*:/i.test(canonical) ? 32 : 128;
    const maximum = family === 4 ? 32 : 128;
    if (!family || extra !== undefined || (prefix !== undefined &&
      (!/^\d{1,3}$/.test(prefix) || Number(prefix) < minimum || Number(prefix) > maximum))) {
      throw new Error('Invalid SLASH_TRUSTED_PROXIES entry ' + (index + 1) + '. Use an explicit IP or CIDR.');
    }
    return address;
  });
}
