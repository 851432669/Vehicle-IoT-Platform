/** Local two-site setup; use the host visited by the browser, including LAN IPv4/IPv6. */
export function gbosWebsiteUrl(origin = window.location.origin) {
  const url = new URL(origin);
  url.port = '5174';
  return url.href;
}
