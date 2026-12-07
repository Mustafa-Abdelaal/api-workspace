<?php

namespace Tests\Feature;

use App\Models\AuthLogin;
use App\Models\Endpoint;
use App\Models\Environment;
use App\Models\Project;
use App\Models\User;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Tests\TestCase;

// ADR 039 §10: the migration copies each project's Default Auth and Login Token Automation into a
// *Default* login, turns usernames and passwords that differ by environment into variables, and drops
// the old storage; `postboy:migrate-auth-logins --dry-run` prints the copy first, and `down()` restores
// the old storage from the Default login. These tests run the migration's `down()` and `up()` on the
// test database. A schema change commits the test's transaction, and Laravel then rebuilds the whole
// database before the next test (about 20 seconds each); `tearDown()` puts the schema and the data back
// by hand and opens a transaction again, so the rest of the suite carries on with the database it has.
class AuthLoginsMigrationTest extends TestCase
{
    use RefreshDatabase;

    private ?Migration $laterMigration = null;

    protected function tearDown(): void
    {
        $this->restoreDatabaseAfterSchemaChange();

        parent::tearDown();
    }

    public function test_copies_default_auth_and_automation_into_a_default_login_and_drops_the_old_storage(): void
    {
        $owner = User::factory()->create(['name' => 'Carol']);
        $project = $this->createOwnedProject($owner, ['name' => 'Fleet']);
        $empty = $this->createOwnedProject($owner, ['name' => 'Empty']);
        $development = Environment::factory()->create(['project_id' => $project->id, 'name' => 'development']);
        $production = Environment::factory()->create(['project_id' => $project->id, 'name' => 'production']);
        $staging = Environment::factory()->create(['project_id' => $project->id, 'name' => 'staging']);
        $local = Environment::factory()->create(['project_id' => $project->id, 'name' => 'local', 'owner_id' => $owner->id]);
        $unused = Environment::factory()->create(['project_id' => $project->id, 'name' => 'qa']);
        $login = Endpoint::factory()->create(['project_id' => $project->id, 'method' => 'POST', 'path' => '/auth/login']);
        $legacyLogin = Endpoint::factory()->create(['project_id' => $project->id, 'method' => 'POST', 'path' => '/v1/login']);
        $localLogin = Endpoint::factory()->create(['project_id' => $project->id, 'method' => 'POST', 'path' => '/me/login', 'local_owner_id' => $owner->id]);
        // The variable name the copy would pick is taken, so it gets a suffix.
        DB::table('project_variables')->insert(['id' => (string) Str::ulid(), 'project_id' => $project->id, 'key' => 'login_username', 'value' => 'x', 'created_at' => now(), 'updated_at' => now()]);

        $migration = $this->migration();
        $migration->down();
        DB::table('projects')->where('id', $project->id)->update([
            'default_auth_type' => 'bearer',
            'default_auth_config' => json_encode(['token' => '{{token}}']),
        ]);
        $this->oldConfig($development, ['login_endpoint_id' => $login->id, 'token_path' => 'data.token', 'username' => 'alice@test', 'password' => 'pw', 'username_field' => 'email']);
        $this->oldConfig($production, ['login_endpoint_id' => $login->id, 'token_path' => 'data.token', 'username' => 'bob@test', 'password' => 'pw', 'username_field' => 'email']);
        $this->oldConfig($staging, ['login_endpoint_id' => $legacyLogin->id, 'token_path' => 'data.access', 'username' => 'alice@test', 'password' => 'pw', 'username_field' => 'email']);
        $this->oldConfig($local, ['login_endpoint_id' => $localLogin->id, 'token_path' => 'data.token', 'username' => 'carol@test', 'password' => 'pw', 'username_field' => 'email']);
        // A row nobody filled in, from before the `token` default: it doesn't count.
        $this->oldConfig($unused, ['token_variable_key' => 'access_token']);

        // Only a dry run is allowed, and it writes nothing.
        $this->assertSame(1, Artisan::call('postboy:migrate-auth-logins'));
        $this->assertSame(0, Artisan::call('postboy:migrate-auth-logins', ['--dry-run' => true]));
        $output = Artisan::output();
        $this->assertStringContainsString('Project "Fleet"', $output);
        $this->assertStringContainsString('Default login: Bearer Token, with its saved settings', $output);
        $this->assertStringContainsString("Username moves into {{login_username_2}}, set in development, production, staging, local (Carol's)", $output);
        // Not every shared environment logged in, so even a shared password becomes a variable.
        $this->assertStringContainsString("Password moves into {{login_password}}, set in development, production, staging, local (Carol's)", $output);
        $this->assertStringContainsString('Now also logs in: qa (had no login automation, now share this one)', $output);
        $this->assertStringContainsString('login endpoint: POST /auth/login (2 environments), POST /v1/login (1 environment); keeps POST /auth/login', $output);
        $this->assertStringContainsString('token path: data.token (3 environments), data.access (1 environment); keeps data.token', $output);
        $this->assertStringContainsString("local (Carol's) used a login endpoint no shared environment used (POST /me/login), so the shared login doesn't take it", $output);
        $this->assertStringNotContainsString('Project "Empty"', $output);
        $this->assertStringContainsString('2 projects: 1 with login automation, 1 with usernames or passwords turned into variables, 1 whose environments disagree on a login setting, 1 with no Default Auth or login automation', $output);
        $this->assertFalse(Schema::hasTable('auth_logins'));
        $this->assertSame(5, DB::table('environment_auth_configs')->count());

        $migration->up();

        $this->assertFalse(Schema::hasTable('environment_auth_configs'));
        $this->assertFalse(Schema::hasColumn('projects', 'default_auth_type'));
        $this->assertFalse(Schema::hasColumn('projects', 'default_auth_config'));

        /** @var AuthLogin $default */
        $default = $project->fresh()->defaultAuthLogin;
        $this->assertSame('Default', $default->name);
        $this->assertSame('Everything else', $default->authArea->name);
        $this->assertSame('bearer', $default->auth_type->value);
        $this->assertSame(['token' => '{{token}}'], $default->auth_config);
        $this->assertSame($login->id, $default->login_endpoint_id);
        $this->assertSame('data.token', $default->token_path);
        $this->assertSame('{{login_username_2}}', $default->username);
        $this->assertSame('{{login_password}}', $default->password);
        $this->assertSame('email', $default->username_field);
        $this->assertSame('password', $default->password_field);
        $this->assertSame('token', $default->token_variable_key);
        $this->assertSame(
            ['development' => 'alice@test', 'local' => 'carol@test', 'production' => 'bob@test', 'staging' => 'alice@test'],
            DB::table('environment_variables')
                ->join('environments', 'environments.id', '=', 'environment_variables.environment_id')
                ->where('environment_variables.key', 'login_username_2')
                ->orderBy('environments.name')
                ->pluck('environment_variables.value', 'environments.name')
                ->all(),
        );

        /** @var AuthLogin $emptyDefault */
        $emptyDefault = $empty->fresh()->defaultAuthLogin;
        $this->assertSame('none', $emptyDefault->auth_type->value);
        $this->assertNull($emptyDefault->login_endpoint_id);
        $this->assertSame('token', $emptyDefault->token_variable_key);

        // The public fields now answer from the Default login.
        $this->actingAs($owner)->getJson("/api/projects/{$project->id}")
            ->assertOk()
            ->assertJsonPath('data.default_auth_type', 'bearer')
            ->assertJsonPath('data.default_auth_config', ['token' => '{{token}}']);
        $defaultLogin = $project->fresh()->defaultAuthLogin;
        $this->assertSame($login->id, $defaultLogin->login_endpoint_id);
        $this->assertSame('{{login_username_2}}', $defaultLogin->username);

        // Afterwards, there is nothing left to preview.
        $this->assertSame(0, Artisan::call('postboy:migrate-auth-logins', ['--dry-run' => true]));
        $this->assertStringContainsString('Nothing to migrate', Artisan::output());
    }

