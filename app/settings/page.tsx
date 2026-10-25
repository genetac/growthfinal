import { redirect } from 'next/navigation';
import { chatGPTSignInPath, getChatGPTUser } from '../chatgpt-auth';
import { runtimeValue } from '@/lib/runtime';
import { WorkspaceSettings } from './workspace-settings';
export const dynamic = 'force-dynamic';
export default async function SettingsPage() {
  const user = await getChatGPTUser();
  if (!user && runtimeValue('GROWTH_OS_REQUIRE_AUTH').toLowerCase() === 'true') redirect(chatGPTSignInPath('/settings'));
  return <WorkspaceSettings />;
}
