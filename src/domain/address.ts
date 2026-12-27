import { isIPv6 } from 'node:net';

/**
 * Who counts as one visitor [L4]. A home or phone with IPv6 has billions of addresses that all
 * start with the same four groups, so the rest would only help someone to avoid the limit.
 */
export function visitorOf(address: string): string {
  if (!isIPv6(address)) return address;
  const short = new URL(`http://[${address.replace(/%.*/, '')}]`).hostname.slice(1, -1);
  const [start, end] = short.split('::') as [string, string | undefined];
  const groups = start.split(':').filter(Boolean);
  const last = end?.split(':').filter(Boolean) ?? [];
  while (groups.length + last.length < 8) groups.push('0');
  const all = [...groups, ...last];
  // An older address (IPv4) in the new form. All of them start with the same groups.
  if (all.slice(0, 6).join(':') === '0:0:0:0:0:ffff')
    return all
      .slice(6)
      .flatMap((group) => [parseInt(group, 16) >> 8, parseInt(group, 16) & 255])
      .join('.');
  return `${all.slice(0, 4).join(':')}::/64`;
}