    public function test_a_local_environment_never_sets_up_the_shared_login(): void
    {
        $owner = User::factory()->create(['name' => 'Carol']);
        $project = $this->createOwnedProject($owner, ['name' => 'Solo']);
        $shared = Environment::factory()->create(['project_id' => $project->id, 'name' => 'staging']);
        $local = Environment::factory()->create(['project_id' => $project->id, 'name' => 'local', 'owner_id' => $owner->id]);
        $login = Endpoint::factory()->create(['project_id' => $project->id, 'method' => 'POST', 'path' => '/auth/login']);

        $migration = $this->migration();
        $migration->down();
        $this->oldConfig($local, ['login_endpoint_id' => $login->id, 'token_path' => 'data.token', 'username' => 'carol@test', 'password' => 'carol-secret']);

        Artisan::call('postboy:migrate-auth-logins', ['--dry-run' => true]);
        $output = Artisan::output();
        $this->assertStringContainsString("local (Carol's) used a login endpoint no shared environment used (POST /auth/login), so the shared login doesn't take it", $output);
        $this->assertStringContainsString("Password moves into {{login_password}}, set in local (Carol's)", $output);
        $this->assertStringNotContainsString('Now also logs in', $output);

        $migration->up();

        /** @var AuthLogin $default */
        $default = $project->fresh()->defaultAuthLogin;
        $this->assertNull($default->login_endpoint_id);
        $this->assertNull($default->token_path);
        $this->assertSame(['{{login_username}}', '{{login_password}}'], [$default->username, $default->password]);
        // Carol's account stays in her own environment; the shared one gets nothing.
        $this->assertSame(['login_password' => 'carol-secret', 'login_username' => 'carol@test'], DB::table('environment_variables')->where('environment_id', $local->id)->orderBy('key')->pluck('value', 'key')->all());
        $this->assertSame(0, DB::table('environment_variables')->where('environment_id', $shared->id)->count());
    }

