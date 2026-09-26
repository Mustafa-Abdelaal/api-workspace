<?php

namespace App\Http\Requests;

use App\Enums\ProjectRole;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateProjectMemberRequest extends FormRequest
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
            'role' => ['required_without:can_edit', 'string', Rule::in($assignableRoles)],
            'can_edit' => ['required_without:role', 'boolean'],
        ];
    }
}
