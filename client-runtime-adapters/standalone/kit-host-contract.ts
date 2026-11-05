/** Type contract of the client-kit modules that the standalone route templates import (`@/lib/auth`, `@/lib/growth-modules`).
 * It exists only so the root typecheck checks the templates against the host API they rely on; it is never copied into a kit,
 * where the real modules provide these functions. Keep it in step with the Node kit's auth and module guard. */
export type KitPermission='orders'|'content'|'customers'|'settings'|'users'|'menu'|'media'|'help';
export declare function can(permission:KitPermission):Promise<boolean>;
export declare function isAdmin():Promise<boolean>;
export declare function cmsActor():Promise<string>;
export declare function requireClientModule(id:string):Response|null;
