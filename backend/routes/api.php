<?php

use App\Http\Controllers\Admin\AdminProjectController;
use App\Http\Controllers\Admin\AdminUserController;
use App\Http\Controllers\AuthAreaController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\AuthLoginController;
use App\Http\Controllers\ConcurrencyFixtureController;
use App\Http\Controllers\ConfigController;
use App\Http\Controllers\EndpointController;
use App\Http\Controllers\EndpointExampleController;
use App\Http\Controllers\EnvironmentController;
use App\Http\Controllers\EnvironmentVariableController;
use App\Http\Controllers\FieldController;
use App\Http\Controllers\FolderController;
use App\Http\Controllers\GlobalVariableController;
use App\Http\Controllers\HealthController;
use App\Http\Controllers\IamExchangeController;
use App\Http\Controllers\IntegrationContractController;
use App\Http\Controllers\IntegrationSyncController;
use App\Http\Controllers\IntegrationUserTokenController;
use App\Http\Controllers\OpenApiImportController;
use App\Http\Controllers\ProfileController;
use App\Http\Controllers\ProjectController;
use App\Http\Controllers\ProjectDefaultHeaderController;
use App\Http\Controllers\ProjectIntegrationController;
use App\Http\Controllers\ProjectMemberController;
use App\Http\Controllers\ProjectVariableController;
use App\Http\Controllers\ProxyController;
use App\Http\Controllers\RequestDTOController;
use App\Http\Controllers\RequestHistoryEntryController;
use App\Http\Controllers\ResourceController;
use App\Http\Controllers\ScenarioRunController;
use App\Http\Controllers\ScenarioSuiteController;
use App\Http\Controllers\TeamController;
use App\Http\Controllers\UserController;
use App\Http\Controllers\VariableOverrideController;
use App\Http\Middleware\AuthenticateIntegration;
use App\Http\Middleware\LimitSyncPayload;
use App\Http\Middleware\RefreshIamSession;
use Illuminate\Support\Facades\Route;

Route::get('health', HealthController::class);
Route::get('config', ConfigController::class);

Route::prefix('auth')->group(function () {
    Route::post('register', [AuthController::class, 'register'])->middleware('throttle:register');
    Route::post('login', [AuthController::class, 'login'])->middleware('throttle:login');
    Route::post('iam/exchange', IamExchangeController::class)->middleware('throttle:iam-exchange');
});

// The Source Sync push (ADR 027 §5, ADR 028): no Sanctum user — it authenticates as the
// integration (project code) or as a member (personal code, ADR 037 §2). Throttle, then the
// 10 MB cap, then the code, then the FormRequest.
Route::put('integrations/{key}/sync', IntegrationSyncController::class)
    ->middleware(['throttle:integration-sync', LimitSyncPayload::class, AuthenticateIntegration::class]);

