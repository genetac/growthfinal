import {redirect} from 'next/navigation';
import {getChatGPTUser,chatGPTSignInPath} from '../chatgpt-auth';
import {runtimeValue} from '@/lib/runtime';
import {CommercialWorkspace} from '../commercial-workspace';
export const metadata={title:'Growth OS — System Administration'};
export const dynamic='force-dynamic';
export default async function AdminPage(){const user=await getChatGPTUser();if(!user&&runtimeValue('GROWTH_OS_REQUIRE_AUTH').toLowerCase()==='true')redirect(chatGPTSignInPath('/admin'));return <CommercialWorkspace/>;}
