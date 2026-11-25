<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreScenarioRunRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            /** @example 2026-11-24T09:30:00.000000Z */
            'started_at' => ['required', 'date'],
            /** @example 2026-11-24T09:30:00.000000Z */
            'finished_at' => ['required', 'date'],
            /** @example true */
            'passed' => ['sometimes', 'nullable', 'boolean'],
            /** @example [] */
            'thread_variables' => ['sometimes', 'nullable', 'array'],
            /** @example Staging */
            'environment_name' => ['sometimes', 'nullable', 'string', 'max:255'],

            /** @example [] */
            'steps' => ['required', 'array'],
            'steps.*.stepId' => ['required', 'string'],
            'steps.*.label' => ['required', 'string'],
            'steps.*.blocking' => ['sometimes', 'nullable', 'boolean'],
            // Client-written: the deleted endpoint the step was detached from when it ran (ADR 037 §6.4).
            'steps.*.detachedFrom' => ['sometimes', 'nullable', 'string', 'max:2100'],
            // Client-written: the login the step sent with, by name (ADR 039 §7), so a reopened run still shows it.
            'steps.*.loginName' => ['sometimes', 'nullable', 'string', 'max:255'],
            // Client-written: the request line the step sent (`METHOD url`), credentials masked, so a
            // failed step can show what was sent (UX-workflow-failed-step-no-response).
            'steps.*.request' => ['sometimes', 'nullable', 'array'],
            'steps.*.request.method' => ['required_with:steps.*.request', 'string', 'max:16'],
            'steps.*.request.url' => ['required_with:steps.*.request', 'string'],
            'steps.*.threads' => ['required', 'array'],
            'steps.*.threads.*.threadIndex' => ['required', 'integer', 'min:0'],
            'steps.*.threads.*.status' => ['required', 'string', Rule::in(['pending', 'running', 'success', 'error'])],
            'steps.*.threads.*.responseStatus' => ['sometimes', 'nullable', 'integer'],
            'steps.*.threads.*.durationMs' => ['sometimes', 'nullable', 'numeric'],
            'steps.*.threads.*.responseBody' => ['sometimes', 'nullable', 'string'],
            'steps.*.threads.*.firedAtMs' => ['sometimes', 'nullable', 'numeric'],
            'steps.*.threads.*.firedAtEpochMs' => ['sometimes', 'nullable', 'numeric'],

            'steps.*.assertionResults' => ['sometimes', 'nullable', 'array'],
            'steps.*.assertionResults.perThread' => ['sometimes', 'array'],
            'steps.*.assertionResults.perThread.*' => ['sometimes', 'array'],
            'steps.*.assertionResults.perThread.*.*.pass' => ['required', 'boolean'],
            'steps.*.assertionResults.perThread.*.*.label' => ['required', 'string'],
            'steps.*.assertionResults.batch' => ['sometimes', 'array'],
            'steps.*.assertionResults.batch.*.pass' => ['required', 'boolean'],
            'steps.*.assertionResults.batch.*.label' => ['required', 'string'],
        ];
    }
}
