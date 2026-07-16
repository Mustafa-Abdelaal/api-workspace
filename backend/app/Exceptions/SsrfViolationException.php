<?php

namespace App\Exceptions;

use RuntimeException;

class SsrfViolationException extends RuntimeException
{
    public function __construct(string $host)
    {
        parent::__construct("Refusing to proxy request to '{$host}': target resolves to a private or reserved IP address.");
    }
}
