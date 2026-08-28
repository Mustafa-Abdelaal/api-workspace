<?php

namespace Tests\Feature\Proxy;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpClientRequest;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class ProxyControllerTest extends TestCase
{
    use RefreshDatabase;

    // -------------------------------------------------------------------------
    // POST /api/proxy/dispatch
    // -------------------------------------------------------------------------

    public function test_dispatch_proxies_a_public_url_and_returns_the_target_response(): void
    {
        $user = User::factory()->create();

        Http::fake([
            'https://api.example.com/*' => Http::response(
                ['ok' => true],
                200,
                ['X-Custom' => 'yes'],
            ),
        ]);

        $response = $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'https://api.example.com/widgets',
            'headers' => ['Accept' => 'application/json'],
            'body' => null,
        ]);

        $response->assertStatus(200)
            ->assertJsonStructure(['status', 'statusText', 'headers', 'body', 'durationMs'])
            ->assertJsonPath('status', 200);

        $this->assertStringContainsString('"ok":true', $response->json('body'));
        $this->assertIsInt($response->json('durationMs'));

        Http::assertSent(function (HttpClientRequest $request) {
            return $request->url() === 'https://api.example.com/widgets'
                && $request->method() === 'GET';
        });
    }

    public function test_dispatch_forwards_method_headers_and_body_to_the_target(): void
    {
        $user = User::factory()->create();

        Http::fake(['https://api.example.com/*' => Http::response(['created' => true], 201)]);

        $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'POST',
            'url' => 'https://api.example.com/widgets',
            'headers' => ['Content-Type' => 'application/json', 'X-Trace' => 'abc123'],
            'body' => '{"name":"gadget"}',
        ])->assertStatus(200)->assertJsonPath('status', 201);

        Http::assertSent(function (HttpClientRequest $request) {
            return $request->method() === 'POST'
                && $request->hasHeader('X-Trace', 'abc123')
                && $request->body() === '{"name":"gadget"}';
        });
    }

    public function test_dispatch_requires_authentication(): void
    {
        $this->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'https://api.example.com/widgets',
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
            'url' => 'https://api.example.com/widgets',
            'headers' => [],
            'body' => null,
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['method']);
    }

    public function test_dispatch_truncates_oversized_response(): void
    {
        $user = User::factory()->create();

        Http::fake([
            'https://api.example.com/*' => Http::response(str_repeat('a', 11 * 1024 * 1024), 200),
        ]);

        $response = $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'https://api.example.com/huge',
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
            'https://api.example.com/*' => Http::response('{}', 200, [
                'Set-Cookie' => [
                    'session=abc; Expires=Wed, 21 Oct 2026 07:28:00 GMT',
                    'theme=dark; Path=/',
                ],
            ]),
        ]);

        $response = $this->actingAs($user)->postJson('/api/proxy/dispatch', [
            'method' => 'GET',
            'url' => 'https://api.example.com/login',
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
