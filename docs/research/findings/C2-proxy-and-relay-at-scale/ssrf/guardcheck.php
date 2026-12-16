<?php
// Replays ProxyService::guardIp() (repo at 81bc4ef) on addresses an SSRF checklist cares about.
// Usage: php guardcheck.php <path to Symfony IpUtils.php v7.4.25>
require $argv[1];
use Symfony\Component\HttpFoundation\IpUtils;
const EXTRA = ['224.0.0.0/4', 'ff00::/8', 'fec0::/10', '100::/64'];
function blocked(string $ip): bool {
    return ! filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE)
        || IpUtils::checkIp($ip, IpUtils::PRIVATE_SUBNETS) || IpUtils::checkIp($ip, EXTRA);
}
$cases = [
  '169.254.169.254' => 'AWS/GCP/Azure/OpenStack metadata', 'fd00:ec2::254' => 'AWS IMDS over IPv6',
  '169.254.170.2' => 'AWS ECS task metadata', '100.100.100.200' => 'Alibaba metadata',
  '192.0.0.192' => 'Oracle Cloud metadata (old)', '168.63.129.16' => 'Azure WireServer (public range)',
  '127.0.0.1' => 'loopback', '0.0.0.0' => 'unspecified', '::ffff:127.0.0.1' => 'IPv4-mapped loopback',
  '::ffff:7f00:1' => 'IPv4-mapped loopback, hex form', '::127.0.0.1' => 'IPv4-compatible loopback',
  '64:ff9b::7f00:1' => 'NAT64 of loopback', '2002:7f00:1::' => '6to4 of loopback', 'fe80::1' => 'link-local v6',
  '10.0.0.5' => 'RFC1918', '100.64.0.1' => 'CGNAT', '192.0.0.8' => 'IETF protocol assignments', '192.88.99.1' => '6to4 relay anycast (deprecated)',
  '198.18.0.1' => 'benchmarking', '255.255.255.255' => 'broadcast', '224.0.0.1' => 'multicast',
  '8.8.8.8' => 'public (must pass)', '2606:4700:4700::1111' => 'public v6 (must pass)',
];
foreach ($cases as $ip => $what) printf("%-22s %-8s %s\n", $ip, blocked($ip) ? 'blocked' : 'ALLOWED', $what);
echo "gethostbynamel('2130706433') = ", json_encode(gethostbynamel('2130706433')), "\n";
echo "gethostbynamel('0x7f.1') = ", json_encode(gethostbynamel('0x7f.1')), "\n";
