<?php

namespace Tests\Unit\Services;

use App\Services\CappedStream;
use GuzzleHttp\Psr7\Utils;
use PHPUnit\Framework\TestCase;

// CappedStream is ProxyService's response sink. Http::fake() never writes to a StreamInterface
// sink, so the feature tests can't reach it — these pin down the contract curl relies on.
class CappedStreamTest extends TestCase
{
    public function test_a_write_that_fits_is_stored_in_full(): void
    {
        $stream = new CappedStream(Utils::streamFor(''), 10);

        $this->assertSame(4, $stream->write('abcd'));
        $this->assertFalse($stream->overflowed());
        $this->assertSame('abcd', $stream->contents());
    }

    public function test_a_write_filling_the_limit_exactly_does_not_overflow(): void
    {
        $stream = new CappedStream(Utils::streamFor(''), 10);

        $this->assertSame(10, $stream->write('0123456789'));
        $this->assertFalse($stream->overflowed());
    }

    // A short write is what makes curl abort the transfer instead of downloading on.
    public function test_a_write_past_the_limit_returns_a_short_count_and_keeps_only_the_limit(): void
    {
        $stream = new CappedStream(Utils::streamFor(''), 10);
        $stream->write('012345');

        $this->assertSame(4, $stream->write('6789EXTRA'));
        $this->assertTrue($stream->overflowed());
        $this->assertSame('0123456789', $stream->contents());
    }

    public function test_every_write_after_the_limit_is_refused(): void
    {
        $stream = new CappedStream(Utils::streamFor(''), 4);
        $stream->write('abcd');

        $this->assertSame(0, $stream->write('more'));
        $this->assertTrue($stream->overflowed());
        $this->assertSame('abcd', $stream->contents());
    }
}
