'use client';
import {moduleCategories} from '@/lib/module-presentation';
import {welcomePrice,type WelcomeOffer} from '@/lib/welcome-catalog';
import {WorkspaceIcon as Icon} from '../ui/workspace-icon';

const guidance:Record<string,[string,string]>={
 website:['Build a better first impression','Website, editing, languages and customer accounts.'],
 visibility:['Help people find you','Search, useful content and a clear local presence.'],
 sales:['Keep enquiries moving','Customer records, quotes, payments and follow-up.'],
 messaging:['Make communication easier','Messages, approved assistants and staff handoff.'],
 commerce:['Take an order or booking','Menus, checkout, reservations and appointments.'],
 members:['Bring customers back','Loyalty, memberships and member experiences.'],
 team:['Support your team','People, scheduling, finance and administration.'],
 automation:['Connect the useful information','Measurement, data and reviewed workflow options.'],
 care:['Keep the delivered system working','Hosting, access, backups and ongoing support.'],
};
export function ModuleGuidance({onChoose}:{onChoose:(category:string)=>void}){
 return <div className="dg-guidance"><p className="we-eyebrow">START WITH THE RESULT YOU NEED</p><h2>What would help your business?</h2><p>Choose one direction. Then review its modules, one example at a time, and add only what fits.</p><div className="dg-guidance-grid">{moduleCategories.map(c=><button key={c.id} onClick={()=>onChoose(c.id)}><small>{c.title}</small><strong>{guidance[c.id][0]}</strong><span>{guidance[c.id][1]}</span><b aria-hidden="true">↗</b></button>)}</div></div>;
}
export function DeliveryOverview({partner,selected,disabled,onSelect,onContract,onExplore}:{partner?:WelcomeOffer;selected:boolean;disabled:boolean;onSelect:()=>void;onContract:()=>void;onExplore:(category:string)=>void}){
 return <section className="dg-overview"><div className="dg-hero"><div><p className="we-eyebrow">FROM THE FIRST CONVERSATION TO HANDOVER</p><h2>A useful website.<br/><em>The support to make it yours.</em></h2><p>We help you choose the right scope, build the experience, connect agreed tools and show your team how to use it. One clear plan, with people available when you need help.</p><button className="we-button dark" onClick={onContract}>See the 30-day agreement <Icon name="arrow" size={17}/></button><small>Implementation plan and contract showcase · Lietuvių / English</small></div><aside className="dg-kit-card"><span>BROADER KIT · WEBSITE & EXISTING FOUNDATIONS</span><h3>{partner?welcomePrice(partner):'Reviewed project quote'}</h3><p>Owner editing, the agreed website and the kit’s existing customer and restaurant foundations. All existing foundations marked as in or partly in the kit are included. Each remaining extension is listed separately.</p><ul><li>30-day implementation plan</li><li>50% before work · 50% after acceptance</li><li>Training, handover and 30 days of support after final payment</li></ul>{partner&&<button className="we-button light" disabled={disabled||!partner.enabled} onClick={onSelect}>{selected?'Remove Broader kit':'Select Broader kit'}</button>}<small>The signed scope confirms the features, supported runtime and price. Provider usage and extensions are agreed separately.</small></aside></div><div className="dg-services">{[
 ['01','Understand & agree','We review your business, priorities and existing project. You approve the deliverables, price and acceptance checks.'],
 ['02','Design & build','We create or improve your website, content and owner editing, then adapt the selected customer workflows.'],
 ['03','Connect & verify','We configure agreed integrations with your permission and check the complete journey with your team.'],
 ['04','Hand over & support','You receive your accounts, agreed files, instructions and training, with a clear route for questions and fixes.'],
 ].map(([n,title,copy])=><article key={n}><span>{n}</span><h3>{title}</h3><p>{copy}</p></article>)}</div><div className="dg-support"><div><p className="we-eyebrow">A CLEAR ROUTE AFTER DELIVERY</p><h2>Help while you settle in.</h2><p>Small adjustments within the agreed scope, tutorials and review of reported blockers are included for 30 days after final payment. We agree a resolution time for each issue.</p></div><div><strong>Your accounts and a practical handover</strong><p>Domain, hosting and provider accounts stay yours. After settlement, we hand over the agreed code, backup and instructions, with up to 60 minutes of training.</p><strong>Optional ongoing care</strong><p>Monitoring, maintenance and new features can be arranged separately. The delivered work also has a separate two-month technical warranty from acceptance.</p></div></div><details className="dg-exploration"><summary><span><small>WHEN YOU ARE READY</small><strong>Explore what your business can do</strong><span>Open a guided selection of capabilities</span></span><b aria-hidden="true">+</b></summary><ModuleGuidance onChoose={onExplore}/></details><div className="dg-next"><span>Next · agree how the work is delivered</span><button className="we-button dark" onClick={onContract}>30-day plan & contract <Icon name="arrow" size={17}/></button></div></section>;
}
