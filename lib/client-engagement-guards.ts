/** Policy for the shared customer-value endpoint in generated client kits.
 * Unknown actions and approval subjects fail closed. The original endpoint still
 * performs its normal authentication, permissions, consent and approval checks. */
export const crmActions = ['review-resolve','merge-plan','merge-request','merge','mail-service-save','mail-service-test','consent-record','suppress-address','marketing-settings','campaign-create','campaign-dry-run','campaign-approve','campaign-send','campaign-cancel','backfill-contacts'] as const;
export const loyaltyActions = ['import-config','adjust','use-voucher','cancel-voucher','enrol','integrity','resolve-attention','simulate','owner-estimates','stamp-reward-name','reward-wording','activity-preview','activity-record','activity-correct','order-refund','order-explain','reward-tier','tier-override-request','tier-override-cancel','referral-release-request','referral-cancel','tier-settings','referral-settings'] as const;
export const sharedActions = ['erase','erase-user','member-export','contact-search'] as const;
export const crmApprovalSubjects = ['balance_transfer','bulk_import'] as const;
export const loyaltyApprovalSubjects = ['adjustment','redemption','manual_activity','tier_override','referral_release'] as const;

export function engagementRequirement(action:string, subject?:string|null):'crm'|'loyalty'|'customer-value'|'denied' {
  if(action==='decide') return (crmApprovalSubjects as readonly string[]).includes(subject||'')?'crm':(loyaltyApprovalSubjects as readonly string[]).includes(subject||'')?'loyalty':'denied';
  if((crmActions as readonly string[]).includes(action))return 'crm';
  if((loyaltyActions as readonly string[]).includes(action))return 'loyalty';
  if((sharedActions as readonly string[]).includes(action))return 'customer-value';
  return 'denied';
}

function replaceOnce(source:string, old:string, next:string, label:string):string {
  const start=source.indexOf(old);
  if(start<0||source.indexOf(old,start+old.length)>=0)throw Error('Review the changed '+label+' before generating a client kit.');
  return source.slice(0,start)+next+source.slice(start+old.length);
}

/** Inject the module check inside the existing authenticated endpoint. */
export function guardNodeEngagement(source:string):string {
  let s="import {requireClientModule,requireClientEngagementAction,filterClientEngagement} from '@/lib/growth-modules';\n"+source;
  s=replaceOnce(s,'export async function GET() {','export async function GET() {\n  const moduleDisabled=requireClientModule(\'customer-value\');if(moduleDisabled)return moduleDisabled;','Node engagement GET');
  s=replaceOnce(s,'  return NextResponse.json({\n    termsVersion: TERMS_VERSION,','  return NextResponse.json(filterClientEngagement({\n    termsVersion: TERMS_VERSION,','Node engagement response');
  s=replaceOnce(s,'  });\n}\n\nexport async function POST(req: NextRequest) {','  }));\n}\n\nexport async function POST(req: NextRequest) {','Node engagement response end');
  s=replaceOnce(s,'  const action = String(b.action || "");\n  const { engine, contacts } = await runtime();','  const action = String(b.action || "");\n  const { engine, contacts } = await runtime();\n  const moduleDisabled=requireClientEngagementAction(action,action==="decide"?engine.approval(String(b.approvalId || ""))?.subject:undefined);if(moduleDisabled)return moduleDisabled;','Node engagement action');
  return s;
}

export function nodeModuleGuardSource(enabled:readonly string[]):string {
  return `const enabled=new Set(${JSON.stringify(enabled)});
const crmActions=new Set(${JSON.stringify(crmActions)}),loyaltyActions=new Set(${JSON.stringify(loyaltyActions)}),sharedActions=new Set(${JSON.stringify(sharedActions)});
const crmApprovals=new Set(${JSON.stringify(crmApprovalSubjects)}),loyaltyApprovals=new Set(${JSON.stringify(loyaltyApprovalSubjects)});
export function clientModuleEnabled(id:string){return id==='orders'?(enabled.has('pickup')||enabled.has('reservations')):id==='customer-value'?(enabled.has('crm')||enabled.has('loyalty')):enabled.has(id);}
export function requireClientModule(id:string){return clientModuleEnabled(id)?null:Response.json({error:'This module is not enabled for this client.'},{status:404});}
function approvalModule(subject:string|undefined){return crmApprovals.has(subject||'')?'crm':loyaltyApprovals.has(subject||'')?'loyalty':'denied';}
export function requireClientEngagementAction(action:string,subject?:string){const module=action==='decide'?approvalModule(subject):crmActions.has(action)?'crm':loyaltyActions.has(action)?'loyalty':sharedActions.has(action)?'customer-value':'denied';return requireClientModule(module);}
export function filterClientEngagement(value:Record<string,unknown>){const out:Record<string,unknown>={...value,enabledModules:{crm:enabled.has('crm'),loyalty:enabled.has('loyalty')}};
 if(!enabled.has('crm')){for(const k of ['marketing','mail'])delete out[k];out.review=[];}
 if(!enabled.has('loyalty')){for(const k of ['termsVersion','programs','boot','estimates','launch','restricted','config','verificationKeyConfigured','coverage','manual','tiers','referrals','wording'])delete out[k];out.attention=[];out.vouchers=[];out.liability={};}
 if(Array.isArray(out.approvals))out.approvals=out.approvals.filter((a:any)=>clientModuleEnabled(approvalModule(a.subject)));
 return out;}
`;
}