Route::middleware(['auth:sanctum', RefreshIamSession::class])->group(function () {
    Route::prefix('auth')->group(function () {
        Route::post('logout', [AuthController::class, 'logout']);
        Route::get('me', [AuthController::class, 'me']);
        Route::put('profile', [ProfileController::class, 'update']);
        Route::put('password', [ProfileController::class, 'changePassword']);
        Route::post('token/regenerate', [ProfileController::class, 'regenerateToken']);
    });

    Route::middleware('admin')->prefix('admin')->group(function () {
        Route::get('users', [AdminUserController::class, 'index']);
        Route::post('users', [AdminUserController::class, 'store']);
        Route::delete('users/{user}', [AdminUserController::class, 'destroy']);
        Route::get('projects', [AdminProjectController::class, 'index']);
        Route::patch('projects/{project}/verify', [AdminProjectController::class, 'verify']);
        Route::get('projects/{project}/members', [AdminProjectController::class, 'members']);
    });

    Route::post('proxy/dispatch', [ProxyController::class, 'dispatch'])->middleware('throttle:proxy');

    Route::get('teams', [TeamController::class, 'index']);

    Route::get('users', [UserController::class, 'search']);

    Route::apiResource('projects', ProjectController::class);

    Route::apiResource('projects.members', ProjectMemberController::class)
        ->shallow()
        ->except(['show']);

    Route::apiResource('projects.default-headers', ProjectDefaultHeaderController::class)
        ->shallow()
        ->except(['show'])
        ->parameters(['default-headers' => 'projectDefaultHeader']);

    Route::apiResource('projects.integrations', ProjectIntegrationController::class)
        ->shallow()
        ->only(['index', 'store', 'destroy']);
    Route::post('integrations/{integration}/rotate-token', [ProjectIntegrationController::class, 'rotateToken']);
    // Personal sync codes (ADR 037 §2).
    Route::apiResource('integrations.user-tokens', IntegrationUserTokenController::class)
        ->shallow()
        ->only(['index', 'store', 'destroy'])
        ->parameters(['user-tokens' => 'userToken']);
    Route::post('user-tokens/{userToken}/rotate', [IntegrationUserTokenController::class, 'rotate']);
    // Each push source's stored contract (ADR 031 §6).
    Route::get('projects/{project}/source-environments', [IntegrationContractController::class, 'indexForProject']);
    Route::get('endpoints/{endpoint}/source-environments', [IntegrationContractController::class, 'indexForEndpoint']);
    Route::get('integrations/{integration}/readiness', [IntegrationContractController::class, 'readiness']);
    Route::get('integrations/{integration}/contracts/{contract}/removal-preview', [IntegrationContractController::class, 'removalPreview']);
    Route::delete('integrations/{integration}/contracts/{contract}', [IntegrationContractController::class, 'destroy']);

    // The OpenAPI file import (ADR 028 §1): the push's importer and 10 MB cap, as the signed-in user.
    Route::post('projects/{project}/openapi-import', [OpenApiImportController::class, 'store'])
        ->middleware(LimitSyncPayload::class);
    Route::post('openapi-import', [OpenApiImportController::class, 'storeIntoNewProject'])
        ->middleware(LimitSyncPayload::class);

    Route::apiResource('projects.folders', FolderController::class)
        ->shallow();
    Route::post('folders/{folder}/duplicate', [FolderController::class, 'duplicate']);

    Route::apiResource('projects.endpoints', EndpointController::class)
        ->shallow();
    Route::post('endpoints/{endpoint}/duplicate', [EndpointController::class, 'duplicate']);
    Route::patch('projects/{project}/endpoints/bulk-auth', [EndpointController::class, 'bulkUpdateAuth']);

    Route::get('projects/{project}/dtos', [RequestDTOController::class, 'indexForProject']);
    Route::get('endpoints/{endpoint}/dto', [RequestDTOController::class, 'show']);
    Route::post('endpoints/{endpoint}/dto', [RequestDTOController::class, 'store']);
    Route::put('dtos/{dto}', [RequestDTOController::class, 'update']);
    Route::delete('dtos/{dto}', [RequestDTOController::class, 'destroy']);

    Route::apiResource('endpoints.examples', EndpointExampleController::class)
        ->shallow();

    Route::get('endpoints/{endpoint}/history', [RequestHistoryEntryController::class, 'index']);
    Route::post('endpoints/{endpoint}/history', [RequestHistoryEntryController::class, 'store']);
    Route::delete('endpoints/{endpoint}/history', [RequestHistoryEntryController::class, 'clear']);

    Route::apiResource('projects.resources', ResourceController::class)
        ->shallow();
    Route::get('resources/{resource}/usages', [ResourceController::class, 'usages']);

    Route::apiResource('projects.environments', EnvironmentController::class)
        ->shallow();
    Route::post('projects/{project}/environments/deselect', [EnvironmentController::class, 'deselect']);
    Route::post('environments/{environment}/activate', [EnvironmentController::class, 'activate']);
    Route::post('environments/{environment}/duplicate', [EnvironmentController::class, 'duplicate']);

    Route::get('environments/{environment}/variables', [EnvironmentVariableController::class, 'index']);
    Route::post('environments/{environment}/variables', [EnvironmentVariableController::class, 'store']);
    Route::get('environment-variables/{variable}', [EnvironmentVariableController::class, 'show']);
    Route::put('environment-variables/{variable}', [EnvironmentVariableController::class, 'update']);
    Route::delete('environment-variables/{variable}', [EnvironmentVariableController::class, 'destroy']);

    // Auth areas and their logins (ADR 039). Any member reads them and switches their own login;
    // the rest needs the edit right (ADR 025).
    Route::apiResource('projects.auth-areas', AuthAreaController::class)
        ->shallow()
        ->parameters(['auth-areas' => 'authArea']);
    Route::apiResource('auth-areas.auth-logins', AuthLoginController::class)
        ->shallow()
        ->only(['store', 'update', 'destroy'])
        ->parameters(['auth-areas' => 'authArea', 'auth-logins' => 'authLogin']);
    Route::post('auth-logins/{authLogin}/activate', [AuthLoginController::class, 'activate']);

    Route::apiResource('projects.scenario-suites', ScenarioSuiteController::class)
        ->shallow()
        ->parameters(['scenario-suites' => 'suite']);
    Route::post('scenario-suites/{suite}/duplicate', [ScenarioSuiteController::class, 'duplicate']);
    // Undo after a delete: a deleted Workflow comes back with its steps and run history for a day.
    Route::post('scenario-suites/{suite}/restore', [ScenarioSuiteController::class, 'restore']);
    // Dismiss the note on a step sync detached from its deleted endpoint (ADR 037 §6.4).
    Route::post('scenario-suites/{suite}/steps/{step}/dismiss-detached', [ScenarioSuiteController::class, 'dismissDetached']);

    Route::get('scenario-suites/{suite}/runs', [ScenarioRunController::class, 'index']);
    Route::post('scenario-suites/{suite}/runs', [ScenarioRunController::class, 'store']);
    Route::get('scenario-runs/{run}', [ScenarioRunController::class, 'show']);

    Route::get('projects/{project}/variables', [ProjectVariableController::class, 'index']);
    Route::post('projects/{project}/variables', [ProjectVariableController::class, 'store']);
    Route::get('project-variables/{variable}', [ProjectVariableController::class, 'show']);
    Route::put('project-variables/{variable}', [ProjectVariableController::class, 'update']);
    Route::delete('project-variables/{variable}', [ProjectVariableController::class, 'destroy']);

    Route::apiResource('global-variables', GlobalVariableController::class)
        ->except(['show'])
        ->parameters(['global-variables' => 'globalVariable']);

    Route::apiResource('projects.variable-overrides', VariableOverrideController::class)
        ->shallow()
        ->except(['show'])
        ->parameters(['variable-overrides' => 'variableOverride']);

    Route::get('dtos/{dto}/fields', [FieldController::class, 'indexForDTO']);
    Route::post('dtos/{dto}/fields', [FieldController::class, 'storeForDTO']);
    Route::post('dtos/{dto}/fields/batch', [FieldController::class, 'storeBatchForDTO']);
    Route::get('resources/{resource}/fields', [FieldController::class, 'indexForResource']);
    Route::post('resources/{resource}/fields', [FieldController::class, 'storeForResource']);
    Route::post('resources/{resource}/fields/batch', [FieldController::class, 'storeBatchForResource']);
    Route::get('endpoints/{endpoint}/response-fields', [FieldController::class, 'indexForEndpoint']);
    Route::post('endpoints/{endpoint}/response-fields', [FieldController::class, 'storeForEndpoint']);
    Route::post('endpoints/{endpoint}/response-fields/batch', [FieldController::class, 'storeBatchForEndpoint']);
    Route::get('fields/{field}', [FieldController::class, 'show']);
    Route::put('fields/{field}', [FieldController::class, 'update']);
    Route::delete('fields/{field}', [FieldController::class, 'destroy']);

    Route::post('concurrency-fixtures', [ConcurrencyFixtureController::class, 'store']);
    Route::get('concurrency-fixtures/{concurrencyFixture}', [ConcurrencyFixtureController::class, 'show']);
    Route::post('concurrency-fixtures/{concurrencyFixture}/claim', [ConcurrencyFixtureController::class, 'claim']);
});
