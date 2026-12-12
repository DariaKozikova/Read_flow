import { readFileSync } from 'node:fs';

export const developmentAppId = 'ua.readingflow.desktop.development';

export function isVirtualBoxLinux(platform = process.platform) {
  if (platform !== 'linux') return false;
  try {
    return /virtualbox|innotek|oracle/i.test(
      readFileSync('/sys/class/dmi/id/product_name', 'utf8') +
        readFileSync('/sys/class/dmi/id/sys_vendor', 'utf8'),
    );
  } catch {
    return false;
  }
}
