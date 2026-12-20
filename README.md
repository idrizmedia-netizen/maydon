# Maydon: sport yangiliklari sayti

Next.js 15 + Tailwind CSS. Maqolalar admin paneldan qo'shiladi (`/admin`), o'rnatiladigan ilova (PWA) sifatida ishlaydi.

## 1. Kompyuterda ishga tushirish

Node.js 20+ kerak.

```bash
npm install
npm run dev
```

- Sayt: `http://localhost:3000`
- Admin panel: `http://localhost:3000/admin`
- Kirish faqat Google orqali (7-bo'limga qarang) - kompyuterda sinash uchun ham
  GOOGLE_CLIENT_ID/SECRET kerak bo'ladi.

Kompyuterda baza sozlash shart emas: maqolalar `.data/store.json` fayliga saqlanadi (bu fayl GitHub'ga yuklanmaydi).

> PWA (ilova sifatida o'rnatish) `npm run dev`da ishlamaydi. Uni tekshirish uchun `npm run build`, keyin `npm start`.

## 2. Papkalar tuzilishi

```
app/                      sahifalar
  admin/                  admin panel (kirish, ro'yxat, yangi va tahrirlash)
  api/admin/upload/       rasm yuklash
  api/img/[id]/           yuklangan rasmni ko'rsatish
  manifest.ts             ilova ma'lumotlari (PWA)
components/               header, kartochkalar, admin formalari
  admin/                  admin formasi va rasm yuklagich
lib/config.ts             sayt nomi va sport bo'limlari
lib/kv.ts                 ma'lumotlar ombori (Upstash Redis yoki lokal fayl), atomik amallar
lib/rate-limit.ts         tezlik cheklovi (kirish, ro'yxatdan o'tish, fikr, rasm yuklash)
lib/games.ts              o'yinlar (kun bo'yicha)
lib/football-data.ts      football-data.org'dan futbol o'yinlari
lib/thesportsdb.ts        TheSportsDB'dan Superliga, Yevropa Ligasi, tennis, boks
lib/sports-api.ts         ligalar ro'yxati va API-Sports (MMA)
lib/auth.ts               admin kirish tizimi
lib/seed.ts               7 ta namuna maqola
middleware.ts             /admin ni Google orqali kirgan adminga cheklaydi
public/sw.js              service worker (ilova va oflayn rejim)
public/offline.html       internet yo'qligida ko'rsatiladigan sahifa
public/icons/             ilova ikonkalari
public/brand/             logotiplar (PNG va SVG)
```

## 3. Admin panel

`/admin` manzilida:

- **Yangi maqola**: sport bo'limini tanlaysiz (Futbol, Boks, Kurash, Tennis, MMA, Boshqa sport), turini (Yangilik yoki Maqola), sarlavha, matn va rasm.
- **Rasm**: muqova rasmi va matn ichiga rasm qo'shish. Katta rasmlar brauzerning o'zida avtomatik kichraytiriladi.
- **Qoralama**: belgilansa, maqola saytda ko'rinmaydi.
- **Asosiy**: belgilansa, bosh sahifada katta panelda chiqadi.
- Har bir maqolani tahrirlash, qoralamaga o'tkazish va o'chirish mumkin.

Namuna maqolalarni ham shu yerdan o'chirasiz.

Yangi sport bo'limi qo'shish uchun `lib/config.ts` dagi `categories` ro'yxatiga yangi qator qo'shing.

## 4. GitHub'ga yuklash

```bash
git init
git add .
git commit -m "Maydon"
git branch -M main
git remote add origin https://github.com/SIZNING_NOMINGIZ/maydon.git
git push -u origin main
```

Avval `.gitignore` fayli borligini tekshiring.

## 5. Vercel'ga chiqarish

1. vercel.com'da **Add New → Project**, GitHub'dagi repozitoriyani tanlang, **Deploy**.
2. **Settings → Environment Variables** ga quyidagilarni qo'shing:

| Nomi | Qiymati |
|---|---|
| `AUTH_SECRET` | Uzun tasodifiy matn (kamida 16 belgi). Yaratish: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `NEXT_PUBLIC_SITE_URL` | Saytingiz manzili, masalan `https://maydon.vercel.app` |

`AUTH_SECRET`siz admin panelga kirib bo'lmaydi. Bu ataylab qilingan: kalit koddan ochiq bo'lmasligi uchun.

## 6. Upstash Redis ulash (maqolalarni saqlash uchun)

Vercel serverida fayl yozib bo'lmaydi, shuning uchun maqolalar bazada saqlanadi. Baza bepul.

1. Vercel'da loyihangizni oching, **Storage** bo'limiga kiring.
2. **Upstash (Redis)** ni tanlab, yangi baza yarating va loyihaga ulang. Vercel `KV_REST_API_URL` va `KV_REST_API_TOKEN` o'zgaruvchilarini o'zi qo'shadi.
3. **Deployments** bo'limidan oxirgi deployni **Redeploy** qiling.

Agar Vercel orqali emas, to'g'ridan-to'g'ri upstash.com'da baza yaratsangiz, "REST URL" va "REST Token" qiymatlarini shu ikki nom bilan o'zingiz qo'shing.

Ulanmagan bo'lsa, admin panelning yuqorida qizil ogohlantirish chiqadi.

## 7. Google bilan kirish (majburiy)

Admin panelga kirishning yagona yo'li — Google hisobi. Faqat bitta email'ga ruxsat beriladi
(standart: `idrizmedia@gmail.com`).

1. [console.cloud.google.com](https://console.cloud.google.com) → **APIs & Services → Credentials** →
   **Create Credentials → OAuth client ID → Web application** (yoki Firebase'da Authentication →
   Sign-in method → Google'ni yoqsangiz, shu client avtomatik yaratiladi).
2. **Authorized redirect URIs** ga qo'shing: `https://SAYTINGIZ.vercel.app/api/auth/google/callback`
   (kompyuterda sinash uchun `http://localhost:3000/api/auth/google/callback` ham qo'shing).
3. Yaratilgan **Client ID** va **Client secret**'ni Vercel'da **Settings → Environment Variables**
   ga qo'shing: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`.
4. Agar admin email `idrizmedia@gmail.com`dan farq qilsa, `ADMIN_GOOGLE_EMAIL` o'zgaruvchisini ham qo'shing.
5. Qayta deploy qiling. Login sahifasida "Google bilan kirish" tugmasi paydo bo'ladi.

Bu uchtasi o'rnatilmaguncha (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `AUTH_SECRET`) admin panelga
hech kim kira olmaydi.

## 8. Ilova sifatida o'rnatish (PWA)

- **Android / Chrome / Edge:** sarlavhadagi "Ilovani o'rnatish" tugmasi chiqadi. Bossangiz, Maydon ilovasi telefon yoki kompyuterga o'rnatiladi.
- **iPhone / iPad:** Safari'da "Ulashish" → "Bosh ekranga qo'shish".

O'rnatilgan ilova to'liq ekranda ochiladi. Avval ochilgan sahifalar internetsiz ham ochiladi, boshqalari uchun "Internet yo'q" sahifasi chiqadi.

PWA faqat HTTPS'da ishlaydi. Vercel manzili avtomatik HTTPS.

## 9. Logotiplar

- `app/icon.svg`, `app/favicon.ico`, `app/apple-icon.png`: brauzer belgisi
- `public/icons/`: ilova ikonkalari (192, 512 va maskable)
- `public/og.png`: Telegram/Facebook'da ulashganda ko'rinadigan rasm
- `public/brand/`: logotiplar (oq va qora matnli PNG, belgi SVG)

Nomni o'zgartirmoqchi bo'lsangiz: `lib/config.ts` (`name`) va logotip rasmlari.

## 10. O'yinlar uchun tashqi manbalar

O'yinlar admin paneldagi **Bugungi o'yinlar** sahifasidan qo'lda kiritiladi yoki "Avtomatik yuklash" tugmalari bilan
tashqi API'lardan olinadi. API'lar faqat admin tugmani bosganda chaqiriladi, tashrifchi sahifani ochganda emas
(tashrifchi faqat o'z bazangizdagi tayyor ma'lumotni ko'radi). Qaysi manba ulanganini admin sahifasining yuqorisida ko'rasiz.

| Manba | Nimani beradi | Env o'zgaruvchi | Narx |
|---|---|---|---|
| [football-data.org](https://www.football-data.org/client/register) | Premier Liga, La Liga, Seriya A, Bundesliga, Ligue 1, Chempionlar Ligasi | `FOOTBALL_DATA_TOKEN` | bepul (10 so'rov/daqiqa) |
| [TheSportsDB](https://www.thesportsdb.com) | O'zbekiston Superligasi, Yevropa Ligasi, tennis, boks, jamoa logotiplari | `THESPORTSDB_KEY` (ixtiyoriy, bo'lmasa ochiq test kaliti `123`; eski `3` kaliti o'chirilgan) | bepul |
| [API-Sports](https://dashboard.api-football.com) (MMA) | MMA janglari | `API_SPORTS_KEY` | bepul reja bor, MMA uchun alohida faollashtiriladi |

### Liga jadvallari va natijalar arxivi

Har bir futbol ligasining sahifasi bor: `/oyinlar/ligalar/<liga>` (masalan `/oyinlar/ligalar/serie-a`). Unda **Jadval**,
**Natijalar** (o'tgan o'yinlar, bazada saqlanadi) va **Kelgusi o'yinlar** ko'rinadi. Jamoa logotiplari football-data.org'ning
o'zidan keladi (aniq, nom bo'yicha qidirilmaydi).

Avtomatik yangilash (tugmalarni bosish shart emas): tashrifchi bosh sahifa, o'yinlar markazi yoki liga sahifasini ochganda,
sahifa yuborilgandan keyin eskirgan ma'lumotlar o'zi yangilanadi (`lib/auto-sync.ts`). Football-data o'yinlari/hisoblari o'yin
vaqtida har 3 daqiqada, aks holda har 15 daqiqada; jadvallar har 6 soatda; TheSportsDB (Superliga, Yevropa Ligasi, tennis, boks)
har 30 daqiqada; MMA har 6 soatda. Qulflar tufayli ko'p tashrifchi kelsa ham API limiti buzilmaydi. Oxirgi yangilanish vaqti
admin → O'yinlar markazi sahifasining yuqorisida ko'rinadi. Kunlik cron esa tashrifchi kam paytlar uchun zaxira.

Ma'lumotni to'ldirish:
1. **Bir marta:** admin paneldagi "📊 Jadval va mavsum natijalari" tugmalarini bosing (har tugma 2 ta so'rov; daqiqasiga 10 ta limit bor, 4-5 tadan keyin 1 daqiqa kuting).
2. **Har kuni avtomatik:** `vercel.json` dagi cron `/api/cron/ligalar` ni har kuni 03:00 (Toshkent) da chaqiradi: bitta so'rovda hamma ligalarning oxirgi 3 kun / kelgusi 7 kun o'yinlarini va har liga jadvalini yangilaydi.
   Buning ishlashi uchun Vercel'da `CRON_SECRET` o'zgaruvchisini qo'shing (istalgan uzun tasodifiy matn) va qayta deploy qiling.
3. Kunlik "Avtomatik yuklash" tugmalari ham o'yinlarni natijalar arxiviga yozadi.

O'zbekiston Superligasi va Yevropa Ligasi uchun (football-data.org bermaydi) jadval yo'q; natijalar admin kunlik yuklagan o'yinlardan yig'iladi.

### Jamoa sahifalari, bombardirlar, yangiliklar, sevimli jamoa

- **Liga sahifasi** (`/oyinlar/ligalar/<liga>`) bo'limlari: Jadval, Bombardirlar, Natijalar, Kelgusi o'yinlar, Yangiliklar.
- **Jamoa sahifasi** (`/jamoa/57-arsenal`): jamoaning jadvaldagi o'rni, kelgusi o'yinlari, so'nggi natijalari va yangiliklari.
  Jamoa football-data.org logotipidagi raqam bilan aniqlanadi, shuning uchun qo'shimcha API so'rovi kerak emas. Jadvaldagi,
  bombardirlardagi va o'yin qatorlaridagi jamoa nomlari shu sahifaga olib boradi.
- **Yangiliklarni ligalar/jamoalarga bog'lash:** maqola tegiga liga yoki jamoa nomini yozing (masalan `Premier Liga`, `Arsenal`),
  maqola shu sahifada chiqadi. Sarlavhada nom (5 va undan ko'p harfli) so'z sifatida uchrasa ham mos keladi. Liga nomlari ro'yxati
  `lib/sports-api.ts` dagi `aliases` maydonida.
- **Sevimli jamoa:** kirgan foydalanuvchi jamoa sahifasida «☆ Sevimli qilish» tugmasini bosadi (ko'pi bilan 5 ta). Bosh sahifada
  «Sevimli jamoalarim» bloki (keyingi va oxirgi o'yin) chiqadi, "Bugungi o'yinlar"da ularning o'yinlari ★ bilan birinchi turadi,
  profilda ro'yxat va olib tashlash tugmasi bor.
- **O'zbekiston Superligasi va Yevropa Ligasi jadvali:** TheSportsDB'dan olinadi (liga raqami kunlik o'yinlar kelganda eslab qolinadi).
  Bepul kalitda bu so'rov hamma liga uchun ishlamasligi mumkin; ishlamasa jadval tabi ko'rinmaydi.
- **SEO:** liga va jamoa sahifalari sitemap'da; liga sahifasida jadval (ItemList), kelgusi o'yinlar (SportsEvent) va yo'l chizig'i
  (BreadcrumbList), jamoa sahifasida SportsTeam tuzilgan ma'lumotlari bor.

### Dizayn va yangi bo'limlar

- **Bugungi o'yinlar lentasi** hamma sahifada header tagida: jonli hisob (har daqiqada o'zi yangilanadi), vaqt va natijalar.
- **Telefonda pastki menyu** (Bosh, O'yinlar, Hisobni top, Qidiruv, Profil), sticky header, sarlavhalar uchun Oswald shrifti (kirillni ham qo'llaydi).
- **Lotin / Кирилл tugmasi** (headerda): sayt matnini brauzerda kirill yozuviga o'giradi (`lib/translit.ts`, `lib/script-dom.ts`). Tanlov
  brauzerda eslab qolinadi, qidiruv kirillda yozilgan so'rovni ham tushunadi. Xorijiy ismlar (masalan City) har doim ham aniq o'girilmasligi mumkin.
- **Hisobni top o'yini** (`/hisobni-top`): aniq hisob - 5 ochko, natija va to'plar farqi - 3, to'g'ri natija - 2, bir jamoa to'plari - 1; hisob o'yin boshlanguncha o'zgartiriladi;
  "Mening hisoblarim", umumiy / oylik / haftalik reyting va admin aksiyalari (ochko x2, x3). Ochkolar o'yin natijalaridan har safar hisoblanadi.
- **Telegram kanalga avto-post:** Vercel'da `TELEGRAM_BOT_TOKEN` (@BotFather'dan) va `TELEGRAM_CHANNEL_ID` (`@kanal_nomi` yoki `-100...`) qo'shing,
  botni kanalga **admin** qiling. Maqola formasidagi «Telegram kanalga yuborish» belgilansa, maqola chop etilganda kanalga rasm, sarlavha
  va havola bilan joylanadi (bir marta). Ro'yxatdan qayta yuborish ham mumkin.
- **Admin -> Statistika:** kunlik ko'rishlar va noyob tashrifchilar grafigi, eng ko'p o'qilgan maqolalar, ko'p ochilgan liga va jamoalar.
  Hisob maqola, liga va jamoa sahifalari ochilishidan olinadi (bir tashrifchi 30 daqiqada bir marta, botlar sanalmaydi).

### Telegram kanalga rasm yuborish

Admin -> O'yinlar markazi -> **«Telegram kanalga rasm yuborish»**. Uch xil rasm:

1. **Futbol o'yinlari jadvali**: Bugun, Ertaga, 3-kun, 4-kun yoki hammasi.
2. **Futbol natijalari**: Kechagi yoki bugungi tugagan o'yinlar.
3. **Liga jadvali**: Premier Liga, La Liga, Seriya A, Bundesliga, Ligue 1, Superliga, Yevropa Ligasi. Jadval, oxirgi tur natijalari,
   eng yaxshi to'purarlar va assistentlar (to'purar/assist faqat football-data ligalari uchun).

Kunlik cron (`/api/cron/telegram-oyinlar`, Toshkent 08:00) har kuni futbolning bugungi o'yinlarini va kechagi natijalarini rasm qilib yuboradi
(o'yini yo'q bo'lsa, o'tkazib yuboriladi). Sozlash: `TELEGRAM_AUTO` ("oyinlar,natijalar" | "oyinlar" | "off").

Rasmda sayt logotipi, jamoa va liga logolari, pastda sayt va kanal manzili bor; izohda sarlavha («Bugungi o'yinlar»), sayt va kanal linklari.
Yuborishdan oldin ma'lumotlar manbalardan yangilanadi. O'yini yo'q kun yuborilmaydi; 10 tadan ko'p o'yin bo'lsa bir necha rasmga bo'linadi.
Oldindan ko'rish: `/api/admin/oyinlar-rasm?kun=0`, `?tur=natijalar&kun=-1`, `?tur=jadval&liga=la-liga`.
Kod: `lib/telegram-games.ts`, `lib/games-image.tsx`, `lib/standings-image.tsx`.
Kerak: `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL_ID` (yopiq kanal bo'lsa `TELEGRAM_CHANNEL_LINK` ham).

### Faqat futbol

Sayt futbolga ixtisoslashgan: tennis, MMA, boks, kurash va boshqa sport turlari olib tashlangan (eski bo'limlar yashirilgan, eski maqolalar buzilmaydi).
Maqola bo'limlari: Futbol, O'zbekiston, Chempionatlar, Terma jamoalar, Yoshlar. 25 ta musobaqa (`lib/sports-api.ts`, `FOOTBALL_LEAGUES`):
top-5 liga, Yevropa kuboklari (CL, EL, Konferensiya), Superliga, AFC kuboklari, Jahon va Yevropa chempionati, Millatlar ligasi, saralash,
olimpiada futboli, U-20 jahon chempionati, Chempionship, Eredivisie, Primeira Liga, Turkiya, Saudiya, MLS, Braziliya.
Yangi musobaqa qo'shish: `FOOTBALL_LEAGUES` ga bitta qator (ESPN kodi `espnSlug` yoki football-data kodi `footballDataCode`) va `LeagueKey` ga nomi.

### Avtomatik xabarlar va maqolalar

O'yin tugagach (`lib/auto-article.ts`):
- **Saytga maqola**: sarlavha, hisob, kim va qaysi daqiqada gol urgani (ESPN ma'lumoti; matnga faqat aniq ma'lumot yoziladi), muqova sifatida
  o'yin kartochkasi (`lib/match-image.tsx`: jamoa ranglari, logolar, katta hisob, gol urganlar). Maqola Telegram'ga yuborilmaydi.
- **Telegram natija xabari** (INLINE uslubida): o'yin kartochkasi rasmi + sarlavha («Liverpul» gollarga boy bahsda g'alabaga erishdi) +
  musobaqa va bosqich + hisob + gol urganlar + tugma (shu o'yin maqolasiga). Penaltilar seriyasi ham ko'rsatiladi.

O'yin boshlanishidan oldin (`lib/auto-lineups.ts`): klublar tarkibni e'lon qilishi bilan (odatda ~1 soat oldin) **asosiy tarkiblar rasmi**
Telegram'ga yuboriladi (ikkala jamoaning 11 tadan futbolchisi, raqami, o'rni, sxema).

Admin -> O'yinlar markazi -> «Avtomatik xabarlar»: uchala funksiya alohida yoqiladi/o'chiriladi. Cheklovlar (kanal to'lib ketmasligi uchun):
kuniga maqola 12 (`AUTO_ARTICLES_MAX_DAY`), natija xabari 25 (`AUTO_RESULTS_MAX_DAY`), tarkib 12 (`AUTO_LINEUPS_MAX_DAY`); muhim musobaqalar birinchi;
Telegram natijasi faqat so'nggi 6 soatda tugagan o'yinlar uchun. Vercel'da majburan o'chirish: `AUTO_ARTICLES=off`, `AUTO_RESULTS_TELEGRAM=off`, `AUTO_LINEUPS_TELEGRAM=off`.

### Sayt o'zi yangilanib turishi (tashqi chaqiruv)

Vercel Hobby'da cron kuniga bir marta ishlaydi. Natijalar, jadvallar, tarkiblar va xabarlar o'yin tugashi bilan chiqishi uchun tashqi bepul
"pinger" har 5 daqiqada `/api/cron/tezkor` ni chaqirsin:

1. cron-job.org da ro'yxatdan o'ting -> **Create cronjob**.
2. URL: `https://<sayt-manzili>/api/cron/tezkor?key=<CRON_SECRET>` (yoki sarlavha: `Authorization: Bearer <CRON_SECRET>`).
3. Jadval: har 5 daqiqada. Saqlang.

Har bir manba o'z chastotasida yangilanadi (`lib/auto-sync.ts`), shuning uchun ko'p chaqirish ortiqcha so'rov ketkazmaydi. Chaqiruv bo'lmasa ham sayt
tashrifchilar kirganda yangilanadi.

### Logotiplar

Liga logotiplari: football-data ligalari uchun tayyor; Superliga va Yevropa Ligasi uchun avval ESPN, keyin TheSportsDB'dan topilib saqlanadi
(logotipi yo'q bo'lsa, har 3 soatda avtomatik qidiriladi). Admin -> O'yinlar markazi -> **«Logotiplarni avtomatik yuklash»** darrov qidiradi
(kecha/bugun/ertangi o'yinlardagi logotipsiz jamoalar ham). Qo'lda havola kiritilsa yoki kompyuterdan rasm (PNG/JPG/WebP, 600 KB gacha) yuklansa, u har doim ustun turadi. MMA, tennis va boks uchun `public/icons/sport-*.svg` ikonkalari ishlatiladi. Kod: `lib/league-logos.ts`.

### Manbalar zanjiri va diagnostika

Football-data.org bermaydigan musobaqalar uchun o'yinlar bir necha manbadan tartib bilan olinadi (birinchisi xato bersa yoki bo'sh bo'lsa,
keyingisi sinaladi), kodi `lib/game-sources.ts` da:

| Musobaqa | Manbalar tartibi |
|---|---|
| Premier Liga, La Liga, Seriya A, Bundesliga, Ligue 1, Chempionlar Ligasi | football-data.org |
| Yevropa Ligasi, O'zbekiston Superligasi | ESPN (kalitsiz) -> TheSportsDB |
| Tennis | ESPN (ATP/WTA) -> TheSportsDB |
| MMA | ESPN (UFC) -> API-Sports |
| Boks | TheSportsDB |

ESPN ochiq API'si rasmiy kafolatlangan emas va `site.api.espn.com` Vercel serverlariga ko'pincha 403 (Access Denied) qaytaradi. ESPN futbolda kunlar oralig'ini (`dates=A-B`) rad etib 400 qaytaradi, shuning uchun har kun alohida so'raladi. Avval `site.web.api.espn.com` sinaladi (u bloklanmaydi), keyin eski manzil; o'z proxy manzilingiz bo'lsa, `ESPN_BASE_URL` ga yozing. Hammasi ishlamasa, sayt buzilmaydi: zaxira manbaga (TheSportsDB) o'tiladi.
**Admin -> Diagnostika** sahifasi har bir manbaga haqiqiy so'rov yuborib, HTTP holati, o'yinlar soni va xato matnini ko'rsatadi.
Mavsum tugagan yoki o'yin bo'lmagan kunlarda «0 ta o'yin» normal holat (masalan dekabrda Superliga va tennis).

API'si yo'q yoki ishlamayotgan musobaqalar uchun: admin -> O'yinlar markazi -> **«Ko'plab qo'shish»**: ro'yxatni
(`18:00 Paxtakor - Nasaf`) nusxalab joylashtirasiz, hammasi bir bosishda qo'shiladi. Hisob (`2:1`) yozilgan o'yin «tugadi» bo'ladi.
Liga logotipi: «Liga logotiplari» bo'limiga rasm havolasini qo'yasiz.

## 11. Eski ma'lumotlarni ko'chirish

Izohlar, o'yinlar va maqolalar indeksi endi atomik (Redis hash/set) formatda saqlanadi. Eski yozuvlar sahifalar
ochilganda o'zi ko'chadi. Hammasini birdaniga ko'chirish uchun admin paneldagi **Ma'lumotlarni yangilash**
sahifasidagi tugmani bir marta bosing.

## 12. Xavfsizlik

- Kirish, ro'yxatdan o'tish, fikr yozish va rasm yuklash tezlik bilan cheklangan (baza ulangan bo'lsa).
- Avatar sifatida faqat foydalanuvchining o'zi yuklagan rasmni qo'yish mumkin.
- Ko'rishlar soni: bir tashrifchi bir maqolani 30 daqiqada bir marta sanaydi, botlar sanalmaydi.

## Muammolar

- **Admin'ga kirib bo'lmayapti, "AUTH_SECRET" xatosi:** 5-bo'limdagi `AUTH_SECRET` qo'shilmagan yoki qo'shgandan keyin qayta deploy qilinmagan.
- **"Ma'lumotlar bazasi ulanmagan":** 6-bo'lim.
- **Saqlangan maqola saytda ko'rinmayapti:** 1-2 daqiqa kuting va sahifani yangilang (Ctrl+F5).
- **Ilova eski holatda ko'rinyapti:** `public/sw.js` ichidagi `VERSION` raqamini oshiring.
