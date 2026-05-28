<?php

use App\Http\Controllers\AuthController;
use App\Http\Controllers\EndpointController;
use App\Http\Controllers\EndpointExampleController;
use App\Http\Controllers\FieldController;
use App\Http\Controllers\FolderController;
use App\Http\Controllers\ProjectController;
use App\Http\Controllers\ProjectMemberController;
use App\Http\Controllers\RequestDTOController;
use App\Http\Controllers\ResourceController;
use App\Http\Controllers\TeamController;
use Illuminate\Support\Facades\Route;

Route::prefix('auth')->group(function () {
    Route::post('register', [AuthController::class, 'register']);
    Route::post('login', [AuthController::class, 'login']);
});

Route::middleware('auth:sanctum')->group(function () {
    Route::prefix('auth')->group(function () {
        Route::post('logout', [AuthController::class, 'logout']);
        Route::get('me', [AuthController::class, 'me']);
    });

    Route::get('teams', [TeamController::class, 'index']);

    Route::apiResource('projects', ProjectController::class);

    Route::apiResource('projects.members', ProjectMemberController::class)
        ->shallow()
        ->except(['show']);

    Route::apiResource('projects.folders', FolderController::class)
        ->shallow();

    Route::apiResource('projects.endpoints', EndpointController::class)
        ->shallow();

    Route::get('endpoints/{endpoint}/dto', [RequestDTOController::class, 'show']);
    Route::post('endpoints/{endpoint}/dto', [RequestDTOController::class, 'store']);
    Route::put('dtos/{dto}', [RequestDTOController::class, 'update']);
    Route::delete('dtos/{dto}', [RequestDTOController::class, 'destroy']);

    Route::apiResource('endpoints.examples', EndpointExampleController::class)
        ->shallow();

    Route::apiResource('projects.resources', ResourceController::class)
        ->shallow();

    Route::get('dtos/{dto}/fields', [FieldController::class, 'indexForDTO']);
    Route::post('dtos/{dto}/fields', [FieldController::class, 'storeForDTO']);
    Route::get('resources/{resource}/fields', [FieldController::class, 'indexForResource']);
    Route::post('resources/{resource}/fields', [FieldController::class, 'storeForResource']);
    Route::get('fields/{field}', [FieldController::class, 'show']);
    Route::put('fields/{field}', [FieldController::class, 'update']);
    Route::delete('fields/{field}', [FieldController::class, 'destroy']);
});
