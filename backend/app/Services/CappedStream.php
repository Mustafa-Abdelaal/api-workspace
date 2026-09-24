<?php

namespace App\Services;

use GuzzleHttp\Psr7\StreamDecoratorTrait;
use Psr\Http\Message\StreamInterface;

/**
 * Response sink for ProxyService: stores at most `$limit` bytes of the decoded body.
 * Refusing further writes makes curl abort the transfer (a short write is a write
 * error), so a response can't grow past the limit on disk — even a small compressed
 * payload that decodes to gigabytes.
 */
final class CappedStream implements StreamInterface
{
    use StreamDecoratorTrait;

    private int $written = 0;

    private bool $overflowed = false;

    public function __construct(private StreamInterface $stream, private readonly int $limit) {}

    public function write($string): int
    {
        $room = $this->limit - $this->written;
        if (strlen($string) <= $room) {
            $this->written += strlen($string);

            return $this->stream->write($string);
        }

        $this->overflowed = true;
        if ($room > 0) {
            $this->written += $room;
            $this->stream->write(substr($string, 0, $room));
        }

        // Fewer bytes than offered: curl treats it as a write error and stops the transfer.
        return max($room, 0);
    }

    public function overflowed(): bool
    {
        return $this->overflowed;
    }

    /**
     * Everything stored so far, from the start.
     */
    public function contents(): string
    {
        $this->stream->rewind();

        return $this->stream->getContents();
    }
}
