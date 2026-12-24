<?php

namespace Tests\Feature\Proxy;

use App\DataTransferObjects\ProxyRequestDTO;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request as HttpClientRequest;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Http;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * POST /api/proxy/dispatch as multipart/form-data: the form-data body of a request, with real files.
 * Faked targets use a public IP literal (see ProxyControllerTest).
 */
class ProxyUploadTest extends TestCase
{
    use RefreshDatabase;

    private function upload(User $user, array $data): TestResponse
    {
        return $this->actingAs($user)->post('/api/proxy/dispatch', $data, ['Accept' => 'application/json']);
    }

    public function test_dispatch_sends_text_and_file_parts_as_one_multipart_body(): void
    {
        $user = User::factory()->create();
        Http::fake(['https://93.184.215.14/*' => Http::response(['stored' => true], 201)]);

        $this->upload($user, [
            'method' => 'POST',
            'url' => 'https://93.184.215.14/avatars',
            'headers' => json_encode(['X-Trace' => 'abc123']),
            'parts' => [
                ['name' => 'title', 'value' => 'Holiday'],
                ['name' => 'avatar', 'file' => UploadedFile::fake()->createWithContent('face.txt', 'hello file')],
            ],
        ])->assertStatus(200)->assertJsonPath('status', 201);

        Http::assertSent(function (HttpClientRequest $request) {
            $body = $request->body();

            return $request->method() === 'POST'
                && $request->hasHeader('X-Trace', 'abc123')
                && str_starts_with($request->header('Content-Type')[0], 'multipart/form-data; boundary=')
                && str_contains($body, 'name="title"')
                && str_contains($body, 'Holiday')
                && str_contains($body, 'name="avatar"; filename="face.txt"')
                && str_contains($body, 'hello file');
        });
    }

    public function test_dispatch_replaces_a_multipart_content_type_header_that_has_no_boundary(): void
    {
        $user = User::factory()->create();
        Http::fake(['https://93.184.215.14/*' => Http::response('ok', 200)]);

        $this->upload($user, [
            'method' => 'POST',
            'url' => 'https://93.184.215.14/avatars',
            'headers' => json_encode(['Content-Type' => 'multipart/form-data', 'content-length' => '3']),
            'parts' => [['name' => 'note', 'value' => 'x']],
        ])->assertStatus(200);

        Http::assertSent(fn (HttpClientRequest $request) => count($request->header('Content-Type')) === 1
            && str_contains($request->header('Content-Type')[0], 'boundary='));
    }

    public function test_dispatch_sends_an_empty_text_part_as_an_empty_string(): void
    {
        $user = User::factory()->create();
        Http::fake(['https://93.184.215.14/*' => Http::response('ok', 200)]);

        $this->upload($user, [
            'method' => 'POST',
            'url' => 'https://93.184.215.14/avatars',
            'parts' => [['name' => 'blank', 'value' => '']],
        ])->assertStatus(200);

        Http::assertSent(fn (HttpClientRequest $request) => str_contains($request->body(), 'name="blank"'));
    }

    public function test_dispatch_drops_the_headers_an_upload_names_as_credentials_on_a_redirect_to_another_origin(): void
    {
        Http::fake([
            'https://93.184.215.14/*' => Http::response('', 307, ['Location' => 'https://1.1.1.1/landing']),
            'https://1.1.1.1/*' => Http::response('ok', 200),
        ]);

        $this->upload(User::factory()->create(), [
            'method' => 'POST',
            'url' => 'https://93.184.215.14/upload',
            'headers' => json_encode(['X-Pat' => 'secret', 'X-Request-Id' => 'r-1']),
            'credential_headers' => ['X-Pat'],
            'parts' => [['name' => 'title', 'value' => 'Holiday']],
        ])->assertStatus(200)->assertJsonPath('status', 200);

        $sent = Http::recorded()->map(fn (array $pair) => $pair[0]);
        $this->assertTrue($sent[0]->hasHeader('X-Pat', 'secret'));
        $this->assertFalse($sent[1]->hasHeader('X-Pat'));
        $this->assertTrue($sent[1]->hasHeader('X-Request-Id', 'r-1'));
    }

    public function test_dispatch_keeps_the_multipart_body_on_a_307_redirect_and_drops_it_on_a_303(): void
    {
        $user = User::factory()->create();
        Http::fake([
            'https://93.184.215.14/keep' => Http::response('', 307, ['Location' => '/kept']),
            'https://93.184.215.14/kept' => Http::response('ok', 200),
            'https://93.184.215.14/drop' => Http::response('', 303, ['Location' => '/dropped']),
            'https://93.184.215.14/dropped' => Http::response('ok', 200),
        ]);

        foreach (['keep', 'drop'] as $path) {
            $this->upload($user, [
                'method' => 'POST',
                'url' => "https://93.184.215.14/{$path}",
                'parts' => [['name' => 'avatar', 'file' => UploadedFile::fake()->createWithContent('a.txt', 'data')]],
            ])->assertStatus(200);
        }

        Http::assertSent(fn (HttpClientRequest $request) => str_ends_with($request->url(), '/kept')
            && $request->method() === 'POST'
            && str_contains($request->body(), 'filename="a.txt"'));
        Http::assertSent(fn (HttpClientRequest $request) => str_ends_with($request->url(), '/dropped')
            && $request->method() === 'GET'
            && $request->body() === '');
    }

