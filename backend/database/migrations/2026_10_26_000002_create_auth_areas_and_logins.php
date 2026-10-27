<?php

use App\Services\AuthLoginMigrationService;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Auth areas and logins (ADR 039 §9–§10). Creates the four tables, copies each project's Default Auth
 * and Login Token Automation into a *Default* login in the default area *Everything else*, then drops
 * the old storage (approved by the owner on 2026-10-26: delete, not keep). `php artisan
 * postboy:migrate-auth-logins --dry-run` prints the same copy without writing anything, so run it
 * before this migration. `down()` recreates the old storage and fills it back from each Default login.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('auth_areas', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('project_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->unsignedInteger('position')->default(0);
            // One per project: *Everything else*, the area of every endpoint no other area targets.
            $table->boolean('is_default')->default(false);
            $table->timestamps();

            $table->index(['project_id', 'position']);
        });

        Schema::create('auth_area_targets', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('auth_area_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('project_id')->constrained()->cascadeOnDelete();
            // Nullable: a target is a folder or an endpoint, exactly one of the two (AuthAreaService).
            $table->foreignUlid('folder_id')->nullable()->constrained()->cascadeOnDelete();
            // Nullable: see folder_id.
            $table->foreignUlid('endpoint_id')->nullable()->constrained()->cascadeOnDelete();
            $table->timestamps();

            $table->unique(['project_id', 'folder_id']);
            $table->unique(['project_id', 'endpoint_id']);
        });

        Schema::create('auth_logins', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('auth_area_id')->constrained()->cascadeOnDelete();
            $table->string('name');
            $table->unsignedInteger('position')->default(0);
            $table->string('auth_type', 20)->default('none');
            $table->json('auth_config')->nullable();
            // Nullable: a login without automation has no login endpoint, and sync deleting it switches
            // the automation off with a warning (ADR 037 §5).
            $table->foreignUlid('login_endpoint_id')->nullable()->constrained('endpoints')->nullOnDelete();
            $table->text('login_endpoint_detached_from')->nullable();
            $table->string('token_path', 500)->nullable();
            $table->string('username')->nullable();
            $table->string('username_field')->default('username');
            $table->string('password')->nullable();
            $table->string('password_field')->default('password');
            $table->string('token_variable_key')->default('token');
            $table->timestamps();

            $table->index(['auth_area_id', 'position']);
        });

        Schema::create('auth_login_selections', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('user_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('auth_area_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('auth_login_id')->constrained()->cascadeOnDelete();
            $table->timestamps();

            $table->unique(['user_id', 'auth_area_id']);
        });

        $migration = app(AuthLoginMigrationService::class);
        DB::transaction(fn () => $migration->apply($migration->plan()));

        Schema::dropIfExists('environment_auth_configs');
        Schema::table('projects', function (Blueprint $table) {
            $table->dropColumn(['default_auth_type', 'default_auth_config']);
        });
    }

    public function down(): void
    {
        Schema::table('projects', function (Blueprint $table) {
            $table->string('default_auth_type', 20)->default('none')->after('description');
            $table->json('default_auth_config')->nullable()->after('default_auth_type');
        });

        Schema::create('environment_auth_configs', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('environment_id')->unique()->constrained()->cascadeOnDelete();
            $table->foreignUlid('login_endpoint_id')->nullable()->constrained('endpoints')->nullOnDelete();
            $table->text('login_endpoint_detached_from')->nullable();
            $table->string('token_path')->nullable();
            $table->string('username')->nullable();
            $table->string('username_field')->default('username');
            $table->string('password')->nullable();
            $table->string('password_field')->default('password');
            $table->string('token_variable_key')->default('access_token');
            $table->timestamps();
        });

        DB::transaction(fn () => app(AuthLoginMigrationService::class)->restore());

        Schema::dropIfExists('auth_login_selections');
        Schema::dropIfExists('auth_logins');
        Schema::dropIfExists('auth_area_targets');
        Schema::dropIfExists('auth_areas');
    }
};
