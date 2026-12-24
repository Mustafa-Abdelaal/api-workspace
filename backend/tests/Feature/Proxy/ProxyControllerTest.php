<?php

namespace Tests\Feature\Proxy;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpClientRequest;
use Illuminate\Support\Facades\Http;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

class ProxyControllerTest extends TestCase
{
    use RefreshDatabase;

    // Faked targets use a public IP literal, not a hostname: the guard resolves every name
    // for real and fails closed on one that doesn't resolve, so a made-up hostname would
    // never reach the fake (and a real one would make the suite depend on live DNS).

    // -------------------------------------------------------------------------
    // POST /api/proxy/dispatch
    // -------------------------------------------------------------------------

    public function test_dispatch_proxies_a_public_url_and_returns_the_target_response(): void
    {
        $user = User::factory()->create();

        Http::fake([
            'https://93.184.215.14/*' => Http::response(
                ['ok' => true],
                200,
                ['X-Custom' => 'yes'],
            ),
        ]);

        $response = $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'https://93.184.215.14/widgets',
            'headers' => ['Accept' => 'application/json'],
            'body' => null,
        ]);

        $response->assertStatus(200)
            ->assertJsonStructure(['status', 'statusText', 'headers', 'body', 'durationMs'])
            ->assertJsonPath('status', 200);

        $this->assertStringContainsString('"ok":true', $response->json('body'));
        $this->assertIsInt($response->json('durationMs'));
        // A faked client reports no cURL timings, so the optional field is simply absent.
        $response->assertJsonMissingPath('timings');

        Http::assertSent(function (HttpClientRequest $request) {
            return $request->url() === 'https://93.184.215.14/widgets'
                && $request->method() === 'GET';
        });
    }

    public function test_dispatch_forwards_method_headers_and_body_to_the_target(): void
    {
        $user = User::factory()->create();

        Http::fake(['https://93.184.215.14/*' => Http::response(['created' => true], 201)]);

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'POST',
            'url' => 'https://93.184.215.14/widgets',
            'headers' => ['Content-Type' => 'application/json', 'X-Trace' => 'abc123'],
            'body' => '{"name":"gadget"}',
        ])->assertStatus(200)->assertJsonPath('status', 201);

        Http::assertSent(function (HttpClientRequest $request) {
            return $request->method() === 'POST'
                && $request->hasHeader('X-Trace', 'abc123')
                && $request->body() === '{"name":"gadget"}';
        });
    }

    public function test_dispatch_forwards_a_body_on_get_and_delete(): void
    {
        $user = User::factory()->create();

        // A fresh response per send: a fake response's stream is read once.
        Http::fake(['https://93.184.215.14/*' => fn () => Http::response(['ok' => true], 200)]);

        foreach (['GET', 'DELETE'] as $method) {
            $this->actingAs($user)->postJson('/api/proxy/dispatch', [
                'method' => $method,
                'url' => 'https://93.184.215.14/search',
                'headers' => ['Content-Type' => 'application/json'],
                'body' => '{"q":"a"}',
            ])->assertStatus(200)->assertJsonPath('status', 200);

            Http::assertSent(function (HttpClientRequest $request) use ($method) {
                return $request->method() === $method && $request->body() === '{"q":"a"}';
            });
        }
    }

    public function test_dispatch_requires_authentication(): void
    {
        $this->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'https://93.184.215.14/widgets',
            'headers' => [],
            'body' => null,
        ])->assertStatus(401);
    }

    public function test_dispatch_rejects_request_to_loopback_address(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'http://127.0.0.1/admin',
            'headers' => [],
            'body' => null,
        ])->assertStatus(403);
    }

    public function test_dispatch_rejects_request_to_cloud_metadata_endpoint(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'http://169.254.169.254/latest/meta-data/',
            'headers' => [],
            'body' => null,
        ])->assertStatus(403);
    }

    public function test_dispatch_rejects_request_to_private_range_address(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'http://10.0.0.5/internal',
            'headers' => [],
            'body' => null,
        ])->assertStatus(403);
    }

    // Neither is in PHP's or Symfony's private lists: 192.0.0.0/24 (IETF protocol assignments, Oracle
    // Cloud's classic metadata at .192) and Azure's host-services address.
    #[TestWith(['192.0.0.0'])]
    #[TestWith(['192.0.0.192'])]
    #[TestWith(['192.0.0.255'])]
    #[TestWith(['168.63.129.16'])]
    #[TestWith(['[::ffff:168.63.129.16]'])]
    public function test_dispatch_rejects_cloud_provider_internal_addresses(string $host): void
    {
        Http::fake(['*' => Http::response('ok', 200)]);
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => "http://{$host}/metadata",
            'headers' => [],
            'body' => null,
        ])->assertStatus(403);
        Http::assertNothingSent();
    }

    #[TestWith(['192.0.1.1'])]
    #[TestWith(['168.63.129.17'])]
    public function test_dispatch_allows_public_addresses_next_to_the_blocked_ones(string $host): void
    {
        Http::fake(['*' => Http::response('ok', 200)]);
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => "http://{$host}/status",
            'headers' => [],
            'body' => null,
        ])->assertStatus(200)->assertJsonPath('status', 200);
    }

    // parse_url() keeps the brackets on an IPv6 host ('[::1]'), which used to fail the IP check, fail
    // DNS, and skip the guard entirely — Guzzle then connected to the literal address directly.
    public function test_dispatch_rejects_bracketed_ipv6_loopback_literal(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'http://[::1]:8000/api/health',
            'headers' => [],
            'body' => null,
        ])->assertStatus(403);
    }

    // Reached the backend's own loopback (200) before the bracket fix.
    public function test_dispatch_rejects_ipv4_mapped_ipv6_loopback_literal(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'http://[::ffff:127.0.0.1]:8000/api/health',
            'headers' => [],
            'body' => null,
        ])->assertStatus(403);
    }

    // Cloud metadata endpoint via an IPv4-mapped IPv6 literal.
    public function test_dispatch_rejects_ipv4_mapped_ipv6_cloud_metadata_literal(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'http://[::ffff:169.254.169.254]/latest/meta-data/',
            'headers' => [],
            'body' => null,
        ])->assertStatus(403);
    }

    // NAT64 (64:ff9b::/96) embeds an IPv4 address — 169.254.169.254 here. filter_var() treats the
    // IPv6 form as public, but a NAT64 gateway would route it to the private IPv4 target.
    public function test_dispatch_rejects_nat64_address_embedding_a_private_ipv4(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'http://[64:ff9b::a9fe:a9fe]/latest/meta-data/',
            'headers' => [],
            'body' => null,
        ])->assertStatus(403);
    }

    // 6to4 (2002::/16) embeds an IPv4 address in bits 16-48 — 127.0.0.1 here.
    public function test_dispatch_rejects_6to4_address_embedding_a_private_ipv4(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'http://[2002:7f00:1::]/admin',
            'headers' => [],
            'body' => null,
        ])->assertStatus(403);
    }

    // Teredo (2001::/32) tunnels to an obfuscated IPv4 endpoint; blocked as a whole prefix.
    public function test_dispatch_rejects_teredo_address(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'http://[2001:0:4136:e378:8000:63bf:3fff:fdd2]/',
            'headers' => [],
            'body' => null,
        ])->assertStatus(403);
    }

    public function test_dispatch_allows_a_public_ipv6_literal(): void
    {
        Http::fake(['*' => Http::response('{"ok":true}', 200)]);
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'http://[2606:4700:4700::1111]/status',
            'headers' => [],
            'body' => null,
        ])->assertStatus(200)->assertJsonPath('status', 200);
    }

    // Not a valid IP to filter_var and not in DNS — this used to skip the guard, then the client's
    // own resolver (inet_aton) connected to 127.0.0.1.
    public function test_dispatch_rejects_decimal_ipv4_shorthand_for_loopback(): void
    {
        Http::fake();
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'http://2130706433:8000/api/health',
            'headers' => [],
            'body' => null,
        ])->assertStatus(403);
        Http::assertNothingSent();
    }

    // `127.1` is inet_aton shorthand for 127.0.0.1.
    public function test_dispatch_rejects_short_form_ipv4_for_loopback(): void
    {
        Http::fake();
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'http://127.1:8000/api/health',
            'headers' => [],
            'body' => null,
        ])->assertStatus(403);
        Http::assertNothingSent();
    }

    // Octal form of 127.0.0.1.
    public function test_dispatch_rejects_octal_ipv4_for_loopback(): void
    {
        Http::fake();
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'http://017700000001:8000/api/health',
            'headers' => [],
            'body' => null,
        ])->assertStatus(403);
        Http::assertNothingSent();
    }

    // Resolved through the system resolver (/etc/hosts), the same one the client would use.
    public function test_dispatch_rejects_hostname_resolving_to_loopback(): void
    {
        Http::fake();
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'http://localhost:8000/api/health',
            'headers' => [],
            'body' => null,
        ])->assertStatus(403);
        Http::assertNothingSent();
    }

    // A name nothing resolves is never handed to a client that might resolve it differently
    // (e.g. hex shorthand `0x7f000001`, which curl accepts as 127.0.0.1): it fails closed as a
    // network failure without sending anything.
    public function test_dispatch_fails_closed_on_an_unresolvable_host_without_sending(): void
    {
        Http::fake();
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'http://0x7f000001:8000/api/health',
            'headers' => [],
            'body' => null,
        ])->assertStatus(200)
            ->assertJsonPath('status', 0)
            ->assertJsonPath('statusText', 'Could not resolve host: 0x7f000001');
        Http::assertNothingSent();
    }

    // Guzzle used to follow redirects itself without re-running the guard — a public URL
    // answering 302 → http://127.0.0.1/… reached loopback.
    public function test_dispatch_rejects_a_redirect_to_a_private_address(): void
    {
        Http::fake([
            'https://93.184.215.14/*' => Http::response('', 302, ['Location' => 'http://127.0.0.1:8000/api/health']),
        ]);
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'https://93.184.215.14/redirect',
            'headers' => [],
            'body' => null,
        ])->assertStatus(403);
        Http::assertSentCount(1);
    }

    public function test_dispatch_follows_a_redirect_to_a_public_address_and_returns_the_final_response(): void
    {
        Http::fake([
            'https://93.184.215.14/start' => Http::response('', 302, ['Location' => '/final']),
            'https://93.184.215.14/final' => Http::response('{"arrived":true}', 200),
        ]);
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'https://93.184.215.14/start',
            'headers' => [],
            'body' => null,
        ])->assertStatus(200)
            ->assertJsonPath('status', 200)
            ->assertJsonPath('body', '{"arrived":true}');
        Http::assertSentCount(2);
    }

    // Matches the Guzzle behavior it replaces: 303 turns a POST into a body-less GET, and
    // credentials are not carried to a different origin.
    public function test_dispatch_redirect_downgrades_post_on_303_and_drops_credentials_cross_origin(): void
    {
        Http::fake([
            'https://93.184.215.14/*' => Http::response('', 303, ['Location' => 'https://1.1.1.1/landing']),
            'https://1.1.1.1/*' => Http::response('ok', 200),
        ]);
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'POST',
            'url' => 'https://93.184.215.14/submit',
            'headers' => ['Authorization' => 'Bearer secret', 'Content-Type' => 'application/json'],
            'body' => '{"a":1}',
        ])->assertStatus(200)->assertJsonPath('status', 200);

        Http::assertSent(fn (HttpClientRequest $request) => $request->url() === 'https://1.1.1.1/landing'
            && $request->method() === 'GET'
            && $request->body() === ''
            && ! $request->hasHeader('Authorization'));
    }

    private const CREDENTIAL_HEADERS = [
        'Authorization' => 'Bearer secret',
        'Proxy-Authorization' => 'Basic secret',
        'Cookie' => 'sid=secret',
        'X-API-Key' => 'secret',
        'Api-Key' => 'secret',
        'apikey' => 'secret',
        'X-Auth-Token' => 'secret',
        'PRIVATE-TOKEN' => 'secret',
        'X-Client-Secret' => 'secret',
        'X-Session-Id' => 'secret',
        'X-JWT-Assertion' => 'secret',
    ];

    public function test_dispatch_drops_every_credential_header_on_a_redirect_to_another_origin(): void
    {
        Http::fake([
            'https://93.184.215.14/*' => Http::response('', 307, ['Location' => 'https://1.1.1.1/landing']),
            'https://1.1.1.1/landing' => Http::response('', 302, ['Location' => '/final']),
            'https://1.1.1.1/final' => Http::response('ok', 200),
        ]);
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'POST',
            'url' => 'https://93.184.215.14/submit',
            'headers' => self::CREDENTIAL_HEADERS + ['Content-Type' => 'application/json', 'Accept-Language' => 'en', 'X-Request-Id' => 'r-1', 'Idempotency-Key' => 'i-1'],
            'body' => '{"a":1}',
        ])->assertStatus(200)->assertJsonPath('status', 200);

        $sent = Http::recorded()->map(fn (array $pair) => $pair[0]);
        $this->assertCount(3, $sent);
        foreach (self::CREDENTIAL_HEADERS as $name => $value) {
            $this->assertTrue($sent[0]->hasHeader($name, $value), "{$name} must reach the host the user addressed");
            $this->assertFalse($sent[1]->hasHeader($name), "{$name} must not reach another origin");
            $this->assertFalse($sent[2]->hasHeader($name), "{$name} must stay dropped on later hops");
        }
        $this->assertTrue($sent[1]->hasHeader('Content-Type', 'application/json'));
        $this->assertTrue($sent[1]->hasHeader('Accept-Language', 'en'));
        $this->assertTrue($sent[1]->hasHeader('X-Request-Id', 'r-1'));
        $this->assertTrue($sent[1]->hasHeader('Idempotency-Key', 'i-1'));
    }

    // An API key's header name is the user's choice, so a name that says nothing is only known from the client.
    public function test_dispatch_drops_the_headers_the_client_names_as_credentials_on_a_redirect_to_another_origin(): void
    {
        Http::fake([
            'https://93.184.215.14/*' => Http::response('', 307, ['Location' => 'https://1.1.1.1/landing']),
            'https://1.1.1.1/*' => Http::response('ok', 200),
        ]);
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'POST',
            'url' => 'https://93.184.215.14/submit',
            'headers' => ['X-Access-Code' => 'secret', 'X-Pat' => 'secret', 'X-Request-Id' => 'r-1'],
            'credential_headers' => ['x-access-code', 'X-Pat'],
            'body' => '{"a":1}',
        ])->assertStatus(200)->assertJsonPath('status', 200);

        $sent = Http::recorded()->map(fn (array $pair) => $pair[0]);
        $this->assertCount(2, $sent);
        $this->assertTrue($sent[0]->hasHeader('X-Access-Code', 'secret'));
        $this->assertTrue($sent[0]->hasHeader('X-Pat', 'secret'));
        $this->assertFalse($sent[1]->hasHeader('X-Access-Code'));
        $this->assertFalse($sent[1]->hasHeader('X-Pat'));
        $this->assertTrue($sent[1]->hasHeader('X-Request-Id', 'r-1'));
        $this->assertFalse($sent[0]->hasHeader('credential_headers'));
    }

    public function test_dispatch_rejects_credential_headers_that_are_not_a_list_of_names(): void
    {
        Http::fake(['*' => Http::response('ok', 200)]);
        $user = User::factory()->create();
        $request = ['method' => 'GET', 'url' => 'https://93.184.215.14/', 'headers' => [], 'body' => null];

        $this->actingAs($user)->postJson('/api/proxy/dispatch', $request + ['credential_headers' => 'X-Pat'])
            ->assertStatus(422)->assertJsonValidationErrors(['credential_headers']);
        $this->actingAs($user)->postJson('/api/proxy/dispatch', $request + ['credential_headers' => [['X-Pat']]])
            ->assertStatus(422)->assertJsonValidationErrors(['credential_headers.0']);
        Http::assertNothingSent();
    }

    public function test_dispatch_keeps_credential_headers_on_a_redirect_within_the_same_origin(): void
    {
        Http::fake([
            'https://93.184.215.14/start' => Http::response('', 302, ['Location' => '/final']),
            'https://93.184.215.14/final' => Http::response('ok', 200),
        ]);
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'https://93.184.215.14/start',
            'headers' => self::CREDENTIAL_HEADERS,
            'body' => null,
        ])->assertStatus(200);

        $final = Http::recorded()->last()[0];
        $this->assertSame('https://93.184.215.14/final', $final->url());
        foreach (self::CREDENTIAL_HEADERS as $name => $value) {
            $this->assertTrue($final->hasHeader($name, $value), "{$name} must survive a same-origin redirect");
        }
    }

    public function test_dispatch_rejects_a_redirect_to_a_non_http_scheme(): void
    {
        Http::fake([
            'https://93.184.215.14/*' => Http::response('', 302, ['Location' => 'file:///etc/passwd']),
        ]);
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'https://93.184.215.14/redirect',
            'headers' => [],
            'body' => null,
        ])->assertStatus(403);
    }

    // Hosts are limited to plain DNS-style names or bracketed IPv6, so nothing between the
    // guard and curl (e.g. Laravel's URL templating, which strips `{…}`) can change the host.
    public function test_dispatch_rejects_a_redirect_to_a_host_with_disallowed_characters(): void
    {
        Http::fake([
            'https://93.184.215.14/*' => Http::response('', 307, ['Location' => 'http://{a}example.com/next']),
        ]);
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'https://93.184.215.14/redirect',
            'headers' => [],
            'body' => null,
        ])->assertStatus(403);
        Http::assertSentCount(1);
    }

    // An oversized error response keeps its real status instead of becoming a 500.
    public function test_dispatch_truncates_an_oversized_error_response_and_keeps_its_status(): void
    {
        Http::fake([
            'https://93.184.215.14/*' => Http::response(str_repeat('e', 11 * 1024 * 1024), 500),
        ]);
        $user = User::factory()->create();

        $response = $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'https://93.184.215.14/boom',
            'headers' => [],
            'body' => null,
        ]);

        $response->assertStatus(200)->assertJsonPath('status', 500);
        $this->assertStringContainsString('truncated', $response->json('body'));
    }

    public function test_dispatch_returns_a_binary_body_as_base64_that_round_trips_byte_exact(): void
    {
        $bytes = "\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\xff\xfe\x00";
        Http::fake([
            'https://93.184.215.14/*' => Http::response($bytes, 200, ['Content-Type' => 'image/png']),
        ]);
        $user = User::factory()->create();

        $response = $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'https://93.184.215.14/logo.png',
            'headers' => [],
            'body' => null,
        ]);

        $response->assertStatus(200)->assertJsonPath('status', 200);
        $this->assertSame($bytes, base64_decode((string) $response->json('bodyBase64'), true));
        $this->assertStringContainsString('Binary response, ', $response->json('body'));
        $this->assertStringContainsString((string) strlen($bytes), $response->json('body'));
    }

    public function test_dispatch_keeps_a_text_body_as_text_without_base64(): void
    {
        Http::fake([
            'https://93.184.215.14/*' => Http::response('<svg>é</svg>', 200, ['Content-Type' => 'image/svg+xml']),
            'https://93.184.215.15/*' => Http::response('plain words', 200, ['Content-Type' => 'application/vnd.custom']),
        ]);
        $user = User::factory()->create();

        $svg = $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET', 'url' => 'https://93.184.215.14/a.svg', 'headers' => [], 'body' => null,
        ]);
        $svg->assertStatus(200)->assertJsonPath('body', '<svg>é</svg>')->assertJsonMissingPath('bodyBase64');

        $custom = $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET', 'url' => 'https://93.184.215.15/a', 'headers' => [], 'body' => null,
        ]);
        $custom->assertStatus(200)->assertJsonPath('body', 'plain words')->assertJsonMissingPath('bodyBase64');
    }

    public function test_dispatch_sends_no_base64_for_a_truncated_binary_body(): void
    {
        Http::fake([
            'https://93.184.215.14/*' => Http::response(str_repeat("\xff", 11 * 1024 * 1024), 200, ['Content-Type' => 'application/octet-stream']),
        ]);
        $user = User::factory()->create();

        $response = $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET', 'url' => 'https://93.184.215.14/big', 'headers' => [], 'body' => null,
        ]);

        $response->assertStatus(200)->assertJsonPath('status', 200)->assertJsonMissingPath('bodyBase64');
        $this->assertStringContainsString('was not kept', $response->json('body'));
    }

    public function test_dispatch_rejects_non_http_scheme(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'file:///etc/passwd',
            'headers' => [],
            'body' => null,
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['url']);
    }

    public function test_dispatch_rejects_missing_fields(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['method', 'url']);
    }

    public function test_dispatch_rejects_invalid_method(): void
    {
        $user = User::factory()->create();

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'TRACE',
            'url' => 'https://93.184.215.14/widgets',
            'headers' => [],
            'body' => null,
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['method']);
    }

    public function test_dispatch_truncates_oversized_response(): void
    {
        $user = User::factory()->create();

        Http::fake([
            'https://93.184.215.14/*' => Http::response(str_repeat('a', 11 * 1024 * 1024), 200),
        ]);

        $response = $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'https://93.184.215.14/huge',
            'headers' => [],
            'body' => null,
        ]);

        // The target really did return 200 — that fact must survive truncation instead
        // of being reported as a fabricated network error (status 0), which would hide
        // that the request actually succeeded.
        $response->assertStatus(200)
            ->assertJsonPath('status', 200);

        $this->assertStringContainsString('truncated', $response->json('body'));
        $this->assertStringContainsString('10MB', $response->json('body'));
    }

    public function test_dispatch_preserves_multiple_set_cookie_headers_without_joining_them(): void
    {
        $user = User::factory()->create();

        Http::fake([
            'https://93.184.215.14/*' => Http::response('{}', 200, [
                'Set-Cookie' => [
                    'session=abc; Expires=Wed, 21 Oct 2026 07:28:00 GMT',
                    'theme=dark; Path=/',
                ],
            ]),
        ]);

        $response = $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'https://93.184.215.14/login',
            'headers' => [],
            'body' => null,
        ]);

        $setCookie = $response->json('headers.Set-Cookie');

        $this->assertStringContainsString('session=abc; Expires=Wed, 21 Oct 2026 07:28:00 GMT', $setCookie);
        $this->assertStringContainsString('theme=dark; Path=/', $setCookie);
        // Comma-joining would merge the Expires date's own comma with the second
        // cookie, making the two indistinguishable from one malformed value.
        $this->assertStringNotContainsString('GMT, theme=dark', $setCookie);
    }
}
