<?php

namespace App\Providers;

use App\Models\PersonalAccessToken;
use Dedoc\Scramble\Scramble;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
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
    }
}
