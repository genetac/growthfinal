<?php
/**
 * Route table beyond the public API (see Alma\Router::ROUTES).
 * Same URLs as src/app/api/** in the Next.js build.
 */
declare(strict_types=1);

use Alma\Router as R;

// ---- admin: session & staff
R::add('GET', '#^/api/admin/session$#', 'AdminApi::session');
R::add('POST', '#^/api/admin/session$#', 'AdminApi::sessionPost');
R::add('POST', '#^/api/admin/login$#', 'AdminApi::login');
R::add('POST', '#^/api/admin/logout$#', 'AdminApi::logout');
R::add('GET', '#^/api/admin/staff$#', 'AdminApi::staffList');
R::add('PUT', '#^/api/admin/staff$#', 'AdminApi::staffSave');
// ---- admin: settings, help, preview, e-mail, publishing
R::add('GET', '#^/api/admin/settings$#', 'AdminApi::settingsGet');
R::add('PUT', '#^/api/admin/settings$#', 'AdminApi::settingsPut');
R::add('GET', '#^/api/admin/bootstrap$#', 'AdminApi::bootstrap');
R::add('GET', '#^/api/admin/preview$#', 'AdminApi::preview');
R::add('GET', '#^/api/admin/help$#', 'AdminApi::helpList');
R::add('POST', '#^/api/admin/help$#', 'AdminApi::helpCreate');
R::add('PUT', '#^/api/admin/help$#', 'AdminApi::helpUpdate');
R::add('GET', '#^/api/admin/help/attachment$#', 'AdminApi::helpAttachmentGet');
R::add('POST', '#^/api/admin/help/attachment$#', 'AdminApi::helpAttachmentPost');
R::add('POST', '#^/api/admin/email-preview$#', 'AdminApi::emailPreview');
R::add('POST', '#^/api/admin/email-test$#', 'AdminApi::emailTest');
R::add('GET', '#^/api/admin/publish$#', 'AdminApi::publishStatus');
R::add('POST', '#^/api/admin/publish$#', 'AdminApi::publishNow');
R::add('GET', '#^/api/build/snapshot$#', 'AdminApi::snapshot');
// ---- admin: content
R::add('GET', '#^/api/admin/cms$#', 'CmsApi::get');
R::add('POST', '#^/api/admin/cms$#', 'CmsApi::create');
R::add('PUT', '#^/api/admin/cms$#', 'CmsApi::put');
R::add('GET', '#^/api/admin/content$#', 'CmsApi::contentGet');
R::add('PUT', '#^/api/admin/content$#', 'CmsApi::contentPut');
R::add('GET', '#^/api/admin/menu$#', 'CmsApi::menuGet');
R::add('POST', '#^/api/admin/menu$#', 'CmsApi::menuPost');
R::add('PATCH', '#^/api/admin/menu$#', 'CmsApi::menuPatch');
R::add('DELETE', '#^/api/admin/menu$#', 'CmsApi::menuDelete');
R::add('GET', '#^/api/admin/articles$#', 'CmsApi::articlesGet');
R::add('POST', '#^/api/admin/articles$#', 'CmsApi::articlesPost');
R::add('PUT', '#^/api/admin/articles/([A-Za-z0-9_-]+)$#', 'CmsApi::articlePut');
R::add('DELETE', '#^/api/admin/articles/([A-Za-z0-9_-]+)$#', 'CmsApi::articleDelete');
R::add('GET', '#^/api/admin/media$#', 'CmsApi::mediaGet');
R::add('PATCH', '#^/api/admin/media$#', 'CmsApi::mediaPatch');
R::add('POST', '#^/api/admin/upload$#', 'CmsApi::upload');
// ---- admin: AI assistant (owner's own key, proposals only)
R::add('GET', '#^/api/admin/ai$#', 'AiApi::get');
R::add('PUT', '#^/api/admin/ai$#', 'AiApi::put');
R::add('POST', '#^/api/admin/ai$#', 'AiApi::post');
// ---- admin: orders, kitchen, devices, branches
R::add('GET', '#^/api/admin/customers$#', 'CustomersApi::list');
R::add('GET', '#^/api/admin/orders$#', 'OrdersApi::list');
R::add('PATCH', '#^/api/admin/orders/([A-Za-z0-9_-]+)$#', 'OrdersApi::patch');
R::add('DELETE', '#^/api/admin/orders/([A-Za-z0-9_-]+)$#', 'OrdersApi::delete');
R::add('GET', '#^/api/admin/overview$#', 'OrdersApi::overview');
R::add('GET', '#^/api/admin/kitchen$#', 'OrdersApi::kitchen');
R::add('PUT', '#^/api/admin/kitchen$#', 'OrdersApi::kitchenViewPut');
R::add('GET', '#^/api/admin/push$#', 'OrdersApi::pushGet');
R::add('POST', '#^/api/admin/push$#', 'OrdersApi::pushPost');
R::add('DELETE', '#^/api/admin/push$#', 'OrdersApi::pushDelete');
R::add('GET', '#^/api/admin/locations$#', 'OrdersApi::locationsGet');
R::add('POST', '#^/api/admin/locations$#', 'OrdersApi::locationsPost');
R::add('PUT', '#^/api/admin/locations$#', 'OrdersApi::locationsPut');
R::add('DELETE', '#^/api/admin/locations$#', 'OrdersApi::locationsDelete');
// ---- admin: loyalty & CRM
R::add('GET', '#^/api/admin/loyalty$#', 'LoyaltyApi::get');
R::add('PUT', '#^/api/admin/loyalty$#', 'LoyaltyApi::put');
R::add('POST', '#^/api/admin/loyalty$#', 'LoyaltyApi::post');
R::add('GET', '#^/api/admin/crm/winback$#', 'LoyaltyApi::winbackGet');
R::add('POST', '#^/api/admin/crm/winback$#', 'LoyaltyApi::winbackPost');
R::add('GET', '#^/api/admin/engagement$#', 'EngagementApi::get');
R::add('POST', '#^/api/admin/engagement$#', 'EngagementApi::post');
R::add('GET', '#^/api/cron/winback$#', 'LoyaltyApi::cron');
R::add('POST', '#^/api/cron/engagement-reconcile$#', 'LoyaltyApi::cronReconcile');
R::add('POST', '#^/api/cron/retention$#', 'LoyaltyApi::cronRetention');
R::add('POST', '#^/api/cron/campaigns$#', 'LoyaltyApi::cronCampaigns');
R::add('GET', '#^/api/unsubscribe$#', 'UnsubscribeApi::get');
R::add('POST', '#^/api/unsubscribe$#', 'UnsubscribeApi::post');
R::add('POST', '#^/api/cron/winback$#', 'LoyaltyApi::cron');
// ---- customers (/mano)
R::add('POST', '#^/api/auth/login$#', 'CustomerApi::login');
R::add('POST', '#^/api/auth/register$#', 'CustomerApi::register');
R::add('POST', '#^/api/auth/logout$#', 'CustomerApi::logout');
R::add('GET', '#^/api/me/orders$#', 'CustomerApi::orders');
R::add('GET', '#^/api/me/loyalty$#', 'CustomerApi::loyalty');
R::add('POST', '#^/api/me/redeem$#', 'CustomerApi::redeem');
R::add('POST', '#^/api/me/loyalty/enrol$#', 'CustomerApi::enrol');
R::add('POST', '#^/api/me/erase$#', 'CustomerApi::erase');
R::add('GET', '#^/api/me/newsletter$#', 'CustomerApi::newsletterGet');
R::add('POST', '#^/api/me/newsletter$#', 'CustomerApi::newsletterPost');
R::add('GET', '#^/api/me/push$#', 'CustomerApi::pushGet');
R::add('POST', '#^/api/me/push$#', 'CustomerApi::pushPost');
R::add('DELETE', '#^/api/me/push$#', 'CustomerApi::pushDelete');

// Durable delivery inspection and recipient-specific recovery.
R::add('GET', '#^/api/admin/outbox$#', 'OutboxApi::get');
R::add('POST', '#^/api/admin/outbox$#', 'OutboxApi::post');
