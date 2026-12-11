# Idei pentru mai tarziu

Lista ideilor amanate de proprietar (actualizata 2026-12-04). Nimic de aici nu e implementat inca.
Cand se reia o idee: un commit pe fiecare pas, teste, migrare Flyway noua, Swagger, `SpaController`,
intrebari frecvente / termeni / confidentialitate actualizate (vezi `CLAUDE.md`).

Cuprins:

1. [Plata ca pe Vinted](#1-plata-ca-pe-vinted)
2. [Cele 11 diferente fata de Vinted si cum le facem ca pe Vinted](#2-cele-11-diferente-fata-de-vinted-si-cum-le-facem-ca-pe-vinted)
3. [Doar tari in care merge Stripe](#3-doar-tari-in-care-merge-stripe)
4. [Chat vanzator - cumparator cu tab de oferte](#4-chat-vanzator---cumparator-cu-tab-de-oferte)
5. [Ce trebuie pentru bani reali](#5-ce-trebuie-pentru-bani-reali)

---

## 1. Plata ca pe Vinted

**Fluxul dorit**

1. Cumperi: castigi licitatia, apesi "Cumpara acum" sau ti se accepta o oferta.
2. Pagina de plata `/comanda/:id`: alegi livrarea si adresa; vezi **pret + protectie cumparator + livrare = total**;
   platesti cu cardul, din sold sau mixt.
3. Vanzatorul vede banii la **"Sold in asteptare"**; are **5 zile lucratoare** sa expedieze, altfel cumparatorul
   primeste automat tot inapoi (pret + protectie + livrare).
4. Coletul ajunge -> cumparatorul are **48 h**: "Totul e in regula" sau "Am o problema" (motiv, descriere, poze).
   Fara raspuns in 48 h -> comanda se incheie singura.
5. Vanzatorul primeste **100% din pret** in **"Sold disponibil"** si il retrage in contul bancar (dupa verificarea
   identitatii).

**La fel ca pe Vinted:** 0% comision pentru vanzator; taxa de protectie platita de cumparator (suma fixa + procent,
setabila de admin); escrow; fereastra de 48 h; dispute cu dovezi foto (adminul decide: rambursare, eliberare,
retur); sold "in asteptare" / "disponibil"; retrageri doar cu identitatea verificata; ofertele de pret raman ca acum.

**Ce exista deja si se extinde (nu se dubleaza):** comenzi cu escrow (`orders`: PAID -> SHIPPED -> COMPLETED,
DISPUTED, REFUNDED; 5 zile expediere, 7 zile confirmare), dispute rezolvate de admin, portofel cu
`wallet_transactions` si blocarea randului, oferte private cu contraoferta (`offers`), Stripe Checkout + webhook cu
semnatura (alimentare portofel, mod test). Sumele raman `BigDecimal` (corect in Java, fara migrare la bani intregi).

**Pasi (un commit fiecare)**

1. Taxa de protectie + tarife de livrare + pagina de plata; termen de 48 h pentru castigator, apoi obiectul trece la
   urmatorul ofertant.
2. Livrare -> fereastra de 48 h, istoricul comenzii (timeline), dovezi foto la disputa, retur.
3. Sold "in asteptare / disponibil", istoricul platilor, simulator de plati (doar in mod test).
4. `PaymentProvider` (mod simulat + Stripe Connect in mod test): plata cu cardul, verificare identitate, retrageri.
5. Ramburs (optional, vezi diferenta 5).
6. Intrebari frecvente, termeni, confidentialitate, `/despre`, `docs/ARCHITECTURE.md` (ADR nou).

**Valori propuse (de confirmat):** protectie 2 RON + 5%; curier 20 RON, easybox 15 RON, predare personala gratuita;
48 h pentru plata castigatorului, 48 h verificare, 5 zile lucratoare expediere (cu sarbatorile romanesti - Pastele
ortodox e deja calculat in `SeasonalCalendar`). Portofelul de proba (10.000 RON) ramane pentru demo. Licitatiile live,
campaniile si licitatiile olandeze merg ca acum; taxa se calculeaza pe pretul final.

**Regula de pastrat:** nu se schimba ideea principala si structura licitatiilor.

---

## 2. Cele 11 diferente fata de Vinted si cum le facem ca pe Vinted

Prima varianta (pasii de mai sus) are 11 diferente fata de Vinted. Scopul pe termen lung: fiecare sa ajunga ca pe
Vinted, cat permite modelul cu licitatii.

| # | Prima varianta | Ca pe Vinted, mai tarziu | Ce trebuie |
|---|---|---|---|
| 1 | Pretul vine din licitatie; castigatorul are 48 h sa plateasca | Plata se face **in momentul cumpararii**: cardul salvat la prima oferta e debitat automat cand castigi (structura licitatiilor ramane) | Stripe SetupIntent (card salvat) + plata automata la inchiderea licitatiei; "Cumpara acum" si ofertele acceptate se platesc imediat (rezervare 15 min) |
| 2 | Se poate licita fara sold; neplata = avertisment, a doua = 30 zile fara licitare | Fara neplati: oferta e valabila doar cu card salvat valid | Acelasi card salvat ca la 1; sanctiunile raman pentru cardurile refuzate |
| 3 | "+ protectie X RON" afisat langa pret si la licitare | Pretul cu protectia inclusa direct pe carduri si pe pagina obiectului (ca "pret cu protectie" pe Vinted) | Doar interfata: `ItemCard`, pagina obiectului, panoul de licitare |
| 4 | Livrare cu pret fix pe metoda, AWB introdus de vanzator, "livrat" = cumparatorul apasa sau 5 zile de la expediere | **Eticheta generata pe site**, urmarire automata, "livrat" vine de la curier; harta cu easybox/lockere | Contract + API la curier (Sameday eAWB / FAN Courier), webhook de urmarire, pret de livrare calculat de curier |
| 5 | Ramburs optional (fara protectie, fara taxa) | Vinted nu are ramburs: fie il scoatem, fie ramane ca optiune separata | Decizie a proprietarului |
| 6 | Banii stau la Stripe, in contul vanzatorului | La fel ca Vinted: un partener licentiat tine banii | Stripe Connect live (cere firma) |
| 7 | Plata din sold doar in mod test; cu bani reali soldul doar se retrage | **Soldul se poate folosi la cumparaturi** (ca soldul Vinted) | Partener cu licenta de bani electronici pentru marketplace-uri (de verificat: Mangopay, Lemonway, Stripe) sau licenta proprie |
| 8 | Verificarea identitatii pe pagina Stripe | **Verificarea in interiorul site-ului** | Stripe Connect embedded components (onboarding in pagina noastra) |
| 9 | Plati doar in RON; vanzatorii fara Stripe nu pot retrage | Toti vanzatorii pot retrage; fiecare plateste in moneda lui | Vezi sectiunea 3 (doar tari cu Stripe) + plata in moneda cumparatorului |
| 10 | Retur cu AWB-ul cumparatorului, vanzatorul confirma primirea | **Eticheta de retur generata pe site** | Acelasi API de curier ca la 4 |
| 11 | Simulator de plati in mod test | In productie doar plati reale; simulatorul ramane doar local / in teste | Cheile Stripe live in Render |

---

## 3. Doar tari in care merge Stripe

Decizia proprietarului (2026-12-04): **se elimina tarile in care Stripe nu functioneaza**, ca toti vanzatorii sa poata
primi bani (diferenta 9 ca pe Vinted). Asta inlocuieste regula mai veche "nu scoate lucrurile pentru Moldova".

- Din `Markets.ALL` (backend `entity/Markets.java` + frontend `src/markets.js`, tinute la fel) ar iesi, dupa lista de
  acum: **Republica Moldova (MD, MDL), Ucraina (UA), Serbia (RS)**. Raman RO, PL, HU, CZ, BG, DE, AT, FR, IT, ES, PT,
  NL, BE, IE, GR, HR, GB, CH, SE, DK, NO, US.
- **De verificat la implementare** lista oficiala: https://stripe.com/global (se poate schimba).
- De tratat: utilizatorii care au deja una din aceste tari (trec pe "fara tara" / Romania si li se cere sa aleaga),
  cursurile BNM (Moldova) din `ExchangeRateService` (raman sau ies), banca centrala din convertor (`CENTRAL_BANK`),
  textele care pomenesc Moldova (intrebari frecvente, `/despre`, termeni), testele.

---

## 4. Chat vanzator - cumparator cu tab de oferte

Ideea proprietarului (2026-12-04):

- **Chat oricand** intre un cumparator interesat si vanzator, pentru un anunt (nu doar dupa vanzare, ca acum).
- In fiecare conversatie, un **tab "Oferte"** in care isi trimit **oferte de pret personalizate** (oferta,
  contraoferta, accept, refuz).
- **Pretul se converteste automat in moneda fiecaruia** (moneda din cont, `user.currency`) la **cursul Bancii Centrale
  Europene** (ECB, deja in `ExchangeRateService` / `/api/fx`). Cine scrie oferta o scrie in moneda lui; celalalt o vede
  in moneda lui, cu "≈" si cursul folosit.
- **Toate conversatiile** se gasesc cu un **buton langa "Clasament"** in header (cu numarul de mesaje necitite),
  pagina de tip inbox: lista conversatiilor in stanga, chatul in dreapta (pe telefon una dupa alta).

**Ce exista deja si se refoloseste:** chatul dupa vanzare (`messages`, V18) cu "citit" si "scrie...", ofertele
private (`offers`, V30: doar licitatii ENGLISH fara oferte, contraoferta o data, accept -> vanzare), notificarile
MESSAGE / OFFER, SSE, `fx.js` (`convert`, `formatAmount`).

**De decis la implementare:**

- In ce moneda se plateste: oferta se pastreaza in RON (moneda platii) la cursul din momentul trimiterii, iar
  afisarea e doar informativa - sau plata in moneda cumparatorului (legat de sectiunea 3).
- Ofertele raman permise doar inainte de prima licitare (regula de acum) sau si dupa.
- Limite anti-spam (mesaje pe minut, conversatii noi pe zi), blocarea unui utilizator, raportarea unui mesaj.
- Butonul "Trimite email" de pe pagina obiectului (`mailto:`) dispare, inlocuit de chat (propunerea mai veche cu
  formular de email prin site nu mai e necesara).
- Exportul si stergerea contului, politica de confidentialitate (mesajele inainte de vanzare sunt date noi).

---

## 5. Ce trebuie pentru bani reali

Nu e cod, dar fara ele nu se poate trece pe bani reali:

- Firma (PFA sau SRL) si cont bancar pe firma; Stripe cere datele la activarea contului live.
- Termeni si conditii pentru marketplace, informatiile ANPC, facturi pentru taxa de protectie (e-Factura, TVA daca e
  cazul) - de verificat cu un contabil.
- Comisioanele Stripe: https://stripe.com/pricing.
- Pana atunci totul ramane in mod test / simulat, fara bani.