    public function test_dispatch_still_checks_the_target_of_an_upload_against_private_addresses(): void
    {
        $user = User::factory()->create();
        Http::fake();

        $this->upload($user, [
            'method' => 'POST',
            'url' => 'http://127.0.0.1:8000/api/health',
            'parts' => [['name' => 'avatar', 'file' => UploadedFile::fake()->createWithContent('a.txt', 'data')]],
        ])->assertStatus(403);

        Http::assertNothingSent();
    }

    public function test_dispatch_rejects_a_redirect_of_an_upload_to_a_private_address(): void
    {
        $user = User::factory()->create();
        Http::fake(['https://93.184.215.14/*' => Http::response('', 307, ['Location' => 'http://169.254.169.254/latest'])]);

        $this->upload($user, [
            'method' => 'POST',
            'url' => 'https://93.184.215.14/avatars',
            'parts' => [['name' => 'avatar', 'file' => UploadedFile::fake()->createWithContent('a.txt', 'data')]],
        ])->assertStatus(403);

        Http::assertSentCount(1);
    }

    public function test_dispatch_upload_requires_authentication(): void
    {
        $this->post('/api/proxy/dispatch', [
            'method' => 'POST',
            'url' => 'https://93.184.215.14/avatars',
            'parts' => [['name' => 'avatar', 'file' => UploadedFile::fake()->createWithContent('a.txt', 'data')]],
        ], ['Accept' => 'application/json'])->assertStatus(401);
    }

    public function test_dispatch_upload_is_throttled_with_the_same_limit_as_a_plain_send(): void
    {
        $user = User::factory()->create();
        // A fresh response per call: the service closes a response's stream after reading it.
        Http::fake(['https://93.184.215.14/*' => fn () => Http::response('ok', 200)]);

        for ($i = 0; $i < 60; $i++) {
            $this->upload($user, [
                'method' => 'POST',
                'url' => 'https://93.184.215.14/avatars',
                'parts' => [['name' => 'note', 'value' => 'x']],
            ])->assertStatus(200);
        }

        $this->upload($user, [
            'method' => 'POST',
            'url' => 'https://93.184.215.14/avatars',
            'parts' => [['name' => 'note', 'value' => 'x']],
        ])->assertStatus(429);
    }

    public function test_dispatch_rejects_a_file_over_the_size_cap(): void
    {
        $user = User::factory()->create();
        Http::fake();

        $this->upload($user, [
            'method' => 'POST',
            'url' => 'https://93.184.215.14/avatars',
            'parts' => [['name' => 'big', 'file' => UploadedFile::fake()->create('big.bin', ProxyRequestDTO::MAX_FILE_KB + 1)]],
        ])->assertStatus(422)->assertJsonValidationErrors(['parts.0.file']);

        Http::assertNothingSent();
    }

    public function test_dispatch_rejects_files_that_are_together_over_the_total_cap(): void
    {
        $user = User::factory()->create();
        Http::fake();

        $this->upload($user, [
            'method' => 'POST',
            'url' => 'https://93.184.215.14/avatars',
            'parts' => [
                ['name' => 'a', 'file' => UploadedFile::fake()->create('a.bin', 10240)],
                ['name' => 'b', 'file' => UploadedFile::fake()->create('b.bin', 10240)],
                ['name' => 'c', 'file' => UploadedFile::fake()->create('c.bin', 1024)],
            ],
        ])->assertStatus(422)->assertJsonValidationErrors(['parts']);

        Http::assertNothingSent();
    }

    public function test_dispatch_rejects_a_part_without_a_name_and_a_body_sent_with_parts(): void
    {
        $user = User::factory()->create();
        Http::fake();

        $this->upload($user, [
            'method' => 'POST',
            'url' => 'https://93.184.215.14/avatars',
            'parts' => [['value' => 'no name']],
        ])->assertStatus(422)->assertJsonValidationErrors(['parts.0.name']);

        $this->upload($user, [
            'method' => 'POST',
            'url' => 'https://93.184.215.14/avatars',
            'body' => 'plain',
            'parts' => [['name' => 'note', 'value' => 'x']],
        ])->assertStatus(422)->assertJsonValidationErrors(['body']);

        Http::assertNothingSent();
    }

    public function test_dispatch_rejects_a_file_field_that_is_not_an_upload(): void
    {
        $user = User::factory()->create();
        Http::fake();

        $this->upload($user, [
            'method' => 'POST',
            'url' => 'https://93.184.215.14/avatars',
            'parts' => [['name' => 'avatar', 'file' => 'C:\\fakepath\\a.txt']],
        ])->assertStatus(422)->assertJsonValidationErrors(['parts.0.file']);
    }
}