    public function test_field_name_disagreements_and_references_are_reported_and_a_shared_literal_stays(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner, ['name' => 'Shop']);
        $development = Environment::factory()->create(['project_id' => $project->id, 'name' => 'development']);
        $production = Environment::factory()->create(['project_id' => $project->id, 'name' => 'production']);
        $login = Endpoint::factory()->create(['project_id' => $project->id]);

        $migration = $this->migration();
        $migration->down();
        $this->oldConfig($development, ['login_endpoint_id' => $login->id, 'token_path' => 'data.token', 'username' => 'qa@test', 'password' => '{{dev_password}}', 'username_field' => 'email', 'token_variable_key' => 'token']);
        $this->oldConfig($production, ['login_endpoint_id' => $login->id, 'token_path' => 'data.token', 'username' => 'qa@test', 'password' => 'prod-secret', 'username_field' => 'login', 'token_variable_key' => 'jwt']);

        Artisan::call('postboy:migrate-auth-logins', ['--dry-run' => true]);
        $output = Artisan::output();
        $this->assertStringContainsString('username field name: email (1 environment), login (1 environment); keeps email', $output);
        $this->assertStringContainsString('token variable: token (1 environment), jwt (1 environment); keeps token', $output);
        $this->assertStringContainsString("development's password is a {{reference}} ({{dev_password}}), which {{login_password}} can't pass on", $output);
        $this->assertStringContainsString('1 whose environments disagree', $output);

        $migration->up();

