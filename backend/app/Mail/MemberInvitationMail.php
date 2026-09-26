<?php

namespace App\Mail;

use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

class MemberInvitationMail extends Mailable
{
    public function __construct(
        public readonly string $memberName,
        public readonly string $projectName,
        public readonly string $inviterName,
        public readonly string $tempPassword,
    ) {}

    public function envelope(): Envelope
    {
        return new Envelope(
            subject: "You've been added to {$this->projectName}",
        );
    }

    public function content(): Content
    {
        return new Content(
            markdown: 'mail.member-invitation',
            with: [
                'loginUrl' => rtrim((string) config('app.frontend_url'), '/').'/login',
            ],
        );
    }
}