/** Same checks for the PHP endpoint, after its existing staff permission check. */
export function guardPhpEngagement(source:string):string {
  let s=replaceOnce(source,"        Auth::require('customers');\n        $engine = Runtime::engine(); $contacts = Runtime::contacts();","        Auth::require('customers');\n        \\Alma\\GrowthModules::requireModule('customer-value');\n        $engine = Runtime::engine(); $contacts = Runtime::contacts();",'PHP engagement GET');
  s=replaceOnce(s,"        Http::ok([\n            'termsVersion'","        Http::ok(\\Alma\\GrowthModules::engagementView([\n            'termsVersion'",'PHP engagement response');
  s=replaceOnce(s,"        ]);\n    }\n\n    private static function wording()","        ]));\n    }\n\n    private static function wording()",'PHP engagement response end');
  s=replaceOnce(s,"        $engine = Runtime::engine(); $contacts = Runtime::contacts();\n        $st = Auth::state();","        $engine = Runtime::engine(); $contacts = Runtime::contacts();\n        \\Alma\\GrowthModules::engagementAction($action, $action === 'decide' ? ($engine->approval((string)($b['approvalId'] ?? ''))['subject'] ?? null) : null);\n        $st = Auth::state();",'PHP engagement action');
  return s;
}

/** A generic client must import its own signed program before loyalty can be
 * enabled or a member enrolled. Never identify it as a restaurant by default. */
