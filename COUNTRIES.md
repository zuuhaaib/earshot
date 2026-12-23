# earshot outside Canada and the US

Research notes for the 12 countries added on 7 December 2026, in English only. The first part is what the app does in
each country. The second is what each country's rules ask of an app like earshot: a free app, 18+, run by one person
in Ontario, where strangers nearby see each other's songs and can chat.

**This is research, not legal advice.** Several rows below say "needs a lawyer's read". Treat those as real.

## How the code handles a new country

- **Regions and cities** live in `src/data/world.ts`. The server's `app.regions()` and `app.region_countries()` in
  `supabase/schema.sql` must list the same regions in the same order, and `src/data/__tests__/places.test.ts` fails if
  they don't.
- **Neighbourhoods** come from the phone's own map service, as they already do in the US. An id is
  `nb:<country>|<region>|<city>|<neighbourhood>`, for example `nb:DE|BY|München|Schwabing`.
- **Spellings.** Phones name places in the phone's language: a German-language phone says "Bayern" and "München", an
  English one "Bavaria" and "Munich". Regions match on any spelling (`also` in `world.ts`), and English city names map
  to the local ones (`CITY_ALSO`). Neighbourhood names can't be mapped that way, so an English phone and a German one on
  the same street can still land in two areas. Most phones in a country use its language, so this mostly works out.
  Fix it properly when it shows up in the data.
