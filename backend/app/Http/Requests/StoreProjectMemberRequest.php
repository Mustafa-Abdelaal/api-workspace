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
            'user_id' => ['required', 'string', Rule::exists('users', 'id')],
            'role' => ['required', 'string', Rule::in($assignableRoles)],
        ];
    }
}
