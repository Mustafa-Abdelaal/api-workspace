<?php

namespace Tests\Unit\Services;

use App\Services\ProxyService;
use PHPUnit\Framework\TestCase;

// Http::fake() reports no cURL timings, so the feature tests only see them absent — these pin
// down how cURL's cumulative timestamps become each phase's own share.
class ProxyPhaseTimingsTest extends TestCase
{
    public function test_an_https_transfer_is_split_into_each_phases_own_share(): void
    {
        $timings = (new ProxyService)->phaseTimings([
            'namelookup_time' => 0.0,
            'connect_time' => 0.020,
            'appconnect_time' => 0.070,
            'pretransfer_time' => 0.070,
            'starttransfer_time' => 0.170,
            'total_time' => 0.200,
        ], 3);

        $this->assertSame(['redirects' => 0, 'dns' => 3, 'connect' => 20, 'tls' => 50, 'wait' => 100, 'download' => 30], $timings);
    }

    public function test_the_time_of_earlier_redirect_hops_is_reported_as_redirects(): void
    {
        $timings = (new ProxyService)->phaseTimings([
            'namelookup_time' => 0.0,
            'connect_time' => 0.010,
            'appconnect_time' => 0.0,
            'starttransfer_time' => 0.060,
            'total_time' => 0.080,
        ], 4, 120);

        $this->assertSame(['redirects' => 120, 'dns' => 4, 'connect' => 10, 'tls' => null, 'wait' => 50, 'download' => 20], $timings);
    }

    public function test_a_plain_http_transfer_has_no_tls_phase(): void
    {
        $timings = (new ProxyService)->phaseTimings([
            'namelookup_time' => 0.0,
            'connect_time' => 0.010,
            'appconnect_time' => 0.0,
            'starttransfer_time' => 0.060,
            'total_time' => 0.080,
        ], 0);

        $this->assertNull($timings['tls']);
        $this->assertSame(50, $timings['wait']);
        $this->assertSame(20, $timings['download']);
    }

    public function test_a_client_that_reports_no_stats_gives_no_timings(): void
    {
        $this->assertNull((new ProxyService)->phaseTimings([], 2));
    }
}
