import { publicWelcomeCatalog } from '@/lib/welcome-intake';
import { WelcomeExperience } from './welcome-experience';
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Growth OS — A practical plan for your business', description: 'Explore reviewed website, research and integration services. Build a clear roadmap and request professional support.', robots: { index: false, follow: false }, referrer: 'no-referrer' };
export default async function WelcomePage({ searchParams }: {
    searchParams: Promise<{
        offer?: string | string[];
    }>;
}) {
    const params = await searchParams;
    let catalog: Awaited<ReturnType<typeof publicWelcomeCatalog>> | null = null;
    try {
        catalog = await publicWelcomeCatalog(typeof params.offer === 'string' ? params.offer : undefined);
    }
    catch { }
    if (!catalog)
        return <main className="we-expired"><h1>This offer link needs refreshing.</h1><p>Its access or availability changed. Ask your professional for a new link, or explore the starting-price guide.</p><a href="/welcome">Explore Growth OS →</a></main>;
    return <WelcomeExperience offers={catalog.offers} catalogHash={catalog.catalogHash} token={catalog.live ? catalog.token : ''} live={catalog.live}/>;
}
