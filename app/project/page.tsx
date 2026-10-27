import {ProjectStatusPanel} from './project-status';
export const dynamic='force-dynamic';
export const metadata={title:'Your project — Growth OS',robots:{index:false,follow:false},referrer:'no-referrer'};
export default async function ProjectStatusPage({searchParams}:{searchParams:Promise<{access?:string|string[]}>}){const params=await searchParams;return <main className="po-status-page">{typeof params.access==='string'?<ProjectStatusPanel token={params.access}/>:<section><h1>Your private project status</h1><p>Open the status link provided with your project request.</p><a href="/welcome">Delivery and support →</a></section>}</main>;}
