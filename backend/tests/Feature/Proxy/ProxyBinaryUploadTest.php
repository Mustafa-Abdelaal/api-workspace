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
 * POST /api/proxy/dispatch with `binary`: one file sent as the whole body of a request.
 * Faked targets use a public IP literal (see ProxyControllerTest).
 */
class ProxyBinaryUploadTest extends TestCase
{
    use RefreshDatabase;

    private function upload(User $user, array $data): TestResponse
    {
        return $this->actingAs($user)->post('/api/proxy/dispatch', $data + [
            'method' => 'PUT',
            'url' => 'https://93.184.215.14/report',
        ], ['Accept' => 'application/json']);
    }

    private function file(): UploadedFile
    {
        return UploadedFile::fake()->createWithContent('report.txt', 'only these bytes');
    }

    public function test_dispatch_sends_the_file_as_the_whole_body_with_the_given_content_type(): void
    {
        Http::fake(['https://93.184.215.14/*' => Http::response('ok', 201)]);

        $this->upload(User::factory()->create(), [
            'headers' => json_encode(['content-type' => 'application/pdf', 'Content-Length' => '3']),
            'binary' => $this->file(),
        ])->assertStatus(200)->assertJsonPath('status', 201);

        [$request] = Http::recorded()->first();
        $this->assertSame('PUT', $request->method());
        $this->assertSame('only these bytes', $request->body());
        // Read case-insensitively: the client's own spelling (`content-type`) is what goes out.
        $this->assertSame(['application/pdf'], $request->toPsrRequest()->getHeader('Content-Type'));
    }

    public function test_dispatch_takes_the_content_type_from_the_file_when_none_was_sent(): void
    {
        Http::fake(['https://93.184.215.14/*' => Http::response('ok', 200)]);

        $this->upload(User::factory()->create(), ['binary' => $this->file()])->assertStatus(200);

        Http::assertSent(fn (HttpClientRequest $request) => $request->header('Content-Type') === ['text/plain']);
    }

    public function test_dispatch_keeps_the_binary_body_on_a_307_redirect_and_drops_it_on_a_303(): void
    {
        $user = User::factory()->create();
        Http::fake([
            'https://93.184.215.14/report' => Http::response('', 307, ['Location' => '/kept']),
            'https://93.184.215.14/kept' => Http::response('', 303, ['Location' => '/done']),
            'https://93.184.215.14/done' => Http::response('ok', 200),
        ]);

        $this->upload($user, ['binary' => $this->file()])->assertStatus(200)->assertJsonPath('status', 200);

        Http::assertSent(fn (HttpClientRequest $request) => str_ends_with($request->url(), '/kept')
            && $request->body() === 'only these bytes');
        Http::assertSent(fn (HttpClientRequest $request) => str_ends_with($request->url(), '/done')
            && $request->method() === 'GET' && $request->body() === '');
    }

    public function test_dispatch_binary_upload_requires_authentication(): void
    {
        $this->post('/api/proxy/dispatch', [
            'method' => 'PUT',
            'url' => 'https://93.184.215.14/report',
            'binary' => $this->file(),
        ], ['Accept' => 'application/json'])->assertStatus(401);
    }

    public function test_dispatch_checks_a_binary_target_against_private_addresses(): void
    {
        Http::fake();

        $this->upload(User::factory()->create(), ['url' => 'http://127.0.0.1/report', 'binary' => $this->file()])
            ->assertStatus(403);

        Http::assertNothingSent();
    }

    public function test_dispatch_rejects_a_binary_file_over_the_cap_a_non_upload_and_a_second_body(): void
    {
        $user = User::factory()->create();
        Http::fake();

        $this->upload($user, ['binary' => UploadedFile::fake()->create('big.bin', ProxyRequestDTO::MAX_FILE_KB + 1)])
            ->assertStatus(422)->assertJsonValidationErrors('binary');
        $this->upload($user, ['binary' => '/etc/passwd'])->assertStatus(422)->assertJsonValidationErrors('binary');
        $this->upload($user, ['binary' => $this->file(), 'body' => 'text'])
            ->assertStatus(422)->assertJsonValidationErrors('body');
        $this->upload($user, ['binary' => $this->file(), 'parts' => [['name' => 'a', 'value' => 'b']]])
            ->assertStatus(422)->assertJsonValidationErrors('binary');

        Http::assertNothingSent();
    }
}