- **Time zones** are per country in `app.area_zone`, and per state where a country has several (Australia, Spain's
  Canary Islands, Portugal's Azores).
- **Song search** uses the phone's own iTunes store already. The Last.fm sync uses the person's home country's store.

## Before opening any of these stores

These come before anything country-specific.

1. **The build.** 1.1.0 only knows Canada and the US: someone in London couldn't pick a home or use their location.
   The next build has to be approved before any new country is switched on in App Store Connect.
2. **Server.** Rerun `supabase/schema.sql` and redeploy `lastfm-sync` (`npx supabase functions deploy lastfm-sync`).
3. **Who runs earshot.** The UK and EU privacy rules, Germany and Austria's Impressum and Singapore's PDPA all expect a
   named person or business with a contact address. The privacy page doesn't name one yet; that's your decision to make.
4. **Age.** earshot is 18+ by a tick box at sign-up. Australia, the UK and the UAE now expect platforms where strangers
   talk to check ages more seriously than a tick box (see each country). This is the biggest open question.

## Country by country

### United Kingdom (GB)

| | |
|---|---|
| Regions | England, Scotland, Wales, Northern Ireland (picker: "Nation") |
| Phones say | "England" etc. on both iPhone and Android |
| Time zone | Europe/London |
| Waitlist | Rhyl (Wales), Hartlepool |
| Data law | UK GDPR and the Data Protection Act 2018. Regulator: the ICO |
| Other law | **Online Safety Act 2023.** earshot is a "user-to-user service" with UK users, so it is in scope whatever its size |
| Risk | Medium: one-off paperwork, but it is real |

What the Online Safety Act asks of a small service:
- an **illegal content risk assessment**, written down and kept up to date;
- a **children's access assessment**: are under-18s likely to use it? Ofcom's position is that most services without
  "highly effective age assurance" count as likely to be used by children. A tick box doesn't count. If earshot is
  "likely accessed by children", a **children's risk assessment** and the children's safety duties follow;
- ways to report content (earshot has these) and a complaints process;
- for a small service, "reporting to a senior manager" can just mean you.

UK GDPR: a non-UK business serving people in the UK needs a **UK representative** (Article 27, UK GDPR), named in the
privacy page. Firms offer this from about £100 a year.

### Ireland (IE)

| | |
|---|---|
| Regions | The 26 counties of the Republic (picker: "County") |
| Phones say | "County Dublin", "Co. Dublin", "Dublin", or a council name ("Fingal", "South Dublin"). All are matched |
| Time zone | Europe/Dublin |
| Waitlist | none yet |
| Data law | GDPR. Regulator: the Data Protection Commission |
| Other law | EU Digital Services Act (see "Every EU country"). Ireland's Online Safety Code is for video-sharing platforms, so it doesn't apply |
| Risk | Low on top of the EU-wide items |

Ireland lets 16-year-olds agree to data use themselves. That doesn't matter here, since earshot is 18+.

### Australia (AU)

| | |
|---|---|
| Regions | 6 states and 2 territories (picker: "State or territory") |
| Phones say | iPhones often say "NSW", "VIC"; Android the full name. Both match. **WA is Western Australia here**, not Washington: the phone's country decides |
| Time zones | Sydney (NSW, VIC, ACT), Brisbane (QLD, no daylight saving), Adelaide (SA), Darwin (NT), Perth (WA), Hobart (TAS) |
| Waitlist | Brisbane, Sydney |
| Data law | Privacy Act 1988. Businesses under A$3M turnover are mostly exempt. Regulator: the OAIC |
| Other law | **Social media minimum age**, in force since 10 December 2025 |
| Risk | **High until the age question is answered** |

The minimum-age law: platforms whose sole or significant purpose is "enabling social interaction between two or more
end-users" must take **reasonable steps** to stop under-16s having accounts, with penalties up to A$49.5 million.
eSafety doesn't publish a list of who's covered; platforms decide whether they're in scope. Smaller apps have notified
eSafety that they qualify: Yubo and BigoLive keep 18 as their minimum, Wizz and Lemon8 use 16 for Australians.
earshot's 18+ rule is above the line, but eSafety's guidance asks for more than self-declaration. Read it before
opening the Australian store.

Australian phones often name the **suburb** as the city ("Surry Hills", not "Sydney"). People who set their home by
location there get suburb-sized city boards; the state board still covers everyone.

### New Zealand (NZ)

| | |
|---|---|
| Regions | 16 regions (picker: "Region") |
| Phones say | "Manawatu-Wanganui" without the macron or the "h", "Hawkes Bay" without the apostrophe, sometimes with " Region" on the end. All match |
| Time zone | Pacific/Auckland |
| Waitlist | none |
| Data law | Privacy Act 2020: have a privacy officer (you), and be careful about sending data overseas (IPP 12). Regulator: the Office of the Privacy Commissioner |
| Risk | Low |

### Singapore (SG)

| | |
|---|---|
| Regions | One: Singapore. The picker skips straight to it, and a phone that names no city or region still lands there |
| Neighbourhoods | Whatever the phone names (Tiong Bahru, Tampines…) |
| Time zone | Asia/Singapore |
| Waitlist | 1 |
| Data law | **PDPA**. It applies to organisations outside Singapore too. Regulator: the PDPC |
| Risk | Low to medium |

The PDPA requires a **Data Protection Officer** (you can be it) whose business contact details are easy to find, for
example on the privacy page. Moving data out of Singapore needs comparable protection where it goes (Supabase's data
processing terms). Singapore is small and dense, so Nearby could fill up faster there than anywhere else on this list.

### United Arab Emirates (AE)

| | |
|---|---|
| Regions | The 7 emirates (picker: "Emirate") |
| Phones say | English ("Abu Dhabi"), transliterations ("Abu Zaby") or Arabic ("أبو ظبي") depending on the phone's language. All match |
| Time zone | Asia/Dubai |
| Waitlist | Khalidiya (Abu Dhabi) |
| Data law | Federal Decree-Law 45 of 2021 (PDPL), with reach outside the UAE. Its detailed regulations were slow to arrive; check the UAE Data Office for the current state. Regulator: the UAE Data Office |
| Other law | **Child Digital Safety Law** (Decree-Law 26 of 2025, in force 1 January 2026, with a year's grace for foreign platforms); Cabinet Resolution 106 of 2026 bans under-15 accounts on platforms with profiles and user posts. The Media Law sets national content standards, enforced by the Media Council, and the TDRA can block apps |
| Risk | **Highest on this list** |

Why highest: earshot is mostly user-written (chats, posts, rooms, guestbooks), and UAE content rules are much stricter
than in the other 13 countries. That covers religion, politics, LGBTQ+ topics and criticism of the state, with fines up
to Dh250,000 and app blocking. earshot can't promise to moderate to those standards as a one-person project. It's your
call. The honest options are to launch with the risk understood, or to wait.

### Every EU country (Ireland, Germany, France, Spain, Portugal, Austria) and Norway

- **GDPR** (Norway is in the EEA, so it applies there too). A non-EU business that targets people in the EU needs an
  **EU representative** (Article 27), named in the privacy page. The exemption is for "occasional" processing, which an
  app people use daily isn't. Services start at about €100 a year. Some cover the UK as well.
- **Apple's trader status (Digital Services Act).** In App Store Connect, under Business → Compliance, declare whether
  you are a trader. A trader's address, phone number and email are **shown publicly on the App Store in the EU**. That's
  a privacy decision for you, and a reason some solo developers use a business address or a virtual office. Apps
  without a verified status are removed from EU stores. Developers report verification taking weeks, so start early.
- **Digital Services Act itself.** Small platforms are exempt from most of it, but still need a contact point, clear
  terms and a way to report illegal content. earshot already has reporting.

### Germany (DE)

| | |
|---|---|
| Regions | The 16 states, in German ("Bayern", "Nordrhein-Westfalen"; picker: "State") |
| Phones say | German names on German phones, English on English ones ("Bavaria", "North Rhine-Westphalia"). All match; "Munich" becomes "München", "Cologne" "Köln" |
| Time zone | Europe/Berlin |
| Waitlist | Frankfurt |
| Regulator | Each state's data protection authority |
| Other law | **Impressum** (§ 5 DDG) |
| Risk | Medium |

The Impressum: commercial digital services, apps included, must show the provider's **name and address** in a place
that's easy to find and always reachable, in the app and on the App Store listing. Free apps can count as commercial.
It's enforced by fines and by competitors' warning letters. Whether it reaches a provider outside the EU is unsettled.
The safe course is to have one.

Frankfurt am Main (Hessen) and Frankfurt (Oder) (Brandenburg) stay separate: "Frankfurt" only becomes "Frankfurt am
Main" in Hessen.

### France (FR)

| | |
|---|---|
| Regions | The 13 regions of mainland France and Corsica, in French ("Bretagne", "Normandie"; picker: "Region") |
| Not included | Overseas regions (Guadeloupe, Martinique, French Guiana, Réunion, Mayotte). Phones there often report their own country code, so they'd need their own entries |
| Time zone | Europe/Paris |
| Waitlist | "France" |
| Regulator | The CNIL |
| Other law | **Loi Toubon** (the 1994 French language law) |
| Risk | Medium |

The Loi Toubon requires French in the offer and description of a service to French consumers. English isn't banned,
but French has to be there too and be as readable. Whether it covers app terms is debated: a 2004 law arguably exempts
the internet, while ministers have said French web pages are covered. Choosing English as the contract language doesn't
get around it. Showing English-only terms to French users carries some risk; a French translation of the terms and
privacy page is the safe fix. The app itself staying in English is the lower risk.

### Spain (ES)

| | |
|---|---|
| Regions | The 17 autonomous communities, Ceuta and Melilla, in Spanish ("Cataluña", "Comunidad Valenciana"; picker: "Autonomous community") |
| Phones say | Spanish, Catalan ("Catalunya", "Comunitat Valenciana"), Basque ("Euskadi") or English. All match |
| Time zones | Europe/Madrid; the Canary Islands Atlantic/Canary |
| Waitlist | Valencia |
| Regulator | The AEPD |
| Other law | The LSSI (Spain's e-commerce law) also asks for the provider's identity and contact details, like Germany's Impressum |
| Risk | Medium |

### Portugal (PT)

| | |
|---|---|
| Regions | The 18 districts, the Azores and Madeira (picker: "District") |
| Phones say | "Lisboa" or "Lisbon", "Porto" or "Oporto", "Açores" or "Azores". All match |
| Time zones | Europe/Lisbon; the Azores Atlantic/Azores |
| Waitlist | Porto |
| Regulator | The CNPD |
| Risk | Low on top of the EU-wide items |

### Austria (AT)

| | |
|---|---|
| Regions | The 9 states, in German ("Wien", "Steiermark"; picker: "State") |
| Phones say | German or English ("Vienna", "Styria", "Tyrol"). All match |
| Time zone | Europe/Vienna |
| Waitlist | Vienna |
| Regulator | The Datenschutzbehörde |
| Other law | An Impressum-style disclosure as in Germany (§ 5 E-Commerce-Gesetz, § 25 Mediengesetz) |
| Risk | Medium |

### Norway (NO)

| | |
|---|---|
| Regions | The **15 counties in place since 1 January 2024**, when Viken, Vestfold og Telemark and Troms og Finnmark were split up again. Older lists with 11 are out of date (picker: "County") |
| Phones say | Norwegian ("Møre og Romsdal", "Trøndelag") or English spellings without "ø" and "å". Both match |
| Time zone | Europe/Oslo |
| Waitlist | Oslo |
| Data law | GDPR through the EEA. Regulator: Datatilsynet |
| Risk | Low. GDPR applies; the Digital Services Act is EU law, and I found nothing saying Apple's trader rule covers Norway's store, so check App Store Connect when you get there |

### Poland (PL), added 19 December 2026

| | |
|---|---|
| Regions | The 16 voivodeships, in Polish ("Mazowieckie", "Małopolskie"; picker: "Voivodeship") |
| Phones say | The bare Polish name, "województwo mazowieckie", or English ("Masovian Voivodeship", "Lesser Poland"). All match; "Wroclaw" and "Lodz" match "Wrocław" and "Łódź", and "Warsaw" and "Cracow" map to "Warszawa" and "Kraków" |
| Time zone | Europe/Warsaw |
| Data law | GDPR. Regulator: the UODO (Urząd Ochrony Danych Osobowych) |
| Risk | Low on top of the shared EU items (trader status, EU representative). No Impressum-style rule found for an app like this; check before relying on that |

### Pakistan (PK), added 19 December 2026

| | |
|---|---|
| Regions | The 4 provinces and 3 territories, in English (picker: "Province or territory"), Gilgit-Baltistan and Azad Jammu and Kashmir included as Pakistan administers them, the way India's list has Jammu and Kashmir and Ladakh |
| Phones say | English or Urdu ("پنجاب"). Both match. Punjab is listed as "Punjab (Pakistan)", since India has a Punjab and a region's name is its key; a phone in Pakistan saying "Punjab" still matches |
| Time zone | Asia/Karachi |
| Song search | Pakistan's iTunes store works (checked 19 December 2026), with somewhat fewer results than Canada's |
| Data law | No privacy regulator named on the privacy page: I couldn't confirm Pakistan has one in place yet. Check before relying on that |
| Other law | Online content rules (PECA and its blocking rules) let the PTA ask for posts to come down. Needs a read if earshot grows there |
| Risk | Medium |

### Philippines (PH), Netherlands (NL), Sweden (SE), Denmark (DK), Finland (FI), Malaysia (MY), added 19 December 2026

| | Regions (picker word) | Phones say | Time zone | Regulator |
|---|---|---|---|---|
| PH | The 18 regions, Negros Island Region (2024) included ("Region") | English. Phones often give the province ("Cebu", "Pampanga"), so every province is listed under its region | Asia/Manila | National Privacy Commission. Registration only above sizes earshot isn't near |
| NL | The 12 provinces, in Dutch ("Province") | Dutch or English ("North Holland"). "The Hague" and "Den Bosch" map to "Den Haag" and "'s-Hertogenbosch" | Europe/Amsterdam | Autoriteit Persoonsgegevens |
| SE | The 21 counties, in Swedish ("County") | "Stockholms län" or "Stockholm County". "Gothenburg" maps to "Göteborg" | Europe/Stockholm | IMY |
| DK | The 5 regions, in Danish ("Region") | Danish or English ("Capital Region of Denmark"). "Copenhagen" maps to "København" | Europe/Copenhagen | Datatilsynet |
| FI | The 19 regions, in Finnish ("Region") | Finnish, Swedish ("Nyland") or English ("Lapland"). Swedish city names map to Finnish ones | Europe/Helsinki | Data Protection Ombudsman |
| MY | The 13 states and 3 federal territories ("State or territory") | English or Malay ("Pulau Pinang", "Wilayah Persekutuan Kuala Lumpur") | Asia/Kuala_Lumpur | Personal Data Protection Commissioner |

Song search works in all six iTunes stores (checked 19 December 2026). NL, SE, DK and FI share the EU items above (trader status, EU representative). Risk: low for all six.

### Brazil (BR), added 20 December 2026

| | |
|---|---|
| Regions | The 26 states and the Distrito Federal, in Portuguese ("State"). Short forms are the usual two letters (SP, RJ, MG) |
| Phones say | Portuguese names, or the two letters. "Federal District" maps to "Distrito Federal" |
| Time zones | America/Sao_Paulo, except Amazonas (Manaus), Roraima (Boa Vista), Rondônia (Porto Velho), Mato Grosso (Cuiabá), Mato Grosso do Sul (Campo Grande) and Acre (Rio Branco). Fernando de Noronha is left on São Paulo time |
| Song search | Works in the Brazilian iTunes store (checked 20 December 2026) |
| Data law | LGPD. Regulator: ANPD, named on the privacy page. Small operators get lighter duties (no formal data protection officer needed), but need a contact for data requests: the support email covers it |
| Other law | Brazil's children's online safety law (the "ECA Digital", Law 15.211 of 2025, from memory: check) asks apps that minors are likely to use for age checks and parental tools. earshot is 13+ with chats between strangers, so this needs a read before pushing in Brazil |
| Risk | Medium, until the children's law is checked |

### Colombia (CO), added 21 December 2026

| | |
|---|---|
| Regions | The 32 departments and Bogotá, in Spanish ("Department"). "Amazonas (Colombia)", since Brazil has an Amazonas; phones saying "Amazonas" still match by country |
| Phones say | Spanish names. "Bogotá D.C." and "Distrito Capital" map to "Bogotá". Short forms are the ISO ones (ANT, VAC); Bogotá's is DC, which only means Washington for US phones |
| Time zone | America/Bogota, the whole country |
| Song search | Works in the Colombian iTunes store (checked 21 December 2026) |
| Data law | Law 1581 of 2012. Regulator: the Superintendencia de Industria y Comercio (SIC), named on the privacy page. Companies above a size register their databases with the SIC (the RNBD); earshot is far below it, from memory: check |
| Risk | Low |

### Mexico (MX), added 22 December 2026

| | |
|---|---|
| Regions | The 31 states and Ciudad de México, in Spanish ("State"). The state around the capital is "Estado de México", so it can't be mixed up with the country or the city |
| Phones say | Spanish names, or the short forms people write ("N.L.", "Q.R.", "CDMX"). "Mexico City" is Ciudad de México; "México" on its own is the state |
| Time zones | America/Mexico_City, except Baja California (Tijuana), Sonora (Hermosillo), Quintana Roo (Cancún), and Baja California Sur, Sinaloa and Nayarit (Mazatlán). Ciudad Juárez and the Tamaulipas border follow US summer time and are an hour out for part of the year |
| Song search | Works in the Mexican iTunes store (checked 22 December 2026) |
| Data law | The LFPDPPP, new version in force since 21 March 2025. Regulator: the Secretaría Anticorrupción y Buen Gobierno, which took over from INAI, named on the privacy page. One source mentions a registry of data controllers: check whether it reaches a foreign app this size |
| Risk | Low, until the registry question is checked |

### Italy (IT), added 22 December 2026

| | |
|---|---|
| Regions | The 20 regions, in Italian ("Region") |
| Phones say | Not checked on a phone in Italy. Handled: the region in Italian or English ("Lombardia", "Lombardy"), or a province's two letters ("MI", "RM"). City names in English map to the Italian ("Rome" is Roma) |
| Time zone | Europe/Rome, the whole country |
| Song search | Works in the Italian iTunes store (checked 22 December 2026) |
| Data law | GDPR, so the shared EU items above apply (EU representative, trader status). Regulator: the Garante, named on the privacy page |
| Other law | Decree-Law 190/2026, converted by the Senate on 16 December 2026: no social media accounts under 13, 13 and 14 only linked to a parent's, on their own from 15. Platforms must check ages under rules AGCOM has about nine months to write, so around September 2027. earshot is 18+ by a tick box, which may not count. Check whether it reaches an app this size when AGCOM's rules are out |
| Risk | Medium, until AGCOM's rules are out |

## Suggested order

1. **Now, after the build:** New Zealand, Ireland, Portugal, Norway, Singapore. Low risk on top of the shared items.
2. **After the paperwork** (EU/UK representative, trader status, a named operator, an Impressum): the UK, Germany,
   Austria, Spain, France. Ideally with French terms for France.
3. **After an age-check decision:** Australia.
4. **Your call, eyes open:** the UAE.

## Sources

- eSafety: [Social media age restrictions](https://www.esafety.gov.au/about-us/industry-regulation/social-media-age-restrictions),
  [FAQs](https://www.esafety.gov.au/about-us/industry-regulation/social-media-age-restrictions/faqs),
  [Which platforms are age-restricted](https://www.esafety.gov.au/about-us/industry-regulation/social-media-age-restrictions/which-platforms-are-age-restricted);
  Department of Infrastructure: [Social media minimum age](https://www.infrastructure.gov.au/media-communications/internet/online-safety/social-media-minimum-age)
- Ofcom: [Children's access assessments](https://www.ofcom.org.uk/online-safety/illegal-and-harmful-content/childrens-access-assessment-duties-under-the-online-safety-act),
  [Protection of children duties](https://www.ofcom.org.uk/online-safety/protecting-children/protection-of-children-duties-under-the-online-safety-act)
- Apple: [EU Digital Services Act trader requirements](https://developer.apple.com/help/app-store-connect/manage-compliance-information/manage-european-union-digital-services-act-trader-requirements),
  [Apps without trader status will be removed](https://developer.apple.com/news/?id=einwn76m)
- GDPR Article 27: [legislation.gov.uk](https://www.legislation.gov.uk/eur/2016/679/article/27/2020-01-31/data.html),
  [IAPP Q&A](https://iapp.org/news/a/representatives-under-art-27-of-the-gdpr-all-your-questions-answered)
- Norway: [Regjeringen, counties from 2024](https://www.regjeringen.no/no/tema/kommuner-og-regioner/kommunestruktur/historisk-informasjon-om-kommune-og-fylkesinndelingen/fylkesinndelingen-fra-2024/id2922222/)
- Singapore: [PDPC](https://www.pdpc.gov.sg/), [DLA Piper: Singapore](https://www.dlapiperdataprotection.com/index.html?c=SG&t=law)
- UAE: [Baker McKenzie on the under-15 rules](https://www.bakermckenzie.com/en/insight/publications/2026/07/united-arab-emirates-legislation-issued-banning-under-15s-from-social-media),
  [Latham & Watkins](https://www.lw.com/en/insights/2026/08/UAEs-Restrictions-on-Childrens-Access-to-Social-Media-What-Social-Media-Platforms-Should-Know),
  [Chambers TMT 2026: UAE](https://chambers.com/practice-guides/guides/tmt-2026/uae/law-and-practice),
  [DLA Piper: UAE](https://www.dlapiperdataprotection.com/?t=law&c=AE)
- Germany: [e-recht24 on app Impressums](https://www.e-recht24.de/impressum/10176-app-impressum.html),
  [IHK Dresden](https://www.ihk.de/dresden/hauptnavigation/recht-steuern/merkblaetter-von-a-bis-z/impressum--6697212)
- France: [Ministère de la Culture on the French language law](https://www.culture.gouv.fr/thematiques/langue-francaise-et-langues-de-france/agir-pour-les-langues/garantir-l-emploi-du-francais),
  [Victoris Avocat on foreign sellers](https://www.victorisavocat.com/blog/langue-francaise-vendeur-etranger-site-cgv-etiquettes-notices)
