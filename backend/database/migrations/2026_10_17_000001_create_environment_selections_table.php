<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/** The selected environment belongs to each account (ADR 037 §1): one row per (project, user)
 *  replaces the project-wide `environments.is_active` flag. Every member of a project starts on
 *  the environment that was active for the project, then the flag is dropped (user-approved). */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('environment_selections', function (Blueprint $table) {
            $table->ulid('id')->primary();
            $table->foreignUlid('project_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('user_id')->constrained()->cascadeOnDelete();
            $table->foreignUlid('environment_id')->constrained()->cascadeOnDelete();
            $table->timestamps();

            $table->unique(['project_id', 'user_id']);
        });

        // ADR 001 kept one active environment per project; should a project ever hold more, the
        // most recently updated one wins, so the (project, user) unique index can't be violated.
        $activeByProject = DB::table('environments')
            ->where('is_active', true)
            ->orderByDesc('updated_at')
            ->orderByDesc('id')
            ->get(['id', 'project_id'])
            ->unique('project_id');

        $now = now();
        foreach ($activeByProject as $environment) {
            $rows = DB::table('project_members')
                ->where('project_id', $environment->project_id)
                ->pluck('user_id')
                ->map(fn (string $userId) => [
                    'id' => (string) Str::ulid(),
                    'project_id' => $environment->project_id,
                    'user_id' => $userId,
                    'environment_id' => $environment->id,
                    'created_at' => $now,
                    'updated_at' => $now,
                ])
                ->all();

            if ($rows !== []) {
                DB::table('environment_selections')->insert($rows);
            }
        }

        Schema::table('environments', function (Blueprint $table) {
            $table->dropColumn('is_active');
        });
    }

    public function down(): void
    {
        Schema::table('environments', function (Blueprint $table) {
            $table->boolean('is_active')->nullable()->default(false)->after('name');
        });

        // Best effort: a project comes back with the environment its members selected most
        // recently as the project-wide one.
        $latestByProject = DB::table('environment_selections')
            ->orderByDesc('updated_at')
            ->orderByDesc('id')
            ->get(['project_id', 'environment_id'])
            ->unique('project_id');

        foreach ($latestByProject as $selection) {
            DB::table('environments')->where('id', $selection->environment_id)->update(['is_active' => true]);
        }

        Schema::dropIfExists('environment_selections');
    }
};
