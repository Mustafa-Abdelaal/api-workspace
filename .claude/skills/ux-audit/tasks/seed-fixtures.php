<?php

// Fixtures for `/ux-audit tasks` (task-bank.md). Dev DB only. Run from the repo root:
//   docker compose exec -T app php artisan tinker --execute="$(cat .claude/skills/ux-audit/tasks/seed-fixtures.php | sed 1d)"
// Every run resets the testers to the same starting state: every project a tb.* tester created and each
// tester's "Bookshop" project are deleted, Bookshop is rebuilt, and their global variables are cleared.
// Nothing outside the tb.* accounts is touched. Refuses outside APP_ENV=local.
// Prints each tester's email and the project id, for the success checks.

use App\Models\Endpoint;
use App\Models\Environment;
use App\Models\EnvironmentVariable;
use App\Models\Folder;
use App\Models\GlobalVariable;
use App\Models\Project;
use App\Models\ProjectMember;
use App\Models\RequestHistoryEntry;
use App\Models\Resource;
use App\Models\ScenarioStep;
use App\Models\ScenarioSuite;
use App\Models\User;

if (! app()->environment('local')) {
    echo 'seed-fixtures: APP_ENV is not local; refusing', PHP_EOL;

    return;
}

$user = fn (string $email, string $name) => User::firstOrCreate(
    ['email' => $email],
    ['name' => $name, 'password' => bcrypt(bin2hex(random_bytes(12))), 'must_change_password' => false],
);

$owner = $user('tb.owner@example.com', 'Olivia Owner');
$user('tb.bob@example.com', 'Bob Frontend');
$testers = [
    // key => [email, name, role in the project, whether the tester owns it]
    'switcher' => ['tb.switcher@example.com', 'Sam Switcher', 'owner', true],
    'newdev' => ['tb.newdev@example.com', 'Nora Newdev', 'backend', false],
    'qa' => ['tb.qa@example.com', 'Quinn QA', 'qa', false],
    'keys' => ['tb.keys@example.com', 'Kai Keys', 'owner', true],
];

$testerUsers = collect($testers)->map(fn ($t) => $user($t[0], $t[1]));
$creatorIds = $testerUsers->pluck('id')->push($owner->id);
Project::where('name', 'Bookshop')->whereIn('created_by', $creatorIds)->get()->each->delete();
Project::whereIn('created_by', $testerUsers->pluck('id'))->get()->each->delete();
GlobalVariable::whereIn('user_id', $testerUsers->pluck('id'))->delete();

foreach ($testers as $key => [$email, $name, $role, $owns]) {
    $tester = $testerUsers[$key];
    $creator = $owns ? $tester : $owner;

    $project = Project::create([
        'created_by' => $creator->id,
        'name' => 'Bookshop',
        'description' => 'The bookshop API: browse, add and reserve books.',
        'base_url' => '{{apiHost}}',
        'default_auth_type' => 'none',
    ]);
    ProjectMember::create(['project_id' => $project->id, 'user_id' => $creator->id, 'role' => 'owner']);
    if (! $owns) {
        ProjectMember::create(['project_id' => $project->id, 'user_id' => $tester->id, 'role' => $role]);
    }

    foreach (['Local' => 'http://localhost:5199', 'Staging' => 'http://127.0.0.1:5199'] as $envName => $host) {
        $env = Environment::create(['project_id' => $project->id, 'name' => $envName]);
        foreach (['apiHost' => $host, 'email' => 'alice@shop.test', 'password' => 'secret', 'token' => ''] as $k => $v) {
            EnvironmentVariable::create(['environment_id' => $env->id, 'key' => $k, 'value' => $v]);
        }
    }

    $misc = Folder::create(['project_id' => $project->id, 'name' => 'Misc', 'order' => 0]);

    $book = Resource::create(['project_id' => $project->id, 'name' => 'Book', 'description' => 'One book in the shop.']);
    foreach ([['id', 'integer'], ['title', 'string'], ['author', 'string'], ['published_year', 'integer']] as [$field, $type]) {
        $book->fields()->create(['name' => $field, 'type' => $type, 'required' => true, 'nullable' => false]);
    }

    // Bodies are stored as the app and Source Sync write them (2-space JSON); a compact body reads as "Unsaved"
    // on open (UX-phantom-unsaved), which would add noise to every job.
    $endpoint = fn (array $attrs) => Endpoint::create($attrs + [
        'project_id' => $project->id, 'auth_type' => 'inherit', 'body_mode' => 'form',
    ]);
    $endpoint(['folder_id' => $misc->id, 'order' => 0, 'method' => 'POST', 'path' => '/login', 'name' => 'Log in',
        'body' => "{\n  \"email\": \"{{email}}\",\n  \"password\": \"{{password}}\"\n}"]);
    $endpoint(['order' => 0, 'method' => 'GET', 'path' => '/books/:id', 'name' => 'Get book', 'path_params' => ['id' => '1'],
        'resource_id' => $book->id, 'response_shape' => 'single', 'response_wrapped' => true]);
    $create = $endpoint(['order' => 1, 'method' => 'POST', 'path' => '/books', 'name' => 'Create book',
        'body' => "{\n  \"title\": \"\",\n  \"author\": \"\"\n}"]);
    $endpoint(['order' => 2, 'method' => 'POST', 'path' => '/books/:id/reserve', 'name' => 'Reserve book', 'path_params' => ['id' => '2']]);
    $endpoint(['order' => 3, 'method' => 'DELETE', 'path' => '/books/:id', 'name' => 'Delete book', 'path_params' => ['id' => '3']]);

    $failed = RequestHistoryEntry::create([
        'endpoint_id' => $create->id, 'kind' => 'request', 'method' => 'POST', 'url' => 'http://localhost:5199/books',
        'request_headers' => ['Content-Type' => 'application/json', 'Authorization' => 'Bearer ••••••'],
        'request_body' => '{"title":"Emma","author":""}', 'response_status_code' => 422,
        'response_headers' => ['content-type' => 'application/json'],
        'response_body' => '{"message":"The author field is required.","errors":{"author":["The author field is required."]}}',
        'duration_ms' => 41,
    ]);
    // "Earlier today" for the jobs: two hours ago, or just after midnight when it's still early.
    $failedAt = now()->subHours(2)->max(now()->startOfDay()->addMinutes(5));
    $failed->forceFill(['created_at' => $failedAt, 'updated_at' => $failedAt])->save();

    $smoke = ScenarioSuite::create(['project_id' => $project->id, 'created_by' => $owner->id, 'name' => 'Smoke test',
        'description' => 'Quick check that the shop answers.', 'thread_count' => 1, 'delay_ms' => 0]);
    ScenarioStep::create(['scenario_suite_id' => $smoke->id, 'sort_order' => 0, 'label' => 'Get the first book',
        'method' => 'GET', 'url' => '{{apiHost}}/books/1', 'enabled' => true]);

    echo $key, '  ', $email, '  project ', $project->id, PHP_EOL;
}
