<?php

namespace Tests\Unit\Services;

use App\Services\SharedCopyRedactor;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

// SharedCopyRedactor ports the frontend's shared-copy masking rules for the HIST-MASK B backfill.
// The cases live in tests/Fixtures/shared-copy-redaction.json, which the frontend's
// sharedCopyRedaction.parity.test.ts runs too, so the two copies can't drift.
class SharedCopyRedactorTest extends TestCase
{
    /** @return array<string, mixed> */
    private static function fixture(): array
    {
        return json_decode((string) file_get_contents(__DIR__.'/../../Fixtures/shared-copy-redaction.json'), true, 512, JSON_THROW_ON_ERROR);
    }

    /** @return iterable<string, array{array<string, mixed>}> */
    private static function cases(string $function, string $label = 'name'): iterable
    {
        foreach (self::fixture()[$function] as $case) {
            yield (string) $case[$label] => [$case];
        }
    }

    /** @return iterable<string, array{array<string, mixed>}> */
    public static function secretLikeCases(): iterable
    {
        return self::cases('looksSecretLike', 'input');
    }

    /** @return iterable<string, array{array<string, mixed>}> */
    public static function responseBodyCases(): iterable
    {
        return self::cases('redactSharedResponseBody');
    }

    /** @return iterable<string, array{array<string, mixed>}> */
    public static function requestBodyCases(): iterable
    {
        return self::cases('redactSharedRequestBody');
    }

    /** @return iterable<string, array{array<string, mixed>}> */
    public static function responseHeaderCases(): iterable
    {
        return self::cases('redactSharedResponseHeaders');
    }

    /** @return iterable<string, array{array<string, mixed>}> */
    public static function authKeyCases(): iterable
    {
        return self::cases('authInjectionKeys');
    }

    /** @return iterable<string, array{array<string, mixed>}> */
    public static function requestCases(): iterable
    {
        return self::cases('redactSharedRequest');
    }

    /** @return iterable<string, array{array<string, mixed>}> */
    public static function runCases(): iterable
    {
        return self::cases('redactRunForHistory');
    }

    /** @param  array<string, mixed>  $case */
    #[DataProvider('secretLikeCases')]
    public function test_looks_secret_like(array $case): void
    {
        $this->assertSame($case['expected'], SharedCopyRedactor::looksSecretLike($case['input']));
    }

    /** @param  array<string, mixed>  $case */
    #[DataProvider('responseBodyCases')]
    public function test_redact_shared_response_body(array $case): void
    {
        $this->assertSame($case['expected'], SharedCopyRedactor::redactSharedResponseBody($case['body'], $case['sentValues']));
    }

    /** @param  array<string, mixed>  $case */
    #[DataProvider('requestBodyCases')]
    public function test_redact_shared_request_body(array $case): void
    {
        $this->assertSame($case['expected'], SharedCopyRedactor::redactSharedRequestBody($case['body'], $case['secretValues']));
    }

    /** @param  array<string, mixed>  $case */
    #[DataProvider('responseHeaderCases')]
    public function test_redact_shared_response_headers(array $case): void
    {
        $this->assertSame($case['expected'], SharedCopyRedactor::redactSharedResponseHeaders($case['headers'], $case['credentialHeaders']));
    }

    /** @param  array<string, mixed>  $case */
    #[DataProvider('authKeyCases')]
    public function test_auth_injection_keys(array $case): void
    {
        $this->assertSame(
            $case['expected'],
            SharedCopyRedactor::authInjectionKeys($case['authType'], $case['authConfig'], $case['projectDefaultAuthType'], $case['projectDefaultAuthConfig']),
        );
    }

    /** @param  array<string, mixed>  $case */
    #[DataProvider('requestCases')]
    public function test_redact_shared_request(array $case): void
    {
        $this->assertSame(
            $case['expected'],
            SharedCopyRedactor::redactSharedRequest($case['request']['url'], $case['request']['headers'], $case['credentialKeys']),
        );
    }

    /** @param  array<string, mixed>  $case */
    #[DataProvider('runCases')]
    public function test_redact_run_for_history(array $case): void
    {
        $this->assertSame(
            $case['expected'],
            SharedCopyRedactor::redactRunForHistory($case['steps'], $case['threadVariables'], $case['secretKeys'], $case['sentValues']),
        );
    }

    /** @return iterable<string, array{array<string, mixed>}> */
    public static function exampleCases(): iterable
    {
        return self::cases('maskedExamplePayload');
    }

    /** @param  array<string, mixed>  $case */
    #[DataProvider('exampleCases')]
    public function test_masked_example_payload(array $case): void
    {
        $masked = SharedCopyRedactor::maskedExamplePayload($case['example']);

        $this->assertSame($case['expected'], $masked);
        // Idempotent: the one-off clean-up may meet a row it already masked.
        $this->assertSame($masked, SharedCopyRedactor::maskedExamplePayload($masked));
    }

    // Not in the fixture: JavaScript rounds an integer this long as soon as it reads the body.
    public function test_putting_a_reference_back_leaves_the_rest_of_the_body_byte_for_byte(): void
    {
        $body = '{"password": "{{pw}}", "client_secret": "s3cr3t-x", "id": 12345678901234567890}';
        $example = array_fill_keys(['request_url', 'request_headers', 'request_query_params', 'response_headers', 'response_body', 'response_body_text'], null);

        $masked = SharedCopyRedactor::maskedExamplePayload([...$example, 'request_body' => $body]);

        $this->assertSame(str_replace('s3cr3t-x', '[redacted]', $body), $masked['request_body']);
    }

    // Not in the fixture: a body several MB long must not hit a regex backtracking limit and come
    // back unmasked (the frontend's equivalent guards V8's recursion, not PCRE's).
    public function test_a_multi_megabyte_body_is_still_masked(): void
    {
        $body = '{"access_token":"tok-ABCDEFGH","blob":"'.str_repeat('a', 5_000_000).'"}';

        $masked = SharedCopyRedactor::redactSharedResponseBody($body, []);

        $this->assertStringStartsWith('{"access_token":"[redacted]","blob":"aaa', $masked);
        $this->assertSame(strlen($body) - strlen('tok-ABCDEFGH') + strlen('[redacted]'), strlen($masked));
    }

    // A long literal made of escapes exhausted PCRE's JIT stack with plain `*` repeats, and the token
    // came back in clear; the possessive repeats keep it masked.
    public function test_a_long_literal_full_of_escapes_is_still_masked(): void
    {
        $body = '{"access_token":"tok_abcdefgh","payload":"'.str_repeat('\\"', 70_000).'","password":"hunter22"}';

        $this->assertStringNotContainsString('tok_abcdefgh', SharedCopyRedactor::redactSharedResponseBody($body, []));
        $this->assertStringNotContainsString('hunter22', (string) SharedCopyRedactor::redactSharedRequestBody($body, []));
    }

    // Past a million escapes in one string, PCRE's default step limit (1,000,000) stopped the scan and
    // the migration with it; the redactor raises the limit for its own calls.
    public function test_a_string_with_over_a_million_escapes_is_still_masked(): void
    {
        $body = '{"access_token":"tok_abcdefgh","payload":"'.str_repeat('ab\\"', 1_100_000).'","password":"hunter22"}';

        $this->assertStringNotContainsString('tok_abcdefgh', SharedCopyRedactor::redactSharedResponseBody($body, []));
        $this->assertStringNotContainsString('hunter22', (string) SharedCopyRedactor::redactSharedRequestBody($body, []));
    }
}
