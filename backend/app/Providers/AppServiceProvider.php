<?php

namespace App\Providers;

use App\Models\PersonalAccessToken;
use App\Services\AuthService;
use Dedoc\Scramble\Scramble;
use Dedoc\Scramble\Support\Generator\Operation;
use Dedoc\Scramble\Support\Generator\Reference;
use Dedoc\Scramble\Support\Generator\Response;
use Dedoc\Scramble\Support\Generator\Schema;
use Dedoc\Scramble\Support\Generator\Types\ObjectType;
use Dedoc\Scramble\Support\Generator\Types\StringType;
use Dedoc\Scramble\Support\RouteInfo;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;
use Laravel\Sanctum\Sanctum;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        // The OpenAPI document is only exported (`scramble:export`, the deploy's self-push); no /docs UI
        // routes. Scramble reads this while its own provider boots, which is before this one's boot().
        Scramble::ignoreDefaultRoutes();
    }

    public function boot(): void
    {
        Model::shouldBeStrict(! app()->isProduction());
        Sanctum::usePersonalAccessTokenModel(PersonalAccessToken::class);

        Scramble::configure()->withOperationTransformers($this->documentErrorResponses(...));

        RateLimiter::for('proxy', function (Request $request) {
            return Limit::perMinute(60)->by($request->user()?->id ?: $request->ip());
        });

        // Per key *and* client IP: the key is close to public, so a limit on the key alone would let
        // anyone lock the real sender out by spamming junk tokens (ADR 027 §5). The per-IP cap stops
        // one client from getting around that by varying the key.
        RateLimiter::for('integration-sync', function (Request $request) {
            return [
                Limit::perMinute(30)->by('key|'.$request->route('key').'|'.$request->ip()),
                Limit::perMinute(120)->by('ip|'.$request->ip()),
            ];
        });

        // Per email *and* client IP: coworkers share one office IP, and a limit on the email alone would
        // let anyone lock a member out. The per-IP cap stops one client from guessing across many emails,
        // and is the only limit on a login with an access token, which carries no email.
        RateLimiter::for('login', function (Request $request) {
            $perIp = Limit::perMinute(120)->by('ip|'.$request->ip());
            $email = $request->input('email');
            if (! is_string($email) || $email === '') {
                return $perIp;
            }

            // Counted per account the database finds: it ignores case, accents and invisible characters,
            // so a count per spelling would give each one fresh tries. Runs before validation, hence the
            // cut (LoginRequest refuses a longer email) and the scrub (invalid UTF-8 fails the query).
            $email = mb_scrub(mb_substr($email, 0, 255));
            $accountId = app(AuthService::class)->accountIdForEmail($email);
            $key = $accountId !== null ? 'account|'.$accountId : 'email|'.Str::lower($email);

            return [Limit::perMinute(10)->by($key.'|'.$request->ip()), $perIp];
        });

        // Generous, because a whole office registers or signs in from one IP.
        RateLimiter::for('register', fn (Request $request) => Limit::perMinute(60)->by($request->ip()));
        RateLimiter::for('iam-exchange', fn (Request $request) => Limit::perMinute(60)->by($request->ip()));
    }

    /**
     * The failures every endpoint is tested for (CLAUDE.md Rule 8) as Postboy's own OpenAPI document
     * states them, so the official "Postboy API" project shows each as a "From contract" example
     * (SYNC-ERROR-EXAMPLES). Scramble documents the 401 and 422 but leaves their message empty, and
     * misses the 404: a signed-in route with an id in its path answers 404 for a record the caller
     * can't see (hide-existence), but that lookup sits in a service, where Scramble doesn't look.
     */
    private function documentErrorResponses(Operation $operation, RouteInfo $routeInfo): void
    {
        $messages = [401 => 'Unauthenticated.', 404 => 'No query results for model.', 422 => 'The given data was invalid.'];
        $codes = [];
        foreach ($operation->responses ?? [] as $response) {
            $response = $response instanceof Reference && $response->uri === null ? $response->resolve() : $response;
            if (! $response instanceof Response || ! isset($messages[(int) $response->code])) {
                continue;
            }
            $codes[] = (int) $response->code;
            // A shared component: the first operation that uses it fills the message for all of them.
            $schema = $response->content['application/json'] ?? null;
            $message = $schema instanceof Schema && $schema->type instanceof ObjectType ? ($schema->type->properties['message'] ?? null) : null;
            if ($message instanceof StringType && ! is_string($message->example)) {
                $message->example($messages[(int) $response->code]);
            }
        }

        $signedIn = collect($routeInfo->route->gatherMiddleware())->contains(fn (mixed $m) => is_string($m) && str_starts_with($m, 'auth'));
        if ($signedIn && ! in_array(404, $codes, true) && str_contains($routeInfo->route->uri(), '{')) {
            $body = (new ObjectType)
                ->addProperty('message', (new StringType)->setDescription('Error overview.')->example($messages[404]))
                ->setRequired(['message']);
            $operation->addResponse(Response::make(404)->setDescription('Not found')->setContent('application/json', Schema::fromType($body)));
        }
    }
}