        /** @var AuthLogin $default */
        $default = $project->fresh()->defaultAuthLogin;
        // Every shared environment logged in as qa@test, so it stays a literal.
        $this->assertSame(['qa@test', '{{login_password}}', 'email', 'token'], [$default->username, $default->password, $default->username_field, $default->token_variable_key]);
    }

    public function test_the_same_reference_everywhere_stays_a_reference(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        $development = Environment::factory()->create(['project_id' => $project->id, 'name' => 'development']);
        Environment::factory()->create(['project_id' => $project->id, 'name' => 'production']);
        $login = Endpoint::factory()->create(['project_id' => $project->id]);

        $migration = $this->migration();
        $migration->down();
        $this->oldConfig($development, ['login_endpoint_id' => $login->id, 'token_path' => 'data.token', 'username' => '{{username}}', 'password' => '{{password}}']);
        $migration->up();

        /** @var AuthLogin $default */
        $default = $project->fresh()->defaultAuthLogin;
        $this->assertSame(['{{username}}', '{{password}}'], [$default->username, $default->password]);
        $this->assertSame(0, DB::table('environment_variables')->count());
    }

    public function test_a_reference_every_shared_environment_uses_stays_whatever_local_environments_used(): void
    {
        $carol = User::factory()->create(['name' => 'Carol']);
        $dan = User::factory()->create(['name' => 'Dan']);
        $project = $this->createOwnedProject($carol);
        $development = Environment::factory()->create(['project_id' => $project->id, 'name' => 'development']);
        $production = Environment::factory()->create(['project_id' => $project->id, 'name' => 'production']);
        $carolsLocal = Environment::factory()->create(['project_id' => $project->id, 'name' => 'local', 'owner_id' => $carol->id]);
        $dansLocal = Environment::factory()->create(['project_id' => $project->id, 'name' => 'local', 'owner_id' => $dan->id]);
        $login = Endpoint::factory()->create(['project_id' => $project->id]);

        $migration = $this->migration();
        $migration->down();
        foreach ([$development, $production] as $environment) {
            $this->oldConfig($environment, ['login_endpoint_id' => $login->id, 'token_path' => 'data.token', 'username' => '{{username}}', 'password' => '{{password}}']);
        }
        $this->oldConfig($carolsLocal, ['login_endpoint_id' => $login->id, 'token_path' => 'data.token', 'username' => 'carol@test', 'password' => '{{password}}']);
        $this->oldConfig($dansLocal, ['login_endpoint_id' => $login->id, 'token_path' => 'data.token', 'username' => null, 'password' => '{{password}}']);

        Artisan::call('postboy:migrate-auth-logins', ['--dry-run' => true]);
        $output = Artisan::output();
        $this->assertStringContainsString("Username moves into {{username}}, set in local (Carol's)", $output);
        $this->assertStringContainsString("local (Dan's) had no username; it now sends {{username}} like the shared environments", $output);

        $migration->up();

        /** @var AuthLogin $default */
        $default = $project->fresh()->defaultAuthLogin;
        $this->assertSame(['{{username}}', '{{password}}'], [$default->username, $default->password]);
        // Carol's literal is kept in her own environment under the key the login now sends.
        $this->assertSame(['username' => 'carol@test'], DB::table('environment_variables')->where('environment_id', $carolsLocal->id)->pluck('value', 'key')->all());
        $this->assertSame(1, DB::table('environment_variables')->count());
    }

    public function test_down_restores_the_old_storage_from_each_default_login(): void
    {
        $owner = User::factory()->create();
        $project = $this->createOwnedProject($owner);
        [$development, $production] = Environment::factory()->count(2)->create(['project_id' => $project->id]);
        $login = Endpoint::factory()->create(['project_id' => $project->id]);
        $this->actingAs($owner)->patchJson("/api/projects/{$project->id}", ['default_auth_type' => 'basic', 'default_auth_config' => ['username' => 'u']])->assertOk();
        $defaultLogin = $project->fresh()->defaultAuthLogin;
        $this->actingAs($owner)->patchJson("/api/auth-logins/{$defaultLogin->id}", [
            'login_endpoint_id' => $login->id,
            'token_path' => 'data.token',
            'username' => '{{login_username}}',
        ])->assertOk();

        $migration = $this->migration();
        $migration->down();

        $this->assertFalse(Schema::hasTable('auth_logins'));
        $row = DB::table('projects')->where('id', $project->id)->first();
        $this->assertSame('basic', $row->default_auth_type);
        $this->assertSame(['username' => 'u'], json_decode($row->default_auth_config, true));
        foreach ([$development, $production] as $environment) {
            $config = DB::table('environment_auth_configs')->where('environment_id', $environment->id)->first();
            $this->assertSame($login->id, $config->login_endpoint_id);
            $this->assertSame('data.token', $config->token_path);
            $this->assertSame('{{login_username}}', $config->username);
            $this->assertSame('token', $config->token_variable_key);
        }

        $migration->up();
        $this->assertSame('basic', $project->fresh()->defaultAuthLogin->auth_type->value);
    }

    private function migration(): Migration
    {
        // AUTH-AREAS-5's foreign key from scenario_steps to auth_logins would block dropping `auth_logins`,
        // so it is taken off first, as rolling back in order would.
        if (Schema::hasColumn('scenario_steps', 'auth_login_id')) {
            /** @var Migration $later */
            $later = require database_path('migrations/2026_10_28_000001_add_auth_login_to_scenario_steps_and_history.php');
            $later->down();
            $this->laterMigration = $later;
        }

        /** @var Migration */
        return require database_path('migrations/2026_10_26_000002_create_auth_areas_and_logins.php');
    }

    /**
     * Back to the schema `migrate:fresh` builds, with every table empty, and inside a transaction again so
     * that Laravel's rollback at the end of the test has something to roll back and doesn't rebuild the
     * database. If the schema can't be put back (the test failed half-way), the transaction stays closed
     * and Laravel rebuilds the database for the next test, as it would have anyway.
     */
    private function restoreDatabaseAfterSchemaChange(): void
    {
        $connection = DB::connection();
        $pdo = $connection->getPdo();
        if ($pdo === null || $pdo->inTransaction()) {
            return;
        }

        try {
            if (! Schema::hasTable('auth_logins') && ! Schema::hasTable('environment_auth_configs')) {
                return;
            }
            if (Schema::hasTable('environment_auth_configs')) {
                $this->migration()->up();
            }
            if ($this->laterMigration !== null && ! Schema::hasColumn('scenario_steps', 'auth_login_id')) {
                $this->laterMigration->up();
            }
            // Recreating `auth_logins` from its first migration drops the column a later one added.
            if (Schema::hasTable('auth_logins') && ! Schema::hasColumn('auth_logins', 'extra_fields')) {
                /** @var Migration $extraFields */
                $extraFields = require database_path('migrations/2026_11_26_000002_add_extra_fields_to_auth_logins_table.php');
                $extraFields->up();
            }

            $connection->statement('SET FOREIGN_KEY_CHECKS=0');
            foreach (Schema::getTableListing(schemaQualified: false) as $table) {
                if ($table !== 'migrations') {
                    $connection->statement('DELETE FROM `'.$table.'`');
                }
            }
            $connection->statement('SET FOREIGN_KEY_CHECKS=1');
        } catch (\Throwable) {
            return;
        }

        $pdo->beginTransaction();
    }

    private function oldConfig(Environment $environment, array $values): void
    {
        DB::table('environment_auth_configs')->insert([
            'id' => (string) Str::ulid(),
            'environment_id' => $environment->id,
            'token_variable_key' => 'token',
            'created_at' => now(),
            'updated_at' => now(),
            ...$values,
        ]);
    }
}
