<?php

namespace App\Enums;

/** Why a Login with iSupply session was ended; the value is the 401 body's `reason`. */
enum IamSessionEnd: string
{
    /** IAM refused the refresh. */
    case Refused = 'iam_session_ended';

    /** IAM refused a refresh token that had already outlived its own lifetime. */
    case Expired = 'iam_session_expired';

    /** IAM gave no usable answer until the grace ran out. */
    case Unavailable = 'iam_unavailable';

    public function message(): string
    {
        return match ($this) {
            self::Refused => 'Signed out: iSupply access ended',
            self::Expired => 'Signed out: iSupply session expired',
            self::Unavailable => 'Signed out: iSupply unreachable',
        };
    }
}
