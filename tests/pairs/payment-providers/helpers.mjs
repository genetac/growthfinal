// Shared fixtures of the payment-providers pair. The credential values are fixtures for scripted responses only.
export const paypalEnv={PAYPAL_CLIENT_ID:'paypal-client-fixture',PAYPAL_CLIENT_SECRET:'paypal-secret-fixture',PAYPAL_WEBHOOK_ID:'WH-fixture'};
export const setup={defaultProvider:'paypal',paypalMode:'sandbox',successUrl:'https://shop.example.test/paid',cancelUrl:'https://shop.example.test/cart'};
export const token={status:200,json:{access_token:'A21-fixture-token',token_type:'Bearer',expires_in:32400}};
export const k=n=>'provider-key-'+String(n).padStart(8,'0');
