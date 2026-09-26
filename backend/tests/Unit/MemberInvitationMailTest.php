<?php

namespace Tests\Unit;

use App\Mail\MemberInvitationMail;
use Tests\TestCase;

class MemberInvitationMailTest extends TestCase
{
    public function test_user_supplied_values_render_verbatim_even_with_markdown_characters(): void
    {
        $password = 'a*b*_c_`d`\\e[f](g)<h>&#1';
        $memberName = 'Jo *Q*';
        $inviterName = 'Priya [Owner](https://example.test)';
        $projectName = '*Beta* API';

        $mail = new MemberInvitationMail($memberName, $projectName, $inviterName, $password);

        foreach ([$password, $memberName, $inviterName, $projectName] as $value) {
            $mail->assertSeeInHtml($value)->assertSeeInText($value);
        }
        $mail->assertDontSeeInHtml('<em>', false)->assertDontSeeInHtml('href="https://example.test"', false);
    }
}