export function guardGeneralNodeRuntime(source:string):string {
  const s=replaceOnce(source,'    businessType: imported?.businessType ?? "restaurant",','    businessType: imported?.businessType ?? "general",','Node business type');
  const old='export async function loyaltySettings(): Promise<LoyaltySettings> {\n  return { ...LOYALTY_DEFAULTS, ...((await getSetting<Partial<LoyaltySettings>>("loyalty")) || {}) };\n}';
  const next=`export async function generalProgramsReady():Promise<boolean>{const c=await getSetting<{programs?:{key:string}[];payloadSha256?:string;importedAt?:string;importedBy?:string}>("engagement:config");return !!(c?.payloadSha256&&/^[a-f0-9]{64}$/.test(c.payloadSha256)&&c.importedAt&&c.importedBy&&Array.isArray(c.programs)&&c.programs.some(p=>p?.key==="points")&&c.programs.some(p=>p?.key==="stamps"));}
export async function loyaltySettings(): Promise<LoyaltySettings> {
  const saved={ ...LOYALTY_DEFAULTS, ...((await getSetting<Partial<LoyaltySettings>>("loyalty")) || {}) };
  return {...saved,enabled:saved.enabled&&await generalProgramsReady()};
}`;
  return replaceOnce(s,old,next,'Node loyalty settings');
}
export function guardGeneralNodeLoyalty(source:string):string {
  const s=replaceOnce(source,'export async function setLoyaltyConfig(patch: Partial<LoyaltyConfig>): Promise<LoyaltyConfig> {','export async function setLoyaltyConfig(patch: Partial<LoyaltyConfig>): Promise<LoyaltyConfig> {\n  if(patch.enabled===true&&!(await (await import("./engagement-runtime")).generalProgramsReady()))throw new Error("Import an approved signed program before enabling loyalty.");','Node loyalty activation');
  return replaceOnce(s,'export async function enrolMember(userId: string | null, input: { contactId?: string; adultConfirmed: boolean; consent: boolean; by?: string; referralCode?: string }) {','export async function enrolMember(userId: string | null, input: { contactId?: string; adultConfirmed: boolean; consent: boolean; by?: string; referralCode?: string }) {\n  if(!(await (await import("./engagement-runtime")).generalProgramsReady()))throw new Error("Import an approved signed program before enrolling members.");','Node loyalty enrolment');
}
export function guardGeneralPhpRuntime(source:string):string {
  const s=replaceOnce(source,"'businessType' => $imp['businessType'] ?? 'restaurant'","'businessType' => $imp['businessType'] ?? 'general'",'PHP business type');
  const old="    public static function loyaltySettings(): array\n    {\n        $saved = Settings::get('loyalty');\n        return array_merge(self::LOYALTY_DEFAULTS, is_array($saved) ? $saved : []);\n    }";
  const next="    public static function generalProgramsReady(): bool\n    {\n        $c = self::importedConfig(); $programs = $c['programs'] ?? []; $keys = is_array($programs) ? array_column($programs, 'key') : [];\n        return preg_match('/^[a-f0-9]{64}$/', (string)($c['payloadSha256'] ?? '')) === 1 && !empty($c['importedAt']) && !empty($c['importedBy']) && in_array('points', $keys, true) && in_array('stamps', $keys, true);\n    }\n\n    public static function loyaltySettings(): array\n    {\n        $saved = Settings::get('loyalty'); $settings = array_merge(self::LOYALTY_DEFAULTS, is_array($saved) ? $saved : []);\n        $settings['enabled'] = (bool)$settings['enabled'] && self::generalProgramsReady(); return $settings;\n    }";
  return replaceOnce(s,old,next,'PHP loyalty settings');
}
export function guardGeneralPhpLoyalty(source:string):string {
  const s=replaceOnce(source,'    public static function setConfig(array $patch): array\n    {','    public static function setConfig(array $patch): array\n    {\n        if (($patch[\'enabled\'] ?? false) === true && !Runtime::generalProgramsReady()) throw new HttpError(400, \'Import an approved signed program before enabling loyalty.\');','PHP loyalty activation');
  return replaceOnce(s,'    public static function enrolMember(?string $userId, array $in): array\n    {','    public static function enrolMember(?string $userId, array $in): array\n    {\n        if (!Runtime::generalProgramsReady()) throw new HttpError(400, \'Import an approved signed program before enrolling members.\');','PHP loyalty enrolment');
}

export function phpEngagementMethods():string {
  return `
 public static function enabled(string $id):bool { $m=json_decode((string)file_get_contents(ALMA_APP_DIR.'/growth-client.manifest.json'),true);$e=$m['enabledModules']??[];return $id==='orders'?(in_array('pickup',$e,true)||in_array('reservations',$e,true)):($id==='customer-value'?(in_array('crm',$e,true)||in_array('loyalty',$e,true)):in_array($id,$e,true)); }
 public static function requireModule(string $id):void {if(!self::enabled($id))throw new HttpError(404,'Module not enabled.');}
 private static function approvalModule(?string $subject):string {$crm=json_decode('${JSON.stringify(crmApprovalSubjects)}',true);$loyalty=json_decode('${JSON.stringify(loyaltyApprovalSubjects)}',true);return in_array($subject,$crm,true)?'crm':(in_array($subject,$loyalty,true)?'loyalty':'denied');}
 public static function engagementAction(string $action,?string $subject):void {$crm=json_decode('${JSON.stringify(crmActions)}',true);$loyalty=json_decode('${JSON.stringify(loyaltyActions)}',true);$shared=json_decode('${JSON.stringify(sharedActions)}',true);$module=$action==='decide'?self::approvalModule($subject):(in_array($action,$crm,true)?'crm':(in_array($action,$loyalty,true)?'loyalty':(in_array($action,$shared,true)?'customer-value':'denied')));self::requireModule($module);}
 public static function engagementView(array $v):array {$v['enabledModules']=['crm'=>self::enabled('crm'),'loyalty'=>self::enabled('loyalty')];if(!self::enabled('crm')){unset($v['marketing'],$v['mail']);$v['review']=[];}if(!self::enabled('loyalty')){foreach(['termsVersion','programs','boot','estimates','launch','restricted','config','verificationKeyConfigured','coverage','manual','tiers','referrals','wording'] as $k)unset($v[$k]);$v['attention']=[];$v['vouchers']=[];$v['liability']=new \\stdClass();}$v['approvals']=array_values(array_filter($v['approvals']??[],fn($a)=>self::enabled(self::approvalModule($a['subject']??null))));return $v;}
`;
}
