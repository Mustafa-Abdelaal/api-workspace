<?php

namespace App\Http\Requests;

use App\Enums\ProjectRole;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreProjectMemberRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $assignableRoles = array_map(
            fn (ProjectRole $r) => $r->value,
            array_filter(ProjectRole::cases(), fn (ProjectRole $r) => $r !== ProjectRole::Owner)
        );

        return [
            'user_id' => ['required_without_all:name,email', 'nullable', 'string', Rule::exists('users', 'id')],
            'name' => ['required_with:email', 'nullable', 'string', 'max:255'],
            'email' => ['required_without:user_id', 'nullable', 'string', 'email', 'max:255', Rule::unique('users', 'email')],
            'role' => ['required', 'string', Rule::in($assignableRoles)],
            'can_edit' => ['sometimes', 'boolean'],
        ];
    }
}
