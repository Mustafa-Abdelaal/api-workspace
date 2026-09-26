<x-mail::message>
{{-- Names and the password are user-supplied, so they sit in raw HTML blocks, which Markdown
     never parses: a `*`, `_` or `[` in them renders as typed instead of as formatting. --}}
<h1>Hi {{ $memberName }},</h1>

<p>{{ $inviterName }} added you to <strong>{{ $projectName }}</strong> on {{ config('app.name') }} and created an account for you.</p>

Sign in with this email address and your temporary password:

<x-mail::panel>
<p style="font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 16px;">{{ $tempPassword }}</p>
</x-mail::panel>

<x-mail::button :url="$loginUrl">
Sign in
</x-mail::button>

The first time you sign in, you'll be asked to choose your own password.

If you weren't expecting this, you can ignore this email.
</x-mail::message>
