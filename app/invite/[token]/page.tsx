import Link from "next/link";
import { requireChatGPTUser } from "../../chatgpt-auth";
import { InviteClient } from "./invite-client";

export const dynamic = "force-dynamic";

export default async function InvitationPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const user = await requireChatGPTUser(`/invite/${token}`);
  return (
    <main className="invite-page">
      <Link className="launch-brand" href="/"><span>GO</span><strong>Growth OS</strong></Link>
      <section>
        <p className="eyebrow">Agency workspace invitation</p>
        <h1>Join the growth operating system.</h1>
        <p>Signed in as <strong>{user.email}</strong>. Access is granted only when this matches the invited email.</p>
        <InviteClient token={token} />
      </section>
    </main>
  );
}
