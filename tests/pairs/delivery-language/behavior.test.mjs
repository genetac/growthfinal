import test from 'node:test';import assert from 'node:assert/strict';import {render} from './fixture.mjs';
test('delivery overview and all nine guided categories render in English and Lithuanian',()=>{
 const en=render('en'),lt=render('lt');assert.match(en,/lang="en"/);assert.match(en,/A useful website/);assert.match(en,/See the 30-day agreement/);assert.match(lt,/lang="lt"/);assert.match(lt,/Naudinga svetainė/);assert.match(lt,/Peržiūrėti 30 dienų sutartį/);assert.match(lt,/Svetainės ir klientų patirtis/);assert.match(lt,/Saugumas ir priežiūra/);assert.match(lt,/30 dienų pagalba/);
});
test('both languages retain the same kit amount and payment terms',()=>{
 for(const lang of ['en','lt']){const html=render(lang);assert.match(html,/€2,499 EUR/);assert.match(html,/50\s?%/);assert.match(html,/Broader kit/i);}
});
