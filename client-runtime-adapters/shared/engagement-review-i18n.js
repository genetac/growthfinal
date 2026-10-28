/*
 * Languages for /engagement-review.html. English is the default; Lithuanian is chosen with the switch in the page header
 * (remembered in this browser) or ?lang=lt. Text is matched whole (or by its start, for messages that end with a number
 * or a name) and replaced as nodes appear, so the page's own code stays in English. To add a language, add a dictionary
 * under ALMA_REVIEW_I18N with the same English keys. Lines the kit itself writes (checklists, errors) are already Lithuanian.
 */
(function () {
  'use strict';
  var LT = {
    'Customer value review · Client admin': 'Klientų vertės peržiūra · Valdymas',
    '← Client admin': '← Valdymas',
    'Customers · Loyalty': 'Klientai · Lojalumas',
    'Customer value review': 'Klientų vertės peržiūra',
    'Points have no cash value, cannot be transferred and are redeemed only here. Alcohol and tobacco never earn and are never rewards.': 'Taškai neturi piniginės vertės, jų negalima perleisti, juos galima iškeisti tik čia. Alkoholis ir tabakas taškų neuždirba ir nėra prizai.',
    'Loading…': 'Įkeliama…',
    'Before launch and day to day': 'Prieš paleidimą ir kasdien',
    'What to check before members join, and what needs a look while the programs run. Nothing here changes the programs.': 'Ką patikrinti prieš prisijungiant nariams ir į ką žiūrėti programoms veikiant. Čia niekas nekeičia programų.',
    'Health': 'Būklė',
    'Try a sample transaction': 'Išbandykite pavyzdinį pirkimą',
    'What one activity would earn now under the current rules, for a member at a chosen tier. Nothing is recorded.': 'Kiek viena veikla uždirbtų dabar pagal galiojančias taisykles pasirinkto lygio nariui. Niekas neįrašoma.',
    'Activity': 'Veikla', 'Purchase': 'Pirkinys', 'Booking': 'Rezervacija', 'Visit': 'Apsilankymas', 'Job': 'Darbas', 'Membership payment': 'Narystės mokestis',
    'Amount €': 'Suma €', 'Of which not earning €': 'Iš jos neuždirbanti €', 'Tier': 'Lygis', 'no tier': 'be lygio', 'Show': 'Rodyti',
    'Needs a person': 'Reikia žmogaus sprendimo',
    'What this site offers': 'Ką siūlo ši svetainė',
    'For this business type and this kit:': 'Šiam verslo tipui ir šiam paketui:',
    'ready': 'paruošta', 'works now;': 'veikia dabar;', 'owner setup': 'nustato savininkas', 'works once you switch it on;': 'veikia, kai įjungiate;',
    'needs your provider': 'reikia paslaugų teikėjo', 'must be built, connected or checked by your service provider first;': 'pirmiausia turi sukurti, prijungti ar patikrinti jūsų paslaugų teikėjas;',
    'not offered': 'nesiūloma', 'is unavailable on purpose. Members never see features that are not ready or switched on.': 'sąmoningai neprieinama. Nariai nemato funkcijų, kurios neparuoštos ar neįjungtos.',
    'Needs your provider': 'Reikia paslaugų teikėjo',
    'Waiting for approval': 'Laukia patvirtinimo',
    'Open vouchers': 'Atviri kuponai',
    'Record a visit, booking, job or payment': 'Įrašykite apsilankymą, rezervaciją, darbą ar mokėjimą',
    "For activity the site does not record by itself: a completed visit or booking, a finished job, a membership payment, a sale at the till or by phone. It earns through the program's own rules; check the preview first. Above the program's free limit a second person (or you after the waiting time) approves it before anything is earned. Each reference can be used once. A mistake is corrected, never edited: the points go back and the record stays.": 'Veiklai, kurios svetainė neįrašo pati: įvykęs apsilankymas ar vizitas, atliktas darbas, narystės mokestis, pardavimas kasoje ar telefonu. Ji uždirba pagal programos taisykles; pirmiausia peržiūrėkite. Viršijus programos ribą, prieš ką nors uždirbant patvirtina kitas žmogus (arba jūs po laukimo laiko). Kiekvieną numerį galima naudoti vieną kartą. Klaida taisoma, ne redaguojama: taškai grąžinami, įrašas lieka.',
    'Find customer': 'Rasti klientą', 'Find': 'Ieškoti', 'What': 'Kas', 'visit': 'apsilankymas', 'completed booking': 'įvykęs vizitas', 'finished job': 'atliktas darbas',
    'membership payment': 'narystės mokestis', 'till or phone sale': 'pardavimas kasoje ar telefonu', 'Reference': 'Numeris', 'Date': 'Data',
    'Amount that may earn (€)': 'Uždirbanti suma (€)', 'Note': 'Pastaba', 'Preview': 'Peržiūrėti', 'Record': 'Įrašyti',
    "An order's points": 'Užsakymo taškai',
    'See why an order earned what it did, or record a refund. A partial refund takes back the matching share of the points (rounded down for the customer); the stamp and any referral reward go back only when the whole order is refunded. The money itself is refunded through your payment provider or at the till. Using the same refund reference twice changes nothing.': 'Pažiūrėkite, kodėl užsakymas uždirbo tiek, kiek uždirbo, arba įrašykite grąžinimą. Dalinis grąžinimas atima atitinkamą taškų dalį (apvalinama kliento naudai); antspaudas ir rekomendacijos prizas atimami tik grąžinus visą užsakymą. Pinigai grąžinami per mokėjimų paslaugą arba kasoje. Tas pats grąžinimo numeris antrą kartą nieko nekeičia.',
    'Order id': 'Užsakymo ID', 'Explain': 'Paaiškinti', 'Refund (€)': 'Grąžinama (€)', 'Refund reference': 'Grąžinimo numeris', 'Record refund': 'Įrašyti grąžinimą',
    'Customers to match': 'Klientai, kuriuos reikia susieti',
    'These orders could belong to more than one person. Nothing is merged for you.': 'Šie užsakymai gali priklausyti ne vienam žmogui. Niekas nesujungiama be jūsų.',
    'Merge two customers': 'Sujungti du klientus',
    'If both have points, the transfer needs a second person (or the Growth OS operator on a single-owner site).': 'Jei abu turi taškų, perkėlimą tvirtina kitas žmogus (arba Growth OS operatorius, kai svetainėje yra tik savininkas).',
    'Keep': 'Palikti', 'Merge in': 'Prijungti', 'Show plan': 'Rodyti planą', 'Request approval': 'Prašyti patvirtinimo', 'Approval': 'Patvirtinimas', 'Merge': 'Sujungti',
    'Mail service': 'El. pašto paslauga',
    'Connect the service that sends your e-mails: pick it from the list, paste the login and password or API key, save, then send a test. Passwords are stored encrypted and are never shown again; leave the field empty to keep the saved one. Only the owner can change this.': 'Prijunkite paslaugą, kuri siunčia jūsų laiškus: pasirinkite ją sąraše, įklijuokite prisijungimą ir slaptažodį ar API raktą, išsaugokite ir išsiųskite bandomąjį laišką. Slaptažodžiai saugomi užšifruoti ir daugiau nerodomi; palikite lauką tuščią, kad liktų išsaugotas. Keisti gali tik savininkas.',
    'Newsletter e-mails': 'Naujienlaiškiai',
    'Off until the owner switches it on. Only people whose latest consent says yes, and who have not unsubscribed, get a message; this is checked again for each person when it is sent. Every message has a one-click unsubscribe link.': 'Išjungta, kol savininkas neįjungia. Laišką gauna tik tie, kurių naujausias sutikimas yra „taip“ ir kurie neatsisakė; tai tikrinama kiekvienam žmogui siuntimo metu. Kiekviename laiške yra atsisakymo vienu paspaudimu nuoroda.',
    'Before the first newsletter': 'Prieš pirmą naujienlaiškį',
    'Ready only for the newsletter service that a real test message went through with its current settings. Changing the server, login or sender address needs a new test.': 'Paruošta tik ta naujienlaiškių paslauga, per kurią su dabartiniais nustatymais buvo išsiųstas tikras bandomasis laiškas. Pakeitus serverį, prisijungimą ar siuntėjo adresą reikia naujo bandymo.',
    'Switched on': 'Įjungta', 'Sender': 'Siuntėjas', 'Postal address': 'Pašto adresas', 'Per run': 'Per kartą', 'Per day': 'Per dieną', 'Save (owner)': 'Išsaugoti (savininkas)',
    'Subject': 'Tema', 'Who': 'Kam', 'Everyone who agreed': 'Visiems sutikusiems', 'Active': 'Aktyvūs', 'At risk': 'Nutolstantys', 'Lapsed': 'Nutolę', 'Text': 'Tekstas', 'Create draft': 'Sukurti juodraštį',
    'Customer id': 'Kliento ID', 'Record: agrees to newsletters': 'Įrašyti: sutinka gauti naujienlaiškius', 'Record: does not agree': 'Įrašyti: nesutinka',
    'Never e-mail this address': 'Niekada nerašyti šiuo adresu', 'Why': 'Kodėl', 'Asked us': 'Paprašė', 'Bounced': 'Laiškas grįžo', 'Complained': 'Pasiskundė', 'Block address': 'Blokuoti adresą',
    'Reward names': 'Prizų pavadinimai',
    'Rename rewards in your own words. Names from the Growth OS program file can be changed here too. Alcohol, tobacco, cash and prize draws are refused.': 'Pavadinkite prizus savais žodžiais. Čia galima keisti ir pavadinimus iš Growth OS programos failo. Alkoholis, tabakas, pinigai ir loterijos neleidžiami.',
    'Full stamp card reward': 'Prizas už pilną antspaudų kortelę', 'Save': 'Išsaugoti', "Use the program's name": 'Naudoti programos pavadinimą',
    'Member tiers': 'Narių lygiai',
    'Up to 4 levels by spend (€), visits or points earned. Moving up is immediate; moving down waits for the end of the review period unless you choose otherwise. Only the owner can change this.': 'Iki 4 lygių pagal išlaidas (€), apsilankymus ar uždirbtus taškus. Kylama iš karto; nusileidžiama peržiūros laikotarpio pabaigoje, jei nepasirinkote kitaip. Keisti gali tik savininkas.',
    'Counted by': 'Skaičiuojama pagal', 'spend (€)': 'išlaidas (€)', 'visits': 'apsilankymus', 'points earned': 'uždirbtus taškus', 'Look back': 'Laikotarpis',
    '12 months': '12 mėnesių', '6 months': '6 mėnesiai', '24 months': '24 mėnesiai', 'all time': 'visas laikas', 'Review every': 'Peržiūra kas', 'months': 'mėn.',
    'Moving down': 'Nusileidimas', 'at the end of the review period': 'peržiūros laikotarpio pabaigoje', 'at once': 'iš karto',
    'Benefits (each on its own):': 'Nauda (kiekviena atskirai):', 'Extra points per level': 'Papildomi taškai pagal lygį', 'Rewards only from a level': 'Prizai tik nuo tam tikro lygio',
    'One-time thank-you points': 'Vienkartiniai padėkos taškai', 'Save tiers': 'Išsaugoti lygius',
    'Give a member a level for a while': 'Suteikti nariui lygį laikinai',
    'For example a regular who was ill, or an event host. The member keeps at least this level until the date; it never lowers what they earned. A second person approves it (or you after the waiting time). No thank-you points are paid for a level given this way.': 'Pavyzdžiui, nuolatiniam klientui, kuris sirgo, ar renginio organizatoriui. Narys iki nurodytos datos turi bent šį lygį; tai niekada nesumažina to, ką jis uždirbo. Patvirtina kitas žmogus (arba jūs po laukimo laiko). Už taip suteiktą lygį padėkos taškai nemokami.',
    'Level': 'Lygis', 'Until': 'Iki', 'Ask for approval': 'Prašyti patvirtinimo',
    'Refer a friend': 'Pakviesk draugą',
    'Each member gets a code to share. A new customer who joins with it and makes a first order of at least the minimum earns points for both. Self-referrals, shared e-mail or phone and existing customers are blocked; a refunded first order takes the points back. Only the owner can change this.': 'Kiekvienas narys gauna kodą, kuriuo gali dalytis. Naujas klientas, prisijungęs su juo ir pateikęs pirmą užsakymą ne mažesnį už minimumą, uždirba taškų abiem. Savo kodas, bendras el. paštas ar telefonas ir esami klientai blokuojami; grąžintas pirmas užsakymas taškus atima. Keisti gali tik savininkas.',
    'Points for the member who shares': 'Taškai pasidalijusiam nariui', 'Points for the new customer': 'Taškai naujam klientui', 'Minimum first order (€)': 'Mažiausias pirmas užsakymas (€)',
    'First order within (days)': 'Pirmas užsakymas per (dienas)',
    "Staff may ask to release a referral blocked because of (another person approves; using one's own code is never released):": 'Darbuotojai gali prašyti atblokuoti rekomendaciją, užblokuotą dėl (tvirtina kitas žmogus; savo kodo naudojimas niekada neatblokuojamas):',
    'shared e-mail': 'bendro el. pašto', 'shared phone': 'bendro telefono', 'same household': 'to paties namų ūkio', 'already a customer': 'jau esamo kliento',
    'Outstanding points (for the accountant)': 'Neišnaudoti taškai (buhalteriui)',
    'Points are not money. This is the value the business may still have to honour. The euro figure is only an estimate: unused points × what you say one point costs you to honour.': 'Taškai nėra pinigai. Tai vertė, kurią verslui gali tekti įvykdyti. Suma eurais tėra įvertinimas: neišnaudoti taškai × jūsų nurodyta vieno taško kaina.',
    'One point costs us (cents)': 'Vienas taškas mums kainuoja (ct)', 'One stamp costs us (cents)': 'Vienas antspaudas mums kainuoja (ct)', 'Save estimate (owner)': 'Išsaugoti įvertinimą (savininkas)',
    'Privacy requests and checks': 'Privatumo prašymai ir patikros',
    "When a customer asks what you hold about them, prepare their file here (owner only) and send it to them. Erasing someone is done from their record above or by the member on their own page. Each export and erasure is listed below with a code instead of the person's details. The check reads the whole ledger and changes nothing; run it after restoring a backup or an update.": 'Kai klientas klausia, kokius duomenis apie jį turite, parenkite jo failą čia (tik savininkas) ir nusiųskite jam. Ištrinti galima iš kliento įrašo aukščiau arba nariui pačiam savo puslapyje. Kiekvienas išrašas ir ištrynimas nurodomas žemiau kodu, be asmens duomenų. Patikra perskaito visą žurnalą ir nieko nekeičia; paleiskite ją atkūrę atsarginę kopiją ar po atnaujinimo.',
    'Customer e-mail': 'Kliento el. paštas', 'Prepare data file (owner)': 'Parengti duomenų failą (savininkas)', 'Check the ledger': 'Patikrinti žurnalą',
    'First-run migration': 'Pirmo paleidimo perkėlimas',
    'Every action here is recorded with who did it. Nobody can approve their own request.': 'Kiekvienas veiksmas čia įrašomas su atlikusiu asmeniu. Niekas negali patvirtinti savo paties prašymo.',
    'name, e-mail or phone': 'vardas, el. paštas ar telefonas', 'Customer': 'Klientas', 'receipt / booking no.': 'kvito / rezervacijos nr.', 'customer id': 'kliento ID', 'approval id': 'patvirtinimo ID',
    // written by the page's script
    'A reason is needed.': 'Reikia priežasties.', 'Address blocked for newsletters.': 'Adresas užblokuotas naujienlaiškiams.', 'Ask to release': 'Prašyti atblokuoti',
    'Asked for approval.': 'Paprašyta patvirtinimo.', 'Check who gets it': 'Patikrinti gavėjus', 'Customer records': 'Klientų įrašai',
    'Draft created. Check who gets it, then approve.': 'Juodraštis sukurtas. Patikrinkite gavėjus, tada patvirtinkite.', 'Mark handled': 'Pažymėti sutvarkyta', 'Mark used': 'Pažymėti panaudota',
    'Member page': 'Nario puslapis', 'No campaigns yet.': 'Kampanijų dar nėra.', 'No coverage information.': 'Nėra informacijos.', 'No customers to match.': 'Nėra klientų, kuriuos reikėtų susieti.',
    'No levels given by hand.': 'Rankiniu būdu suteiktų lygių nėra.', 'No old loyalty tables were found.': 'Senų lojalumo lentelių nerasta.', 'No open vouchers.': 'Atvirų kuponų nėra.',
    'No referrals yet.': 'Rekomendacijų dar nėra.', 'No requests recorded yet.': 'Prašymų dar neužregistruota.', 'No requests waiting.': 'Laukiančių prašymų nėra.',
    'No rewards in the catalogue yet.': 'Kataloge prizų dar nėra.', 'Not ready to launch: see the items marked ✗.': 'Dar negalima paleisti: žr. punktus, pažymėtus ✗.',
    'Not ready: newsletters cannot be switched on or sent yet.': 'Neparuošta: naujienlaiškių dar negalima įjungti ar siųsti.', 'Not run yet.': 'Dar nepaleista.',
    'Nothing is waiting for your provider.': 'Iš paslaugų teikėjo nieko nelaukiama.', 'Nothing needs attention.': 'Nieko nereikia spręsti.', 'Nothing recorded by hand yet.': 'Rankiniu būdu dar nieko neįrašyta.',
    'Order and account e-mails': 'Užsakymų ir paskyros laiškai', 'Password / API key': 'Slaptažodis / API raktas', 'Problems found — contact your provider.': 'Rasta problemų — susisiekite su paslaugų teikėju.',
    'Ready to launch.': 'Galima paleisti.', 'Ready to send newsletters with this service.': 'Galima siųsti naujienlaiškius per šią paslaugą.', 'Referral settings saved.': 'Rekomendacijų nustatymai išsaugoti.',
    'Referrals switched on from the program file.': 'Rekomendacijos įjungtos pagal programos failą.', 'SMTP server': 'SMTP serveris', 'Save name': 'Išsaugoti pavadinimą',
    'Send next batch': 'Siųsti kitą dalį', 'Send test': 'Siųsti bandomąjį', 'Sender address': 'Siuntėjo adresas', 'Sender name': 'Siuntėjo vardas', 'Stamp card': 'Antspaudų kortelė',
    'The ledger is consistent.': 'Žurnalas tvarkingas.', 'Tier thank-you': 'Padėka už lygį', 'Tier-only rewards': 'Prizai tik lygiui', 'Tier: extra points': 'Lygis: papildomi taškai',
    'Tiers saved.': 'Lygiai išsaugoti.', 'Tiers switched on from the program file.': 'Lygiai įjungti pagal programos failą.',
    'Use the program file’s referral settings': 'Naudoti programos failo rekomendacijų nustatymus', 'Use the program file’s tier settings': 'Naudoti programos failo lygių nustatymus',
    'Use the same service as order e-mails': 'Naudoti tą pačią paslaugą kaip užsakymų laiškams', 'Waiting for approval.': 'Laukia patvirtinimo.', 'What was decided?': 'Kas nuspręsta?',
    'Why is it cancelled?': 'Kodėl atšaukiama?', 'Why is it corrected?': 'Kodėl taisoma?', 'Why should this referral count?': 'Kodėl ši rekomendacija turėtų galioti?',
    'Saved.': 'Išsaugota.', 'Language': 'Kalba',
  };
  // Messages that continue with a number, a name or a date: only the start is translated.
  var LT_PREFIX = [
    ['Data file prepared · ', 'Duomenų failas parengtas · '], ['Erased · ', 'Ištrinta · '],
    ['Approval requested: ', 'Paprašyta patvirtinimo: '], ['Business type: ', 'Verslo tipas: '], ['Data file prepared: ', 'Duomenų failas parengtas: '],
    ['Description of ', 'Aprašymas: '], ['Last changed by ', 'Paskutinį kartą keitė '], ['Last renamed by ', 'Paskutinį kartą pervadino '], ['Last test (', 'Paskutinis bandymas ('],
    ['Level ', 'Lygis '], ['Link to ', 'Susieti su '], ['Login: ', 'Prisijungimas: '], ['Members without a level: ', 'Nariai be lygio: '], ['Name of ', 'Pavadinimas: '],
    ['Points: ', 'Taškai: '], ['Recorded: ', 'Įrašyta: '], ['Request failed (', 'Užklausa nepavyko ('], ['Stamps: ', 'Antspaudai: '], ['Test failed: ', 'Bandymas nepavyko: '],
    ['Test sent to ', 'Bandomasis išsiųstas: '], ['The Growth OS program file suggests ', 'Growth OS programos failas siūlo '], ['Updated ', 'Atnaujinta '], ['Who may redeem ', 'Kas gali iškeisti: '],
  ];
  var DICTS = { lt: { exact: LT, prefix: LT_PREFIX } };
  window.ALMA_REVIEW_I18N = DICTS;

  function chosen() {
    var q = /[?&]lang=([a-z]{2})/.exec(location.search);
    if (q && (q[1] === 'en' || DICTS[q[1]])) return q[1];
    try { var s = localStorage.getItem('alma_review_lang'); if (s && DICTS[s]) return s; } catch (e) { /* storage may be unavailable */ }
    return 'en';
  }
  var lang = chosen();
  var dict = DICTS[lang] || null;

  function tr(text) {
    if (!dict) return null;
    var t = text.trim();
    if (!t) return null;
    if (Object.prototype.hasOwnProperty.call(dict.exact, t)) return text.replace(t, dict.exact[t]);
    for (var i = 0; i < dict.prefix.length; i++) if (t.indexOf(dict.prefix[i][0]) === 0) return text.replace(dict.prefix[i][0], dict.prefix[i][1]);
    return null;
  }
  function walk(node) {
    if (!dict || !node) return;
    if (node.nodeType === 3) { var r = tr(node.nodeValue); if (r !== null && r !== node.nodeValue) node.nodeValue = r; return; }
    if (node.nodeType !== 1 || node.tagName === 'SCRIPT' || node.tagName === 'STYLE' || node.tagName === 'TEXTAREA') return;
    ['placeholder', 'aria-label', 'title'].forEach(function (a) { var v = node.getAttribute(a); var r = v && tr(v); if (r) node.setAttribute(a, r); });
    for (var c = node.firstChild; c; c = c.nextSibling) walk(c);
  }
  /** For the page's own script: translate a message before showing it in a prompt or status line. */
  window.almaT = function (text) { var r = tr(String(text)); return r === null ? String(text) : r; };

  function start() {
    document.documentElement.lang = lang;
    if (dict) { var t = tr(document.title); if (t) document.title = t; walk(document.body); }
    new MutationObserver(function (list) {
      list.forEach(function (m) {
        if (m.type === 'characterData') walk(m.target);
        else m.addedNodes.forEach(function (n) { walk(n); });
      });
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
    var header = document.querySelector('header');
    if (header) {
      var box = document.createElement('label'); box.className = 'lang-switch';
      box.appendChild(document.createTextNode(lang === 'en' ? 'Language ' : (window.almaT('Language') + ' ')));
      var sel = document.createElement('select'); sel.id = 'lang';
      [['en', 'English'], ['lt', 'Lietuvių']].forEach(function (o) { var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; sel.appendChild(op); });
      sel.value = lang;
      sel.onchange = function () { try { localStorage.setItem('alma_review_lang', sel.value); } catch (e) { /* not kept */ } location.search = sel.value === 'en' ? '' : '?lang=' + sel.value; };
      box.appendChild(sel); header.appendChild(box);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
